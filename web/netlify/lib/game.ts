// Données de la partie et règles du jeu.
import type { Track } from "./sources.ts";
import { type Bracket, bracketView, champion } from "./bracket.ts";

export type StoredTrack = Track & { uid: string; user: string; added_at: string; yt_music?: boolean };

export type Game = {
  title: string;
  mode: "top" | "theme";
  theme: string;
  max_per_player: number;
  status: "collecte" | "jeu";
  start_at: number;
  bonus: boolean;
  locked_players: boolean; // seuls les participants choisis par l'hôte peuvent jouer
};

export type Play = {
  order: string[];
  index: number;
  step: number; // 0 = écoute, 1 = titre révélé, 2 = joueur révélé
  found: Record<string, string[]>;
  paused: boolean;
  rev: number; // change à chaque action de l'hôte, pour resynchroniser le lecteur
};

export type Edition = {
  title: string; mode: string; theme: string; date: string;
  scores: [string, number][];
  tracks: { title: string; artist: string; user: string; youtube_id: string; cover: string; found_by: string[] }[];
  champion?: { title: string; artist: string; user: string; cover: string };
};

export type Data = {
  version: 3;
  game: Game;
  tracks: StoredTrack[];
  players: string[];
  play: Play | null;
  history: Edition[];
  host_hash: string;
  bracket?: Bracket | null;
};

export function defaultGame(): Game {
  return {
    title: `Doud's Game ${new Date().getFullYear()}`,
    mode: "top", theme: "", max_per_player: 0, status: "collecte", start_at: 0, bonus: true, locked_players: false,
  };
}

export function normName(name: unknown) {
  const n = String(name ?? "").split(/\s+/).filter(Boolean).join(" ").slice(0, 30);
  return n.slice(0, 1).toUpperCase() + n.slice(1);
}

const fold = (s: string) => s.toLocaleLowerCase("fr");

// deno-lint-ignore no-explicit-any
export function normalize(raw: any): Data {
  raw = raw && typeof raw === "object" ? raw : {};
  let tracks = raw.tracks;
  if (!Array.isArray(tracks)) {
    // Toute première version : [{ user, id, link }]
    tracks = [];
    (raw.playlist_data || []).forEach((it: { id?: string; user?: string; link?: string; setup?: string }, i: number) => {
      if (it && it.id && it.setup !== "temp") {
        tracks.push({
          title: "", artist: "", cover: `https://i.ytimg.com/vi/${it.id}/hqdefault.jpg`, source: "youtube",
          source_url: it.link || "", youtube_id: it.id, duration: 0,
          uid: `v1-${i}-${it.id}`, user: normName(it.user || "?"), added_at: "",
        });
      }
    });
  }
  // deno-lint-ignore no-explicit-any
  tracks = tracks.map((t: any) => {
    const { yt_options: _drop, ...rest } = t;
    return rest;
  });
  const play = raw.play
    ? { order: [], index: 0, step: 0, found: {}, paused: false, rev: 0, ...raw.play }
    : null;
  return {
    version: 3,
    game: { ...defaultGame(), ...(raw.game || {}) },
    tracks,
    players: raw.players || [],
    play,
    history: raw.history || [],
    bracket: raw.bracket || null,
    host_hash: typeof raw.host_hash === "string" && raw.host_hash.startsWith("v2$") ? raw.host_hash : "",
  };
}

export function playersOf(d: Data) {
  const seen = new Map<string, string>();
  for (const n of [...d.players, ...d.tracks.map((t) => t.user)]) if (!seen.has(fold(n))) seen.set(fold(n), n);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "fr"));
}

export function findPlayer(d: Data, name: string) {
  return playersOf(d).find((p) => fold(p) === fold(name)) || name;
}

export function addPlayer(d: Data, name: string) {
  if (!playersOf(d).some((p) => fold(p) === fold(name))) d.players.push(name);
}

