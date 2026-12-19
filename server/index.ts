import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AniListError } from "./anilist.ts";
import { parseAnilistUsername } from "./parse.ts";
import { peekListedIds, recommendForUser } from "./recommend.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const dist = path.resolve(__dirname, "../dist");
const serveClient = process.env.NODE_ENV === "production";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/recommend", async (req, res) => {
  try {
    const input = typeof req.body?.input === "string" ? req.body.input : "";
    const count = req.body?.count === 1 ? 1 : 2;
    const excludeIds = Array.isArray(req.body?.excludeIds)
      ? req.body.excludeIds.filter((id: unknown) => Number.isInteger(id))
      : [];
    const username = parseAnilistUsername(input);
    const result = await recommendForUser({ username, count, excludeIds });
    res.json(result);
  } catch (error) {
    const status =
      error && typeof error === "object" && "status" in error
        ? Number((error as { status: number }).status) || 500
        : 500;
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code: string }).code)
        : "SERVER_ERROR";
    const message =
      error instanceof Error ? error.message : "Something went wrong.";
    res.status(status).json({ error: { code, message } });
  }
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
