import { AniListError, anilistQuery } from "./anilist.js";
import { parseAnilistProfileUrl } from "./parse.js";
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
};

type TasteSet = {
  profile: CompareProfile;
  titles: Map<number, CompareTitle>;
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

  const titles = new Map<number, CompareTitle>();

  for (const node of user.favourites?.anime.nodes || []) {
    titles.set(node.id, {
      id: node.id,
      title: displayTitle(node.title),
      coverImage: null,
    });
  }

  for (const list of listData.MediaListCollection.lists) {
    for (const entry of list.entries) {
      if (!entry.media) continue;
      if (
        !isLikedOrCompleted(
          entry.status,
          entry.score,
          scoreFormat,
          favoriteIds.has(entry.media.id),
        )
      ) {
        continue;
      }
      titles.set(entry.media.id, {
        id: entry.media.id,
        title: displayTitle(entry.media.title),
        coverImage: entry.media.coverImage?.large ?? null,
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
    shared: shared.slice(0, 12),
    message,
  };
}
