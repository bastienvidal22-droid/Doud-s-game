"""Transforme un lien (YouTube, Spotify, Deezer, Apple Music, SoundCloud) ou une
recherche texte en morceau jouable : titre, artiste, pochette et vidéo YouTube.

Aucune clé d'API n'est nécessaire : on utilise les points d'accès publics de
chaque plateforme, puis on retrouve le morceau sur YouTube pour la lecture.
"""

import html
import json
import re
from urllib.parse import parse_qs, urlparse

import requests

UA = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/126.0 Safari/537.36"
    ),
    "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
}
TIMEOUT = 8

SOURCE_LABELS = {
    "youtube": "YouTube",
    "spotify": "Spotify",
    "deezer": "Deezer",
    "apple": "Apple Music",
    "soundcloud": "SoundCloud",
}


class ResolveError(Exception):
    """Message lisible par les joueurs quand un lien ne peut pas être utilisé."""


def _get(url, params=None):
    r = requests.get(url, params=params, headers=UA, timeout=TIMEOUT)
    r.raise_for_status()
    return r


def new_track(**fields):
    track = {
        "title": "",
        "artist": "",
        "cover": "",
        "source": "",
        "source_url": "",
        "youtube_id": "",
        "spotify_id": "",
        "deezer_id": "",
        "preview_url": "",
        "soundcloud_url": "",
        "duration": 0,
    }
    track.update({k: v for k, v in fields.items() if v})
    return track


# --------------------------------------------------------------------------
# Reconnaissance des liens
# --------------------------------------------------------------------------
URL_RE = re.compile(r"https?://\S+")
YT_RE = re.compile(
    r"(?:youtube\.com/(?:watch\?(?:[^#\s]*&)?v=|shorts/|embed/|live/|v/)|youtu\.be/)"
    r"([A-Za-z0-9_-]{11})"
)
SPOTIFY_RE = re.compile(
    r"open\.spotify\.com/(?:intl-[a-z-]+/)?(track|album|playlist|artist|episode)/([A-Za-z0-9]{22})"
)
DEEZER_RE = re.compile(r"deezer\.com/(?:[a-z]{2}/)?(track|album|playlist|artist)/(\d+)")
SOUNDCLOUD_RE = re.compile(r"soundcloud\.com/[^/\s?]+/[^/\s?]+")
SHORT_HOSTS = (
    "spotify.link",
    "link.deezer.com",
    "deezer.page.link",
    "dzr.page.link",
    "on.soundcloud.com",
    "apple.co",
)

NOISE_RE = re.compile(
    r"\s*[\(\[][^\)\]]*(official|officiel|clip|video|vidéo|audio|lyric|paroles|"
    r"\bhd\b|4k|visuali[sz]er|remaster)[^\)\]]*[\)\]]",
    re.IGNORECASE,
)


def clean_title(title):
    return " ".join(NOISE_RE.sub("", title or "").split())


def resolve(text):
    """Lien collé (même au milieu d'un message de partage) -> morceau."""
    match = URL_RE.search(text or "")
    if not match:
        raise ResolveError(
            "Ce n'est pas un lien. Pour chercher par titre, utilise l'onglet « Rechercher »."
        )
    url = match.group(0).rstrip(").,;!»\"'")

    if any(host in url for host in SHORT_HOSTS):
        try:
            url = requests.get(url, headers=UA, timeout=TIMEOUT, allow_redirects=True).url
        except requests.RequestException:
            raise ResolveError("Impossible d'ouvrir ce lien court, colle plutôt le lien complet.")

    if m := YT_RE.search(url):
        return from_youtube(m.group(1), url)
    if m := SPOTIFY_RE.search(url):
        return from_spotify(m.group(1), m.group(2), url)
    if m := DEEZER_RE.search(url):
        return from_deezer(m.group(1), m.group(2))
    if "music.apple.com" in url or "itunes.apple.com" in url:
        return from_apple(url)
    if SOUNDCLOUD_RE.search(url):
        return from_soundcloud(url)
    raise ResolveError(
        "Plateforme non reconnue. Liens acceptés : YouTube, Spotify, Deezer, Apple Music, SoundCloud."
    )


