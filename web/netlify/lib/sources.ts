// Transforme un lien (YouTube, Spotify, Deezer, Apple Music, SoundCloud) ou une
// recherche texte en morceau jouable, puis retrouve sa version audio officielle
// sur YouTube Music. Aucune clé d'API : seulement les points d'accès publics.

export type Track = {
  title: string;
  artist: string;
  cover: string;
  source: string;
  source_url: string;
  youtube_id: string;
  deezer_id?: string;
  spotify_id?: string;
  preview_url?: string;
  duration: number;
  album?: string;
};

export type Candidate = {
  id: string;
  title: string;
  channel: string;
  length: string;
  music: boolean;
  verified?: boolean;
};

export class ResolveError extends Error {}

const UA = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
};

async function get(url: string, headers: Record<string, string> = UA, ms = 8000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { headers, signal: ctl.signal, redirect: "follow" });
  } finally {
    clearTimeout(timer);
  }
}

export function newTrack(fields: Partial<Track>): Track {
  return {
    title: "", artist: "", cover: "", source: "", source_url: "", youtube_id: "", duration: 0,
    ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v)),
  } as Track;
}

const URL_RE = /https?:\/\/\S+/;
export const YT_RE =
  /(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;
const SPOTIFY_RE =
  /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|artist|episode)\/([A-Za-z0-9]{22})/;
const DEEZER_RE = /deezer\.com\/(?:[a-z]{2}\/)?(track|album|playlist|artist)\/(\d+)/;
const SOUNDCLOUD_RE = /soundcloud\.com\/[^/\s?]+\/[^/\s?]+/;
const SHORT_HOSTS = ["spotify.link", "link.deezer.com", "deezer.page.link", "dzr.page.link", "on.soundcloud.com", "apple.co"];
const NOISE_RE =
  /\s*[([][^)\]]*(official|officiel|clip|video|vidéo|audio|lyric|paroles|\bhd\b|4k|visuali[sz]er|remaster)[^)\]]*[)\]]/gi;

const cleanTitle = (t: string) => (t || "").replace(NOISE_RE, "").split(/\s+/).join(" ").trim();

export function isLink(text: string) {
  return URL_RE.test(text || "");
}

export async function resolve(text: string): Promise<Track> {
  const m = (text || "").match(URL_RE);
  if (!m) throw new ResolveError("Ce n'est pas un lien.");
  let url = m[0].replace(/[).,;!»"']+$/, "");
  if (SHORT_HOSTS.some((h) => url.includes(h))) {
    try {
      url = (await get(url)).url;
    } catch {
      throw new ResolveError("Impossible d'ouvrir ce lien court, colle plutôt le lien complet.");
    }
  }
  let r;
  if ((r = url.match(YT_RE))) return fromYoutube(r[1], url);
  if ((r = url.match(SPOTIFY_RE))) return fromSpotify(r[1], r[2], url);
  if ((r = url.match(DEEZER_RE))) return fromDeezer(r[1], r[2]);
  if (url.includes("music.apple.com") || url.includes("itunes.apple.com")) return fromApple(url);
  if (SOUNDCLOUD_RE.test(url)) return fromSoundcloud(url);
  throw new ResolveError("Plateforme non reconnue. Liens acceptés : YouTube, Spotify, Deezer, Apple Music, SoundCloud.");
}

export async function youtubeOembed(id: string) {
  let r;
  try {
    r = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}`);
  } catch {
    throw new ResolveError("YouTube ne répond pas, réessaie dans un instant.");
  }
  if (r.status === 401 || r.status === 403)
    throw new ResolveError("Cette vidéo ne peut pas être lue dans un lecteur intégré. Essaie une autre version.");
  if (r.status !== 200) throw new ResolveError("Vidéo YouTube introuvable ou privée.");
  return await r.json();
}

async function fromYoutube(id: string, url: string): Promise<Track> {
  const meta = await youtubeOembed(id);
  const raw = cleanTitle(meta.title || "");
  let artist = (meta.author_name || "").replace(" - Topic", "").replace(/VEVO$/, "").trim();
  let title = raw;
  if (raw.includes(" - ")) {
    const i = raw.indexOf(" - ");
    artist = raw.slice(0, i).trim();
    title = raw.slice(i + 3).trim();
  }
  // On complète avec Deezer (pochette carrée, durée, extrait) quand on le retrouve.
  const found = (await search(`${artist} ${title}`, 1).catch(() => []))[0];
  const same = found && norm(found.title).includes(norm(title).split(" ")[0] || "#");
  return newTrack({
    title, artist,
    cover: same ? found.cover : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    duration: same ? found.duration : 0,
    preview_url: same ? found.preview_url : "",
    album: same ? found.album : "",
    source: "youtube", source_url: url, youtube_id: id,
  });
}

function meta(page: string, prop: string) {
  const esc = prop.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = page.match(new RegExp(`<meta (?:property|name)="${esc}" content="([^"]*)"`));
  return m ? decodeEntities(m[1]) : "";
}

