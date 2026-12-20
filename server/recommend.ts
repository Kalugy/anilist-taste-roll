import { AniListError, anilistQuery } from "./anilist.js";
import {
  currentYear,
  emptyFilterMessage,
  filtersAreActive,
  matchesFilters,
  mediaYear,
  recentStartFuzzy,
  type RecommendFilters,
} from "./filters.js";
import {
  clipSynopsis,
  displayTitle,
  normalizeUserScore,
  stripHtml,
} from "./text.js";
import type {
  AnimeMedia,
  ListStatus,
  RecommendResponse,
  RecommendationCard,
  TasteProfile,
  TasteShow,
} from "./types.js";

const MEDIA_FIELDS = `
  id
  type
  isAdult
  status
  title { romaji english native }
  coverImage { extraLarge large color }
  bannerImage
  meanScore
  seasonYear
  startDate { year month day }
  format
  episodes
  genres
  tags { name rank isMediaSpoiler category }
  description(asHtml: false)
  siteUrl
`;

const GENERIC_TAGS = new Set([
  "Male Protagonist",
  "Female Protagonist",
  "Primarily Teen Cast",
  "Primarily Adult Cast",
  "Primarily Child Cast",
  "Ensemble Cast",
  "Heterosexual",
  "School",
  "Urban",
  "Japan",
]);

const EXCLUDED_STATUSES = new Set<ListStatus>([
  "COMPLETED",
  "CURRENT",
  "DROPPED",
  "PAUSED",
  "REPEATING",
  "PLANNING",
]);

type UserQuery = {
  User: {
    id: number;
    name: string;
    siteUrl: string;
    avatar: { large: string | null } | null;
    statistics: {
      anime: {
        count: number;
        meanScore: number | null;
        genres: { genre: string; count: number; meanScore: number }[];
        tags: {
          tag: { name: string; category: string | null };
          count: number;
          meanScore: number;
        }[];
      } | null;
    } | null;
    favourites: {
      anime: { nodes: AnimeMedia[] };
    } | null;
    mediaListOptions: { scoreFormat: string } | null;
  } | null;
};

type ListQuery = {
  MediaListCollection: {
    lists: {
      name: string;
      isCustomList: boolean | null;
      status: ListStatus | null;
      entries: {
        status: ListStatus;
        score: number;
        media: AnimeMedia;
      }[];
    }[];
  } | null;
};

type Candidate = {
  media: AnimeMedia;
  score: number;
  seedHits: { seed: TasteShow; rating: number }[];
  matchedGenres: string[];
  matchedTags: string[];
};

type CachedTaste = {
  expires: number;
  profile: TasteProfile;
  candidates: Candidate[];
};

const cache = new Map<string, CachedTaste>();
const filterCache = new Map<string, { expires: number; media: AnimeMedia[] }>();
const CACHE_MS = 10 * 60 * 1000;

function cacheKey(username: string) {
  return username.toLowerCase();
}

function genreAffinity(count: number, meanScore: number, overall: number) {
  const lift = Math.max(0.55, meanScore / Math.max(overall, 1));
  return Math.log1p(count) * lift * (meanScore / 100);
}

function pickTopGenres(
  genres: { genre: string; count: number; meanScore: number }[],
  overall: number,
) {
  return [...genres]
    .filter((g) => g.count >= 6)
    .sort(
      (a, b) =>
        genreAffinity(b.count, b.meanScore, overall) -
        genreAffinity(a.count, a.meanScore, overall),
    )
    .slice(0, 5)
    .map((g) => ({ name: g.genre, count: g.count, meanScore: g.meanScore }));
}

function pickTopTags(
  tags: {
    tag: { name: string; category: string | null };
    count: number;
    meanScore: number;
  }[],
  overall: number,
) {
  return [...tags]
    .filter((t) => t.count >= 8 && !GENERIC_TAGS.has(t.tag.name))
    .filter((t) => !(t.tag.category || "").startsWith("Cast-"))
    .sort(
      (a, b) =>
        genreAffinity(b.count, b.meanScore, overall) -
        genreAffinity(a.count, a.meanScore, overall),
    )
    .slice(0, 5)
    .map((t) => ({
      name: t.tag.name,
      count: t.count,
      meanScore: t.meanScore,
    }));
}

