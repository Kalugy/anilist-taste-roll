import { parseAnilistUsername } from "./parse.js";
import { parseRecommendFilters } from "./filters.js";
import { popularNow, randomAnime } from "./discover.js";
import { recommendForUser } from "./recommend.js";
import { compareProfiles, compareUsernames } from "./compare.js";

export type ApiResult = {
  status: number;
  payload: unknown;
};

function errorResult(error: unknown): ApiResult {
  const status =
    error && typeof error === "object" && "status" in error
      ? Number((error as { status: number }).status) || 500
      : 500;
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code: string }).code)
      : "SERVER_ERROR";
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return { status, payload: { error: { code, message } } };
}

function asRecord(body: unknown): Record<string, unknown> {
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

export function healthPayload() {
  return { ok: true };
}

export async function recommendPayload(body: unknown): Promise<ApiResult> {
  try {
    const record = asRecord(body);
    const input = typeof record.input === "string" ? record.input : "";
    const count = record.count === 1 ? 1 : 2;
    const excludeIds = Array.isArray(record.excludeIds)
      ? record.excludeIds.filter((id: unknown) => Number.isInteger(id))
      : [];
    const filters = parseRecommendFilters(record);
    const mode = record.mode === "random" ? "random" : "taste";

    if (mode === "random") {
      const username = input.trim() ? parseAnilistUsername(input) : null;
      const result = await randomAnime({ username, excludeIds, filters });
      return { status: 200, payload: result };
    }

    const username = parseAnilistUsername(input);
    const result = await recommendForUser({ username, count, excludeIds, filters });
    return { status: 200, payload: { ...result, mode: "taste" } };
  } catch (error) {
    return errorResult(error);
  }
}

export async function popularPayload(body: unknown): Promise<ApiResult> {
  try {
    const filters = parseRecommendFilters(asRecord(body));
    const result = await popularNow(filters);
    return { status: 200, payload: result };
  } catch (error) {
    return errorResult(error);
  }
}

export async function comparePayload(body: unknown): Promise<ApiResult> {
  try {
    const record = asRecord(body);
    const personOne = typeof record.personOne === "string" ? record.personOne : "";
    const personTwo = typeof record.personTwo === "string" ? record.personTwo : "";
    const profile = typeof record.profile === "string" ? record.profile : "";
    const otherUsername = typeof record.otherUsername === "string" ? record.otherUsername : "";
    const result =
      profile || otherUsername
        ? await compareUsernames(profile, otherUsername)
        : await compareProfiles(personOne, personTwo);
    return { status: 200, payload: result };
  } catch (error) {
    return errorResult(error);
  }
}
