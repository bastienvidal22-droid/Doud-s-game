import html
import json

import requests
import streamlit as st
import streamlit.components.v1 as components

import sources
import store

st.set_page_config(page_title="Doud's Game", page_icon="💿", layout="centered")

ACCENT = "#FF5733"
VIOLET = "#8B5CF6"

st.markdown(
    f"""
<style>
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&display=swap');
div.block-container {{ padding-top: 3.2rem; padding-bottom: 4rem; max-width: 720px; }}
footer {{ visibility: hidden; }}

.hero {{ text-align: center; padding: 26px 18px 20px; border-radius: 22px; margin-bottom: 22px;
        background: radial-gradient(120% 140% at 50% 0%, #3b2154 0%, #1b1724 60%);
        border: 1px solid #2e2840; }}
.hero .eyebrow {{ font-size: .78em; letter-spacing: .18em; text-transform: uppercase; color: #a99bc4; }}
.hero .name {{ font-family: 'Space Grotesk', sans-serif; font-size: 2.3em; font-weight: 700;
              line-height: 1.1; margin: 6px 0 10px; color: #fff; }}
.hero .rule {{ display: inline-block; background: {ACCENT}22; color: #ffb39e; border: 1px solid {ACCENT}55;
              padding: 6px 14px; border-radius: 999px; font-weight: 600; }}
.hero .stats {{ margin-top: 12px; color: #b8b0c9; font-size: .92em; }}
.hero .stats b {{ color: #fff; }}

.step {{ font-family: 'Space Grotesk', sans-serif; font-size: 1.25em; font-weight: 700; margin: 18px 0 6px; }}
.step .num {{ display: inline-flex; width: 28px; height: 28px; border-radius: 50%; background: {ACCENT};
             color: #fff; align-items: center; justify-content: center; font-size: .8em; margin-right: 8px; }}
.muted {{ color: #9d97ad; font-size: .9em; }}
.platforms {{ color: #8a849a; font-size: .8em; text-align: center; margin-top: -4px; }}

.chips {{ display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 4px; }}
.chip {{ background: #221e2d; border: 1px solid #353046; border-radius: 999px; padding: 4px 12px;
        font-size: .85em; color: #cfc9dc; }}
.chip.ok {{ border-color: #2f8f5b; color: #9be3b8; }}

.track {{ display: flex; gap: 14px; align-items: center; background: #1E1B26; border: 1px solid #2a2635;
         border-radius: 14px; padding: 10px; margin: 4px 0; }}
.track img, .track .nocover {{ width: 58px; height: 58px; border-radius: 9px; object-fit: cover; flex-shrink: 0;
         background: #2a2635; display: flex; align-items: center; justify-content: center; font-size: 26px; }}
.track .t {{ font-weight: 700; color: #fff; line-height: 1.25; }}
.track .a {{ color: #b8b0c9; font-size: .9em; }}
.track .s {{ color: #7f7891; font-size: .76em; margin-top: 2px; }}
.track.big {{ flex-direction: column; text-align: center; padding: 22px; }}
.track.big img {{ width: 190px; height: 190px; border-radius: 14px; box-shadow: 0 12px 40px #0009; }}
.track.big .t {{ font-size: 1.5em; margin-top: 6px; }}
.track.big .a {{ font-size: 1.1em; }}

.who {{ text-align: center; font-family: 'Space Grotesk', sans-serif; font-size: 2.6em; font-weight: 700;
       color: #4ade80; margin: 8px 0 4px; }}
.live {{ text-align: center; padding: 30px 10px; }}
.live .n {{ font-family: 'Space Grotesk', sans-serif; font-size: 3.4em; font-weight: 700; color: #fff; }}
.board {{ background: #1E1B26; border: 1px solid #2a2635; border-radius: 14px; padding: 6px 14px; }}
.board .row {{ display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid #2a2635; }}
.board .row:last-child {{ border-bottom: 0; }}
.podium {{ display: flex; align-items: flex-end; justify-content: center; gap: 10px; margin: 10px 0 24px; }}
.podium div {{ width: 30%; text-align: center; border-radius: 12px 12px 0 0; padding: 10px 4px;
              background: linear-gradient(180deg, {VIOLET}, #3b2154); color: #fff; font-weight: 700; }}
.podium .p1 {{ height: 150px; background: linear-gradient(180deg, {ACCENT}, #7a2a17); }}
.podium .p2 {{ height: 120px; }} .podium .p3 {{ height: 105px; }}
.podium span {{ display: block; font-size: 1.8em; }}
</style>
""",
    unsafe_allow_html=True,
)

