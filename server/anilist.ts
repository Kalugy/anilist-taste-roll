const ANILIST_URL = "https://graphql.anilist.co";
const USER_AGENT = "TasteRoll/1.0 (AniList personalized recommendations)";

type GraphQLResponse<T> = {
  data?: T;
  errors?: { message: string; status?: number }[];
};

export class AniListError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = "ANILIST_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let chain: Promise<unknown> = Promise.resolve();
let remaining = 30;
let resetAt = 0;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function waitForBudget() {
  const now = Date.now();
  if (remaining <= 1 && resetAt > now) {
    await sleep(Math.min(resetAt - now + 250, 65_000));
  }
}

function readRateLimit(headers: Headers) {
  const remainingHeader = headers.get("x-ratelimit-remaining");
  const resetHeader = headers.get("x-ratelimit-reset");
  if (remainingHeader != null) remaining = Number(remainingHeader);
  if (resetHeader != null) resetAt = Number(resetHeader) * 1000;
}

async function postAniList<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await waitForBudget();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);

    let response: Response;
    try {
      response = await fetch(ANILIST_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": USER_AGENT,
        },
        body: JSON.stringify({ query, variables }),
        signal: controller.signal,
      });
    } catch {
      clearTimeout(timeout);
      if (attempt < 2) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      throw new AniListError(
        "Could not reach AniList. Try again in a moment.",
        502,
        "ANILIST_UNREACHABLE",
      );
    } finally {
      clearTimeout(timeout);
    }

    readRateLimit(response.headers);

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after") || "8");
      remaining = 0;
      if (attempt < 2) {
        await sleep(Math.min(Math.max(retryAfter, 2), 60) * 1000);
        continue;
      }
      throw new AniListError(
        "AniList is rate-limiting requests right now. Wait a minute and try again.",
        429,
        "RATE_LIMITED",
      );
    }

    let payload: GraphQLResponse<T>;
    try {
      payload = (await response.json()) as GraphQLResponse<T>;
    } catch {
      throw new AniListError("AniList returned an unreadable response.", 502);
    }

    const firstError = payload.errors?.[0];
    if (firstError) {
      const status = firstError.status ?? response.status;
      const message = firstError.message || "AniList request failed.";
      if (status === 404 || /not found/i.test(message)) {
        throw new AniListError(
          "No public AniList profile matched that username.",
          404,
          "NOT_FOUND",
        );
      }
      if (status === 403 || /private/i.test(message)) {
        throw new AniListError(
          "That AniList profile or list is private, so recommendations cannot be built from it.",
          403,
          "PRIVATE",
        );
      }
      throw new AniListError(message, status >= 400 ? status : 502);
    }

    if (!payload.data) {
      throw new AniListError("AniList returned an empty response.", 502);
    }

    return payload.data;
  }

  throw new AniListError("AniList request failed after retries.", 502);
}

export async function anilistQuery<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  return enqueue(() => postAniList<T>(query, variables));
}
