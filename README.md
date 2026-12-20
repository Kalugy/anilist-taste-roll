# Taste Roll

Paste a public AniList profile URL or username and get one or two personalized anime recommendations.

The app reads the user's favorites, highest scores, genre/tag taste, and full anime list through AniList's public GraphQL API. Already-listed titles are excluded, and **Roll Again** draws fresh picks for the current session. Release year and genre/topic filters can narrow the roll while keeping recommendations tied to the profile's taste.

**Random Dice** ignores taste weighting and can be used with or without a profile. **Popular Now** lists currently trending AniList titles. Both still respect active year and genre/topic filters.

**Compare with friends** lives at `/comparison-with-friends`. Paste two AniList profile URLs and the app scores how much of each person's liked or completed anime overlaps. The same page also accepts your profile and another AniList username, then ranks the shared titles and lists the anime both people rated high.

Local development still uses the Express server. Vercel deployments use `api/health.ts`, `api/recommend.ts`, `api/random.ts`, `api/popular.ts`, and `api/compare.ts`.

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

## Security

A review of the code and config found no credentials, API keys, tokens, or other secrets. Nothing sensitive is filtered, and the code is safe to keep public. The app calls AniList's public GraphQL API and does not use an API key.

## Verify

With the production server running:

```bash
npm run verify
```