ss = st.session_state
ss.setdefault("is_host", False)
ss.setdefault("pending", None)
ss.setdefault("results", [])
ss.setdefault("me", st.query_params.get("joueur"))
ss.setdefault("step", {})


def esc(text):
    return html.escape(str(text or ""))


def run(change, success=None):
    """Applique un changement aux données partagées puis rafraîchit l'écran."""
    error = store.mutate(change)
    if error:
        st.error(error)
        return
    if success:
        st.toast(success)
    st.rerun()


# --------------------------------------------------------------------------
# Accès aux plateformes (mis en cache)
# --------------------------------------------------------------------------
@st.cache_data(ttl=3600, show_spinner=False)
def resolve_link(link):
    return sources.complete(sources.resolve(link))


@st.cache_data(ttl=3600, show_spinner=False)
def search_tracks(query):
    return sources.search(query)


@st.cache_data(ttl=86400, show_spinner=False)
def complete_track(track_json):
    return sources.complete(json.loads(track_json))


@st.cache_data(ttl=86400, show_spinner=False)
def youtube_meta(video_id):
    try:
        t = sources.from_youtube(video_id)
        return t["title"], t["artist"]
    except Exception:
        return "", ""


def with_meta(track):
    """Complète le titre des sons importés de l'ancienne version (lien YouTube seul)."""
    if not track.get("title") and track.get("youtube_id"):
        title, artist = youtube_meta(track["youtube_id"])
        track = {**track, "title": title, "artist": artist}
    return track


# --------------------------------------------------------------------------
# Composants visuels
# --------------------------------------------------------------------------
def track_card(track, note="", big=False):
    track = with_meta(track)
    cover = track.get("cover")
    img = f'<img src="{esc(cover)}">' if cover else '<div class="nocover">🎵</div>'
    note = note or sources.SOURCE_LABELS.get(track.get("source"), "")
    st.markdown(
        f'<div class="track {"big" if big else ""}">{img}<div>'
        f'<div class="t">{esc(track.get("title") or "Titre inconnu")}</div>'
        f'<div class="a">{esc(track.get("artist"))}</div>'
        f'<div class="s">{esc(note)}</div></div></div>',
        unsafe_allow_html=True,
    )


def hero(data, eyebrow="Le blind test entre potes"):
    game = data["game"]
    if game["mode"] == "theme" and game["theme"]:
        rule = f"🎯 Thème : {game['theme']}"
    else:
        rule = "🎧 Tes sons les plus écoutés de l'année"
    quota = int(game["max_per_player"])
    n_tracks, n_players = len(data["tracks"]), len(store.players_of(data))
    stats = f"<b>{n_tracks}</b> son{'s' if n_tracks != 1 else ''} · <b>{n_players}</b> joueur{'s' if n_players != 1 else ''}"
    if quota:
        stats += f" · {quota} son{'s' if quota > 1 else ''} max par personne"
    st.markdown(
        f'<div class="hero"><div class="eyebrow">{esc(eyebrow)}</div>'
        f'<div class="name">{esc(game["title"])}</div>'
        f'<div class="rule">{esc(rule)}</div><div class="stats">{stats}</div></div>',
        unsafe_allow_html=True,
    )


def step_title(num, text):
    st.markdown(f'<div class="step"><span class="num">{num}</span>{esc(text)}</div>', unsafe_allow_html=True)


def scoreboard(scores):
    medals = ["🥇", "🥈", "🥉"]
    rows = "".join(
        f'<div class="row"><span>{medals[i] if i < 3 else f"{i + 1}."} {esc(name)}</span>'
        f'<b>{pts} pt{"s" if pts > 1 else ""}</b></div>'
        for i, (name, pts) in enumerate(scores)
    )
    st.markdown(f'<div class="board">{rows}</div>', unsafe_allow_html=True)


def podium(scores):
    top = scores[:3]
    if not top:
        return
    slots = [(top[1], "p2") if len(top) > 1 else None, (top[0], "p1"), (top[2], "p3") if len(top) > 2 else None]
    medal = {"p1": "🥇", "p2": "🥈", "p3": "🥉"}
    cols = "".join(
        f'<div class="{c}"><span>{medal[c]}</span>{esc(n)}<br>{p} pt{"s" if p > 1 else ""}</div>'
        for (n, p), c in (s for s in slots if s)
    )
    st.markdown(f'<div class="podium">{cols}</div>', unsafe_allow_html=True)


