import { anilistQuery } from "./anilist.js";
import {
  currentYear,
  matchesFilters,
  recentStartFuzzy,
  type RecommendFilters,
} from "./filters.js";
import {
  getListedContext,
  isUsableMedia,
  toPublicCard,
} from "./recommend.js";
import type {
  AnimeMedia,
  PopularResponse,
  RecommendResponse,
  TasteProfile,
} from "./types.js";

const DISCOVER_FIELDS = `
  id
  type
  isAdult
  status
  title { romaji english native }
  coverImage { extraLarge large color }
  meanScore
  seasonYear
  startDate { year month day }
  format
  episodes
  genres
  tags { name rank isMediaSpoiler category }
  description(asHtml: false)
  siteUrl
  popularity
  trending
  nextAiringEpisode { episode }
`;

type PageResult = {
  Page: {
    pageInfo: { lastPage: number | null; total: number | null };
    media: AnimeMedia[];
  };
};

function airingLabel(media: AnimeMedia): string | null {
  if (media.nextAiringEpisode?.episode) {
    return `Airing · next ep ${media.nextAiringEpisode.episode}`;
  }
  if (media.status === "RELEASING") return "Airing now";
  if (media.format === "MOVIE") return null;
  if (media.episodes) {
    return `${media.episodes} ep${media.episodes === 1 ? "" : "s"}`;
  }
  return media.status ? media.status.replaceAll("_", " ").toLowerCase() : null;
}

function profileSummary(profile: TasteProfile) {
  return {
    name: profile.name,
    siteUrl: profile.siteUrl,
    avatar: profile.avatar,
    animeCount: profile.animeCount,
    meanScore: profile.meanScore,
    topGenres: profile.topGenres.slice(0, 4).map((genre) => genre.name),
  };
}

async function queryDiscoverPage(options: {
  page: number;
  perPage: number;
  filters: RecommendFilters;
  sort: string;
  releasingOnly?: boolean;
}): Promise<PageResult["Page"]> {
  const args = ["type: ANIME", `sort: [${options.sort}]`, "isAdult: false"];
  const defs = ["$page: Int", "$perPage: Int"];
  const variables: Record<string, unknown> = {
    page: options.page,
    perPage: options.perPage,
  };

  if (options.releasingOnly) {
    args.push("status: RELEASING");
  } else {
    args.push("status_in: [FINISHED, RELEASING]");
  }

  if (options.filters.genres.length === 1) {
    defs.push("$genres: [String]");
    args.push("genre_in: $genres");
    variables.genres = options.filters.genres;
  }
  if (options.filters.topics.length === 1) {
    defs.push("$tags: [String]");
    args.push("tag_in: $tags");
    variables.tags = options.filters.topics;
  }
  if (options.filters.year.kind === "year") {
    defs.push("$year: Int");
    args.push("seasonYear: $year");
    variables.year = options.filters.year.year;
  } else if (options.filters.year.kind === "recent") {
    defs.push("$startGreater: FuzzyDateInt");
    args.push("startDate_greater: $startGreater");
    variables.startGreater = recentStartFuzzy();
  }

  return anilistQuery<PageResult>(
    `
    query (${defs.join(", ")}) {
      Page(page: $page, perPage: $perPage) {
        pageInfo { lastPage total }
        media(${args.join(", ")}) { ${DISCOVER_FIELDS} }
      }
    }
    `,
    variables,
  ).then((data) => data.Page);
}

function pickRandom<T>(items: T[]): T | null {
  if (items.length === 0) return null;
  return items[Math.floor(Math.random() * items.length)] ?? null;
}

export async function randomAnime(options: {
  username?: string | null;
  excludeIds?: number[];
  filters: RecommendFilters;
}): Promise<RecommendResponse> {
  const profile = options.username ? await getListedContext(options.username) : null;
  const blocked = new Set([
    ...(profile?.listedIds ?? []),
    ...(options.excludeIds ?? []),
  ]);

  const first = await queryDiscoverPage({
    page: 1,
    perPage: 50,
    filters: options.filters,
    sort: "POPULARITY_DESC",
  });
  const lastPage = Math.max(1, Math.min(first.pageInfo.lastPage || 1, 80));

  const candidates: AnimeMedia[] = [];
  const pagesTried = new Set<number>([1]);
  const collect = (media: AnimeMedia[]) => {
    for (const item of media) {
      if (!isUsableMedia(item)) continue;
      if (!matchesFilters(item, options.filters)) continue;
      if (blocked.has(item.id)) continue;
      candidates.push(item);
    }
  };
  collect(first.media || []);

  for (let attempt = 0; attempt < 4 && candidates.length < 8; attempt += 1) {
    const page = 1 + Math.floor(Math.random() * lastPage);
    if (pagesTried.has(page)) continue;
    pagesTried.add(page);
    const next = await queryDiscoverPage({
      page,
      perPage: 50,
      filters: options.filters,
      sort: "POPULARITY_DESC",
    });
    collect(next.media || []);
  }

  if (candidates.length === 0 && options.filters.year.kind === "recent") {
    const fallback = await queryDiscoverPage({
      page: 1,
      perPage: 50,
      filters: {
        ...options.filters,
        year: { kind: "year", year: currentYear() },
      },
      sort: "POPULARITY_DESC",
    });
    collect(fallback.media || []);
  }

  const unique = [...new Map(candidates.map((item) => [item.id, item])).values()];
  const pick = pickRandom(unique);

  if (!pick) {
    return {
      mode: "random",
      profile: profile ? profileSummary(profile) : null,
      recommendations: [],
      remaining: 0,
      emptyMessage: profile
        ? `No unseen random titles matched those filters for ${profile.name}. Try another year or genre.`
        : "No random titles matched those filters. Try another year or genre.",
    };
  }

  return {
    mode: "random",
    profile: profile ? profileSummary(profile) : null,
    recommendations: [
      toPublicCard(
        pick,
        profile
          ? `A random pick outside ${profile.name}'s usual taste weighting.`
          : "A random anime from AniList, not weighted by taste.",
        airingLabel(pick),
      ),
    ],
    remaining: Math.max(0, unique.length - 1),
    emptyMessage: null,
  };
}

export async function popularNow(filters: RecommendFilters): Promise<PopularResponse> {
  const page = await queryDiscoverPage({
    page: 1,
    perPage: 18,
    filters: {
      ...filters,
      genres: filters.genres.slice(0, 1),
      topics: filters.topics.slice(0, 1),
    },
    sort: "TRENDING_DESC, POPULARITY_DESC",
    releasingOnly: true,
  });

  const items = (page.media || [])
    .filter(isUsableMedia)
    .filter((media) => matchesFilters(media, filters))
    .slice(0, 12)
    .map((media) =>
      toPublicCard(
        media,
        "Trending on AniList right now.",
        airingLabel(media),
      ),
    );

  return { items };
}