function decodeEntities(s: string) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

async function fromSpotify(kind: string, id: string, url: string): Promise<Track> {
  if (kind !== "track") throw new ResolveError("C'est un lien d'album ou de playlist : partage directement le titre.");
  let title = "", artist = "", cover = "", duration = 0;
  try {
    // Avec un navigateur classique Spotify renvoie une page vide : on se présente comme un aperçu de lien.
    const page = await (await get(`https://open.spotify.com/track/${id}`, { "User-Agent": "facebookexternalhit/1.1" })).text();
    title = meta(page, "og:title");
    artist = meta(page, "music:musician_description") || meta(page, "og:description").split(" · ")[0];
    cover = meta(page, "og:image");
    duration = parseInt(meta(page, "music:duration") || "0") || 0;
  } catch { /* on tente l'oEmbed */ }
  if (!title) {
    try {
      const d = await (await get(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`)).json();
      title = d.title || "";
      cover = cover || d.thumbnail_url || "";
    } catch {
      throw new ResolveError("Spotify ne répond pas, réessaie dans un instant.");
    }
  }
  const dz = (await search(`${artist} ${title}`, 1).catch(() => []))[0];
  return newTrack({
    title, artist, cover, duration,
    preview_url: dz && norm(dz.title) === norm(title) ? dz.preview_url : "",
    source: "spotify", source_url: `https://open.spotify.com/track/${id}`, spotify_id: id,
  });
}

// deno-lint-ignore no-explicit-any
function deezerToTrack(d: any): Track {
  return newTrack({
    title: d.title || "",
    artist: d.artist?.name || "",
    cover: d.album?.cover_xl || d.album?.cover_big || d.album?.cover_medium || "",
    album: d.album?.title || "",
    source: "deezer", source_url: d.link || "", deezer_id: String(d.id || ""),
    duration: parseInt(d.duration) || 0, preview_url: d.preview || "",
  });
}

async function fromDeezer(kind: string, id: string): Promise<Track> {
  if (kind !== "track") throw new ResolveError("C'est un lien d'album ou de playlist : partage directement le titre.");
  let d;
  try {
    d = await (await get(`https://api.deezer.com/track/${id}`)).json();
  } catch {
    throw new ResolveError("Deezer ne répond pas, réessaie dans un instant.");
  }
  if (d.error) throw new ResolveError("Titre Deezer introuvable.");
  return deezerToTrack(d);
}

async function fromApple(url: string): Promise<Track> {
  const u = new URL(url);
  let id = u.searchParams.get("i") || "";
  if (!id) id = (u.pathname.match(/\/song\/(?:[^/]+\/)?(\d+)/) || [])[1] || "";
  if (!id) throw new ResolveError("C'est un lien d'album : dans Apple Music, partage directement le morceau.");
  const country = (u.pathname.match(/^\/([a-z]{2})\//) || [])[1] || "fr";
  let results;
  try {
    results = (await (await get(`https://itunes.apple.com/lookup?id=${id}&country=${country}`)).json()).results || [];
  } catch {
    throw new ResolveError("Apple Music ne répond pas, réessaie dans un instant.");
  }
  if (!results.length) throw new ResolveError("Morceau Apple Music introuvable.");
  const r = results[0];
  return newTrack({
    title: r.trackName, artist: r.artistName, album: r.collectionName,
    cover: (r.artworkUrl100 || "").replace("100x100", "600x600"),
    source: "apple", source_url: r.trackViewUrl || url, preview_url: r.previewUrl,
    duration: Math.round((r.trackTimeMillis || 0) / 1000),
  });
}

async function fromSoundcloud(url: string): Promise<Track> {
  let d;
  try {
    d = await (await get(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url)}`)).json();
  } catch {
    throw new ResolveError("Morceau SoundCloud introuvable ou privé.");
  }
  const artist = d.author_name || "";
  let title = d.title || "";
  if (artist && title.endsWith(` by ${artist}`)) title = title.slice(0, -(` by ${artist}`.length));
  return newTrack({ title, artist, cover: d.thumbnail_url, source: "soundcloud", source_url: url });
}

export async function search(q: string, limit = 6): Promise<Track[]> {
  if (!(q || "").trim()) return [];
  let d;
  try {
    d = await (await get(`https://api.deezer.com/search?limit=${limit}&q=${encodeURIComponent(q)}`)).json();
  } catch {
    throw new ResolveError("La recherche ne répond pas, réessaie dans un instant.");
  }
  return (d.data || []).map(deezerToTrack);
}

// ---------------------------------------------------------------------------
// Correspondance YouTube
// ---------------------------------------------------------------------------
const QUERY_NOISE_RE = /\s*[([][^)\]]*(feat|ft\.|radio edit|edit|version|remaster|mix)[^)\]]*[)\]]/gi;
const BAD_WORDS: Record<string, number> = {
  live: 4, cover: 5, remix: 4, karaoke: 6, "karaoké": 6, reaction: 6, "réaction": 6, "8d": 6, slowed: 6,
  sped: 6, nightcore: 6, instrumental: 5, acoustic: 3, acoustique: 3, extended: 3, longue: 3, "1 hour": 6,
  "1 heure": 6, tutorial: 6, piano: 3, concert: 4, mix: 2, lyrics: 2, paroles: 2, parodie: 6, clean: 2,
};