def recap(data, order):
    by_uid = {t["uid"]: t for t in data["tracks"]}
    found = (data.get("play") or {}).get("found", {})
    for i, uid in enumerate(order, 1):
        t = by_uid[uid]
        winners = [n for n in found.get(uid, []) if n != t["user"]]
        track_card(t, f"#{i} · mis par {t['user']} · trouvé par {', '.join(winners) or 'personne'}")
    url = store.youtube_playlist_url([by_uid[u] for u in order])
    if url:
        st.link_button("▶️ Réécouter toute la playlist sur YouTube", url, use_container_width=True)


# ==========================================================================
# PAGE JOUEUR
# ==========================================================================
def set_me(name):
    ss.me = name
    st.query_params["joueur"] = name
    st.rerun()


def identity(players):
    step_title(1, "C'est qui ?")
    if players:
        pick = st.pills("Touche ton prénom", players, selection_mode="single", key="pick_me")
        if pick:
            set_me(pick)
    with st.form("new_player", border=False):
        c1, c2 = st.columns([4, 1], vertical_alignment="bottom")
        label = "Pas dans la liste ? Écris ton prénom" if players else "Ton prénom"
        name = c1.text_input(label, placeholder="ex. Bastien")
        if c2.form_submit_button("OK", type="primary", use_container_width=True) and name.strip():
            set_me(store.find_player(store.norm_name(name), players))


def pending_block(me):
    track = ss.pending
    st.markdown('<div class="muted">C\'est bien celui-là ?</div>', unsafe_allow_html=True)
    track_card(track, big=True)
    playable = sources.is_playable(track)
    if track.get("youtube_id"):
        chosen = next((v for v in track.get("yt_options", []) if v["id"] == track["youtube_id"]), {})
        kind = "version audio YouTube Music" if chosen.get("music") else "vidéo YouTube"
        st.markdown(f'<div class="muted">🎧 Ce qui passera pendant la partie ({kind}) :</div>', unsafe_allow_html=True)
        st.video(f"https://www.youtube.com/watch?v={track['youtube_id']}")
    elif not playable:
        st.warning("Impossible de trouver une version jouable de ce son. Choisis une version ci-dessous.")
    version_picker(track)
    c1, c2 = st.columns(2)
    if c1.button("✅ Oui, je l'ajoute", type="primary", use_container_width=True, disabled=not playable):
        error = store.mutate(lambda d: store.add_track(d, me, track))
        if error:
            st.error(error)
        else:
            ss.pending, ss.results = None, []
            st.toast("Son ajouté, motus 🤫")
            st.rerun()
    if c2.button("↩️ Non, autre chose", use_container_width=True):
        ss.pending = None
        st.rerun()


def version_picker(track):
    """Permet de choisir une autre vidéo YouTube si la version trouvée n'est pas la bonne."""
    others = [v for v in track.get("yt_options", []) if v["id"] != track.get("youtube_id")]
    with st.expander("🔁 Pas la bonne version ?", expanded=not track.get("youtube_id")):
        for v in others[:5]:
            c1, c2 = st.columns([5, 1], vertical_alignment="center")
            with c1:
                track_card(
                    {"title": v["title"], "artist": v["channel"],
                     "cover": f"https://i.ytimg.com/vi/{v['id']}/mqdefault.jpg"},
                    " · ".join(x for x in ["🎵 YouTube Music" if v.get("music") else "🎬 Clip YouTube",
                                           v.get("length", "")] if x),
                )
            if c2.button("Celle-ci", key=f"yt-{v['id']}", use_container_width=True):
                ss.pending = {**track, "youtube_id": v["id"]}
                st.rerun()
        with st.form("yt_link", clear_on_submit=True, border=False):
            c1, c2 = st.columns([4, 1], vertical_alignment="bottom")
            link = c1.text_input("Ou colle le lien YouTube de la bonne version", placeholder="https://youtu.be/…")
            if c2.form_submit_button("OK", use_container_width=True) and link:
                m = sources.YT_RE.search(link)
                if not m:
                    st.error("Ce n'est pas un lien YouTube.")
                else:
                    try:
                        sources.youtube_oembed(m.group(1))
                        ss.pending = {**track, "youtube_id": m.group(1)}
                        st.rerun()
                    except sources.ResolveError as e:
                        st.error(str(e))