function uniqueSeeds(shows: TasteShow[], limit: number): TasteShow[] {
  const seen = new Set<number>();
  const picked: TasteShow[] = [];
  for (const show of shows) {
    if (seen.has(show.id)) continue;
    seen.add(show.id);
    picked.push(show);
    if (picked.length >= limit) break;
  }
  return picked;
}

async function loadTaste(username: string): Promise<TasteProfile> {
  const userData = await anilistQuery<UserQuery>(
    `
    query ($name: String) {
      User(name: $name) {
        id
        name
        siteUrl
        avatar { large }
        mediaListOptions { scoreFormat }
        statistics {
          anime {
            count
            meanScore
            genres(limit: 12, sort: COUNT_DESC) { genre count meanScore }
            tags(limit: 18, sort: COUNT_DESC) { tag { name category } count meanScore }
          }
        }
        favourites {
          anime(perPage: 25) {
            nodes { id title { romaji english } genres meanScore }
          }
        }
      }
    }
    `,
    { name: username },
  );

  if (!userData.User) {
    throw new AniListError(
      "No public AniList profile matched that username.",
      404,
      "NOT_FOUND",
    );
  }

  const user = userData.User;
  const scoreFormat = user.mediaListOptions?.scoreFormat || "POINT_10";

  let listData: ListQuery;
  try {
    listData = await anilistQuery<ListQuery>(
      `
      query ($userId: Int) {
        MediaListCollection(userId: $userId, type: ANIME) {
          lists {
            name
            isCustomList
            status
            entries {
              status
              score
              media {
                id
                title { romaji english }
                genres
                meanScore
                format
                seasonYear
              }
            }
          }
        }
      }
      `,
      { userId: user.id },
    );
  } catch (error) {
    if (error instanceof AniListError && (error.status === 403 || error.code === "PRIVATE")) {
      throw new AniListError(
        `${user.name}'s anime list is private, so already-watched shows cannot be excluded.`,
        403,
        "PRIVATE",
      );
    }
    throw error;
  }

  if (!listData.MediaListCollection) {
    throw new AniListError(
      `${user.name}'s anime list is private or unavailable.`,
      403,
      "PRIVATE",
    );
  }

  const listed = new Map<
    number,
    { status: ListStatus; score: number; media: AnimeMedia }
  >();

  for (const list of listData.MediaListCollection.lists) {
    for (const entry of list.entries) {
      const current = listed.get(entry.media.id);
      if (!current || entry.score > current.score) {
        listed.set(entry.media.id, entry);
      }
    }
  }

  const listedIds = [...listed.entries()]
    .filter(([, entry]) => EXCLUDED_STATUSES.has(entry.status))
    .map(([id]) => id);

  const scoredShows: TasteShow[] = [...listed.values()]
    .filter((entry) => entry.score > 0 && entry.status !== "PLANNING")
    .map((entry) => ({
      id: entry.media.id,
      title: displayTitle(entry.media.title),
      score: normalizeUserScore(entry.score, scoreFormat),
      genres: entry.media.genres || [],
      status: entry.status,
      favorite: false,
    }))
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const favoriteIds = new Set(
    (user.favourites?.anime.nodes || []).map((node) => node.id),
  );

  const favoriteShows: TasteShow[] = (user.favourites?.anime.nodes || []).map(
    (node) => {
      const listedEntry = listed.get(node.id);
      return {
        id: node.id,
        title: displayTitle(node.title),
        score: listedEntry
          ? normalizeUserScore(listedEntry.score, scoreFormat)
          : 100,
        genres: node.genres || [],
        status: listedEntry?.status ?? null,
        favorite: true,
      };
    },
  );

  const topScored = scoredShows
    .filter((show) => show.score >= 80)
    .map((show) => ({ ...show, favorite: favoriteIds.has(show.id) }));

  const seeds = uniqueSeeds([...favoriteShows, ...topScored, ...scoredShows], 10);

  const stats = user.statistics?.anime;
  const overall = stats?.meanScore || 70;
  const topGenres = pickTopGenres(stats?.genres || [], overall);
  const topTags = pickTopTags(stats?.tags || [], overall);

  if (seeds.length === 0 && topGenres.length === 0) {
    throw new AniListError(
      `${user.name} does not have enough public anime history to personalize recommendations yet.`,
      422,
      "EMPTY_TASTE",
    );
  }

  return {
    id: user.id,
    name: user.name,
    siteUrl: user.siteUrl || `https://anilist.co/user/${user.name}`,
    avatar: user.avatar?.large ?? null,
    animeCount: stats?.count ?? listed.size,
    meanScore: stats?.meanScore ?? null,
    scoreFormat,
    topGenres,
    topTags,
    seeds,
    listedIds,
  };
}

