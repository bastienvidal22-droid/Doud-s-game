// Doud's Game — interface (téléphone des joueurs, écran télé de l'hôte, archives)

const $app = document.getElementById("app");
const path = location.pathname.replace(/\/+$/, "");
const ROUTE = path.startsWith("/hote") ? "host" : path.startsWith("/archives") ? "archives" : "player";
const fold = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

const params = new URLSearchParams(location.search);
if (params.get("joueur")) localStorage.setItem("doud-me", params.get("joueur"));

const ui = {
  me: localStorage.getItem("doud-me") || "",
  token: localStorage.getItem("doud-host") || "",
  newName: "", addNames: "", q: "", results: null, searching: false, pick: null, cands: [], candIdx: 0, matching: false,
  showVersions: false, previewYt: false, ytLink: "", adding: false,
  tab: "lancer", form: null, password: "", password2: "", board: false, guess: null, guessFor: null,
  history: null, busy: false, ytBlocked: false, bracketBoard: false,
};
let state = null;
const bk = () => (state?.play?.ended && state.bracket?.active ? state.bracket : null);
let etag = null;
let lastKey = null, nextKey = null;
// Classe « anim » seulement quand on arrive sur un nouvel écran : pas de clignotement à chaque mise à jour.
const A = (key) => { nextKey = key; return key !== lastKey ? " anim" : ""; };

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const COLORS = ["#ff8a6b", "#b9a3ff", "#7de8b8", "#ffd27a", "#8fd3ff", "#ffa3c7", "#c6e86b", "#ffb36b"];
function color(name) {
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}
const avatar = (name, size) => `<span class="avatar" style="background:${color(name)}${size ? `;width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px` : ""}">${esc(String(name).slice(0, 1).toUpperCase())}</span>`;
const fmt = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");
const same = (a, b) => String(a).toLocaleLowerCase("fr") === String(b).toLocaleLowerCase("fr");
const ico = {
  search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>',
  pause: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  check: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  note: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  user: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  prev: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
  next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
  trophy: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
  full: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  exit: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l-5-5 5-5M5 12h12"/></svg>',
  headphones: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z"/></svg>',
  copy: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
};

let toastTimer;
function toast(msg, err = false) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast" + (err ? " err" : "");
  t.setAttribute("role", "status");
  t.textContent = msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 4200);
}