export function norm(t: string) {
  return (t || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).join(" ");
}

const hasWord = (text: string, w: string) => new RegExp(`(^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(text);

function seconds(len: string) {
  if (!len) return 0;
  return len.split(":").reduce((t, p) => t * 60 + (parseInt(p) || 0), 0);
}

const SONG_LABELS = new Set(["titre", "song"]);
const VIDEO_LABELS = new Set(["vidéo", "video"]);
const OTHER_LABELS = new Set(["artiste", "artist", "album", "single", "ep", "playlist", "profil", "profile", "épisode", "episode", "podcast"]);

function musicEntry(id: string, title: string, subtitle: string, songsOnly: boolean): Candidate | null {
  let parts = subtitle.split("•").map((s) => s.trim());
  const label = (parts[0] || "").toLowerCase();
  if (OTHER_LABELS.has(label)) return null;
  const isSong = songsOnly || SONG_LABELS.has(label);
  if (SONG_LABELS.has(label) || VIDEO_LABELS.has(label)) parts = parts.slice(1);
  const last = parts[parts.length - 1] || "";
  const length = /^\d+:\d{2}(:\d{2})?$/.test(last) ? last : "";
  return { id, title, channel: parts[0] || "", length, music: isSong, verified: isSong };
}

// deno-lint-ignore no-explicit-any
const runs = (o: any) => (o?.runs || []).map((r: any) => r.text || "").join("");

// deno-lint-ignore no-explicit-any
function walkMusic(node: any, out: Candidate[], songsOnly: boolean) {
  if (Array.isArray(node)) {
    for (const c of node) walkMusic(c, out, songsOnly);
    return;
  }
  if (!node || typeof node !== "object") return;
  const card = node.musicCardShelfRenderer;
  if (card) {
    const r0 = card.title?.runs?.[0] || {};
    const id = (card.onTap || r0.navigationEndpoint || {}).watchEndpoint?.videoId;
    const e = id && musicEntry(id, runs(card.title), runs(card.subtitle), songsOnly);
    if (e) out.push(e);
  }
  const item = node.musicResponsiveListItemRenderer;
  if (item) {
    const id = item.playlistItemData?.videoId;
    // deno-lint-ignore no-explicit-any
    const cols = (item.flexColumns || []).map((c: any) => runs(c.musicResponsiveListItemFlexColumnRenderer?.text));
    if (id && cols.length >= 2) {
      const e = musicEntry(id, cols[0], cols[1], songsOnly);
      if (e) out.push(e);
    }
  }
  for (const k in node) walkMusic(node[k], out, songsOnly);
}

async function ytmusicRequest(query: string, songsOnly: boolean): Promise<Candidate[]> {
  // deno-lint-ignore no-explicit-any
  const body: any = {
    context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20241211.01.00", hl: "fr", gl: "FR" } },
    query,
  };
  if (songsOnly) body.params = "EgWKAQIIAWoQEAMQBBAJEAoQBRAREBAQFQ==";
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", {
      method: "POST",
      headers: { ...UA, "Content-Type": "application/json", Origin: "https://music.youtube.com", Referer: "https://music.youtube.com/" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (!r.ok) return [];
    const out: Candidate[] = [];
    walkMusic(await r.json(), out, songsOnly);
    return out.slice(0, 10);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// deno-lint-ignore no-explicit-any
function walkVideos(node: any, out: Candidate[]) {
  if (Array.isArray(node)) {
    for (const c of node) walkVideos(c, out);
    return;
  }
  if (!node || typeof node !== "object") return;
  const v = node.videoRenderer;
  if (v?.videoId) {
    out.push({
      id: v.videoId, title: runs(v.title),
      channel: (v.longBylineText || v.ownerText || {}).runs?.[0]?.text || "",
      length: v.lengthText?.simpleText || "", music: false, verified: !!v.ownerBadges,
    });
    return;
  }
  for (const k in node) walkVideos(node[k], out);
}

async function youtubeSearch(query: string): Promise<Candidate[]> {
  try {
    const page = await (await get(
      `https://www.youtube.com/results?hl=fr&gl=FR&search_query=${encodeURIComponent(query)}`,
      { ...UA, Cookie: "CONSENT=YES+1; SOCS=CAI" },
    )).text();
    const m = page.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    const out: Candidate[] = [];
    if (m) walkVideos(JSON.parse(m[1]), out);
    const seen = new Set<string>();
    return out.filter((v) => !seen.has(v.id) && seen.add(v.id)).slice(0, 10);
  } catch {
    return [];
  }
}

