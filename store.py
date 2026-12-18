"""Données de la partie : lecture/écriture (JSONBin ou fichier local) et règles du jeu."""

import hashlib
import hmac
import json
import os
import random
from datetime import datetime

import requests
import streamlit as st

import sources


def _secret(name):
    try:
        return st.secrets[name]
    except Exception:
        return None


BIN_ID, API_KEY = _secret("BIN_ID"), _secret("API_KEY")
CLOUD = bool(BIN_ID and API_KEY)
# Optionnel : sinon le mot de passe hôte est créé depuis l'app et stocké (haché) dans les données.
ADMIN_PASSWORD = _secret("ADMIN_PASSWORD")
LOCAL_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "partie_locale.json")
BIN_URL = f"https://api.jsonbin.io/v3/b/{BIN_ID}"


# --------------------------------------------------------------------------
# Lecture / écriture
# --------------------------------------------------------------------------
def _read_raw():
    if CLOUD:
        r = requests.get(
            f"{BIN_URL}/latest",
            headers={"X-Master-Key": API_KEY, "X-Bin-Meta": "false"},
            timeout=10,
        )
        r.raise_for_status()
        return r.json()
    if os.path.exists(LOCAL_FILE):
        with open(LOCAL_FILE, encoding="utf-8") as f:
            return json.load(f)
    return {}


def _write_raw(data):
    if CLOUD:
        r = requests.put(
            BIN_URL,
            json=data,
            headers={"X-Master-Key": API_KEY, "Content-Type": "application/json"},
            timeout=10,
        )
        return r.status_code in (200, 201, 204)
    with open(LOCAL_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    return True


def norm_name(name):
    name = " ".join(str(name or "").split())
    return name[:1].upper() + name[1:]


def default_game():
    return {
        "title": f"Doud's Game {datetime.now().year}",
        "mode": "top",  # "top" = plus écoutés de l'année, "theme" = thème imposé
        "theme": "",
        "max_per_player": 0,  # 0 = illimité
        "status": "collecte",  # "collecte" ou "jeu"
        "start_at": 0,  # secondes sautées au début de chaque son
        "bonus": True,  # +1 pour le propriétaire si personne ne trouve
    }


def normalize(raw):
    """Met les données au format v2 et convertit l'ancien format (playlist_data)."""
    raw = raw if isinstance(raw, dict) else {}
    tracks = raw.get("tracks")
    if tracks is None:  # ancienne version : [{"user", "id", "link"}]
        tracks = []
        for i, item in enumerate(raw.get("playlist_data") or []):
            if isinstance(item, dict) and item.get("id") and item.get("setup") != "temp":
                tracks.append(
                    sources.new_track(
                        source="youtube",
                        source_url=item.get("link", ""),
                        youtube_id=item["id"],
                        cover=f"https://i.ytimg.com/vi/{item['id']}/hqdefault.jpg",
                    )
                    | {"uid": f"v1-{i}-{item['id']}", "user": norm_name(item.get("user", "?"))}
                )
    return {
        "version": 2,
        "game": {**default_game(), **(raw.get("game") or {})},
        "tracks": tracks,
        "players": raw.get("players") or [],
        "play": raw.get("play"),
        "history": raw.get("history") or [],
        "host_hash": raw.get("host_hash") or "",
    }


@st.cache_data(ttl=6, show_spinner=False)
def _load_cached():
    # Cache partagé par tous les téléphones : au plus une lecture JSONBin toutes les 6 s.
    return normalize(_read_raw())


def load(fresh=False):
    try:
        return normalize(_read_raw()) if fresh else _load_cached()
    except Exception as e:
        st.error(f"Impossible de lire la partie ({e}). Réessaie dans un instant.")
        st.stop()


def mutate(change):
    """Relit l'état le plus récent, applique `change`, sauvegarde.

    Relire juste avant d'écrire évite d'écraser un son ajouté au même moment par
    un autre joueur. `change` renvoie un message d'erreur, ou None si tout va bien.
    """
    data = load(fresh=True)
    error = change(data)
    if error:
        return error
    if not _write_raw(data):
        return "La sauvegarde a échoué (vérifie la clé JSONBin)."
    _load_cached.clear()
    return None


# --------------------------------------------------------------------------
# Mot de passe hôte
# --------------------------------------------------------------------------
def _hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 120_000).hex()


def host_password_exists(data):
    return bool(ADMIN_PASSWORD or data.get("host_hash"))


def check_host_password(data, password):
    if ADMIN_PASSWORD:
        return hmac.compare_digest(password, str(ADMIN_PASSWORD))
    salt, _, digest = (data.get("host_hash") or "").partition("$")
    return bool(digest) and hmac.compare_digest(_hash(password, salt), digest)