def add_block():
    with st.form("add", clear_on_submit=True, border=False):
        query = st.text_input(
            "Ajoute un son",
            placeholder="Colle un lien ou tape un titre…",
            label_visibility="collapsed",
        )
        go = st.form_submit_button("Trouver le son 🔎", type="primary", use_container_width=True)
    st.markdown(
        '<div class="platforms">Spotify · Deezer · YouTube · Apple Music · SoundCloud · ou juste « artiste titre »</div>',
        unsafe_allow_html=True,
    )
    if go and query.strip():
        query = query.strip()
        with st.spinner("Je cherche…"):
            try:
                if sources.URL_RE.search(query):
                    ss.pending, ss.results = resolve_link(query), []
                    st.rerun()
                ss.results = search_tracks(query)
                if not ss.results:
                    st.warning("Aucun résultat, essaie avec l'artiste et le titre.")
            except sources.ResolveError as e:
                st.error(str(e))
            except requests.RequestException:
                st.error("La plateforme ne répond pas, réessaie dans un instant.")

    if ss.results:
        st.markdown('<div class="muted">Choisis le bon :</div>', unsafe_allow_html=True)
        for i, t in enumerate(ss.results):
            c1, c2 = st.columns([5, 1], vertical_alignment="center")
            with c1:
                track_card(t, " ")
            if c2.button("Choisir", key=f"pick-{i}", use_container_width=True):
                with st.spinner("Je prépare le son…"):
                    ss.pending = complete_track(json.dumps(t))
                ss.results = []
                st.rerun()


def diagnostic():
    """TEMPORAIRE : teste plusieurs variantes de requête YouTube Music depuis le serveur."""
    import json as _json
    url = "https://music.youtube.com/youtubei/v1/search?prettyPrint=false"
    hdr = {**sources.UA, "Origin": "https://music.youtube.com", "Referer": "https://music.youtube.com/"}
    q = "Daft Punk One More Time"
    filt = requests.utils.unquote(sources.YTMUSIC_SONGS_FILTER)

    def ctx(version="1.20241211.01.00", gl="FR", visitor=None):
        c = {"clientName": "WEB_REMIX", "clientVersion": version, "hl": "fr", "gl": gl}
        if visitor:
            c["visitorData"] = visitor
        return {"client": c}

    def show(label, body, headers=hdr):
        try:
            r = requests.post(url, json=body, headers=headers, timeout=10)
            songs = []
            try:
                sources._walk_music(r.json(), songs)
                keys = list(r.json().keys())
            except ValueError:
                keys = []
            st.write(f"**{label}** → {r.status_code}, {len(r.text)} o, {len(songs)} titres, clés {keys}")
            if not songs:
                st.text(r.text[:600])
            return r
        except Exception as e:
            st.write(label, repr(e))

    r = show("A actuel", {"context": ctx(), "query": q, "params": filt})
    visitor = None
    try:
        visitor = r.json()["responseContext"]["visitorData"]
    except Exception:
        pass
    show("B visitorData", {"context": ctx(visitor=visitor), "query": q, "params": filt})
    show("C sans filtre", {"context": ctx(), "query": q})
    show("D version 2025", {"context": ctx("1.20250610.01.00"), "query": q, "params": filt})
    show("E gl US", {"context": ctx(gl="US"), "query": q, "params": filt})
    show("F en-tête visitor", {"context": ctx(visitor=visitor), "query": q, "params": filt},
         {**hdr, "X-Goog-Visitor-Id": visitor or "", "X-Youtube-Client-Name": "67",
          "X-Youtube-Client-Version": "1.20241211.01.00"})


