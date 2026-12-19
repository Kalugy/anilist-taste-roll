# Taste Roll

Paste a public AniList profile URL or username and get one or two personalized anime recommendations.

The app reads the user's favorites, highest scores, genre/tag taste, and full anime list through AniList's public GraphQL API. Already-listed titles are excluded, and **Roll Again** draws fresh picks for the current session.

## Run locally

```bash
npm install
npm run build
NODE_ENV=production npm start
```

Then open [http://127.0.0.1:3000](http://127.0.0.1:3000). Use the **Try Karugy** chip to test with `https://anilist.co/user/Karugy/`.

For development with hot reload:

```bash
npm install
npm run dev
```

The Vite UI is on port 5173 and proxies `/api` to the backend on port 3000.

## Verify

With the production server running:

```bash
npm run verify
```