# --------------------------------------------------------------------------
# Une fonction par plateforme
# --------------------------------------------------------------------------
def youtube_oembed(video_id):
    try:
        r = requests.get(
            "https://www.youtube.com/oembed",
            params={"url": f"https://www.youtube.com/watch?v={video_id}", "format": "json"},
            headers=UA,
            timeout=TIMEOUT,
        )
    except requests.RequestException:
        raise ResolveError("YouTube ne répond pas, réessaie dans un instant.")
    if r.status_code in (401, 403):
        raise ResolveError(
            "Cette vidéo ne peut pas être lue dans un lecteur intégré. Essaie une autre version "
            "(par exemple la version « Audio » ou « Topic »)."
        )
    if r.status_code != 200:
        raise ResolveError("Vidéo YouTube introuvable ou privée.")
    return r.json()


def from_youtube(video_id, url=""):
    meta = youtube_oembed(video_id)
    raw_title = clean_title(meta.get("title", ""))
    artist = (meta.get("author_name") or "").replace(" - Topic", "")
    artist = re.sub(r"VEVO$", "", artist).strip()
    title = raw_title
    if " - " in raw_title:
        artist, title = [p.strip() for p in raw_title.split(" - ", 1)]
    return new_track(
        title=title,
        artist=artist,
        cover=f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
        source="youtube",
        source_url=url or f"https://youtu.be/{video_id}",
        youtube_id=video_id,
    )


def _meta(page, prop):
    m = re.search(rf'<meta (?:property|name)="{re.escape(prop)}" content="([^"]*)"', page)
    return html.unescape(m.group(1)) if m else ""


def from_spotify(kind, spotify_id, url):
    if kind != "track":
        raise ResolveError("C'est un lien d'album ou de playlist : partage directement le titre.")
    title = artist = cover = ""
    duration = 0
    try:
        # Avec un navigateur classique Spotify renvoie une page vide (appli JS) :
        # on se présente comme un aperçu de lien pour obtenir les balises meta.
        page = requests.get(
            f"https://open.spotify.com/track/{spotify_id}",
            headers={"User-Agent": "facebookexternalhit/1.1"},
            timeout=TIMEOUT,
        ).text
        title = _meta(page, "og:title")
        artist = _meta(page, "music:musician_description") or _meta(page, "og:description").split(" · ")[0]
        cover = _meta(page, "og:image")
        duration = int(_meta(page, "music:duration") or 0)
    except requests.RequestException:
        pass
    if not title:
        try:
            data = _get("https://open.spotify.com/oembed", {"url": url}).json()
            title = data.get("title", "")
            cover = cover or data.get("thumbnail_url", "")
        except requests.RequestException:
            raise ResolveError("Spotify ne répond pas, réessaie dans un instant.")
    return new_track(
        title=title,
        artist=artist,
        cover=cover,
        source="spotify",
        source_url=f"https://open.spotify.com/track/{spotify_id}",
        spotify_id=spotify_id,
        duration=duration,
    )


def _deezer_to_track(d):
    return new_track(
        title=d.get("title", ""),
        artist=(d.get("artist") or {}).get("name", ""),
        cover=(d.get("album") or {}).get("cover_big") or (d.get("album") or {}).get("cover_medium", ""),
        source="deezer",
        source_url=d.get("link", ""),
        deezer_id=str(d.get("id", "")),
        duration=int(d.get("duration") or 0),
        preview_url=d.get("preview", ""),
    )


def from_deezer(kind, deezer_id):
    if kind != "track":
        raise ResolveError("C'est un lien d'album ou de playlist : partage directement le titre.")
    try:
        data = _get(f"https://api.deezer.com/track/{deezer_id}").json()
    except requests.RequestException:
        raise ResolveError("Deezer ne répond pas, réessaie dans un instant.")
    if "error" in data:
        raise ResolveError("Titre Deezer introuvable.")
    return _deezer_to_track(data)