def page_player():
    if st.query_params.get("diag") == "ytm":
        diagnostic()
        return
    data = store.load()
    game = data["game"]
    players = store.players_of(data)

    if game["status"] == "jeu":
        live_view()
        return

    hero(data)
    me = ss.me
    if not me:
        identity(players)
        return

    mine = [t for t in data["tracks"] if t["user"] == me]
    quota = int(game["max_per_player"])

    c1, c2 = st.columns([4, 1], vertical_alignment="center")
    c1.markdown(f"#### Salut {esc(me)} 👋")
    if c2.button("Pas moi", use_container_width=True):
        ss.me, ss.pending, ss.results = None, None, []
        ss.pop("pick_me", None)
        st.query_params.clear()
        st.rerun()

    step_title(2, "Ajoute tes sons")
    if quota:
        st.progress(min(1.0, len(mine) / quota), text=f"{len(mine)} / {quota} sons ajoutés")
    if quota and len(mine) >= quota:
        st.success("C'est complet pour toi 🎉 Retire un son ci-dessous si tu changes d'avis.")
    elif ss.pending:
        pending_block(me)
    else:
        add_block()

    if mine:
        step_title(3, f"Tes sons ({len(mine)})")
        st.markdown('<div class="muted">Toi seul les vois ici. Garde le secret 🤫</div>', unsafe_allow_html=True)
        for t in mine:
            c1, c2 = st.columns([6, 1], vertical_alignment="center")
            with c1:
                track_card(t)
            if c2.button("✕", key=f"del-{t['uid']}", help="Retirer ce son", use_container_width=True):
                run(lambda d, u=t["uid"]: store.remove_track(d, u), "Son retiré")

    st.divider()
    counts = {p: sum(t["user"] == p for t in data["tracks"]) for p in players}
    chips = "".join(
        f'<span class="chip {"ok" if counts[p] else ""}">{"✓ " if counts[p] else ""}{esc(p)}</span>' for p in players
    )
    st.markdown(f'<div class="muted">Déjà dans la partie</div><div class="chips">{chips}</div>', unsafe_allow_html=True)
    st.caption("💡 Ton prénom est dans le lien de cette page : ajoute-la à tes favoris pour revenir directement.")


@st.fragment(run_every=6)
def live_view():
    """Écran des téléphones pendant la partie, rafraîchi automatiquement."""
    data = store.load()
    if data["game"]["status"] != "jeu":
        st.rerun()
    play = data.get("play") or {"order": [], "index": 0}
    by_uid = {t["uid"] for t in data["tracks"]}
    order = [u for u in play["order"] if u in by_uid]
    idx = play.get("index", 0)
    scores = store.compute_scores(data)
    finished = idx >= len(order)
    hero(data, "Partie terminée" if finished else "Partie en cours")
    if finished:
        st.markdown("### 🏁 C'est fini !")
        podium(scores)
        with st.expander("Qui avait mis quoi ?", expanded=True):
            recap(data, order)
        return
    st.markdown(
        f'<div class="live"><div class="muted">Son en cours</div><div class="n">{idx + 1} / {len(order)}</div>'
        f'<div class="muted">Écoute, devine, et crie ton pronostic à voix haute 🗣️</div></div>',
        unsafe_allow_html=True,
    )
    st.progress(idx / max(1, len(order)))
    if any(p for _, p in scores):
        st.markdown("#### 🏆 Classement")
        scoreboard(scores)


# ==========================================================================
# PAGE HÔTE
# ==========================================================================
def host_login():
    st.markdown('<div class="hero"><div class="eyebrow">Espace hôte</div><div class="name">🎛️ Animer la partie</div></div>',
                unsafe_allow_html=True)
    data = store.load()
    if not store.host_password_exists(data):
        st.info("Première visite : crée le mot de passe de l'espace hôte. Garde-le pour toi !")
        with st.form("create_pw", border=False):
            pw = st.text_input("Nouveau mot de passe hôte", type="password")
            pw2 = st.text_input("Confirme le mot de passe", type="password")
            if st.form_submit_button("Créer et entrer", type="primary", use_container_width=True):
                if len(pw) < 4:
                    st.error("Choisis au moins 4 caractères.")
                elif pw != pw2:
                    st.error("Les deux mots de passe ne sont pas identiques.")
                else:

                    def create(d):
                        if store.host_password_exists(d):
                            return "Un mot de passe hôte vient d'être créé, recharge la page."
                        store.set_host_password(d, pw)

                    error = store.mutate(create)
                    if error:
                        st.error(error)
                    else:
                        ss.is_host = True
                        st.rerun()
        return
    with st.form("login", border=False):
        pw = st.text_input("Mot de passe hôte", type="password")
        if st.form_submit_button("Entrer", type="primary", use_container_width=True):
            if store.check_host_password(store.load(fresh=True), pw):
                ss.is_host = True
                st.rerun()
            st.error("Mot de passe incorrect")


