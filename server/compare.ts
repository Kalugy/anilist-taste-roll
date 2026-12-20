import { AniListError, anilistQuery } from "./anilist.js";
import { parseAnilistProfileUrl, parseAnilistUsername } from "./parse.js";
import { displayTitle, normalizeUserScore } from "./text.js";
import type { ListStatus } from "./types.js";

const LIKED_SCORE = 70;

type CompareUserQuery = {
  User: {
    id: number;
    name: string;
    siteUrl: string | null;
    avatar: { large: string | null } | null;
    mediaListOptions: { scoreFormat: string } | null;
    favourites: {
      anime: {
        nodes: { id: number; title: { romaji: string | null; english: string | null } }[];
      };
    } | null;
  } | null;
};

type CompareListQuery = {
  MediaListCollection: {
    lists: {
      entries: {
        status: ListStatus;
        score: number;
        media: {
          id: number;
          title: { romaji: string | null; english: string | null };
          coverImage: { large: string | null } | null;
        } | null;
      }[];
    }[];
  } | null;
};

export type CompareTitle = {
  id: number;
  title: string;
  coverImage: string | null;
};

export type CompareRatedTitle = CompareTitle & {
  scoreOne: number;
  scoreTwo: number;
  bothHigh: boolean;
};

export type CompareProfile = {
  name: string;
  siteUrl: string;
  avatar: string | null;
  likedOrCompleted: number;
};

export type CompareResponse = {
  matchPercent: number;
  sharedCount: number;
  unionCount: number;
  personOne: CompareProfile;
  personTwo: CompareProfile;
  shared: CompareTitle[];
  message: string;
  rankedShared?: CompareRatedTitle[];
  highlyRated?: CompareRatedTitle[];
  highlyRatedCount?: number;
  otherSharedCount?: number;
};

type RatedTitle = CompareTitle & {
  score: number;
  high: boolean;
};

type TasteSet = {
  profile: CompareProfile;
  titles: Map<number, RatedTitle>;
};

function isLikedOrCompleted(
  status: ListStatus,
  score: number,
  scoreFormat: string,
  favorite: boolean,
): boolean {
  if (favorite) return true;
  if (status === "COMPLETED" || status === "REPEATING") return true;
  if (status === "PLANNING") return false;
  return normalizeUserScore(score, scoreFormat) >= LIKED_SCORE;
}