function usableMedia(media: AnimeMedia | null | undefined): media is AnimeMedia {
  if (!media) return false;
  if (media.type && media.type !== "ANIME") return false;
  if (media.isAdult) return false;
  if (media.status === "NOT_YET_RELEASED") return false;
  return true;
}

async function fetchCommunityCandidates(seeds: TasteShow[]) {
  if (seeds.length === 0) return [] as { media: AnimeMedia; seed: TasteShow; rating: number }[];

  const aliases = seeds
    .map(
      (seed, index) => `
      s${index}: Media(id: ${seed.id}, type: ANIME) {
        id
        recommendations(sort: RATING_DESC, perPage: 16) {
          nodes {
            rating
            mediaRecommendation { ${MEDIA_FIELDS} }
          }
        }
      }
    `,
    )
    .join("\n");

  const data = await anilistQuery<
    Record<
      string,
      {
        recommendations: {
          nodes: { rating: number; mediaRecommendation: AnimeMedia | null }[];
        };
      } | null
    >
  >(`query { ${aliases} }`);

  const hits: { media: AnimeMedia; seed: TasteShow; rating: number }[] = [];
  seeds.forEach((seed, index) => {
    const media = data[`s${index}`];
    for (const node of media?.recommendations.nodes || []) {
      if (!usableMedia(node.mediaRecommendation)) continue;
      if ((node.rating ?? 0) < 1) continue;
      hits.push({
        media: node.mediaRecommendation,
        seed,
        rating: node.rating ?? 0,
      });
    }
  });
  return hits;
}

async function fetchGenreCandidates(profile: TasteProfile) {
  const genres = profile.topGenres.slice(0, 3).map((g) => g.name);
  const tags = profile.topTags.slice(0, 2).map((t) => t.name);
  const collected: AnimeMedia[] = [];

  if (genres.length > 0) {
    const data = await anilistQuery<{ Page: { media: AnimeMedia[] } }>(
      `
      query ($genres: [String], $page: Int) {
        Page(page: $page, perPage: 30) {
          media(
            type: ANIME
            genre_in: $genres
            sort: SCORE_DESC
            isAdult: false
            averageScore_greater: 74
            status_in: [FINISHED, RELEASING]
          ) { ${MEDIA_FIELDS} }
        }
      }
      `,
      { genres: genres.slice(0, 2), page: 1 },
    );
    collected.push(...(data.Page.media || []));

    const page2 = await anilistQuery<{ Page: { media: AnimeMedia[] } }>(
      `
      query ($genres: [String]) {
        Page(page: 2, perPage: 25) {
          media(
            type: ANIME
            genre_in: $genres
            sort: SCORE_DESC
            isAdult: false
            averageScore_greater: 74
            status_in: [FINISHED, RELEASING]
          ) { ${MEDIA_FIELDS} }
        }
      }
      `,
      { genres: genres.slice(0, 2) },
    );
    collected.push(...(page2.Page.media || []));
  }

  if (tags.length > 0) {
    const tagged = await anilistQuery<{ Page: { media: AnimeMedia[] } }>(
      `
      query ($tags: [String]) {
        Page(page: 1, perPage: 25) {
          media(
            type: ANIME
            tag_in: $tags
            sort: SCORE_DESC
            isAdult: false
            averageScore_greater: 74
            status_in: [FINISHED, RELEASING]
          ) { ${MEDIA_FIELDS} }
        }
      }
      `,
      { tags },
    );
    collected.push(...(tagged.Page.media || []));
  }

  if (genres.length >= 3) {
    const alt = await anilistQuery<{ Page: { media: AnimeMedia[] } }>(
      `
      query ($genres: [String]) {
        Page(page: 1, perPage: 20) {
          media(
            type: ANIME
            genre_in: $genres
            sort: SCORE_DESC
            isAdult: false
            averageScore_greater: 72
            status_in: [FINISHED, RELEASING]
          ) { ${MEDIA_FIELDS} }
        }
      }
      `,
      { genres: [genres[0], genres[2]] },
    );
    collected.push(...(alt.Page.media || []));
  }

  return collected.filter(usableMedia);
}