def prep_screen(data):
    game = data["game"]
    players = store.players_of(data)
    hero(data, "Espace hôte · préparation")

    tab_launch, tab_settings, tab_tracks = st.tabs(["🚀 Lancer", "⚙️ Réglages", f"🎵 Sons ({len(data['tracks'])})"])

    with tab_launch:
        host = st.context.headers.get("host", "")
        if host:
            st.markdown('<div class="muted">Lien à envoyer aux joueurs</div>', unsafe_allow_html=True)
            st.code(f"https://{host}/" if "localhost" not in host else f"http://{host}/", language=None)

        counts = {p: sum(t["user"] == p for t in data["tracks"]) for p in players}
        if players:
            st.markdown('<div class="muted">Participation</div>', unsafe_allow_html=True)
            st.markdown(
                '<div class="chips">' + "".join(
                    f'<span class="chip {"ok" if counts[p] else ""}">{esc(p)} · {counts[p]}</span>' for p in players
                ) + "</div>",
                unsafe_allow_html=True,
            )
            missing = [p for p in players if not counts[p]]
            if missing:
                st.caption(f"Pas encore de son : {', '.join(missing)}")

        st.write("")
        play = data.get("play")
        resumable = bool(play) and 0 < play.get("index", 0) < len(play.get("order", []))
        if len(data["tracks"]) < 2:
            st.info("Il faut au moins 2 sons pour lancer la partie.")
        else:
            if resumable:
                if st.button(f"▶️ Reprendre la partie (son {play['index'] + 1})", type="primary",
                             use_container_width=True):
                    run(store.resume_game)
            if st.button(
                "🔄 Nouveau tirage depuis le début" if resumable else f"🚀 Lancer la partie ({len(data['tracks'])} sons)",
                type="secondary" if resumable else "primary",
                use_container_width=True,
            ):
                ss.step, ss.ballooned = {}, False
                run(store.start_game)
            st.caption("Branche l'ordi sur la télé ou une enceinte : cet écran devient l'écran de jeu.")

    with tab_settings:
        with st.form("settings", border=False):
            title = st.text_input("Nom de l'édition", game["title"])
            mode = st.radio(
                "Règle du jeu",
                ["top", "theme"],
                index=0 if game["mode"] == "top" else 1,
                format_func=lambda m: "🎧 Sons les plus écoutés de l'année" if m == "top" else "🎯 Thème imposé",
                horizontal=True,
            )
            theme = st.text_input("Thème", game["theme"], placeholder="ex. Un son qui te rappelle l'été 2016")
            c1, c2 = st.columns(2)
            quota = c1.number_input("Sons max par joueur (0 = illimité)", 0, 50, int(game["max_per_player"]))
            start_at = c2.number_input("Sauter le début des sons (s)", 0, 180, int(game["start_at"]),
                                       help="Pratique pour passer les intros et arriver plus vite au refrain.")
            bonus = st.toggle("Point bonus au propriétaire si personne ne trouve", bool(game["bonus"]))
            if st.form_submit_button("Enregistrer", type="primary", use_container_width=True):

                def save(d):
                    d["game"].update(title=title.strip() or game["title"], mode=mode, theme=theme.strip(),
                                     max_per_player=int(quota), start_at=int(start_at), bonus=bonus)

                run(save, "Réglages enregistrés")

        if not store.ADMIN_PASSWORD:
            with st.expander("🔑 Changer le mot de passe hôte"):
                with st.form("change_pw", border=False):
                    new_pw = st.text_input("Nouveau mot de passe", type="password")
                    if st.form_submit_button("Changer") and new_pw:
                        if len(new_pw) < 4:
                            st.error("Choisis au moins 4 caractères.")
                        else:
                            run(lambda d: store.set_host_password(d, new_pw), "Mot de passe changé")

    with tab_tracks:
        st.caption("Les propriétaires restent cachés, pour que tu puisses jouer aussi. Retire ici un son illisible.")
        for t in data["tracks"]:
            c1, c2 = st.columns([6, 1], vertical_alignment="center")
            with c1:
                track_card(t)
            if c2.button("✕", key=f"adm-{t['uid']}", use_container_width=True):
                run(lambda d, u=t["uid"]: store.remove_track(d, u), "Son retiré")
        with st.expander("⚠️ Vider l'édition"):
            sure = st.checkbox("Je confirme : supprimer tous les sons et joueurs de l'édition en cours")
            if st.button("Vider", disabled=not sure):

                def wipe(d):
                    d.update(tracks=[], players=[], play=None)
                    d["game"]["status"] = "collecte"

                run(wipe, "Édition vidée")

    st.write("")
    if st.button("Quitter l'espace hôte"):
        ss.is_host = False
        st.rerun()