const mainArtist = (a: string) => norm((a || "").split(/,|&| feat| ft\.| x /i)[0]);

function score(v: Candidate, artist: string, title: string, duration: number, rank: number) {
  const vt = norm(v.title), vc = norm(v.channel);
  const wantTitle = norm((title || "").replace(QUERY_NOISE_RE, ""));
  let s = 3 - 0.4 * rank;
  const words = wantTitle.split(" ").filter((w) => w.length > 1);
  const ws = words.length ? words : wantTitle.split(" ").filter(Boolean);
  if (ws.length) s += (4 * ws.filter((w) => vt.includes(w)).length) / ws.length;
  const ma = mainArtist(artist);
  if (ma && vc.replace(/ /g, "").includes(ma.replace(/ /g, ""))) s += 5;
  else if (ma && vt.includes(ma)) s += 1.5;
  if (vc.endsWith("topic") || vc.includes("vevo")) s += 2;
  if (v.music) s += 4;
  else if (v.verified) s += 1.5;
  for (const [w, malus] of Object.entries(BAD_WORDS)) if (hasWord(vt, w) && !wantTitle.includes(w)) s -= malus;
  const len = seconds(v.length);
  if (duration && !len && v.music) s += 2;
  if (duration && len) {
    const gap = Math.abs(len - duration);
    s += gap <= 4 ? 3 : gap <= 12 ? 2 : gap <= 45 ? 0.5 : gap <= 90 ? -2 : -5;
  }
  return s;
}

function looksLikeAlbumTrack(v: Candidate, artist: string, title: string) {
  const raw = norm(v.title), wantRaw = norm(title);
  if (Object.keys(BAD_WORDS).some((w) => hasWord(raw, w) && !wantRaw.includes(w))) return false;
  const vt = norm(v.title.replace(QUERY_NOISE_RE, ""));
  const want = norm((title || "").replace(QUERY_NOISE_RE, ""));
  const ma = mainArtist(artist).replace(/ /g, "");
  const ch = norm(v.channel).replace(" topic", "").replace(/ /g, "");
  return !!want && vt === want && !!ma && ch.includes(ma);
}

export async function candidates(artist: string, title: string, duration = 0): Promise<Candidate[]> {
  const clean = (title || "").replace(QUERY_NOISE_RE, "").trim();
  const query = `${artist || ""} ${clean}`.trim();
  if (!query) return [];
  const [songs, mixed] = await Promise.all([ytmusicRequest(query, true), ytmusicRequest(query, false)]);
  const pools = [songs, mixed];
  if (!songs.some((v) => v.music)) pools.push(await youtubeSearch(query));
  const scored: [number, Candidate][] = [];
  for (const pool of pools) {
    pool.forEach((v, i) => {
      if (!v.music && looksLikeAlbumTrack(v, artist, title)) v = { ...v, music: true };
      scored.push([score(v, artist, title, duration, i), v]);
    });
  }
  scored.sort((a, b) => b[0] - a[0]);
  const seen = new Set<string>();
  return scored.map(([, v]) => v).filter((v) => !seen.has(v.id) && seen.add(v.id)).slice(0, 6);
}