function filterCacheKey(username: string, filters: RecommendFilters) {
  return [
    username.toLowerCase(),
    filters.year.kind === "year" ? filters.year.year : filters.year.kind,
    filters.genres.join(","),
    filters.topics.join(","),
  ].join("|");
}

async function queryMediaPage(variables: {
  genres?: string[] | null;
  tags?: string[] | null;
  year?: number | null;
  startGreater?: number | null;
  perPage?: number;
}) {
  const args = [
    "type: ANIME",
    "sort: SCORE_DESC",
    "isAdult: false",
    "averageScore_greater: 68",
    "status_in: [FINISHED, RELEASING]",
  ];
  const defs = ["$perPage: Int"];
  const gqlVars: Record<string, unknown> = { perPage: variables.perPage ?? 25 };

  if (variables.genres?.length) {
    defs.push("$genres: [String]");
    args.push("genre_in: $genres");
    gqlVars.genres = variables.genres;
  }
  if (variables.tags?.length) {
    defs.push("$tags: [String]");
    args.push("tag_in: $tags");
    gqlVars.tags = variables.tags;
  }
  if (variables.year) {
    defs.push("$year: Int");
    args.push("seasonYear: $year");
    gqlVars.year = variables.year;
  }
  if (variables.startGreater) {
    defs.push("$startGreater: FuzzyDateInt");
    args.push("startDate_greater: $startGreater");
    gqlVars.startGreater = variables.startGreater;
  }

  const data = await anilistQuery<{ Page: { media: AnimeMedia[] } }>(
    `
    query (${defs.join(", ")}) {
      Page(page: 1, perPage: $perPage) {
        media(${args.join(", ")}) { ${MEDIA_FIELDS} }
      }
    }
    `,
    gqlVars,
  );
  return (data.Page.media || []).filter(usableMedia);
}

