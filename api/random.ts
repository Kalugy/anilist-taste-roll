import { recommendPayload } from "../server/handler.js";

type VercelRequest = {
  method?: string;
  body?: unknown;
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.status(204).json({});
    return;
  }
  if (req.method && req.method !== "POST") {
    res.status(405).json({ error: { message: "Method not allowed." } });
    return;
  }

  const body = parseBody(req.body);
  const payload =
    body && typeof body === "object" ? { ...(body as Record<string, unknown>), mode: "random" } : { mode: "random" };
  const result = await recommendPayload(payload);
  res.status(result.status).json(result.payload);
}
