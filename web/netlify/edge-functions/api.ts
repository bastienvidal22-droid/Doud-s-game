import type { Config, Context } from "@netlify/edge-functions";
import { getStore } from "@netlify/blobs";
import { candidates, isLink, resolve, ResolveError, search, YT_RE, youtubeOembed } from "../lib/sources.ts";
import {
  addPlayer, addTrack, playersOf, archiveEdition, checkPassword, type Data, findPlayer, hostToken, isHost, makeHash,
  normalize, normName, resumeGame, startGame, viewFor,
} from "../lib/game.ts";
import { pick, startBracket, undo, vote } from "../lib/bracket.ts";

const KEY = "partie";
const store = () => getStore({ name: "doud", region: "eu-central-1", consistency: "strong" });

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

async function load(): Promise<{ data: Data; etag: string | null }> {
  const entry = await store().getWithMetadata(KEY, { type: "json" });
  if (!entry) return { data: normalize({}), etag: null };
  return { data: normalize(entry.data), etag: entry.etag };
}

// Relit, applique, sauvegarde ; recommence si quelqu'un a écrit entre-temps.
async function mutate<T>(change: (d: Data) => T | Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, etag } = await load();
    const result = await change(data);
    if (typeof result === "string") return result; // message d'erreur : rien à sauver
    const res = await store().setJSON(KEY, data, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (res.modified) return result;
    await new Promise((r) => setTimeout(r, 60 + Math.random() * 120));
  }
  return "Trop de modifications en même temps, réessaie." as T;
}

async function digest(s: string) {
  const b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return '"' + [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 20) + '"';
}