async function fetchFilterCandidates(
  username: string,
  profile: TasteProfile,
  filters: RecommendFilters,
): Promise<AnimeMedia[]> {
  if (!filtersAreActive(filters)) return [];

  const key = filterCacheKey(username, filters);
  const cached = filterCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.media;

  const tasteGenres = profile.topGenres.slice(0, 2).map((genre) => genre.name);
  const genreQueries =
    filters.genres.length > 0
      ? filters.genres.slice(0, 3).map((genre) => [genre])
      : [tasteGenres];
  const topicQueries =
    filters.topics.length > 0
      ? filters.topics.slice(0, 2).map((topic) => [topic])
      : [null];
  const collected: AnimeMedia[] = [];

  const years =
    filters.year.kind === "year"
      ? [filters.year.year]
      : filters.year.kind === "recent"
        ? [currentYear(), currentYear() - 1]
        : [null];

  for (const year of years) {
    for (const genres of genreQueries) {
      for (const tags of topicQueries) {
        collected.push(
          ...(await queryMediaPage({
            genres,
            tags,
            year,
            perPage: 20,
          })),
        );
      }
    }

    if (filters.genres.length > 0 || filters.topics.length > 0) {
      collected.push(
        ...(await queryMediaPage({
          genres: filters.genres.length === 1 ? filters.genres : null,
          tags: filters.topics.length === 1 ? filters.topics : null,
          year,
          perPage: 20,
        })),
      );
    }
  }

  if (filters.year.kind === "recent") {
    collected.push(
      ...(await queryMediaPage({
        genres: filters.genres.length === 1 ? filters.genres : tasteGenres,
        tags: filters.topics.length === 1 ? filters.topics : null,
        startGreater: recentStartFuzzy(),
        perPage: 20,
      })),
    );
  }

  const unique = new Map<number, AnimeMedia>();
  for (const media of collected) unique.set(media.id, media);
  const media = [...unique.values()].filter((item) => matchesFilters(item, filters));
  filterCache.set(key, { expires: Date.now() + CACHE_MS, media });
  return media;
}

function scoreCandidates(
  profile: TasteProfile,
  community: { media: AnimeMedia; seed: TasteShow; rating: number }[],
  genreMedia: AnimeMedia[],
  minScore = 1.2,
): Candidate[] {
  const listed = new Set(profile.listedIds);
  const seedIds = new Set(profile.seeds.map((s) => s.id));
  const genreWeight = new Map(
    profile.topGenres.map((g, i) => [g.name, 1.15 - i * 0.12]),
  );
  const tagWeight = new Map(
    profile.topTags.map((t, i) => [t.name, 0.9 - i * 0.1]),
  );
  const byId = new Map<number, Candidate>();

  const ensure = (media: AnimeMedia): Candidate | null => {
    if (listed.has(media.id) || seedIds.has(media.id)) return null;
    const existing = byId.get(media.id);
    if (existing) return existing;
    const created: Candidate = {
      media,
      score: 0,
      seedHits: [],
      matchedGenres: [],
      matchedTags: [],
    };
    byId.set(media.id, created);
    return created;
  };

  for (const hit of community) {
    const candidate = ensure(hit.media);
    if (!candidate) continue;
    candidate.seedHits.push({ seed: hit.seed, rating: hit.rating });
  }

  for (const media of genreMedia) {
    ensure(media);
  }

  for (const candidate of byId.values()) {
    const genres = candidate.media.genres || [];
    const tags = (candidate.media.tags || [])
      .filter((tag) => !tag.isMediaSpoiler && (tag.rank ?? 0) >= 60)
      .map((tag) => tag.name);

    candidate.matchedGenres = genres.filter((g) => genreWeight.has(g));
    candidate.matchedTags = tags.filter((t) => tagWeight.has(t));

    const communityScore = candidate.seedHits.reduce((sum, hit) => {
      const seedBoost = hit.seed.favorite ? 1.35 : 1;
      const userScoreBoost = 0.75 + hit.seed.score / 200;
      return sum + Math.log1p(hit.rating) * seedBoost * userScoreBoost;
    }, 0);

    const genreScore = candidate.matchedGenres.reduce(
      (sum, genre) => sum + (genreWeight.get(genre) || 0),
      0,
    );
    const tagScore = candidate.matchedTags.reduce(
      (sum, tag) => sum + (tagWeight.get(tag) || 0) * 0.7,
      0,
    );
    const quality = ((candidate.media.meanScore ?? 70) - 60) / 20;
    const bothSources =
      candidate.seedHits.length > 0 && candidate.matchedGenres.length > 0 ? 1.4 : 0;

    candidate.score =
      communityScore * 1.8 + genreScore * 1.3 + tagScore + quality + bothSources;
  }

  return [...byId.values()]
    .filter((candidate) => candidate.score > minScore)
    .sort((a, b) => b.score - a.score);
}

