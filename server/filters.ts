import type { AnimeMedia } from "./types.js";

export const ANILIST_GENRES = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Fantasy",
  "Horror",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
] as const;

export type YearFilter =
  | { kind: "any" }
  | { kind: "recent" }
  | { kind: "year"; year: number };

export type RecommendFilters = {
  year: YearFilter;
  genres: string[];
  topics: string[];
};

const GENRE_SET = new Set<string>(ANILIST_GENRES);
const MIN_YEAR = 1940;

export function currentYear(now = new Date()): number {
  return now.getFullYear();
}

export function parseYearFilter(raw: unknown, now = new Date()): YearFilter {
  if (raw == null || raw === "" || raw === "any") return { kind: "any" };
  if (raw === "recent" || raw === "last" || raw === "last-year") {
    return { kind: "recent" };
  }
  const year = typeof raw === "number" ? raw : Number(String(raw).trim());
  const maxYear = currentYear(now) + 1;
  if (!Number.isInteger(year) || year < MIN_YEAR || year > maxYear) {
    throw Object.assign(new Error("Choose a valid release year."), {
      status: 400,
      code: "INVALID_YEAR",
    });
  }
  return { kind: "year", year };
}

function cleanLabels(raw: unknown, limit: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const value = item.trim().replace(/\s+/g, " ");
    if (!value || value.length > 40) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(value);
    if (labels.length >= limit) break;
  }
  return labels;
}

export function parseRecommendFilters(
  body: {
    yearFilter?: unknown;
    genres?: unknown;
    topics?: unknown;
  },
  now = new Date(),
): RecommendFilters {
  const genres = cleanLabels(body.genres, 8).filter((genre) => GENRE_SET.has(genre));
  const topics = cleanLabels(body.topics, 5);
  return {
    year: parseYearFilter(body.yearFilter, now),
    genres,
    topics,
  };
}

export function mediaYear(media: AnimeMedia): number | null {
  return media.seasonYear ?? media.startDate?.year ?? null;
}

function startDateValue(media: AnimeMedia): Date | null {
  const year = media.startDate?.year ?? media.seasonYear;
  if (!year) return null;
  const month = media.startDate?.month ?? 1;
  const day = media.startDate?.day ?? 1;
  return new Date(Date.UTC(year, month - 1, day));
}

export function matchesYear(
  media: AnimeMedia,
  filter: YearFilter,
  now = new Date(),
): boolean {
  if (filter.kind === "any") return true;
  const year = mediaYear(media);
  if (filter.kind === "year") return year === filter.year;

  const thisYear = currentYear(now);
  if (year === thisYear || year === thisYear - 1) return true;

  const started = startDateValue(media);
  if (!started) return false;
  const cutoff = new Date(now);
  cutoff.setFullYear(cutoff.getFullYear() - 1);
  return started >= cutoff;
}

export function matchesGenres(media: AnimeMedia, genres: string[]): boolean {
  if (genres.length === 0) return true;
  const set = new Set(media.genres || []);
  return genres.some((genre) => set.has(genre));
}

export function matchesTopics(media: AnimeMedia, topics: string[]): boolean {
  if (topics.length === 0) return true;
  const genres = new Set((media.genres || []).map((genre) => genre.toLowerCase()));
  const tags = new Set(
    (media.tags || [])
      .filter((tag) => !tag.isMediaSpoiler)
      .map((tag) => tag.name.toLowerCase()),
  );
  return topics.some((topic) => {
    const key = topic.toLowerCase();
    return genres.has(key) || tags.has(key);
  });
}

export function matchesFilters(
  media: AnimeMedia,
  filters: RecommendFilters,
  now = new Date(),
): boolean {
  return (
    matchesYear(media, filters.year, now) &&
    matchesGenres(media, filters.genres) &&
    matchesTopics(media, filters.topics)
  );
}

export function filtersAreActive(filters: RecommendFilters): boolean {
  return (
    filters.year.kind !== "any" ||
    filters.genres.length > 0 ||
    filters.topics.length > 0
  );
}

export function describeFilters(filters: RecommendFilters, now = new Date()): string {
  const parts: string[] = [];
  if (filters.year.kind === "recent") {
    parts.push(`${currentYear(now) - 1}–${currentYear(now)}`);
  } else if (filters.year.kind === "year") {
    parts.push(String(filters.year.year));
  }
  if (filters.genres.length > 0) parts.push(filters.genres.join(" / "));
  if (filters.topics.length > 0) parts.push(filters.topics.join(" / "));
  return parts.join(" · ");
}

export function emptyFilterMessage(
  profileName: string,
  filters: RecommendFilters,
  exhausted: boolean,
  now = new Date(),
): string {
  const label = describeFilters(filters, now);
  if (exhausted) {
    return label
      ? `You've rolled through the unseen ${label} matches for ${profileName}. Change a filter or start a new session.`
      : `You've already rolled through the strongest matches for this session. Clear the page or try another profile.`;
  }
  if (label) {
    return `No unseen titles matched ${profileName}'s taste for ${label}. Try another year or genre, or switch back to any year.`;
  }
  return `Could not find unseen titles that match ${profileName}'s taste. Try another profile, or roll again later.`;
}

export function recentStartFuzzy(now = new Date()): number {
  const cutoff = new Date(now);
  cutoff.setFullYear(cutoff.getFullYear() - 1);
  const year = cutoff.getFullYear();
  const month = String(cutoff.getMonth() + 1).padStart(2, "0");
  const day = String(cutoff.getDate()).padStart(2, "0");
  return Number(`${year}${month}${day}`);
}