async function api(route, body) {
  const headers = { "content-type": "application/json" };
  if (ui.token) headers["x-host-token"] = ui.token;
  const r = await fetch("/api/" + route, body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Erreur réseau, réessaie.");
  return data;
}

async function act(type, extra = {}) {
  try {
    const r = await api("action", { type, me: ui.me, ...extra });
    if (r.token) setToken(r.token);
    if (r.state) setState(r.state);
    return r;
  } catch (e) {
    toast(e.message, true);
    return null;
  }
}

function setToken(t) {
  ui.token = t;
  if (t) localStorage.setItem("doud-host", t);
  else localStorage.removeItem("doud-host");
}

function setState(s, fromPoll = false) {
  const prev = state;
  state = s;
  // Le téléphone garde le prénom en mémoire : on l'oublie si l'hôte l'a retiré de la liste.
  if (ROUTE === "player" && fromPoll && ui.me && !ui.joining && !(s.players || []).some((n) => fold(n) === fold(ui.me))) setMe("");
  if (ROUTE === "host") syncPlayer(prev);
  // Ne pas recharger un lecteur d'aperçu ouvert à cause d'un ajout d'un autre joueur
  if (fromPoll && document.querySelector(".yt-frame")) return;
  render();
}

async function poll() {
  if (document.hidden || ROUTE === "archives") return;
  try {
    const headers = {};
    if (ui.token) headers["x-host-token"] = ui.token;
    if (etag) headers["if-none-match"] = etag;
    const r = await fetch(`/api/state?me=${encodeURIComponent(ui.me)}`, { headers });
    if (r.status === 304) return;
    if (!r.ok) return;
    etag = r.headers.get("etag");
    setState(await r.json(), true);
  } catch { /* hors ligne : on réessaiera */ }
}

// ---------------------------------------------------------------------------
// Rendu (on garde le focus et la sélection du champ en cours de saisie)
// ---------------------------------------------------------------------------
function render() {
  const a = document.activeElement;
  const id = a && a.id;
  const s = a && a.selectionStart, e = a && a.selectionEnd;
  $app.innerHTML = ROUTE === "host" ? hostView() : ROUTE === "archives" ? archivesView() : playerView();
  lastKey = nextKey;
  if (id) {
    const el = document.getElementById(id);
    if (el) {
      el.focus({ preventScroll: true });
      try { el.setSelectionRange(s, e); } catch { /* pas un champ texte */ }
    }
  }
}

const header = (right = "") => `<div class="topbar"><a class="logo" href="/"><span class="mini-vinyl" aria-hidden="true"></span>DOUD'S GAME</a>${right}</div>`;

// ---------------------------------------------------------------------------
// Téléphone
// ---------------------------------------------------------------------------
function playerView() {
  if (!state) return `<div class="phone">${header()}<p class="muted">Chargement…</p></div>`;
  if (!ui.me) return homeView();
  if (state.game.status === "jeu" && state.play) return liveView();
  return addView();
}

function modeLine() {
  const g = state.game;
  const lim = g.max_per_player ? `${g.max_per_player} son${g.max_per_player > 1 ? "s" : ""} max par personne` : "Autant de sons que tu veux";
  const what = g.mode === "theme" ? `Thème : ${esc(g.theme || "à définir")}` : "Tes sons les plus écoutés de l'année";
  return `<div class="card mode-card"><span style="color:var(--accent)">${ico.headphones}</span>
    <div style="display:flex;flex-direction:column;gap:2px"><span style="font-size:14px;font-weight:600">${what}</span><span class="muted" style="font-size:12px">${lim}</span></div></div>`;
}

function homeView() {
  const g = state.game;
  const open = g.status === "collecte";
  return `<div class="phone fade-in${A("home")}"><div class="deco" aria-hidden="true"></div>
    ${header(state.history ? `<a href="/archives" style="font-size:13px">Archives</a>` : "")}
    <section class="hero">
      <span class="label">${esc(g.title)} · ${open ? "ajouts ouverts" : "partie en cours"}</span>
      <h1>Mets tes sons.<br>Garde le secret.</h1>
      ${modeLine()}
      <div class="stats"><span><b>${state.total}</b> son${state.total > 1 ? "s" : ""}</span><span><b>${state.players.length}</b> joueur${state.players.length > 1 ? "s" : ""}</span></div>
    </section>
    ${state.players.length ? `<section><h2 class="section-title">C'est qui ?</h2>
      <div class="players-grid">${state.players.map((p) => `<button class="player-btn" data-act="pickMe" data-name="${esc(p)}">${avatar(p)}<span>${esc(p)}</span></button>`).join("")}</div></section>` : ""}
    ${g.locked_players ? `<p class="muted" style="font-size:13px;margin:0">Ton prénom n'y est pas ? Demande à l'hôte de t'ajouter.</p>` : `<section style="display:flex;flex-direction:column;gap:10px">
      <label for="newName" class="muted" style="font-size:13px">${state.players.length ? "Pas dans la liste ?" : "Ton prénom pour commencer"}</label>
      <form class="row" data-form="join"><input id="newName" class="field" data-model="newName" placeholder="Ton prénom" autocomplete="given-name" maxlength="30" value="${esc(ui.newName)}">
      <button class="btn primary" type="submit">Entrer</button></form>
    </section>`}</div>`;
}

function addView() {
  const g = state.game;
  const mine = state.mine || [];
  const lim = g.max_per_player || 0;
  const full = lim && mine.length >= lim;
  const dots = lim ? `<div style="display:flex;align-items:center;gap:8px;font-size:13px" class="muted"><div class="dots" aria-hidden="true">${Array.from({ length: lim }, (_, i) => `<span class="${i < mine.length ? "on" : ""}"></span>`).join("")}</div>${mine.length} / ${lim}</div>` : `<span class="muted" style="font-size:13px">${mine.length} son${mine.length > 1 ? "s" : ""}</span>`;
  return `<div class="phone${A("add:" + (ui.pick ? ui.pick.title : ""))}">
    <div class="topbar">
      <div style="display:flex;align-items:center;gap:12px">${avatar(state.me || ui.me)}
        <div style="display:flex;flex-direction:column"><span class="muted" style="font-size:12px">Salut <button data-act="logout" style="border:0;background:none;padding:0;color:var(--muted);text-decoration:underline;font-size:12px">pas toi ?</button></span>
        <span style="font-family:var(--display);font-weight:800;font-size:20px">${esc(state.me || ui.me)}</span></div></div>
      ${dots}
    </div>
    ${g.status !== "collecte" ? `<div class="card" style="padding:16px">La partie est en pause, les ajouts sont fermés.</div>` : full ? `<div class="card" style="padding:18px;display:flex;flex-direction:column;gap:6px"><b style="font-family:var(--display);font-size:20px">C'est bon, tes sons sont dedans.</b><span class="muted" style="font-size:14px">Retire un son ci-dessous pour en changer. Rendez-vous le jour de la partie !</span></div>` : searchBlock()}
    ${mine.length ? `<section style="display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;align-items:baseline;justify-content:space-between"><h2 class="section-title" style="font-size:18px">Tes sons</h2><span class="muted" style="font-size:12px">Toi seul les vois</span></div>
      ${mine.map((t) => `<div class="card mine"><img class="thumb cover" src="${esc(t.cover)}" alt="" loading="lazy">
        <div class="t"><b>${esc(t.title || "Sans titre")}</b><span>${esc(t.artist)}</span></div>
        ${t.yt_music ? `<span class="chip ok" title="Version audio officielle">${ico.check}Audio</span>` : t.youtube_id ? `<span class="chip warn">Clip</span>` : ""}
        ${g.status === "collecte" ? `<button class="icon-btn" aria-label="Retirer ${esc(t.title)}" data-act="removeMine" data-uid="${esc(t.uid)}">${ico.x}</button>` : ""}</div>`).join("")}
    </section>` : ""}
    <section style="display:flex;flex-direction:column;gap:10px">
      <span class="label">Qui a déjà mis ses sons</span>
      <div class="who">${state.players.map((p) => `<span>${esc(p)}<b>${state.counts[p] || 0}</b></span>`).join("") || `<span class="muted">Personne encore</span>`}</div>
    </section>
  </div>`;
}

function searchBlock() {
  const g = state.game;
  return `<section style="display:flex;flex-direction:column;gap:10px">
    <label for="q" class="section-title">${g.mode === "theme" && g.theme ? `Un son pour « ${esc(g.theme)} »` : "Ajoute un son"}</label>
    <form class="search" data-form="find">
      <span class="muted">${ico.search}</span>
      <input id="q" data-model="q" value="${esc(ui.q)}" placeholder="Titre, artiste ou lien" autocomplete="off" enterkeyhint="search">
      ${ui.searching ? `<span class="spinner" aria-label="Recherche"></span>` : ui.q ? `<button type="button" class="icon-btn" aria-label="Effacer" data-act="clearQ">${ico.x}</button>` : ""}
    </form>
    ${!ui.pick && !ui.results ? `<span class="muted" style="font-size:12px">Tape un titre, ou colle un lien Spotify, Deezer, YouTube, Apple Music, SoundCloud</span>` : ""}
    ${ui.pick ? pickCard() : ui.results ? resultsList() : ""}
  </section>`;
}

function resultsList() {
  if (!ui.results.length) return `<p class="muted" style="font-size:14px">Rien trouvé. Essaie avec l'artiste et le titre, ou colle un lien.</p>`;
  return `<div class="results">${ui.results.map((t, i) => `<button class="result" data-act="choose" data-i="${i}">
    <img class="cover" src="${esc(t.cover)}" alt="" loading="lazy"><span class="t"><b>${esc(t.title)}</b><span>${esc(t.artist)}${t.album ? ` · ${esc(t.album)}` : ""}</span></span>
    <span class="muted" style="font-size:12px">${fmt(t.duration)}</span></button>`).join("")}</div>`;
}

function pickCard() {
  const t = ui.pick;
  const cand = ui.cands[ui.candIdx];
  const chip = ui.matching
    ? `<span class="chip" style="color:var(--muted);background:var(--panel-2)"><span class="spinner" style="width:12px;height:12px"></span>Recherche de la version…</span>`
    : cand ? (cand.music ? `<span class="chip ok">${ico.check}Audio officiel${cand.length ? ` · ${esc(cand.length)}` : ""}</span>` : `<span class="chip warn">Clip vidéo${cand.length ? ` · ${esc(cand.length)}` : ""}</span>`)
    : `<span class="chip warn">Aucune version YouTube trouvée</span>`;
  const bars = [40, 62, 85, 55, 70, 95, 60, 45, 78, 100, 66, 50, 82, 58, 72, 90, 48, 64, 86, 52, 74, 96, 58, 42, 68, 88, 54, 76, 60, 44, 70, 84];
  return `<div class="card pick">
    <div class="pick-head"><img class="cover" src="${esc(t.cover)}" alt="">
      <div style="display:flex;flex-direction:column;gap:4px;min-width:0"><h2>${esc(t.title)}</h2>
      <span class="muted" style="font-size:15px">${esc(t.artist)}${t.album ? ` · ${esc(t.album)}` : ""}</span>
      <span style="margin-top:6px">${chip}</span></div></div>
    ${t.preview_url ? `<div class="preview"><button class="play-round" data-act="togglePreview" aria-label="Écouter un extrait">${audio && !audio.paused ? ico.pause : ico.play}</button>
      <div class="wave" aria-hidden="true">${bars.map((h) => `<span style="height:${h}%"></span>`).join("")}</div><span class="muted" style="font-size:12px">Extrait</span></div>` : ""}
    ${ui.previewYt && cand ? `<iframe class="yt-frame" src="https://www.youtube-nocookie.com/embed/${esc(cand.id)}?autoplay=1&rel=0" allow="autoplay; encrypted-media" title="Version qui sera jouée"></iframe>` : ""}
    <div class="row">
      <button class="btn primary" style="flex:1" data-act="add" ${ui.matching || ui.adding ? "disabled" : ""}>${ui.adding ? '<span class="spinner"></span>' : "Ajouter en secret"}</button>
      <button class="btn" data-act="toggleVersions" ${ui.matching ? "disabled" : ""}>${ui.showVersions ? "Fermer" : "Autre version"}</button>
    </div>
    ${ui.showVersions ? versionsBlock() : ""}
    <button data-act="cancelPick" class="btn ghost small" style="align-self:center">Choisir un autre son</button>
  </div>`;
}

function versionsBlock() {
  return `<div style="display:flex;flex-direction:column;gap:10px">
    <span class="muted" style="font-size:13px">La version choisie est celle qui passera pendant la partie.</span>
    <div class="versions">${ui.cands.map((c, i) => `<button class="version ${i === ui.candIdx ? "sel" : ""}" data-act="selVersion" data-i="${i}">
      <img src="https://i.ytimg.com/vi/${esc(c.id)}/mqdefault.jpg" alt="" loading="lazy">
      <span class="t"><b>${esc(c.title)}</b><span>${c.music ? "Audio officiel" : "Vidéo"} · ${esc(c.channel)}${c.length ? ` · ${esc(c.length)}` : ""}</span></span></button>`).join("")}</div>
    <button class="btn small" data-act="toggleYt">${ui.previewYt ? "Couper l'écoute" : "Écouter la version choisie"}</button>
    <form class="row" data-form="ytLink"><input id="ytLink" class="field" style="height:44px;font-size:14px" data-model="ytLink" value="${esc(ui.ytLink)}" placeholder="Ou colle un lien YouTube / YouTube Music">
    <button class="btn small" type="submit">OK</button></form>
  </div>`;
}

function liveView() {
  const p = state.play;
  if (bk()) return bracketPhoneView();
  if (p.ended) return endPhoneView();
  const cur = p.current;
  const pct = Math.round((p.index / Math.max(1, p.total)) * 100);
  return `<div class="phone${A(`live:${p.index}:${p.step}`)}">
    <div class="topbar"><a class="logo" href="/"><span class="mini-vinyl" aria-hidden="true"></span>DOUD'S GAME</a><span class="live-dot">${p.paused ? "En pause" : "En direct"}</span></div>
    <div class="card now">
      ${cur ? `<img class="cover pop" src="${esc(cur.cover)}" alt="" style="width:120px;height:120px;border-radius:16px">` : `<div class="eq ${p.paused ? "paused" : ""}" aria-hidden="true">${[0.9, 1.2, 0.7, 1.1, 0.8].map((d) => `<span style="animation-duration:${d}s"></span>`).join("")}</div>`}
      <span class="label">Son ${p.index + 1} sur ${p.total}</span>
      ${cur ? `<h2 style="font-size:28px">${esc(cur.title)}</h2><span class="muted">${esc(cur.artist)}</span>` : `<h2>Qui a mis<br>ce son ?</h2><span class="muted" style="font-size:14px">Écoute, devine, crie ton pronostic.</span>`}
      ${p.owner ? `<div class="owner-reveal">${avatar(p.owner, 48)}<div style="text-align:left"><span class="muted" style="font-size:12px">Ce son, c'est</span><div style="font-family:var(--display);font-weight:800;font-size:26px">${esc(p.owner)}</div></div></div>` : ""}
      <div class="progress"><div style="width:${pct}%"></div></div>
    </div>
    <section style="display:flex;flex-direction:column;gap:10px"><h2 class="section-title" style="font-size:20px">Classement</h2>${scoreboard()}</section>
    <p class="muted" style="text-align:center;font-size:13px;margin:0">Les réponses sont révélées sur l'écran de l'hôte</p>
  </div>`;
}

function scoreboard(limit = 99) {
  const medal = ["var(--gold)", "var(--silver)", "var(--bronze)"];
  const rows = (state.scores || []).slice(0, limit);
  return `<div class="card board">${rows.map(([n, pts], i) => `<div class="r ${same(n, ui.me) ? "me" : ""}"><span class="rank" style="${i < 3 ? `color:${medal[i]}` : ""}">${i + 1}</span>${avatar(n, 34)}<span class="n">${esc(n)}</span><span class="p">${pts}</span></div>`).join("")}</div>`;
}

function endPhoneView() {
  const [first] = state.scores || [];
  return `<div class="phone fade-in${A("endphone")}">${header()}
    <section class="hero"><span class="label">${esc(state.game.title)} · terminée</span><h1>${first ? `${esc(first[0])} gagne !` : "Partie terminée"}</h1></section>
    ${scoreboard()}</div>`;
}

// ---------------------------------------------------------------------------
// Hôte
// ---------------------------------------------------------------------------
function hostView() {
  if (!state) return `<div class="login"><p class="muted">Chargement…</p></div>`;
  if (!state.host) return loginView();
  if (state.game.status === "jeu" && state.play) return tvView();
  return prepView();
}

function loginView() {
  const create = !state.hasHost;
  return `<div class="login fade-in${A("login")}">${header()}
    <h1 style="font-size:38px;font-weight:800">${create ? "Crée ton accès hôte" : "Espace hôte"}</h1>
    <p class="muted" style="margin:0">${create ? "Choisis un mot de passe : il protège le lancement de la partie et la révélation des sons." : "Le mot de passe hôte pour piloter la partie."}</p>
    <form data-form="${create ? "hostCreate" : "hostLogin"}" style="display:flex;flex-direction:column;gap:12px">
      <label for="pw" class="muted" style="font-size:13px">Mot de passe</label>
      <input id="pw" class="field" type="password" data-model="password" autocomplete="${create ? "new-password" : "current-password"}" value="${esc(ui.password)}">
      ${create ? `<label for="pw2" class="muted" style="font-size:13px">Encore une fois</label><input id="pw2" class="field" type="password" data-model="password2" autocomplete="new-password" value="${esc(ui.password2)}">` : ""}
      <button class="btn primary" type="submit">${create ? "Créer et entrer" : "Entrer"}</button>
    </form></div>`;
}

function prepView() {
  const tabs = [["lancer", "Lancer"], ["reglages", "Réglages"], ["sons", `Sons (${state.total})`]];
  return `<div class="host-prep fade-in${A("prep:" + ui.tab)}">
    ${header(`<div style="display:flex;gap:16px;align-items:center"><a href="/archives" style="font-size:14px">Archives</a><button class="btn small ghost" data-act="hostLogout">Se déconnecter</button></div>`)}
    <div><span class="label">Espace hôte</span><h1 style="font-size:clamp(36px,5vw,56px);font-weight:800;margin-top:8px">${esc(state.game.title)}</h1></div>
    <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button class="tab ${ui.tab === k ? "on" : ""}" role="tab" aria-selected="${ui.tab === k}" data-act="tab" data-tab="${k}">${l}</button>`).join("")}</div>
    ${ui.tab === "lancer" ? launchTab() : ui.tab === "reglages" ? settingsTab() : tracksTab()}
  </div>`;
}

function launchTab() {
  const link = location.origin + "/";
  const paused = !!state.play && !state.play.ended;
  return `<div class="grid-2">
    <div class="card box"><span class="label">1 · Partage le lien</span>
      <div class="share"><code>${esc(link)}</code><button class="btn small" data-act="copyLink">${ico.copy}Copier</button></div>
      <span class="muted" style="font-size:14px">Chacun l'ouvre sur son téléphone, choisit son prénom et ajoute ses sons en secret.</span></div>
    <div class="card box"><span class="label">2 · Les participants</span>
      <div style="display:flex;gap:28px"><div><div class="big-num">${state.total}</div><span class="muted">sons</span></div><div><div class="big-num">${state.players.length}</div><span class="muted">joueurs</span></div></div>
      <div class="who">${state.players.map((p) => `<span>${esc(p)}<b>${state.counts[p] || 0}</b>${state.counts[p] ? "" : `<button data-act="removePlayer" data-name="${esc(p)}" aria-label="Retirer ${esc(p)}" style="border:0;background:none;color:var(--muted);padding:0 0 0 6px">×</button>`}</span>`).join("") || `<span class="muted">Personne encore</span>`}</div>
      <form class="row" data-form="addPlayers"><input id="addNames" class="field" style="height:44px;font-size:14px" data-model="addNames" value="${esc(ui.addNames)}" placeholder="Ajouter : Léa, Lucas, Mariam…" aria-label="Prénoms à ajouter, séparés par des virgules">
      <button class="btn small" type="submit">Ajouter</button></form>
      <label class="switch" for="lockPlayers" style="font-size:14px"><span>Liste fermée : les joueurs choisissent seulement leur nom dans cette liste</span><input id="lockPlayers" type="checkbox" data-act="lockPlayers" ${state.game.locked_players ? "checked" : ""}></label></div>
    <div class="card box" style="grid-column:1/-1"><span class="label">3 · Branche l'ordi sur la télé et lance</span>
      <span class="muted" style="font-size:14px">L'ordre est mélangé, en évitant deux sons du même joueur à la suite. La musique passe sur cet écran, cachée derrière le vinyle.</span>
      <div class="row" style="flex-wrap:wrap">${paused
        ? `<button class="btn primary" data-act="resume">Reprendre la partie (son ${state.play.index + 1}/${state.play.total})</button><button class="btn" data-act="start">Recommencer à zéro</button>`
        : `<button class="btn primary" data-act="start" ${state.total ? "" : "disabled"}>Lancer la partie</button>`}</div></div>
  </div>`;
}

function settingsTab() {
  const f = ui.form || (ui.form = { ...state.game });
  return `<form class="card box" data-form="settings" style="max-width:640px"><div class="form-grid">
    <label for="f-title">Nom de l'édition<input id="f-title" class="field" data-model="form.title" value="${esc(f.title)}" maxlength="80"></label>
    <div style="display:flex;flex-direction:column;gap:8px;font-size:14px;font-weight:500">Règle du jeu
      <div class="seg"><button type="button" class="${f.mode === "top" ? "on" : ""}" data-act="mode" data-mode="top">Plus écoutés de l'année</button><button type="button" class="${f.mode === "theme" ? "on" : ""}" data-act="mode" data-mode="theme">Thème imposé</button></div></div>
    ${f.mode === "theme" ? `<label for="f-theme">Thème<input id="f-theme" class="field" data-model="form.theme" value="${esc(f.theme)}" placeholder="Ex. : un son qui te rappelle l'été" maxlength="140"></label>` : ""}
    <label for="f-max">Sons par joueur (0 = illimité)<input id="f-max" class="field" type="number" min="0" max="20" data-model="form.max_per_player" value="${esc(f.max_per_player)}"></label>
    <label for="f-start">Démarrer chaque son à (secondes)<input id="f-start" class="field" type="number" min="0" max="120" data-model="form.start_at" value="${esc(f.start_at)}"></label>
    <label class="switch" for="f-bonus"><span>Bonus : 1 point pour le joueur si personne ne trouve son son</span><input id="f-bonus" type="checkbox" data-model="form.bonus" ${f.bonus ? "checked" : ""}></label>
    <button class="btn primary" type="submit">Enregistrer</button></div></form>
  <form class="card box" data-form="password" style="max-width:640px"><span class="label">Changer le mot de passe hôte</span>
    <div class="row"><input id="newpw" class="field" type="password" data-model="password" placeholder="Nouveau mot de passe" autocomplete="new-password" value="${esc(ui.password)}"><button class="btn" type="submit">Changer</button></div></form>`;
}

function tracksTab() {
  const ts = state.tracks || [];
  return `<div class="card box">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><span class="label">${ts.length} son${ts.length > 1 ? "s" : ""} · sans le nom de qui les a mis</span>
    ${ts.length ? `<button class="btn small" data-act="wipe">Tout effacer</button>` : ""}</div>
    <div class="track-list">${ts.map((t) => `<div class="it"><img class="thumb cover" src="${esc(t.cover)}" alt="" loading="lazy" style="width:44px;height:44px">
      <div class="t"><b>${esc(t.title || "Sans titre")}</b><span>${esc(t.artist)}</span></div>
      ${t.yt_music ? `<span class="chip ok">${ico.check}Audio</span>` : t.youtube_id ? `<span class="chip warn">Clip</span>` : `<span class="chip warn">Pas de vidéo</span>`}
      <button class="icon-btn" aria-label="Supprimer ${esc(t.title)}" data-act="removeHost" data-uid="${esc(t.uid)}">${ico.x}</button></div>`).join("") || `<p class="muted">Aucun son pour l'instant.</p>`}</div></div>`;
}

function tvView() {
  const p = state.play;
  if (bk()) return tvBracket();
  if (p.ended) return tvEnd();
  const cur = p.current;
  const pct = Math.round((p.index / Math.max(1, p.total)) * 100);
  const top = `<div class="tv-top"><span class="logo" style="font-size:clamp(14px,1.3vw,18px)">${esc(state.game.title.toUpperCase())}</span>
    <div style="display:flex;align-items:center;gap:14px"><span>Son <b>${p.index + 1}</b> / ${p.total}</span><div class="progress"><div style="width:${pct}%"></div></div></div></div>`;
  const bottom = `<div class="tv-bottom">
    <div class="controls">
      <button class="icon-btn" aria-label="Son précédent" data-act="prev" ${p.index ? "" : "disabled"}>${ico.prev}</button>
      <button class="icon-btn" aria-label="${p.paused ? "Lecture" : "Pause"}" data-act="pause">${p.paused ? ico.play : ico.pause}</button>
      <button class="icon-btn" aria-label="Passer ce son" data-act="skip">${ico.next}</button>
      <button class="icon-btn" aria-label="Classement" data-act="board">${ico.trophy}</button>
      <button class="icon-btn" aria-label="Plein écran" data-act="fullscreen">${ico.full}</button>
      <button class="icon-btn" aria-label="Quitter la partie" data-act="back">${ico.exit}</button>
    </div>
    <div style="display:flex;align-items:center;gap:12px;font-size:14px" class="muted"><div class="stack">${state.players.slice(0, 10).map((n) => avatar(n)).join("")}</div>${state.players.length} joueurs · Espace : pause · → : suite</div></div>`;
  const bg = `<div class="tv-bg ${cur && p.step >= 1 ? "on" : ""}" style="${cur && p.step >= 1 ? `background-image:url('${esc(cur.cover)}')` : ""}"></div>`;
  const glow = `<div class="tv-glow" style="left:-10vw;top:10vh;width:60vw;height:60vw;background:radial-gradient(circle, rgba(255,90,54,.16), rgba(255,90,54,0) 62%)"></div>`;
  const blocked = ui.ytBlocked ? `<button class="btn primary" data-act="unblock" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:5">${ico.play}Lancer la musique</button>` : "";
  if (!cur) return `<div class="tv">${top}<div class="tv-main"><p>Son introuvable.</p></div>${bottom}</div>`;

  if (p.step < 2) {
    return `<div class="tv${A(`tv:${p.index}:${p.step}`)}">${bg}${p.step === 0 ? glow : ""}${top}
      <div class="tv-main">
        <div class="vinyl-wrap"><div class="vinyl ${p.paused ? "paused" : ""}" aria-hidden="true"><div class="lbl">${p.step >= 1 ? `<img src="${esc(cur.cover)}" alt="">` : "?"}</div></div>${blocked}</div>
        <div class="tv-copy">
          ${p.step === 0
            ? `<span class="kicker">${p.paused ? "En pause" : "En écoute"}</span><h1>Qui a mis<br>ce son ?</h1><span class="sub">Écoutez bien, puis donnez vos pronostics à voix haute.</span>
               <div class="tv-actions"><button class="btn" data-act="step" data-step="1">${ico.note}Révéler le son</button><button class="btn primary" data-act="step" data-step="2">${ico.user}Qui l'a mis ?</button></div>`
            : `<span class="kicker">Le son</span><h1 class="song fade-in">${esc(cur.title)}</h1><span class="sub fade-in">${esc(cur.artist)}${cur.album ? ` · ${esc(cur.album)}` : ""}</span>
               <div class="tv-actions"><button class="btn primary" data-act="step" data-step="2">${ico.user}Qui l'a mis ?</button></div>`}
        </div></div>
      ${bottom}${ui.board ? boardOverlay() : ""}</div>`;
  }

  if (ui.guessFor !== cur.uid) {
    ui.guessFor = cur.uid;
    ui.guess = new Set(p.found || []);
  }
  const others = state.players.filter((n) => !same(n, p.owner));
  return `<div class="tv${A(`tv:${p.index}:2`)}">${bg}${top}
    <div class="reveal">
      <div class="reveal-left"><div style="position:relative"><img class="cover" src="${esc(cur.cover)}" alt="">${blocked}</div>
        <div><h2>${esc(cur.title)}</h2><div class="sub">${esc(cur.artist)}${cur.album ? ` · ${esc(cur.album)}` : ""}</div></div></div>
      <div class="reveal-right">
        <div class="owner-card">${avatar(p.owner)}<div><span class="label" style="color:#cfc6b4">Ce son, c'est</span><b>${esc(p.owner)}</b></div></div>
        <div style="display:flex;flex-direction:column;gap:14px"><span style="font-size:18px;font-weight:600">Qui avait trouvé ?</span>
          <div class="guess-chips">${others.map((n) => `<button class="guess ${ui.guess.has(n) ? "on" : ""}" aria-pressed="${ui.guess.has(n)}" data-act="guess" data-name="${esc(n)}">${avatar(n)}${esc(n)}</button>`).join("")}</div></div>
        <div class="tv-actions" style="margin-top:auto"><button class="btn primary" style="flex:1" data-act="validate">${ui.guess.size ? `Valider (${ui.guess.size}) · son suivant` : "Personne n'a trouvé · son suivant"}</button></div>
      </div></div>
    ${bottom}${ui.board ? boardOverlay() : ""}</div>`;
}

function boardOverlay() {
  return `<div class="overlay" data-act="board"><div class="card" data-stop="1"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><h2 style="font-size:28px">Classement</h2><button class="icon-btn" aria-label="Fermer" data-act="board">${ico.x}</button></div>${scoreboard()}</div></div>`;
}

function tvEnd() {
  const sc = state.scores || [];
  const top3 = [sc[1], sc[0], sc[2]].filter(Boolean);
  const meta = { 0: ["var(--gold)", "#262013", "min(240px,30vh)", 88], 1: ["var(--silver)", "#1c1926", "min(170px,21vh)", 70], 2: ["var(--bronze)", "#1c1926", "min(120px,15vh)", 62] };
  const rank = (e) => sc.indexOf(e);
  const missed = (state.missed || [])[0];
  const ids = (state.play.order || []).map((u) => (state.tracks || []).find((t) => t.uid === u)?.youtube_id).filter(Boolean).slice(0, 50);
  return `<div class="tv${A("end")}"><div class="tv-glow" style="left:10vw;bottom:-40vh;width:60vw;height:60vw;background:radial-gradient(circle, rgba(255,210,122,.18), rgba(255,210,122,0) 62%)"></div>
    <div class="end">
      <div class="end-left"><span class="label" style="color:var(--accent)">${esc(state.game.title)} · terminée</span>
        <h1 style="font-size:clamp(44px,5.6vw,80px);font-weight:800;line-height:.95;margin-top:10px">${sc[0] ? `${esc(sc[0][0])} gagne<br>${esc(state.game.title)}` : "Partie terminée"}</h1>
        <div class="podium">${top3.map((e) => {
          const r = rank(e), [medal, bg, h, size] = meta[r];
          return `<div class="col">${avatar(e[0], size)}<span style="font-size:20px;font-weight:600">${esc(e[0])}</span>
            <div class="step" style="height:${h};background:${bg};animation-delay:${0.2 * (2 - r)}s"><b style="color:${medal}">${r + 1}</b><span style="font-size:15px;color:#cfc6b4">${e[1]} pt${e[1] > 1 ? "s" : ""}</span></div></div>`;
        }).join("")}</div></div>
      <div class="end-right">${sc.length > 3 ? `<h2 style="font-size:24px;font-weight:600">Le reste du classement</h2>
        <div class="card board">${sc.slice(3).map(([n, pts], i) => `<div class="r"><span class="rank">${i + 4}</span>${avatar(n, 34)}<span class="n">${esc(n)}</span><span class="p">${pts}</span></div>`).join("")}</div>` : ""}
        ${missed ? `<div class="card" style="padding:16px 18px;display:flex;flex-direction:column;gap:4px"><span class="muted" style="font-size:13px">Un son que personne n'a trouvé</span><b style="font-size:16px">${esc(missed.artist)} · ${esc(missed.title)}, mis par ${esc(missed.user)}</b></div>` : ""}
        <div style="display:flex;flex-direction:column;gap:10px;margin-top:auto">
          ${ids.length ? `<a class="btn" href="https://www.youtube.com/watch_videos?video_ids=${ids.join(",")}" target="_blank" rel="noopener">Ouvrir la playlist sur YouTube</a>` : ""}
          ${(state.tracks || []).length > 1 ? `<button class="btn primary" data-act="bracketStart">${state.bracket ? (state.bracket.champion ? "Revoir le bracket des sons" : "Reprendre le bracket des sons") : "Enchaîner avec le bracket des sons"}</button>` : ""}
          <button class="btn ${(state.tracks || []).length > 1 ? "" : "primary"}" data-act="archive">Archiver l'édition</button>
          <button class="btn ghost small" data-act="prev">Revenir au dernier son</button></div>
      </div></div></div>`;
}

// ---------------------------------------------------------------------------
// Bracket des sons
// ---------------------------------------------------------------------------
function bracketCard(t, side, b) {
  const playing = b.playing === side;
  const votes = b.match.votes[side];
  const total = b.match.votes[0].length + b.match.votes[1].length;
  const pct = total ? Math.round((votes.length / total) * 100) : 0;
  return `<div class="duel-card ${playing ? "on" : ""}">
    <div class="duel-cover"><img class="cover" src="${esc(t.cover)}" alt="">${playing ? `<div class="eq duel-eq" aria-hidden="true">${[0.9, 1.2, 0.7, 1.1].map((d) => `<span style="animation-duration:${d}s"></span>`).join("")}</div>` : ""}</div>
    <div style="min-width:0"><h2 class="duel-title">${esc(t.title)}</h2><div class="sub">${esc(t.artist)}</div><div class="owner">${avatar(t.user, 30)}mis par ${esc(t.user)}</div></div>
    <div class="duel-votes"><div class="progress"><div style="width:${pct}%"></div></div><span>${votes.length} vote${votes.length > 1 ? "s" : ""}</span></div>
    <div class="stack" style="min-height:34px">${votes.map((n) => avatar(n)).join("")}</div>
    <div class="row"><button class="btn" data-act="bracketPlay" data-side="${side}">${playing ? ico.pause + "Pause" : ico.play + "Écouter"}</button>
    <button class="btn primary" style="flex:1" data-act="bracketPick" data-side="${side}">Qualifier</button></div>
  </div>`;
}

function tvBracket() {
  const b = state.bracket;
  const controls = `<div class="tv-bottom"><div class="controls">
      <button class="icon-btn" aria-label="Annuler la dernière qualification" data-act="bracketUndo" ${b.canUndo ? "" : "disabled"}>${ico.prev}</button>
      <button class="icon-btn" aria-label="Tableau du bracket" data-act="bracketBoard">${ico.trophy}</button>
      <button class="icon-btn" aria-label="Plein écran" data-act="fullscreen">${ico.full}</button>
      <button class="icon-btn" aria-label="Retour aux résultats" data-act="bracketExit">${ico.exit}</button></div>
    <span class="muted" style="font-size:14px">${b.match ? "Votez sur vos téléphones · 1 / 2 : écouter · Espace : couper" : ""}</span></div>`;
  if (!b.match && b.champion) {
    const c = b.champion;
    return `<div class="tv${A("bracket:champion")}"><div class="tv-bg on" style="background-image:url('${esc(c.cover)}')"></div>
      <div class="tv-top"><span class="logo">LE BRACKET DES SONS</span><span>${esc(state.game.title)}</span></div>
      <div class="tv-main"><div class="champ-cover"><img class="cover" src="${esc(c.cover)}" alt=""></div>
        <div class="tv-copy"><span class="kicker">Le son de l'édition</span><h1 class="song">${esc(c.title)}</h1><span class="sub">${esc(c.artist)}</span><div class="owner" style="font-size:clamp(16px,1.6vw,22px)">${avatar(c.user, 40)}mis par ${esc(c.user)}</div>
        <div class="tv-actions"><button class="btn" data-act="bracketBoard">${ico.trophy}Voir le tableau</button><button class="btn primary" data-act="bracketExit">Retour aux résultats</button></div></div></div>
      ${controls}${ui.bracketBoard ? bracketOverlay() : ""}</div>`;
  }
  const m = b.match;
  return `<div class="tv${A("bracket:" + m.key)}">
    <div class="tv-top"><span class="logo">LE BRACKET DES SONS</span><span><b>${esc(m.round)}</b> · match ${m.number} / ${m.count}</span></div>
    <div class="duel">${bracketCard(m.a, 0, b)}<div class="vs" aria-hidden="true">VS</div>${bracketCard(m.b, 1, b)}</div>
    ${controls}${ui.bracketBoard ? bracketOverlay() : ""}</div>`;
}

function bracketOverlay() {
  const b = state.bracket;
  const cell = (t, won, lost) => t ? `<div class="bk-cell ${won ? "won" : ""} ${lost ? "lost" : ""}"><img class="cover" src="${esc(t.cover)}" alt=""><span class="bk-t"><span>${esc(t.title)}</span><small><i style="background:${color(t.user)}"></i>${esc(t.user)}</small></span></div>` : `<div class="bk-cell bye"><span>Exempt</span></div>`;
  return `<div class="overlay" data-act="bracketBoard"><div class="card bk-board" data-stop="1">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px"><h2 style="font-size:28px">Le tableau</h2>
    <div style="display:flex;gap:8px">${state.host ? `<button class="btn small" data-act="bracketRestart">Nouveau tirage</button>` : ""}<button class="icon-btn" aria-label="Fermer" data-act="bracketBoard">${ico.x}</button></div></div>
    <div class="bk-rounds">${b.rounds.map((r) => `<div class="bk-round"><span class="label">${esc(r.name)}</span>${r.matches.map((mt) => `<div class="bk-match">${cell(mt.a, mt.w === 0 && mt.b, mt.w === 1)}${cell(mt.b, mt.w === 1, mt.w === 0 && mt.b)}</div>`).join("")}</div>`).join("")}
    ${b.champion ? `<div class="bk-round"><span class="label">Champion</span><div class="bk-match">${cell(b.champion, true, false)}</div></div>` : ""}</div>
  </div></div>`;
}

function bracketPhoneView() {
  const b = state.bracket;
  if (!b.match) {
    const c = b.champion;
    return `<div class="phone${A("pbracket:champion")}">${header(`<span class="live-dot">Bracket</span>`)}
      <div class="card now">${c ? `<img class="cover pop" src="${esc(c.cover)}" alt="" style="width:160px;height:160px;border-radius:18px"><span class="label">Le son de l'édition</span><h2 style="font-size:28px">${esc(c.title)}</h2><span class="muted">${esc(c.artist)}</span><span class="owner-line">${avatar(c.user, 24)}mis par ${esc(c.user)}</span>` : `<h2>Bracket terminé</h2>`}</div></div>`;
  }
  const m = b.match;
  const voted = m.myVote;
  const opt = (t, side) => `<button class="vote-card ${voted === side ? "on" : ""}" data-act="bracketVote" data-side="${side}" aria-pressed="${voted === side}">
    <img class="cover" src="${esc(t.cover)}" alt=""><span class="t"><b>${esc(t.title)}</b><span>${esc(t.artist)}</span><span class="owner">${avatar(t.user, 20)}mis par ${esc(t.user)}</span></span>
    ${voted !== null ? `<span class="vote-count">${m.votes[side].length}</span>` : ""}${b.playing === side ? `<span class="live-dot" style="font-size:10px">Écoute</span>` : ""}</button>`;
  return `<div class="phone${A("pbracket:" + m.key)}">${header(`<span class="live-dot">Bracket</span>`)}
    <section style="display:flex;flex-direction:column;gap:6px"><span class="label">${esc(m.round)} · match ${m.number} / ${m.count}</span><h1 style="font-size:34px;font-weight:800">Ton son préféré ?</h1></section>
    <div style="display:flex;flex-direction:column;gap:10px">${opt(m.a, 0)}<div class="vs" style="font-size:18px" aria-hidden="true">VS</div>${opt(m.b, 1)}</div>
    <p class="muted" style="text-align:center;font-size:13px;margin:0">${voted === null ? "Touche un son pour voter. Tu peux changer d'avis jusqu'à la qualification." : "Vote enregistré. L'hôte qualifie le gagnant à l'écran."}</p></div>`;
}

// ---------------------------------------------------------------------------
// Archives
// ---------------------------------------------------------------------------
function archivesView() {
  const h = ui.history;
  return `<div class="archives fade-in${A("archives" + (ui.history ? ui.history.length : ""))}">${header(`<a href="/" style="font-size:14px">Retour</a>`)}
    <h1 style="font-size:clamp(36px,6vw,56px);font-weight:800">Archives</h1>
    ${h === null ? `<p class="muted">Chargement…</p>` : !h.length ? `<p class="muted">Aucune édition archivée pour l'instant.</p>` : h.map((ed) => `<article class="card ed">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline"><h2 style="font-size:28px">${esc(ed.title)}</h2><span class="muted">${esc(ed.date)}${ed.mode === "theme" && ed.theme ? ` · ${esc(ed.theme)}` : ""}</span></div>
      ${ed.champion ? `<div style="display:flex;align-items:center;gap:12px"><img class="thumb cover" src="${esc(ed.champion.cover)}" alt="" style="width:52px;height:52px"><div><span class="label">Son de l'édition</span><div><b>${esc(ed.champion.title)}</b> <span class="muted">· ${esc(ed.champion.artist)} · mis par ${esc(ed.champion.user)}</span></div></div></div>` : ""}
      <div class="who">${(ed.scores || []).map(([n, p], i) => `<span>${i < 3 ? ["🥇", "🥈", "🥉"][i] + " " : ""}${esc(n)}<b>${p}</b></span>`).join("")}</div>
      <div class="ed-tracks">${(ed.tracks || []).map((t) => `<div class="it"><img class="thumb cover" src="${esc(t.cover || (t.youtube_id ? `https://i.ytimg.com/vi/${t.youtube_id}/mqdefault.jpg` : ""))}" alt="" loading="lazy" style="width:44px;height:44px">
        <div class="t"><b>${esc(t.title || "Sans titre")}</b><span class="muted">${esc(t.artist)}${t.artist ? " · " : ""}mis par ${esc(t.user)}</span></div></div>`).join("")}</div>
    </article>`).join("")}</div>`;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
let audio = null;
function stopPreview() {
  if (audio) { audio.pause(); audio = null; }
}

async function doFind() {
  const q = ui.q.trim();
  if (!q) { ui.results = null; render(); return; }
  ui.searching = true;
  render();
  try {
    const r = await api("find", { q });
    if (ui.q.trim() !== q) return;
    if (/^https?:\/\//.test(q) || /\shttps?:\/\//.test(q)) {
      if (r.tracks[0]) choose(r.tracks[0]);
    } else {
      ui.results = r.tracks;
      ui.pick = null;
    }
  } catch (e) {
    toast(e.message, true);
  } finally {
    ui.searching = false;
    render();
  }
}

async function choose(track) {
  stopPreview();
  ui.pick = track;
  ui.results = null;
  ui.showVersions = false;
  ui.previewYt = false;
  ui.cands = track.youtube_id ? [{ id: track.youtube_id, title: track.title, channel: track.artist, length: fmt(track.duration), music: false }] : [];
  ui.candIdx = 0;
  ui.matching = true;
  render();
  try {
    const r = await api("match", { artist: track.artist, title: track.title, duration: track.duration });
    if (ui.pick !== track) return;
    if (track.youtube_id) {
      const own = r.candidates.find((c) => c.id === track.youtube_id);
      if (own) ui.cands[0].music = own.music;
      ui.cands.push(...r.candidates.filter((c) => c.id !== track.youtube_id));
    } else {
      ui.cands = r.candidates;
    }
  } catch (e) {
    toast(e.message, true);
  } finally {
    ui.matching = false;
    render();
  }
}

const handlers = {
  pickMe: (el) => { setMe(el.dataset.name); },
  logout: () => { stopPreview(); setMe(""); },
  clearQ: () => { ui.q = ""; ui.results = null; render(); document.getElementById("q")?.focus(); },
  choose: (el) => choose(ui.results[+el.dataset.i]),
  cancelPick: () => { stopPreview(); ui.pick = null; ui.cands = []; ui.q = ""; render(); document.getElementById("q")?.focus(); },
  toggleVersions: () => { ui.showVersions = !ui.showVersions; render(); },
  toggleYt: () => { stopPreview(); ui.previewYt = !ui.previewYt; render(); },
  selVersion: (el) => { ui.candIdx = +el.dataset.i; render(); },
  togglePreview: () => {
    if (audio && !audio.paused) { stopPreview(); render(); return; }
    audio = new Audio(ui.pick.preview_url);
    audio.ontimeupdate = () => {
      const spans = document.querySelectorAll(".wave span");
      const n = Math.round((audio.currentTime / (audio.duration || 30)) * spans.length);
      spans.forEach((s, i) => s.classList.toggle("on", i < n));
    };
    audio.onended = () => { audio = null; render(); };
    audio.play().catch(() => toast("Impossible de lire l'extrait.", true));
    render();
  },
  add: async () => {
    const c = ui.cands[ui.candIdx];
    ui.adding = true;
    render();
    const r = await act("add", { track: { ...ui.pick, youtube_id: c ? c.id : ui.pick.youtube_id || "", yt_music: !!c?.music } });
    ui.adding = false;
    if (r) {
      stopPreview();
      toast(`« ${ui.pick.title} » est dans la playlist. Chut !`);
      ui.pick = null; ui.cands = []; ui.q = ""; ui.showVersions = false; ui.previewYt = false;
    }
    render();
  },
  removeMine: async (el) => { if (confirm("Retirer ce son ?")) await act("remove", { uid: el.dataset.uid }); },
  removeHost: async (el) => { if (confirm("Supprimer ce son de la partie ?")) await act("remove", { uid: el.dataset.uid }); },
  lockPlayers: async (el) => { await act("settings", { game: { locked_players: !state.game.locked_players } }); },
  removePlayer: async (el) => { if (confirm(`Retirer ${el.dataset.name} de la liste ?`)) await act("remove_player", { name: el.dataset.name }); },
  hostLogout: () => { setToken(""); state = null; etag = null; poll(); },
  tab: (el) => { ui.tab = el.dataset.tab; ui.form = null; render(); },
  mode: (el) => { ui.form.mode = el.dataset.mode; render(); },
  copyLink: async () => {
    try { await navigator.clipboard.writeText(location.origin + "/"); toast("Lien copié."); } catch { toast(location.origin + "/"); }
  },
  start: async () => {
    if (state.play && !confirm("Recommencer une partie à zéro ? Les points de la partie en cours seront perdus.")) return;
    unlockAudio();
    await act("start");
  },
  resume: async () => { unlockAudio(); await act("resume"); },
  back: async () => { if (confirm("Mettre la partie en pause et revenir à la préparation ?")) { player?.pauseVideo?.(); await act("back"); } },
  step: async (el) => { await act("step", { step: +el.dataset.step }); },
  guess: (el) => {
    const n = el.dataset.name;
    ui.guess.has(n) ? ui.guess.delete(n) : ui.guess.add(n);
    render();
  },
  bracketStart: async () => { unlockAudio(); await act("bracket_start"); },
  bracketRestart: async () => { if (confirm("Recommencer le bracket avec un nouveau tirage ?")) await act("bracket_start", { reset: true }); },
  bracketExit: async () => { await act("bracket_exit"); },
  bracketPick: async (el) => { await act("bracket_pick", { side: +el.dataset.side }); },
  bracketUndo: async () => { await act("bracket_undo"); },
  bracketPlay: async (el) => {
    unlockAudio();
    const side = +el.dataset.side;
    await act("bracket_play", { side: state.bracket.playing === side ? null : side });
  },
  bracketVote: async (el) => { await act("bracket_vote", { side: +el.dataset.side }); },
  bracketBoard: () => { ui.bracketBoard = !ui.bracketBoard; render(); },
  validate: async () => { await act("next", { names: [...ui.guess] }); },
  skip: async () => { await act("next"); },
  prev: async () => { await act("prev"); },
  pause: async () => { await act("pause", { paused: !state.play.paused }); },
  board: (el, ev) => { if (ev && ev.target.closest("[data-stop]") && !ev.target.closest(".icon-btn")) return; ui.board = !ui.board; render(); },
  fullscreen: () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); },
  unblock: () => { ui.ytBlocked = false; if (String(loadedId).startsWith("audio:")) audioEl.play().catch(() => {}); else player?.playVideo?.(); render(); },
  archive: async () => { if (confirm("Archiver cette édition ? La playlist est vidée pour l'année prochaine, le résultat part dans les archives.")) await act("archive"); },
  wipe: async () => { if (confirm("Effacer tous les sons et joueurs de cette édition ?")) await act("wipe"); },
};

const forms = {
  join: async () => {
    const n = ui.newName.trim();
    if (!n) return;
    ui.joining = true;
    setMe(n);
    try { await act("join"); } finally { ui.joining = false; }
    ui.newName = "";
  },
  find: () => doFind(),
  addPlayers: async () => {
    if (!ui.addNames.trim()) return;
    const r = await act("add_players", { names: ui.addNames });
    if (r) { ui.addNames = ""; render(); document.getElementById("addNames")?.focus(); }
  },
  ytLink: async () => {
    try {
      const r = await api("match", { url: ui.ytLink });
      ui.cands.unshift(...r.candidates);
      ui.candIdx = 0;
      ui.ytLink = "";
      render();
    } catch (e) { toast(e.message, true); }
  },
  hostCreate: async () => {
    if (ui.password !== ui.password2) return toast("Les deux mots de passe sont différents.", true);
    const r = await act("host_create", { password: ui.password });
    if (r) { ui.password = ui.password2 = ""; etag = null; poll(); }
  },
  hostLogin: async () => {
    const r = await act("host_login", { password: ui.password });
    if (r) { ui.password = ""; etag = null; poll(); }
  },
  settings: async () => {
    const r = await act("settings", { game: ui.form });
    if (r) { ui.form = null; toast("Réglages enregistrés."); render(); }
  },
  password: async () => {
    const r = await act("password", { password: ui.password });
    if (r) { ui.password = ""; toast("Mot de passe changé."); render(); }
  },
};

function setMe(name) {
  ui.me = name;
  if (name) localStorage.setItem("doud-me", name);
  else localStorage.removeItem("doud-me");
  const u = new URL(location.href);
  if (name) u.searchParams.set("joueur", name); else u.searchParams.delete("joueur");
  history.replaceState(null, "", u);
  etag = null;
  ui.pick = null; ui.results = null; ui.q = "";
  render();
  poll();
}

let searchTimer;
document.addEventListener("input", (ev) => {
  const el = ev.target.closest("[data-model]");
  if (!el) return;
  const keys = el.dataset.model.split(".");
  const val = el.type === "checkbox" ? el.checked : el.value;
  let o = ui;
  for (const k of keys.slice(0, -1)) o = o[k];
  o[keys[keys.length - 1]] = val;
  if (el.id === "q") {
    clearTimeout(searchTimer);
    if (!/https?:\/\//.test(val)) searchTimer = setTimeout(doFind, 400);
  }
});
document.addEventListener("change", (ev) => {
  if (ev.target.type === "checkbox") ev.target.dispatchEvent(new Event("input", { bubbles: true }));
});
document.addEventListener("submit", (ev) => {
  const f = ev.target.closest("[data-form]");
  if (!f) return;
  ev.preventDefault();
  clearTimeout(searchTimer);
  forms[f.dataset.form]?.();
});
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-act]");
  if (!el || el.disabled) return;
  if (el.classList.contains("overlay") && ev.target !== el) return;
  ev.preventDefault();
  handlers[el.dataset.act]?.(el, ev);
});
document.addEventListener("paste", (ev) => {
  // Coller un lien dans la recherche le résout tout de suite
  if (ev.target.id !== "q") return;
  setTimeout(() => { if (/https?:\/\//.test(ui.q)) doFind(); }, 0);
});
document.addEventListener("keydown", (ev) => {
  if (ROUTE !== "host" || !state?.play || state.game.status !== "jeu" || ev.target.closest("input, textarea")) return;
  const p = state.play;
  const b = bk();
  if (b) {
    if (b.match && (ev.key === "1" || ev.key === "2")) { ev.preventDefault(); act("bracket_play", { side: b.playing === +ev.key - 1 ? null : +ev.key - 1 }); }
    else if (ev.code === "Space") { ev.preventDefault(); act("bracket_play", { side: null }); }
    else if (ev.key === "Escape" && ui.bracketBoard) { ui.bracketBoard = false; render(); }
    return;
  }
  if (ev.code === "Space") { ev.preventDefault(); handlers.pause(); }
  else if (ev.key === "ArrowRight" && !p.ended) {
    ev.preventDefault();
    if (p.step < 2) act("step", { step: p.step + 1 });
    else handlers.validate();
  } else if (ev.key === "ArrowLeft") { ev.preventDefault(); handlers.prev(); }
  else if (ev.key === "Escape" && ui.board) { ui.board = false; render(); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });

// ---------------------------------------------------------------------------
// Lecteur YouTube de l'hôte (caché derrière le vinyle)
// ---------------------------------------------------------------------------
let player = null, playerReady = false, loadedId = null, loadedRev = null;
function ensurePlayer() {
  if (window.YT || document.getElementById("yt-api")) return;
  const s = document.createElement("script");
  s.id = "yt-api";
  s.src = "https://www.youtube.com/iframe_api";
  document.head.appendChild(s);
  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player("yt", {
      width: 320, height: 180,
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, rel: 0 },
      events: {
        onReady: () => { playerReady = true; syncPlayer(null); },
        onError: () => videoBlocked(),
        onStateChange: (e) => {
          if (e.data === YT.PlayerState.PLAYING) videoPlaying();
          if (e.data === YT.PlayerState.PLAYING && ui.ytBlocked) { ui.ytBlocked = false; render(); }
        },
      },
    });
  };
}
function unlockAudio() { ensurePlayer(); }

// Lecture d'un son à la télé. Si YouTube refuse la vidéo hors de son site (erreur 101/150),
// on essaie les autres versions du titre, puis l'extrait Deezer en dernier recours.
const override = {}; // uid -> id YouTube qui marche, ou "audio:<url>"
const tried = {}; // uid -> ids déjà essayés
let target = null; // { uid, title, artist, duration, start, paused }
let fixing = null, persisted = {};
const audioEl = new Audio();
audioEl.preload = "auto";

function wanted() {
  const b = bk();
  if (state?.host && b) {
    const t = b.match && b.playing !== null ? (b.playing === 0 ? b.match.a : b.match.b) : null;
    return t ? { t, start: Math.max(state.game.start_at || 0, 30), rev: b.rev, paused: false } : null;
  }
  if (!state?.host || state.game.status !== "jeu" || !state.play || state.play.ended) return null;
  const t = state.play.current;
  return t ? { t, start: state.game.start_at || 0, rev: state.play.rev, paused: state.play.paused } : null;
}

function syncPlayer() {
  const w = wanted();
  const id = w ? override[w.t.uid] || w.t.youtube_id : null;
  if (!w || !id) {
    if (playerReady && loadedId) player.pauseVideo();
    audioEl.pause();
    target = null;
    return;
  }
  target = { ...w.t, start: w.start, paused: w.paused };
  const audio = id.startsWith("audio:");
  if (audio) {
    if (playerReady && loadedId) player.pauseVideo();
    if (id !== loadedId || w.rev !== loadedRev) {
      loadedId = id;
      loadedRev = w.rev;
      audioEl.src = id.slice(6);
      audioEl.currentTime = 0;
    }
    if (w.paused) audioEl.pause();
    else if (audioEl.paused) audioEl.play().catch(() => { ui.ytBlocked = true; render(); });
    return;
  }
  audioEl.pause();
  ensurePlayer();
  if (!playerReady) return;
  if (id !== loadedId || w.rev !== loadedRev) {
    loadedId = id;
    loadedRev = w.rev;
    player.loadVideoById({ videoId: id, startSeconds: w.start });
    if (!bk()) {
      // Le navigateur peut bloquer la lecture automatique : on propose un bouton.
      setTimeout(() => {
        const st = player.getPlayerState?.();
        if (loadedId === id && !fixing && st !== YT.PlayerState.PLAYING && st !== YT.PlayerState.BUFFERING && !state.play?.paused) { ui.ytBlocked = true; render(); }
      }, 2500);
    }
  }
  if (w.paused) player.pauseVideo();
  else if (player.getPlayerState?.() === YT.PlayerState.PAUSED) player.playVideo();
}

async function videoBlocked() {
  const t = target;
  if (!t || fixing === t.uid) return;
  fixing = t.uid;
  const done = tried[t.uid] ||= new Set();
  done.add(loadedId);
  try {
    if (!t._cands) {
      toast("Vidéo bloquée par YouTube, je cherche une autre version…");
      const r = await api("match", { artist: t.artist, title: t.title, duration: t.duration });
      t._cands = (r.candidates || r.cands || []).map((c) => c.id || c.youtube_id).filter(Boolean);
      target && target.uid === t.uid && (target._cands = t._cands);
    }
    const next = t._cands.find((x) => !done.has(x));
    if (next) {
      override[t.uid] = next;
    } else {
      const r = await api("find", { q: `${t.artist} ${t.title}` });
      const hit = (r.tracks || []).find((x) => x.preview_url);
      if (!hit) { toast("Aucune version lisible trouvée. Passe au son suivant.", true); return; }
      override[t.uid] = "audio:" + hit.preview_url;
      toast("Seul un extrait de 30 secondes est disponible pour ce son.");
    }
    loadedId = null;
  } catch {
    toast("Cette vidéo ne peut pas être lue ici. Passe au son suivant.", true);
  } finally {
    fixing = null;
    syncPlayer();
  }
}

function videoPlaying() {
  const t = target;
  const id = t && override[t.uid];
  // On retient la version qui marche, pour la playlist et les prochaines écoutes.
  if (id && !id.startsWith("audio:") && persisted[t.uid] !== id) {
    persisted[t.uid] = id;
    api("action", { type: "set_video", uid: t.uid, youtube_id: id, me: ui.me }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------
if (ROUTE === "archives") {
  render();
  api("archives").then((r) => { ui.history = r.history; render(); }).catch((e) => toast(e.message, true));
} else {
  render();
  poll();
  setInterval(poll, ROUTE === "host" ? 4000 : 3000);
}