def media_html(track, position, total, start_at):
    """Lecteur caché sous un vinyle. Son contenu ne change pas pendant les étapes de
    révélation, pour que Streamlit garde le même lecteur et que la musique ne coupe pas."""
    if track.get("youtube_id"):
        media = (f'<iframe src="https://www.youtube.com/embed/{esc(track["youtube_id"])}?autoplay=1&rel=0'
                 f'&playsinline=1&start={int(start_at)}" allow="autoplay; encrypted-media"></iframe>')
    elif track.get("spotify_id"):
        media = (f'<iframe src="https://open.spotify.com/embed/track/{esc(track["spotify_id"])}" '
                 'allow="autoplay; encrypted-media"></iframe>')
    elif track.get("soundcloud_url"):
        url = requests.utils.quote(track["soundcloud_url"], safe="")
        media = f'<iframe allow="autoplay" src="https://w.soundcloud.com/player/?auto_play=true&url={url}"></iframe>'
    else:
        media = f'<audio src="{esc(track.get("preview_url"))}" autoplay></audio>'
    return f"""
<style>
  body {{ margin: 0; font-family: 'Space Grotesk', system-ui, sans-serif; }}
  .wrap {{ position: relative; height: 300px; border-radius: 22px; overflow: hidden; background: #000; }}
  iframe {{ position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }}
  .mask {{ position: absolute; inset: 0; pointer-events: none; display: flex; align-items: center;
          justify-content: center; gap: 36px;
          background: radial-gradient(120% 140% at 30% 20%, #3b2154 0%, #14121a 65%); }}
  .vinyl {{ width: 200px; height: 200px; border-radius: 50%; animation: spin 2.6s linear infinite;
           background: repeating-radial-gradient(circle, #0c0c0f 0 3px, #1c1c22 3px 5px);
           display: flex; align-items: center; justify-content: center; box-shadow: 0 0 60px #000c; }}
  .vinyl::after {{ content: ''; width: 66px; height: 66px; border-radius: 50%;
                  background: radial-gradient(circle, #14121a 0 5px, {ACCENT} 6px); }}
  @keyframes spin {{ to {{ transform: rotate(360deg); }} }}
  .txt {{ color: #fff; }}
  .txt .k {{ color: #a99bc4; letter-spacing: .2em; font-size: 13px; text-transform: uppercase; }}
  .txt .n {{ font-size: 64px; font-weight: 700; line-height: 1; }}
  .txt .q {{ color: #ffb39e; font-size: 18px; margin-top: 8px; }}
</style>
<div class="wrap">{media}
  <div class="mask"><div class="vinyl"></div>
    <div class="txt"><div class="k">Son</div><div class="n">{position}<span style="font-size:28px;color:#7f7891"> / {total}</span></div>
    <div class="q">Qui a mis ce son ?</div></div></div>
</div>
"""