const LOCKED_MSG = "Ton prénom n'est pas dans la liste des participants : demande à l'hôte de t'ajouter.";
const locked = (d: Data, name: string) =>
  d.game.locked_players && !playersOf(d).some((p) => p.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"));

const HOST_ACTIONS = new Set([
  "settings", "start", "resume", "back", "step", "next", "prev", "pause", "found", "archive", "wipe", "password",
  "remove_player", "add_players", "bracket_start", "bracket_exit", "bracket_pick", "bracket_play", "bracket_undo", "set_video",
]);

// deno-lint-ignore no-explicit-any
async function action(body: any, token: string | null) {
  const type = String(body.type || "");
  const me = normName(body.me);

  if (type === "host_create" || type === "host_login") {
    const password = String(body.password || "");
    if (password.length < 4) return json({ error: "Mot de passe trop court (4 caractères minimum)." }, 400);
    if (type === "host_create") {
      const hash = await makeHash(password);
      const r = await mutate((d) => {
        if (d.host_hash) return "Un mot de passe hôte existe déjà.";
        d.host_hash = hash;
        return true;
      });
      if (typeof r === "string") return json({ error: r }, 400);
      return json({ token: await hostToken(hash) });
    }
    const { data } = await load();
    if (!(await checkPassword(data.host_hash, password))) return json({ error: "Mot de passe incorrect." }, 401);
    return json({ token: await hostToken(data.host_hash) });
  }

  if (HOST_ACTIONS.has(type)) {
    const { data } = await load();
    if (!(await isHost(data, token))) return json({ error: "Réservé à l'hôte." }, 401);
  }


  const result = await mutate(async (d) => {
    const p = d.play;
    switch (type) {
      case "join":
        if (!me) return "Indique ton prénom.";
        if (locked(d, me)) return LOCKED_MSG;
        addPlayer(d, me);
        return true;
      case "add":
        if (!me) return "Indique ton prénom.";
        if (locked(d, me)) return LOCKED_MSG;
        return addTrack(d, findPlayer(d, me), body.track || {}) ?? true;
      case "remove": {
        const t = d.tracks.find((x) => x.uid === body.uid);
        if (!t) return true;
        const host = await isHost(d, token);
        if (!host && t.user.toLowerCase() !== me.toLowerCase()) return "Ce son n'est pas à toi.";
        if (!host && d.game.status !== "collecte") return "La partie a commencé.";
        d.tracks = d.tracks.filter((x) => x.uid !== body.uid);
        if (p) p.order = p.order.filter((u) => u !== body.uid);
        return true;
      }
      case "version": {
        const t = d.tracks.find((x) => x.uid === body.uid);
        if (!t) return "Son introuvable.";
        if (!(await isHost(d, token)) && t.user.toLowerCase() !== me.toLowerCase()) return "Ce son n'est pas à toi.";
        if (!/^[A-Za-z0-9_-]{11}$/.test(body.youtube_id || "")) return "Version invalide.";
        t.youtube_id = body.youtube_id;
        t.yt_music = !!body.yt_music;
        return true;
      }
      case "settings": {
        const g = body.game || {};
        if (typeof g.title === "string") d.game.title = g.title.slice(0, 80);
        if (g.mode === "top" || g.mode === "theme") d.game.mode = g.mode;
        if (typeof g.theme === "string") d.game.theme = g.theme.slice(0, 140);
        if (g.max_per_player !== undefined) d.game.max_per_player = Math.max(0, Math.min(20, parseInt(g.max_per_player) || 0));
        if (g.start_at !== undefined) d.game.start_at = Math.max(0, Math.min(120, parseInt(g.start_at) || 0));
        if (typeof g.bonus === "boolean") d.game.bonus = g.bonus;
        if (typeof g.locked_players === "boolean") d.game.locked_players = g.locked_players;
        return true;
      }
      case "start":
        if (!d.tracks.length) return "Il n'y a encore aucun son.";
        startGame(d);
        return true;
      case "resume":
        resumeGame(d);
        return true;
      case "back": // retour aux ajouts, la partie reste en mémoire
        d.game.status = "collecte";
        return true;
      case "step":
        if (!p) return "Pas de partie en cours.";
        p.step = Math.max(0, Math.min(2, parseInt(body.step) || 0));
        return true;
      case "found":
        if (!p) return "Pas de partie en cours.";
        if (p.order[p.index]) p.found[p.order[p.index]] = (body.names || []).map(normName).filter(Boolean);
        return true;
      case "next":
        if (!p) return "Pas de partie en cours.";
        if (Array.isArray(body.names) && p.order[p.index]) p.found[p.order[p.index]] = body.names.map(normName).filter(Boolean);
        p.index = Math.min(p.order.length, p.index + 1);
        p.step = 0;
        p.paused = false;
        p.rev = Date.now();
        return true;
      case "prev":
        if (!p) return "Pas de partie en cours.";
        p.index = Math.max(0, p.index - 1);
        p.step = 0;
        p.paused = false;
        p.rev = Date.now();
        return true;
      case "pause":
        if (!p) return "Pas de partie en cours.";
        p.paused = !!body.paused;
        return true;
      case "archive":
        archiveEdition(d);
        return true;
      case "wipe":
        d.bracket = null;
        d.tracks = [];
        d.play = null;
        d.players = [];
        d.game.status = "collecte";
        return true;
      case "add_players": {
        const names = (Array.isArray(body.names) ? body.names : String(body.names || "").split(/[,;\n]/)).map(normName).filter(Boolean);
        if (!names.length) return "Indique au moins un prénom.";
        for (const n of names.slice(0, 60)) addPlayer(d, n);
        return true;
      }
      case "bracket_start":
        if (!p || p.index < p.order.length) return "Termine d'abord la partie.";
        if (d.bracket && !body.reset) {
          d.bracket.active = true;
          return true;
        }
        return startBracket(d) ?? true;
      case "bracket_exit":
        if (d.bracket) {
          d.bracket.active = false;
          d.bracket.playing = null;
        }
        return true;
      case "bracket_pick":
        return pick(d, Number(body.side)) ?? true;
      case "bracket_undo":
        return undo(d) ?? true;
      case "bracket_play":
        if (!d.bracket) return "Pas de bracket.";
        d.bracket.playing = body.side === 0 || body.side === 1 ? body.side : null;
        d.bracket.rev = Date.now();
        return true;
      case "bracket_vote": {
        if (!me) return "Indique ton prénom.";
        const name = findPlayer(d, me);
        if (!playersOf(d).includes(name)) return "Tu n'es pas dans la liste des joueurs.";
        return vote(d, name, Number(body.side)) ?? true;
      }
      case "set_video": {
        const t = d.tracks.find((x) => x.uid === body.uid);
        const id = String(body.youtube_id || "");
        if (!t || !/^[\w-]{11}$/.test(id)) return "Vidéo invalide.";
        t.youtube_id = id;
        return true;
      }
      case "remove_player":
        d.players = d.players.filter((n) => n !== body.name);
        return true;
      case "password":
        if (String(body.password || "").length < 4) return "Mot de passe trop court.";
        d.host_hash = await makeHash(String(body.password));
        return true;
      default:
        return "Action inconnue.";
    }
  });
  if (typeof result === "string") return json({ error: result }, 400);
  const { data } = await load();
  const token2 = type === "password" ? await hostToken(data.host_hash) : token;
  return json({ ok: true, token: type === "password" ? token2 : undefined, state: viewFor(data, me, await isHost(data, token2)) });
}

export default async (req: Request, _context: Context) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/?/, "");
  const token = req.headers.get("x-host-token");
  try {
    if (req.method === "GET" && route === "state") {
      const { data } = await load();
      const view = viewFor(data, url.searchParams.get("me") || "", await isHost(data, token));
      const body = JSON.stringify(view);
      const etag = await digest(body);
      if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
      return new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", etag } });
    }
    if (req.method === "GET" && route === "archives") {
      const { data } = await load();
      return json({ history: data.history });
    }
    if (req.method !== "POST") return json({ error: "Not found" }, 404);
    const body = await req.json().catch(() => ({}));
    if (route === "find") {
      const q = String(body.q || "").trim();
      if (!q) return json({ tracks: [] });
      if (isLink(q)) return json({ tracks: [await resolve(q)] });
      return json({ tracks: await search(q, 6) });
    }
    if (route === "match") {
      if (body.url) {
        const m = String(body.url).match(YT_RE);
        if (!m) return json({ error: "Ce n'est pas un lien YouTube." }, 400);
        const meta = await youtubeOembed(m[1]);
        return json({ candidates: [{ id: m[1], title: meta.title || "", channel: meta.author_name || "", length: "", music: /- Topic$/.test(meta.author_name || "") || String(body.url).includes("music.youtube") }] });
      }
      return json({ candidates: await candidates(String(body.artist || ""), String(body.title || ""), Number(body.duration) || 0) });
    }
    if (route === "action") return await action(body, token);
    return json({ error: "Not found" }, 404);
  } catch (e) {
    if (e instanceof ResolveError) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: "Erreur du serveur, réessaie dans un instant." }, 500);
  }
};

export const config: Config = { path: "/api/*" };