def from_apple(url):
    parsed = urlparse(url)
    track_id = parse_qs(parsed.query).get("i", [""])[0]
    if not track_id:
        m = re.search(r"/song/(?:[^/]+/)?(\d+)", parsed.path)
        track_id = m.group(1) if m else ""
    if not track_id:
        raise ResolveError("C'est un lien d'album : dans Apple Music, partage directement le morceau.")
    country = (re.match(r"/([a-z]{2})/", parsed.path) or [None, "fr"])[1]
    try:
        results = _get(
            "https://itunes.apple.com/lookup", {"id": track_id, "country": country}
        ).json().get("results", [])
    except (requests.RequestException, ValueError):
        raise ResolveError("Apple Music ne répond pas, réessaie dans un instant.")
    if not results:
        raise ResolveError("Morceau Apple Music introuvable.")
    r = results[0]
    return new_track(
        title=r.get("trackName", ""),
        artist=r.get("artistName", ""),
        cover=(r.get("artworkUrl100") or "").replace("100x100", "600x600"),
        source="apple",
        source_url=r.get("trackViewUrl", url),
        preview_url=r.get("previewUrl", ""),
        duration=int((r.get("trackTimeMillis") or 0) / 1000),
    )


def from_soundcloud(url):
    try:
        data = _get("https://soundcloud.com/oembed", {"url": url, "format": "json"}).json()
    except requests.RequestException:
        raise ResolveError("Morceau SoundCloud introuvable ou privé.")
    artist = data.get("author_name", "")
    title = data.get("title", "")
    if artist and title.endswith(f" by {artist}"):
        title = title[: -len(f" by {artist}")]
    return new_track(
        title=title,
        artist=artist,
        cover=data.get("thumbnail_url", ""),
        source="soundcloud",
        source_url=url,
        soundcloud_url=url,
    )


# --------------------------------------------------------------------------
# Recherche et correspondance YouTube
# --------------------------------------------------------------------------
def search(query, limit=6):
    """Recherche texte (catalogue Deezer, sans compte)."""
    if not (query or "").strip():
        return []
    try:
        data = _get("https://api.deezer.com/search", {"q": query, "limit": limit}).json()
    except requests.RequestException:
        raise ResolveError("La recherche ne répond pas, réessaie dans un instant.")
    return [_deezer_to_track(d) for d in data.get("data", [])]


QUERY_NOISE_RE = re.compile(
    r"\s*[\(\[][^\)\]]*(feat|ft\.|radio edit|edit|version|remaster|mix)[^\)\]]*[\)\]]",
    re.IGNORECASE,
)
# Mots qui signalent une autre version que l'originale (sauf s'ils sont dans le vrai titre).
BAD_WORDS = {
    "live": 4, "cover": 5, "remix": 4, "karaoke": 6, "karaoké": 6, "reaction": 6, "réaction": 6,
    "8d": 6, "slowed": 6, "sped": 6, "nightcore": 6, "instrumental": 5, "acoustic": 3,
    "acoustique": 3, "extended": 3, "longue": 3, "1 hour": 6, "1 heure": 6, "tutorial": 6,
    "piano": 3, "concert": 4, "mix": 2, "lyrics": 2, "paroles": 2, "parodie": 6, "clean": 2,
}


def _norm(text):
    text = (text or "").casefold()
    text = re.sub(r"[^\w\s]", " ", text)
    return " ".join(text.split())


def _seconds(length):
    try:
        parts = [int(p) for p in (length or "").split(":")]
    except ValueError:
        return 0
    total = 0
    for p in parts:
        total = total * 60 + p
    return total


def _walk_videos(node, out):
    if isinstance(node, dict):
        v = node.get("videoRenderer")
        if v and v.get("videoId"):
            runs = (v.get("longBylineText") or v.get("ownerText") or {}).get("runs") or [{}]
            out.append({
                "id": v["videoId"],
                "title": "".join(r.get("text", "") for r in (v.get("title") or {}).get("runs", [])),
                "channel": runs[0].get("text", ""),
                "length": (v.get("lengthText") or {}).get("simpleText", ""),
                "verified": bool(v.get("ownerBadges")),
            })
        for child in node.values():
            _walk_videos(child, out)
    elif isinstance(node, list):
        for child in node:
            _walk_videos(child, out)


