"""Transforme un lien (YouTube, Spotify, Deezer, Apple Music, SoundCloud) ou une
recherche texte en morceau jouable : titre, artiste, pochette et vidéo YouTube.

Aucune clé d'API n'est nécessaire : on utilise les points d'accès publics de
chaque plateforme, puis on retrouve le morceau sur YouTube pour la lecture.
"""

import html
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
    )


def _deezer_to_track(d):
    return new_track(
        title=d.get("title", ""),
        artist=(d.get("artist") or {}).get("name", ""),
        cover=(d.get("album") or {}).get("cover_big") or (d.get("album") or {}).get("cover_medium", ""),
        source="deezer",
        source_url=d.get("link", ""),
        deezer_id=str(d.get("id", "")),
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


def find_youtube(artist, title):
    """Premier résultat YouTube pour « artiste titre » (sans clé d'API)."""
    query = f"{artist} {title}".strip()
    if not query:
        return ""
    try:
        page = _get("https://www.youtube.com/results", {"search_query": query}).text
    except requests.RequestException:
        return ""
    m = re.search(r'"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"', page)
    return m.group(1) if m else ""


def complete(track):
    """Ajoute une vidéo YouTube aux morceaux qui n'en ont pas encore."""
    if not track.get("youtube_id"):
        track["youtube_id"] = find_youtube(track.get("artist", ""), track.get("title", ""))
    return track


def is_playable(track):
    return any(
        track.get(k) for k in ("youtube_id", "spotify_id", "soundcloud_url", "preview_url")
    )
