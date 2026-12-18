# 💿 Doud's Game

Le blind test entre potes : chacun ajoute en secret ses sons (top de l'année ou thème imposé),
puis on écoute la playlist mélangée et on devine qui a mis quoi.

## Pages

- **Jouer** (page d'accueil) : chaque joueur touche son prénom, puis colle un lien
  (Spotify, Deezer, YouTube, Apple Music, SoundCloud) ou tape simplement « artiste titre ».
  Pendant la partie, la page affiche le son en cours et le classement en direct.
- **Hôte** (protégée par mot de passe) : réglages de l'édition (thème, quota, bonus),
  suivi de la participation, lancement, puis écran de jeu pour la télé
  (vinyle → révéler le son → qui l'a mis → points → suivant).
- **Archives** : toutes les éditions passées avec scores et playlists.

## Déploiement (Streamlit Community Cloud)

1. Remplacer le contenu du dépôt GitHub par ces fichiers (`app.py`, `store.py`, `sources.py`,
   `requirements.txt`, `.streamlit/config.toml`, `.gitignore`).
2. Dans share.streamlit.io → l'app → **Settings → Secrets**, garder `BIN_ID` et `API_KEY`
   et **ajouter** `ADMIN_PASSWORD` (voir `.streamlit/secrets.toml.example`).
3. Les sons déjà dans le JSONBin (ancien format) sont repris automatiquement.

## Tester en local

```bash
pip install -r requirements.txt
streamlit run app.py
```

Sans secrets, l'app enregistre dans `partie_locale.json` et le mot de passe hôte est `admin`.