def youtube_search(query):
    """Résultats de recherche YouTube (sans clé d'API) : id, titre, chaîne, durée."""
    try:
        page = requests.get(
            "https://www.youtube.com/results",
            params={"search_query": query, "hl": "fr", "gl": "FR"},
            headers={**UA, "Cookie": "CONSENT=YES+1; SOCS=CAI"},
            timeout=TIMEOUT,
        ).text
    except requests.RequestException:
        return []
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", page, re.S)
    videos = []
    if m:
        try:
            _walk_videos(json.loads(m.group(1)), videos)
        except ValueError:
            pass
    if not videos:  # page inattendue : on se rabat sur les identifiants bruts
        ids = re.findall(r'"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"', page)
        videos = [{"id": i, "title": "", "channel": "", "length": "", "verified": False} for i in ids]
    seen, unique = set(), []
    for v in videos:
        if v["id"] not in seen:
            seen.add(v["id"])
            unique.append(v)
    return unique[:12]


YTMUSIC_SONGS_FILTER = "EgWKAQIIAWoQEAMQBBAJEAoQBRAREBAQFQ%3D%3D"


SONG_LABELS = {"titre", "song"}
VIDEO_LABELS = {"vidéo", "video"}
OTHER_LABELS = {"artiste", "artist", "album", "single", "ep", "playlist", "profil", "profile",
                "épisode", "episode", "podcast"}


def _music_entry(video_id, title, subtitle, songs_only):
    meta = [m.strip() for m in subtitle.split("•")]
    label = meta[0].casefold() if meta else ""
    if label in OTHER_LABELS:
        return None
    is_song = songs_only or label in SONG_LABELS
    if label in SONG_LABELS | VIDEO_LABELS:
        meta = meta[1:]
    length = meta[-1] if meta and re.fullmatch(r"\d+:\d{2}(:\d{2})?", meta[-1]) else ""
    return {"id": video_id, "title": title, "channel": meta[0] if meta else "",
            "length": length, "verified": is_song, "music": is_song}


def _walk_music(node, out, songs_only):
    if isinstance(node, dict):
        card = node.get("musicCardShelfRenderer")  # « meilleur résultat » en haut de la recherche
        if card:
            runs = (card.get("title") or {}).get("runs") or [{}]
            video_id = ((card.get("onTap") or runs[0].get("navigationEndpoint") or {})
                        .get("watchEndpoint") or {}).get("videoId")
            subtitle = "".join(r.get("text", "") for r in (card.get("subtitle") or {}).get("runs", []))
            entry = video_id and _music_entry(video_id, "".join(r.get("text", "") for r in runs),
                                              subtitle, songs_only)
            if entry:
                out.append(entry)
        item = node.get("musicResponsiveListItemRenderer")
        if item:
            video_id = (item.get("playlistItemData") or {}).get("videoId")
            cols = [
                "".join(r.get("text", "") for r in
                        (c.get("musicResponsiveListItemFlexColumnRenderer") or {}).get("text", {}).get("runs", []))
                for c in item.get("flexColumns", [])
            ]
            if video_id and len(cols) >= 2:
                entry = _music_entry(video_id, cols[0], cols[1], songs_only)
                if entry:
                    out.append(entry)
        for child in node.values():
            _walk_music(child, out, songs_only)
    elif isinstance(node, list):
        for child in node:
            _walk_music(child, out, songs_only)


def _ytmusic_request(query, songs_only):
    body = {
        "context": {"client": {"clientName": "WEB_REMIX", "clientVersion": "1.20241211.01.00",
                               "hl": "fr", "gl": "FR"}},
        "query": query,
    }
    if songs_only:
        body["params"] = requests.utils.unquote(YTMUSIC_SONGS_FILTER)
    r = requests.post(
        "https://music.youtube.com/youtubei/v1/search?prettyPrint=false",
        json=body,
        headers={**UA, "Origin": "https://music.youtube.com", "Referer": "https://music.youtube.com/"},
        timeout=TIMEOUT,
    )
    r.raise_for_status()
    found = []
    _walk_music(r.json(), found, songs_only)
    return found


def ytmusic_search(query):
    """Titres YouTube Music (version audio officielle de l'album), sans clé d'API.

    La recherche filtrée « titres » revient vide depuis certains serveurs (dont Streamlit
    Cloud) : on se rabat alors sur la recherche générale, dont on garde titres et vidéos.
    """
    for songs_only in (True, False):
        try:
            found = _ytmusic_request(query, songs_only)
        except (requests.RequestException, ValueError):
            found = []
        if any(v["music"] for v in found):
            return found[:10]
    return []