function whyLine(candidate: Candidate, profile: TasteProfile): string {
  const bestHit = [...candidate.seedHits].sort((a, b) => {
    const aScore = a.rating * (a.seed.favorite ? 1.4 : 1) * (a.seed.score || 80);
    const bScore = b.rating * (b.seed.favorite ? 1.4 : 1) * (b.seed.score || 80);
    return bScore - aScore;
  })[0];

  const genres = candidate.matchedGenres.slice(0, 2);
  const genreText =
    genres.length === 2
      ? `${genres[0]} and ${genres[1]}`
      : genres[0] || profile.topGenres[0]?.name || "your usual genres";

  const scoreText =
    bestHit && bestHit.seed.score > 0
      ? ` (${(bestHit.seed.score / 10).toFixed(bestHit.seed.score % 10 === 0 ? 0 : 1)}/10)`
      : "";

  if (bestHit && genres.length > 0) {
    if (bestHit.seed.favorite) {
      return `You favorited ${bestHit.seed.title}${scoreText}. AniList viewers often pair it with this ${genreText} pick.`;
    }
    return `You scored ${bestHit.seed.title}${scoreText} among your best. AniList viewers often pair it with this ${genreText} pick.`;
  }

  if (bestHit) {
    const fav = bestHit.seed.favorite ? "favorite " : "highly rated ";
    return `This is a frequent community recommendation next to your ${fav}${bestHit.seed.title}${scoreText}.`;
  }

  const tag = candidate.matchedTags[0];
  if (tag) {
    return `Your list leans into ${genreText}, especially titles tagged ${tag}, and this one follows that pattern.`;
  }

  return `Your strongest AniList scores cluster around ${genreText}, and this title lives in that same pocket.`;
}

function toCard(candidate: Candidate, profile: TasteProfile): RecommendationCard {
  const media = candidate.media;
  return {
    id: media.id,
    title: displayTitle(media.title),
    romaji: media.title.romaji,
    english: media.title.english,
    coverImage: media.coverImage?.extraLarge || media.coverImage?.large || null,
    coverColor: media.coverImage?.color || null,
    meanScore: media.meanScore ?? null,
    year: mediaYear(media),
    format: media.format ?? null,
    episodes: media.episodes ?? null,
    genres: media.genres || [],
    synopsis: clipSynopsis(stripHtml(media.description)),
    why: whyLine(candidate, profile),
    siteUrl: media.siteUrl || `https://anilist.co/anime/${media.id}`,
  };
}

function weightedSample(pool: Candidate[], count: number): Candidate[] {
  const remaining = [...pool];
  const picked: Candidate[] = [];

  while (picked.length < count && remaining.length > 0) {
    const weights = remaining.map((candidate, index) => {
      const rankBoost = 1 / (1 + index * 0.18);
      let diversity = 1;
      if (picked.length > 0) {
        const prev = picked[picked.length - 1];
        const sharedSeed = candidate.seedHits.some((hit) =>
          prev.seedHits.some((other) => other.seed.id === hit.seed.id),
        );
        const sharedGenre =
          candidate.matchedGenres[0] &&
          candidate.matchedGenres[0] === prev.matchedGenres[0];
        if (sharedSeed) diversity *= 0.55;
        if (sharedGenre) diversity *= 0.8;
      }
      return Math.max(0.05, candidate.score ** 1.35 * rankBoost * diversity);
    });

    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let ticket = Math.random() * total;
    let chosen = remaining.length - 1;
    for (let i = 0; i < remaining.length; i += 1) {
      ticket -= weights[i];
      if (ticket <= 0) {
        chosen = i;
        break;
      }
    }
    picked.push(remaining[chosen]);
    remaining.splice(chosen, 1);
  }

  return picked;
}