export function addTrack(d: Data, me: string, track: Track & { yt_music?: boolean }): string | null {
  if (d.game.status !== "collecte") return "La partie a déjà commencé, les ajouts sont fermés.";
  const mine = d.tracks.filter((t) => t.user === me);
  const limit = Number(d.game.max_per_player) || 0;
  if (limit && mine.length >= limit) return `Tu as déjà tes ${limit} son${limit > 1 ? "s" : ""} : retires-en un pour en ajouter un autre.`;
  const key = (t: Track) => `${fold(t.title || "").trim()}|${fold(t.artist || "").trim()}`;
  for (const t of d.tracks) {
    const sameVideo = track.youtube_id && t.youtube_id === track.youtube_id;
    const sameSong = (track.title || "").trim() && key(t) === key(track);
    if (sameVideo || sameSong) return t.user === me ? "Tu as déjà ajouté ce son." : "Quelqu'un a déjà mis ce son ! Choisis-en un autre.";
  }
  const clean: Record<string, unknown> = {};
  for (const k of ["title", "artist", "cover", "source", "source_url", "youtube_id", "deezer_id", "spotify_id", "preview_url", "duration", "album", "yt_music"]) {
    // deno-lint-ignore no-explicit-any
    const v = (track as any)[k];
    if (v !== undefined && v !== "") clean[k] = typeof v === "string" ? v.slice(0, 500) : v;
  }
  addPlayer(d, me);
  d.tracks.push({ ...(clean as unknown as Track), uid: crypto.randomUUID().slice(0, 10), user: me, added_at: new Date().toISOString() });
  return null;
}

function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Mélange en évitant deux sons du même joueur à la suite quand c'est possible.
export function smartShuffle(tracks: StoredTrack[], before?: string) {
  let best: StoredTrack[] = [], bestScore = Infinity;
  for (let i = 0; i < 300; i++) {
    const o = shuffle(tracks.slice());
    let s = 0;
    for (let k = 1; k < o.length; k++) if (o[k].user === o[k - 1].user) s++;
    if (before && o[0] && o[0].user === before) s++;
    if (s < bestScore) [best, bestScore] = [o, s];
    if (s === 0) break;
  }
  return best.map((t) => t.uid);
}

export function startGame(d: Data) {
  d.game.status = "jeu";
  d.play = { order: smartShuffle(d.tracks), index: 0, step: 0, found: {}, paused: false, rev: Date.now() };
  d.bracket = null;
}

export function resumeGame(d: Data) {
  if (!d.play) return startGame(d);
  const known = new Set(d.play.order);
  const last = d.tracks.find((t) => t.uid === d.play!.order[d.play!.order.length - 1]);
  d.play.order.push(...smartShuffle(d.tracks.filter((t) => !known.has(t.uid)), last?.user));
  d.game.status = "jeu";
  d.play.rev = Date.now();
}

export function computeScores(d: Data): [string, number][] {
  const scores = new Map<string, number>(playersOf(d).map((p) => [p, 0]));
  const byUid = new Map(d.tracks.map((t) => [t.uid, t]));
  for (const [uid, names] of Object.entries(d.play?.found || {})) {
    const t = byUid.get(uid);
    if (!t) continue;
    const winners = names.filter((n) => n !== t.user);
    for (const n of winners) scores.set(n, (scores.get(n) || 0) + 1);
    if (!winners.length && d.game.bonus) scores.set(t.user, (scores.get(t.user) || 0) + 1);
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"));
}

export function archiveEdition(d: Data) {
  const play = d.play || { order: [], found: {} as Record<string, string[]> };
  const byUid = new Map(d.tracks.map((t) => [t.uid, t]));
  const ordered = play.order.map((u) => byUid.get(u)).filter(Boolean) as StoredTrack[];
  d.history.unshift({
    title: d.game.title, mode: d.game.mode, theme: d.game.theme,
    date: new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }),
    scores: computeScores(d),
    tracks: ordered.map((t) => ({
      title: t.title || "", artist: t.artist || "", user: t.user, youtube_id: t.youtube_id || "", cover: t.cover || "",
      found_by: (play.found[t.uid] || []).filter((n) => n !== t.user),
    })),
    ...(() => {
      const c = byUid.get(champion(d.bracket) || "");
      return c ? { champion: { title: c.title || "", artist: c.artist || "", user: c.user, cover: c.cover || "" } } : {};
    })(),
  });
  d.bracket = null;
  d.tracks = [];
  d.play = null;
  d.game.status = "collecte";
  d.game.title = `Doud's Game ${new Date().getFullYear() + 1}`;
}

