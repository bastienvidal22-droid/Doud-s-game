# Doud's Game — version web (Netlify)

Nouvelle version de l'app, en ligne sur https://doud-s-game.netlify.app

- `public/` : l'interface (téléphone des joueurs, écran télé de l'hôte sur `/hote`, archives sur `/archives`)
- `netlify/edge-functions/api.ts` : l'API (`/api/state`, `/api/find`, `/api/match`, `/api/action`)
- `netlify/lib/sources.ts` : liens Spotify / Deezer / YouTube / Apple Music / SoundCloud, recherche Deezer et choix de la version audio officielle sur YouTube Music
- `netlify/lib/game.ts` : règles du jeu, scores, mot de passe hôte

Les données sont stockées dans Netlify Blobs (store `doud`, région `eu-central-1`).

## En local

```bash
npm install
npx netlify-cli dev
```

## Déployer

Si le projet Netlify est relié à ce dépôt, indiquer `web` comme dossier de base (base directory).