async function loadLikedOrCompleted(username: string): Promise<TasteSet> {
  const userData = await anilistQuery<CompareUserQuery>(
    `
    query ($name: String) {
      User(name: $name) {
        id
        name
        siteUrl
        avatar { large }
        mediaListOptions { scoreFormat }
        favourites {
          anime(perPage: 25) {
            nodes { id title { romaji english } }
          }
        }
      }
    }
    `,
    { name: username },
  );

  if (!userData.User) {
    throw new AniListError(
      `No public AniList profile matched ${username}.`,
      404,
      "NOT_FOUND",
    );
  }

  const user = userData.User;
  const scoreFormat = user.mediaListOptions?.scoreFormat || "POINT_10";
  const favoriteIds = new Set(
    (user.favourites?.anime.nodes || []).map((node) => node.id),
  );

  let listData: CompareListQuery;
  try {
    listData = await anilistQuery<CompareListQuery>(
      `
      query ($userId: Int) {
        MediaListCollection(userId: $userId, type: ANIME) {
          lists {
            entries {
              status
              score
              media {
                id
                title { romaji english }
                coverImage { large }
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
        `${user.name}'s anime list is private, so it cannot be compared.`,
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

  const titles = new Map<number, RatedTitle>();

  for (const node of user.favourites?.anime.nodes || []) {
    titles.set(node.id, {
      id: node.id,
      title: displayTitle(node.title),
      coverImage: null,
      score: 0,
      high: true,
    });
  }

  for (const list of listData.MediaListCollection.lists) {
    for (const entry of list.entries) {
      if (!entry.media) continue;
      const favorite = favoriteIds.has(entry.media.id);
      if (!isLikedOrCompleted(entry.status, entry.score, scoreFormat, favorite)) {
        continue;
      }
      const score = normalizeUserScore(entry.score, scoreFormat);
      titles.set(entry.media.id, {
        id: entry.media.id,
        title: displayTitle(entry.media.title),
        coverImage: entry.media.coverImage?.large ?? null,
        score,
        high: favorite || score >= LIKED_SCORE,
      });
    }
  }

  return {
    profile: {
      name: user.name,
      siteUrl: user.siteUrl || `https://anilist.co/user/${user.name}`,
      avatar: user.avatar?.large ?? null,
      likedOrCompleted: titles.size,
    },
    titles,
  };
}

export async function compareProfiles(
  personOneUrl: string,
  personTwoUrl: string,
): Promise<CompareResponse> {
  const firstName = parseAnilistProfileUrl(personOneUrl);
  const secondName = parseAnilistProfileUrl(personTwoUrl);
  const [personOne, personTwo] = await Promise.all([
    loadLikedOrCompleted(firstName),
    loadLikedOrCompleted(secondName),
  ]);

  const shared = [...personOne.titles.values()]
    .filter((title) => personTwo.titles.has(title.id))
    .sort((a, b) => a.title.localeCompare(b.title));
  const unionCount = new Set([...personOne.titles.keys(), ...personTwo.titles.keys()]).size;
  const matchPercent =
    unionCount === 0 ? 0 : Math.round((shared.length / unionCount) * 100);

  const message =
    unionCount === 0
      ? "Neither profile has liked or completed anime to compare yet."
      : `Your match is ${matchPercent}%`;

  return {
    matchPercent,
    sharedCount: shared.length,
    unionCount,
    personOne: personOne.profile,
    personTwo: personTwo.profile,
    shared: shared.slice(0, 12).map(({ id, title, coverImage }) => ({ id, title, coverImage })),
    message,
  };
}

function rankShared(personOne: TasteSet, personTwo: TasteSet): CompareRatedTitle[] {
  return [...personOne.titles.values()]
    .filter((title) => personTwo.titles.has(title.id))
    .map((title) => {
      const other = personTwo.titles.get(title.id)!;
      return {
        id: title.id,
        title: title.title,
        coverImage: title.coverImage || other.coverImage,
        scoreOne: title.score,
        scoreTwo: other.score,
        bothHigh: title.high && other.high,
      };
    })
    .sort((a, b) => {
      if (a.bothHigh !== b.bothHigh) return a.bothHigh ? -1 : 1;
      const aFloor = Math.min(a.scoreOne, a.scoreTwo);
      const bFloor = Math.min(b.scoreOne, b.scoreTwo);
      if (aFloor !== bFloor) return bFloor - aFloor;
      const aAvg = (a.scoreOne + a.scoreTwo) / 2;
      const bAvg = (b.scoreOne + b.scoreTwo) / 2;
      if (aAvg !== bAvg) return bAvg - aAvg;
      return a.title.localeCompare(b.title);
    });
}

export async function compareUsernames(
  profileInput: string,
  otherUsername: string,
): Promise<CompareResponse> {
  const firstName = parseAnilistUsername(profileInput);
  const secondName = parseAnilistUsername(otherUsername);
  const [personOne, personTwo] = await Promise.all([
    loadLikedOrCompleted(firstName),
    loadLikedOrCompleted(secondName),
  ]);

  const rankedShared = rankShared(personOne, personTwo);
  const highlyRated = rankedShared.filter((title) => title.bothHigh);
  const otherShared = rankedShared.filter((title) => !title.bothHigh);
  const unionCount = new Set([...personOne.titles.keys(), ...personTwo.titles.keys()]).size;
  const matchPercent =
    unionCount === 0 ? 0 : Math.round((rankedShared.length / unionCount) * 100);

  const message =
    unionCount === 0
      ? "Neither profile has liked or completed anime to compare yet."
      : `Your match is ${matchPercent}%`;

  return {
    matchPercent,
    sharedCount: rankedShared.length,
    unionCount,
    personOne: personOne.profile,
    personTwo: personTwo.profile,
    shared: rankedShared.slice(0, 12).map(({ id, title, coverImage }) => ({ id, title, coverImage })),
    rankedShared: otherShared.slice(0, 24),
    highlyRated: highlyRated.slice(0, 24),
    highlyRatedCount: highlyRated.length,
    otherSharedCount: otherShared.length,
    message,
  };
}