// ---------------------------------------------------------------------------
// Ce que voit chacun
// ---------------------------------------------------------------------------
const pub = (t: StoredTrack) => ({
  uid: t.uid, title: t.title, artist: t.artist, cover: t.cover, youtube_id: t.youtube_id,
  album: t.album || "", duration: t.duration || 0, yt_music: !!t.yt_music,
  source: t.source, preview_url: t.preview_url || "",
});

export function viewFor(d: Data, me: string, host: boolean) {
  const players = playersOf(d);
  const counts: Record<string, number> = {};
  for (const t of d.tracks) counts[t.user] = (counts[t.user] || 0) + 1;
  const meName = me ? findPlayer(d, me) : "";
  // deno-lint-ignore no-explicit-any
  const view: any = {
    game: d.game,
    players,
    counts,
    total: d.tracks.length,
    hasHost: !!d.host_hash,
    me: meName,
    mine: meName ? d.tracks.filter((t) => fold(t.user) === fold(meName)).map(pub) : [],
    history: d.history.length,
  };
  if (d.play) {
    const p = d.play;
    const byUid = new Map(d.tracks.map((t) => [t.uid, t]));
    const uid = p.order[p.index];
    const cur = uid ? byUid.get(uid) : undefined;
    view.play = {
      index: p.index, total: p.order.length, step: p.step, paused: p.paused, rev: p.rev,
      ended: p.index >= p.order.length,
      current: cur && p.step >= 1 ? pub(cur) : null,
      owner: cur && p.step >= 2 ? cur.user : null,
      found: cur ? p.found[cur.uid] || [] : [],
    };
    view.scores = computeScores(d);
    if (view.play.ended) {
      // Le son que personne n'a trouvé, pour l'écran de fin
      const missed = p.order.map((u) => byUid.get(u)).filter((t) => t && !(p.found[t.uid] || []).some((n) => n !== t.user)) as StoredTrack[];
      view.missed = missed.slice(0, 3).map((t) => ({ ...pub(t), user: t.user }));
    }
  }
  if (d.bracket && d.play && d.play.index >= d.play.order.length) view.bracket = bracketView(d, meName);
  if (host) {
    view.host = true;
    view.tracks = d.tracks.map((t) => ({ ...pub(t), user: t.user }));
    if (d.play) {
      const cur = d.tracks.find((t) => t.uid === d.play!.order[d.play!.index]);
      view.play.current = cur ? pub(cur) : null;
      view.play.owner = cur ? cur.user : null;
      view.play.order = d.play.order;
    }
  }
  return view;
}

// ---------------------------------------------------------------------------
// Mot de passe hôte (PBKDF2 léger : les fonctions edge ont peu de temps de calcul)
// ---------------------------------------------------------------------------
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function pbkdf2(password: string, salt: string, iterations: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations }, key, 256);
  return hex(bits);
}

export async function makeHash(password: string) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(8)).buffer);
  return `v2$10000$${salt}$${await pbkdf2(password, salt, 10000)}`;
}

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function checkPassword(hash: string, password: string) {
  const [v, it, salt, digest] = (hash || "").split("$");
  if (v !== "v2" || !digest) return false;
  return same(await pbkdf2(password, salt, parseInt(it)), digest);
}

export async function hostToken(hash: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(hash), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("doud-host")));
}

export async function isHost(d: Data, token: string | null) {
  if (!token || !d.host_hash) return false;
  return same(await hostToken(d.host_hash), token);
}
