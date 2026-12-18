# 💿 Doud's Game

Le blind test entre potes : chacun ajoute en secret ses sons (top de l'année ou thème imposé),
puis on écoute la playlist mélangée et on devine qui a mis quoi.

## Pages

- **Jouer** (page d'accueil) : chaque joueur touche son prénom, puis colle un lien
  (Spotify, Deezer, YouTube, Apple Music, SoundCloud) ou tape simplement « artiste titre ».
  La version jouée vient en priorité de YouTube Music (audio officiel de l'album), sinon d'un clip YouTube,
  choisie en comparant artiste, titre, chaîne et durée ;
  « Pas la bonne version ? » permet d'en choisir une autre ou de coller son propre lien.
  Pendant la partie, la page affiche le son en cours et le classement en direct.
- **Hôte** (protégée par mot de passe) : réglages de l'édition (thème, quota, bonus),
  suivi de la participation, lancement, puis écran de jeu pour la télé
  (vinyle → révéler le son → qui l'a mis → points → suivant).
- **Archives** : toutes les éditions passées avec scores et playlists.

## Déploiement (Streamlit Community Cloud)

1. Remplacer le contenu du dépôt GitHub par ces fichiers (`app.py`, `store.py`, `sources.py`,
   `requirements.txt`, `.streamlit/config.toml`, `.gitignore`).
2. Dans share.streamlit.io → l'app → **Settings → Secrets**, garder `BIN_ID` et `API_KEY`.
   Le mot de passe hôte se crée directement dans l'app, à la première visite de la page **Hôte**
   (il est stocké haché dans le JSONBin). `ADMIN_PASSWORD` dans les secrets reste possible et prime.
3. Les sons déjà dans le JSONBin (ancien format) sont repris automatiquement.

## Tester en local

```bash
pip install -r requirements.txt
streamlit run app.py
```

Sans secrets, l'app enregistre dans `partie_locale.json`.

## Nouvelle version web

La nouvelle version (Netlify) est dans le dossier [`web/`](web/) et en ligne sur https://doud-s-game.netlify.app