def _score(video, artist, title, duration, rank):
    v_title, v_channel = _norm(video["title"]), _norm(video["channel"])
    want_title, want_artist = _norm(QUERY_NOISE_RE.sub("", title)), _norm(artist)
    score = 3 - 0.4 * rank
    words = [w for w in want_title.split() if len(w) > 1] or want_title.split()
    if words:
        score += 4 * sum(w in v_title for w in words) / len(words)
    main_artist = _norm(re.split(r",|&| feat| ft\.| x ", artist or "", flags=re.I)[0])
    if main_artist and main_artist.replace(" ", "") in v_channel.replace(" ", ""):
        score += 5
    elif main_artist and main_artist in v_title:
        score += 1.5
    if v_channel.endswith("topic") or "vevo" in v_channel:
        score += 2
    if video.get("music"):
        score += 4  # version audio officielle : la même que sur Spotify/Deezer, sans intro de clip
    elif video.get("verified"):
        score += 1.5
    for word, malus in BAD_WORDS.items():
        if re.search(rf"\b{re.escape(word)}\b", v_title) and word not in want_title:
            score -= malus
    length = _seconds(video.get("length"))
    if duration and not length and video.get("music"):
        score += 2  # durée non affichée : un titre officiel a celle de l'album
    if duration and length:
        gap = abs(length - duration)
        # Les clips ont souvent une intro : un écart modéré reste acceptable.
        score += 3 if gap <= 4 else 2 if gap <= 12 else 0.5 if gap <= 45 else -2 if gap <= 90 else -5
    return score


def _looks_like_album_track(video, artist, title):
    """Signature d'un titre audio officiel publié par YouTube Music (chaîne « Artiste - Topic ») :
    le titre de la vidéo est juste le nom du morceau, et la chaîne est celle de l'artiste."""
    raw = _norm(video.get("title", ""))
    want_raw = _norm(title)
    if any(re.search(rf"\b{re.escape(w)}\b", raw) and w not in want_raw for w in BAD_WORDS):
        return False  # remix, live, reprise… : pas la version de l'album
    v_title = _norm(QUERY_NOISE_RE.sub("", video.get("title", "")))
    want = _norm(QUERY_NOISE_RE.sub("", title or ""))
    main_artist = _norm(re.split(r",|&| feat| ft\.| x ", artist or "", flags=re.I)[0]).replace(" ", "")
    channel = _norm(video.get("channel", "")).replace(" topic", "").replace(" ", "")
    return bool(want) and v_title == want and bool(main_artist) and main_artist in channel


def youtube_candidates(artist, title, duration=0):
    """Vidéos YouTube classées de la plus probable à la moins probable."""
    clean = QUERY_NOISE_RE.sub("", title or "").strip()
    query = f"{artist} {clean}".strip()
    if not query:
        return []
    pools = [ytmusic_search(query), youtube_search(query),
             youtube_search(f'{query} "Provided to YouTube by"')]
    scored = []
    for pool in pools:
        for i, v in enumerate(pool):
            if not v.get("music") and _looks_like_album_track(v, artist, title):
                v = {**v, "music": True}
            scored.append((_score(v, artist, title, duration, i), v))
    seen, ranked = set(), []
    for _, v in sorted(scored, key=lambda sv: -sv[0]):
        if v["id"] not in seen:
            seen.add(v["id"])
            ranked.append(v)
    return ranked


def find_youtube(artist, title, duration=0):
    candidates = youtube_candidates(artist, title, duration)
    return candidates[0]["id"] if candidates else ""


def complete(track):
    """Choisit la meilleure vidéo YouTube et garde quelques alternatives à proposer."""
    if track.get("youtube_id"):
        return track
    candidates = youtube_candidates(track.get("artist", ""), track.get("title", ""), track.get("duration", 0))
    if candidates:
        track["youtube_id"] = candidates[0]["id"]
        track["yt_options"] = candidates[:6]
    return track


def is_playable(track):
    return any(
        track.get(k) for k in ("youtube_id", "spotify_id", "soundcloud_url", "preview_url")
    )