def game_screen(data):
    st.markdown("<style>div.block-container { max-width: 980px; padding-top: 2.4rem; }</style>",
                unsafe_allow_html=True)
    game = data["game"]
    play = data.get("play") or {"order": [], "index": 0, "found": {}}
    by_uid = {t["uid"]: t for t in data["tracks"]}
    order = [u for u in play["order"] if u in by_uid]
    idx = play.get("index", 0)
    players = store.players_of(data)
    scores = store.compute_scores(data)

    if idx >= len(order):
        end_screen(data, order, scores)
        return

    track = with_meta(by_uid[order[idx]])
    uid = track["uid"]
    step = ss.step.get(uid, 0)

    top1, top2 = st.columns([5, 1], vertical_alignment="center")
    top1.progress((idx + 1) / len(order), text=f"{game['title']} · son {idx + 1} sur {len(order)}")
    with top2.popover("🏆", use_container_width=True):
        scoreboard(scores)

    components.html(media_html(track, idx + 1, len(order), game["start_at"]), height=304)
    st.caption("Clique sur le vinyle pour mettre en pause ou relancer le son.")

    if step == 0:
        c1, c2 = st.columns(2)
        if c1.button("🎵 Révéler le son", use_container_width=True):
            ss.step[uid] = 1
            st.rerun()
        if c2.button("👤 Qui l'a mis ?", type="primary", use_container_width=True):
            ss.step[uid] = 2
            st.rerun()
    if step >= 1:
        track_card(track, big=True)
    if step == 1:
        if st.button("👤 Qui l'a mis ?", type="primary", use_container_width=True):
            ss.step[uid] = 2
            st.rerun()
    if step >= 2:
        st.markdown(f'<div class="who">C\'est {esc(track["user"])} !</div>', unsafe_allow_html=True)
        with st.form(f"score-{uid}", border=False):
            st.markdown('<div class="muted" style="text-align:center">Qui avait trouvé ?</div>',
                        unsafe_allow_html=True)
            winners = st.pills(
                "Qui avait trouvé ?",
                [p for p in players if p != track["user"]],
                selection_mode="multi",
                default=[p for p in play["found"].get(uid, []) if p in players and p != track["user"]],
                label_visibility="collapsed",
            )
            label = "Valider et son suivant ➜" if idx + 1 < len(order) else "Valider et voir les résultats 🏁"
            if st.form_submit_button(label, type="primary", use_container_width=True):

                def validate(d):
                    d["play"]["found"][uid] = list(winners or [])
                    d["play"]["index"] = idx + 1

                run(validate)

    st.write("")
    c1, c2, c3 = st.columns(3)
    if c1.button("⏮️ Précédent", use_container_width=True, disabled=idx == 0):
        run(lambda d: d["play"].update(index=idx - 1))
    if c2.button("⏭️ Passer", use_container_width=True, help="Son suivant sans compter de points"):
        run(lambda d: d["play"].update(index=idx + 1))
    if c3.button("⏸️ Pause", use_container_width=True, help="Retour à la préparation, la partie reste sauvegardée"):
        run(lambda d: d["game"].update(status="collecte"))


def end_screen(data, order, scores):
    if not ss.get("ballooned"):
        st.balloons()
        ss.ballooned = True
    st.markdown('<div class="who" style="color:#fff">🏁 Fin de la partie !</div>', unsafe_allow_html=True)
    podium(scores)
    scoreboard(scores)
    st.markdown("#### Qui avait mis quoi")
    recap(data, order)
    st.divider()
    c1, c2 = st.columns(2)
    if c1.button("📦 Archiver et préparer la prochaine édition", type="primary", use_container_width=True):
        run(store.archive_edition, "Édition archivée dans les archives")
    if c2.button("↩️ Revenir au dernier son", use_container_width=True):
        run(lambda d: d["play"].update(index=max(0, len(order) - 1)))


def page_host():
    if not ss.is_host:
        host_login()
        return
    data = store.load()
    if data["game"]["status"] == "jeu":
        game_screen(data)
    else:
        prep_screen(data)


# ==========================================================================
# PAGE ARCHIVES
# ==========================================================================
def page_archives():
    data = store.load()
    st.markdown('<div class="hero"><div class="eyebrow">Toutes les éditions</div>'
                '<div class="name">📜 Archives</div></div>', unsafe_allow_html=True)
    if not data["history"]:
        st.info("Aucune édition archivée pour l'instant. Elles apparaîtront ici à la fin de chaque partie.")
        return
    for ed in data["history"]:
        winner = ed["scores"][0][0] if ed.get("scores") else "?"
        theme = f" · « {ed['theme']} »" if ed.get("mode") == "theme" and ed.get("theme") else ""
        with st.expander(f"{ed['title']} — {ed['date']}{theme} · 🏆 {winner}"):
            if ed.get("scores"):
                scoreboard([tuple(s) for s in ed["scores"]])
            st.write("")
            for t in ed["tracks"]:
                found = ", ".join(t.get("found_by") or []) or "personne"
                track_card(t, f"mis par {t['user']} · trouvé par {found}")
            url = store.youtube_playlist_url(ed["tracks"])
            if url:
                st.link_button("▶️ Réécouter sur YouTube", url, use_container_width=True)


# ==========================================================================
# NAVIGATION
# ==========================================================================
nav = st.navigation(
    [
        st.Page(page_player, title="Jouer", icon="🎧", default=True),
        st.Page(page_host, title="Hôte", icon="🎛️", url_path="hote"),
        st.Page(page_archives, title="Archives", icon="📜", url_path="archives"),
    ],
    position="top",
)
nav.run()