def set_host_password(data, password):
    salt = os.urandom(8).hex()
    data["host_hash"] = f"{salt}${_hash(password, salt)}"


# --------------------------------------------------------------------------
# Règles du jeu
# --------------------------------------------------------------------------
def players_of(data):
    seen = {}
    for name in list(data["players"]) + [t["user"] for t in data["tracks"]]:
        seen.setdefault(name.casefold(), name)
    return sorted(seen.values(), key=str.casefold)


def find_player(name, players):
    for p in players:
        if p.casefold() == name.casefold():
            return p
    return name


def add_player(data, name):
    if name.casefold() not in {p.casefold() for p in players_of(data)}:
        data["players"].append(name)


def add_track(data, me, track):
    if data["game"]["status"] != "collecte":
        return "La partie a déjà commencé, les ajouts sont fermés."
    mine = [t for t in data["tracks"] if t["user"] == me]
    limit = int(data["game"]["max_per_player"])
    if limit and len(mine) >= limit:
        return f"Tu as déjà tes {limit} sons : retires-en un pour en ajouter un autre."

    def key(t):
        return (t.get("title", "").casefold().strip(), t.get("artist", "").casefold().strip())

    for t in data["tracks"]:
        same_video = track.get("youtube_id") and t.get("youtube_id") == track["youtube_id"]
        same_song = key(track)[0] and key(t) == key(track)
        if same_video or same_song:
            if t["user"] == me:
                return "Tu as déjà ajouté ce son."
            return "Quelqu'un a déjà mis ce son 👀 Choisis-en un autre !"
    track = {k: v for k, v in track.items() if k != "yt_options"}
    data["tracks"].append(
        {**track, "uid": os.urandom(5).hex(), "user": me,
         "added_at": datetime.now().isoformat(timespec="seconds")}
    )
    add_player(data, me)


def remove_track(data, uid):
    data["tracks"] = [t for t in data["tracks"] if t["uid"] != uid]


def smart_shuffle(tracks):
    """Mélange en évitant deux sons du même joueur à la suite quand c'est possible."""
    best, best_score = [], None
    for _ in range(300):
        order = tracks[:]
        random.shuffle(order)
        score = sum(a["user"] == b["user"] for a, b in zip(order, order[1:]))
        if best_score is None or score < best_score:
            best, best_score = order, score
        if score == 0:
            break
    return [t["uid"] for t in best]


def start_game(data):
    data["game"]["status"] = "jeu"
    data["play"] = {"order": smart_shuffle(data["tracks"]), "index": 0, "found": {}}


def resume_game(data):
    """Reprend la partie ; les sons ajoutés pendant la pause passent à la fin."""
    known = set(data["play"]["order"])
    data["play"]["order"] += smart_shuffle([t for t in data["tracks"] if t["uid"] not in known])
    data["game"]["status"] = "jeu"


def compute_scores(data):
    scores = {p: 0 for p in players_of(data)}
    by_uid = {t["uid"]: t for t in data["tracks"]}
    for uid, names in ((data.get("play") or {}).get("found") or {}).items():
        track = by_uid.get(uid)
        if not track:
            continue
        winners = [n for n in names if n != track["user"]]
        for n in winners:
            scores[n] = scores.get(n, 0) + 1
        if not winners and data["game"].get("bonus"):
            scores[track["user"]] = scores.get(track["user"], 0) + 1
    return sorted(scores.items(), key=lambda kv: (-kv[1], kv[0].casefold()))


def archive_edition(data):
    play = data.get("play") or {"order": []}
    by_uid = {t["uid"]: t for t in data["tracks"]}
    ordered = [by_uid[u] for u in play["order"] if u in by_uid]
    found = play.get("found", {})
    data["history"].insert(0, {
        "title": data["game"]["title"],
        "mode": data["game"]["mode"],
        "theme": data["game"]["theme"],
        "date": datetime.now().strftime("%d/%m/%Y"),
        "scores": compute_scores(data),
        "tracks": [
            {**{k: t.get(k, "") for k in ("title", "artist", "user", "youtube_id", "cover")},
             "found_by": [n for n in found.get(t["uid"], []) if n != t["user"]]}
            for t in ordered
        ],
    })
    data.update(tracks=[], play=None)
    data["game"].update(status="collecte", title=f"Doud's Game {datetime.now().year + 1}")


def youtube_playlist_url(tracks):
    ids = [t["youtube_id"] for t in tracks if t.get("youtube_id")][:50]
    return "https://www.youtube.com/watch_videos?video_ids=" + ",".join(ids) if ids else ""
