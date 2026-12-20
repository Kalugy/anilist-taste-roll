import { popularPayload } from "../server/handler.js";

type VercelRequest = {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
};

type VercelResponse = {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
};

function parseBody(body: unknown) {
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      return {};
    }
  }
  return body ?? {};
}

function queryValue(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.status(204).json({});
    return;
  }

  if (req.method === "GET") {
    const genres = queryValue(req.query?.genres)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const topics = queryValue(req.query?.topics)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const result = await popularPayload({
      yearFilter: queryValue(req.query?.yearFilter) || "any",
      genres,
      topics,
    });
    res.status(result.status).json(result.payload);
    return;
  }

  if (req.method && req.method !== "POST") {
    res.status(405).json({ error: { message: "Method not allowed." } });
    return;
  }

  const result = await popularPayload(parseBody(req.body));
  res.status(result.status).json(result.payload);
}