async function buildPool(username: string): Promise<CachedTaste> {
  const key = cacheKey(username);
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached;

  const profile = await loadTaste(username);
  const [community, genreMedia] = await Promise.all([
    fetchCommunityCandidates(profile.seeds),
    fetchGenreCandidates(profile),
  ]);
  const candidates = scoreCandidates(profile, community, genreMedia);

  if (candidates.length === 0) {
    throw new AniListError(
      `Could not find unseen titles that match ${profile.name}'s taste. Try another profile, or roll again later.`,
      422,
      "NO_CANDIDATES",
    );
  }

  const entry = {
    expires: Date.now() + CACHE_MS,
    profile,
    candidates,
  };
  cache.set(key, entry);
  return entry;
}

function profileSummary(profile: TasteProfile) {
  return {
    name: profile.name,
    siteUrl: profile.siteUrl,
    avatar: profile.avatar,
    animeCount: profile.animeCount,
    meanScore: profile.meanScore,
    topGenres: profile.topGenres.slice(0, 4).map((g) => g.name),
  };
}

export async function recommendForUser(options: {
  username: string;
  count: 1 | 2;
  excludeIds?: number[];
  filters?: RecommendFilters;
}): Promise<RecommendResponse> {
  const filters = options.filters ?? {
    year: { kind: "any" as const },
    genres: [],
    topics: [],
  };
  const { profile, candidates } = await buildPool(options.username);
  const extraMedia = await fetchFilterCandidates(options.username, profile, filters);
  const merged = extraMedia.length
    ? scoreCandidates(profile, [], extraMedia, 0).reduce((list, candidate) => {
        if (!list.some((item) => item.media.id === candidate.media.id)) {
          list.push(candidate);
        }
        return list;
      }, [...candidates])
    : [...candidates];

  if (filtersAreActive(filters)) {
    for (const candidate of merged) {
      if (!matchesFilters(candidate.media, filters)) continue;
      const genreHits = filters.genres.filter((genre) =>
        (candidate.media.genres || []).includes(genre),
      ).length;
      candidate.score += 2.4 + genreHits * 0.6;
    }
  }

  merged.sort((a, b) => b.score - a.score);

  const exclude = new Set(options.excludeIds || []);
  const matching = merged.filter((candidate) => matchesFilters(candidate.media, filters));
  const available = matching.filter((candidate) => !exclude.has(candidate.media.id));
  const topTier = available.slice(0, Math.max(10, options.count * 8));

  if (topTier.length === 0) {
    return {
      profile: profileSummary(profile),
      recommendations: [],
      remaining: 0,
      emptyMessage: emptyFilterMessage(
        profile.name,
        filters,
        matching.length > 0,
      ),
    };
  }

  const picks = weightedSample(topTier, Math.min(options.count, topTier.length));

  return {
    profile: profileSummary(profile),
    recommendations: picks.map((pick) => toCard(pick, profile)),
    remaining: Math.max(0, available.length - picks.length),
    emptyMessage: null,
  };
}

export function peekListedIds(username: string): number[] | null {
  return cache.get(cacheKey(username))?.profile.listedIds ?? null;
}

export async function getListedContext(username: string): Promise<TasteProfile> {
  const cached = cache.get(cacheKey(username));
  if (cached && cached.expires > Date.now()) return cached.profile;
  return loadTaste(username);
}

export function toPublicCard(
  media: AnimeMedia,
  why: string,
  airing?: string | null,
): RecommendationCard {
  return {
    id: media.id,
    title: displayTitle(media.title),
    romaji: media.title.romaji,
    english: media.title.english,
    coverImage: media.coverImage?.extraLarge || media.coverImage?.large || null,
    coverColor: media.coverImage?.color || null,
    meanScore: media.meanScore ?? null,
    year: mediaYear(media),
    format: media.format ?? null,
    episodes: media.episodes ?? null,
    genres: media.genres || [],
    synopsis: clipSynopsis(stripHtml(media.description)),
    why,
    siteUrl: media.siteUrl || `https://anilist.co/anime/${media.id}`,
    airing: airing ?? null,
  };
}

export function isUsableMedia(media: AnimeMedia | null | undefined): media is AnimeMedia {
  return usableMedia(media);
}
