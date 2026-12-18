// Bracket des sons : tournoi à élimination directe entre les sons de la partie,
// lancé depuis l'écran de fin. Les joueurs votent sur leur téléphone, l'hôte qualifie.
import type { Data, StoredTrack } from "./game.ts";

export type Match = [string | null, string | null]; // null = exempt
export type Bracket = {
  rounds: Match[][];
  winners: Record<string, string>; // "tour-match" -> uid qualifié
  votes: Record<string, Record<string, 0 | 1>>; // "tour-match" -> { prénom: côté }
  decisions: string[]; // ordre des qualifications, pour pouvoir annuler
  active: boolean;
  playing: 0 | 1 | null;
  rev: number;
};

const key = (r: number, m: number) => `${r}-${m}`;

function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Construit le tour suivant dès qu'un tour est complet ; les exempts passent seuls.
function advance(b: Bracket) {
  for (;;) {
    const r = b.rounds.length - 1;
    const round = b.rounds[r];
    round.forEach(([x, y], m) => {
      const k = key(r, m);
      if (!b.winners[k] && (x === null || y === null) && (x || y)) b.winners[k] = (x || y)!;
    });
    if (round.length === 1 || round.some((_, m) => !b.winners[key(r, m)])) return;
    const next: Match[] = [];
    for (let m = 0; m < round.length; m += 2) next.push([b.winners[key(r, m)], b.winners[key(r, m + 1)]]);
    b.rounds.push(next);
  }
}

export function startBracket(d: Data): string | null {
  const known = new Set(d.tracks.map((t) => t.uid));
  const uids = shuffle((d.play?.order || d.tracks.map((t) => t.uid)).filter((u) => known.has(u)));
  if (uids.length < 2) return "Il faut au moins deux sons pour un bracket.";
  let size = 2;
  while (size < uids.length) size *= 2;
  const byes = size - uids.length;
  // Les exempts sont répartis sur un match sur deux, pour étaler les vrais duels.
  const half = size / 2;
  const order = [...Array(half).keys()].sort((x, y) => (x % 2) - (y % 2) || x - y);
  const byeMatches = new Set(order.slice(0, byes));
  const first: Match[] = [];
  let u = 0;
  for (let m = 0; m < half; m++) first.push(byeMatches.has(m) ? [uids[u++], null] : [uids[u++], uids[u++]]);
  d.bracket = { rounds: [first], winners: {}, votes: {}, decisions: [], active: true, playing: null, rev: Date.now() };
  advance(d.bracket);
  return null;
}

function current(b: Bracket) {
  const r = b.rounds.length - 1;
  const m = b.rounds[r].findIndex((_, i) => !b.winners[key(r, i)]);
  return m < 0 ? null : { r, m, k: key(r, m), match: b.rounds[r][m] };
}

export function champion(b: Bracket | null | undefined) {
  if (!b) return null;
  const r = b.rounds.length - 1;
  return b.rounds[r].length === 1 ? b.winners[key(r, 0)] || null : null;
}

export function pick(d: Data, side: number): string | null {
  const b = d.bracket;
  const c = b && current(b);
  if (!b || !c) return "Le bracket est terminé.";
  const uid = c.match[side === 1 ? 1 : 0];
  if (!uid) return "Choix impossible.";
  b.winners[c.k] = uid;
  b.decisions.push(c.k);
  b.playing = null;
  b.rev = Date.now();
  advance(b);
  return null;
}

export function undo(d: Data): string | null {
  const b = d.bracket;
  if (!b || !b.decisions.length) return "Rien à annuler.";
  const k = b.decisions.pop()!;
  const r = parseInt(k);
  b.rounds = b.rounds.slice(0, r + 1);
  for (const w of Object.keys(b.winners)) if (parseInt(w) > r) delete b.winners[w];
  for (const v of Object.keys(b.votes)) if (parseInt(v) > r) delete b.votes[v];
  b.decisions = b.decisions.filter((x) => parseInt(x) <= r);
  delete b.winners[k];
  b.playing = null;
  b.rev = Date.now();
  return null;
}

export function vote(d: Data, me: string, side: number): string | null {
  const b = d.bracket;
  const c = b && current(b);
  if (!b || !b.active || !c) return "Pas de match en cours.";
  (b.votes[c.k] ||= {})[me] = side === 1 ? 1 : 0;
  return null;
}

export function roundName(matches: number, roundIndex: number) {
  return matches === 1 ? "Finale" : matches === 2 ? "Demi-finales" : matches === 4 ? "Quarts de finale"
    : matches === 8 ? "Huitièmes de finale" : roundIndex === 0 ? "Premier tour" : `Tour ${roundIndex + 1}`;
}

export function bracketView(d: Data, me: string) {
  const b = d.bracket;
  if (!b) return null;
  const byUid = new Map(d.tracks.map((t) => [t.uid, t]));
  const t = (u: string | null) => {
    const x = u ? byUid.get(u) : undefined;
    return x ? card(x) : null;
  };
  const c = current(b);
  const champ = champion(b);
  let match = null;
  if (c) {
    const v = b.votes[c.k] || {};
    const names = (s: 0 | 1) => Object.keys(v).filter((n) => v[n] === s);
    const real = b.rounds[c.r].filter(([x, y]) => x && y);
    match = {
      key: c.k,
      round: c.r === 0 && b.rounds[0].some(([, y]) => !y) ? "Barrages" : roundName(b.rounds[c.r].length, c.r),
      number: real.indexOf(c.match) + 1,
      count: real.length,
      a: t(c.match[0]), b: t(c.match[1]),
      votes: [names(0), names(1)],
      myVote: me && me in v ? v[me] : null,
    };
  }
  return {
    active: b.active,
    playing: b.playing,
    rev: b.rev,
    canUndo: b.decisions.length > 0,
    match,
    champion: champ ? t(champ) : null,
    rounds: b.rounds.map((round, r) => ({
      name: r === 0 && round.some(([, y]) => !y) ? "Barrages" : roundName(round.length, r),
      matches: round.map(([x, y], m) => ({ a: t(x), b: t(y), w: b.winners[key(r, m)] === x ? 0 : b.winners[key(r, m)] === y && y ? 1 : null })),
    })),
  };
}

const card = (x: StoredTrack) => ({
  uid: x.uid, title: x.title, artist: x.artist, cover: x.cover, youtube_id: x.youtube_id, user: x.user,
});
