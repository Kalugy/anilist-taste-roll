import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AniListError } from "./anilist.js";
import { comparePayload, healthPayload, popularPayload, recommendPayload } from "./handler.js";
import { peekListedIds } from "./recommend.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const dist = path.resolve(__dirname, "../dist");
const serveClient = process.env.NODE_ENV === "production";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

app.get("/api/health", (_req, res) => {
  res.json(healthPayload());
});

app.post("/api/recommend", async (req, res) => {
  const result = await recommendPayload(req.body);
  res.status(result.status).json(result.payload);
});

app.post("/api/random", async (req, res) => {
  const result = await recommendPayload({ ...(req.body || {}), mode: "random" });
  res.status(result.status).json(result.payload);
});

app.get("/api/popular", async (req, res) => {
  const genres = typeof req.query.genres === "string" ? req.query.genres.split(",") : [];
  const topics = typeof req.query.topics === "string" ? req.query.topics.split(",") : [];
  const result = await popularPayload({
    yearFilter: req.query.yearFilter,
    genres,
    topics,
  });
  res.status(result.status).json(result.payload);
});

app.post("/api/popular", async (req, res) => {
  const result = await popularPayload(req.body);
  res.status(result.status).json(result.payload);
});

app.post("/api/compare", async (req, res) => {
  const result = await comparePayload(req.body);
  res.status(result.status).json(result.payload);
});

app.get("/api/debug/listed/:username", (req, res) => {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEBUG !== "1") {
    res.status(404).json({ error: { message: "Not found" } });
    return;
  }
  const ids = peekListedIds(req.params.username);
  res.json({ ids });
});

if (serveClient) {
  app.use(express.static(dist));
  app.get("/{*path}", (_req, res) => {
    res.sendFile(path.join(dist, "index.html"));
  });
}

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    const message = error instanceof Error ? error.message : "Server error";
    const status = error instanceof AniListError ? error.status : 500;
    res.status(status).json({ error: { message } });
  },
);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Taste Roll listening on http://127.0.0.1:${PORT}`);
});
