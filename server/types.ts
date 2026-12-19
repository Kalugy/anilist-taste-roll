export type MediaTitle = {
  romaji: string | null;
  english: string | null;
  native?: string | null;
};

export type MediaTag = {
  name: string;
  rank: number | null;
  isMediaSpoiler?: boolean | null;
  category?: string | null;
};

export type CoverImage = {
  extraLarge?: string | null;
  large?: string | null;
  color?: string | null;
};

export type AnimeMedia = {
  id: number;
  type?: string | null;
  isAdult?: boolean | null;
  title: MediaTitle;
  coverImage?: CoverImage | null;
  bannerImage?: string | null;
  meanScore?: number | null;
  seasonYear?: number | null;
  startDate?: {
    year?: number | null;
    month?: number | null;
    day?: number | null;
  } | null;
  format?: string | null;
  episodes?: number | null;
  genres?: string[] | null;
  tags?: MediaTag[] | null;
  description?: string | null;
  siteUrl?: string | null;
  status?: string | null;
  popularity?: number | null;
  trending?: number | null;
  nextAiringEpisode?: {
    episode?: number | null;
  } | null;
};

export type ListStatus =
  | "CURRENT"
  | "PLANNING"
  | "COMPLETED"
  | "DROPPED"
  | "PAUSED"
  | "REPEATING";

export type TasteShow = {
  id: number;
  title: string;
  score: number;
  genres: string[];
  status: ListStatus | null;
  favorite: boolean;
};

export type TasteProfile = {
  id: number;
  name: string;
  siteUrl: string;
  avatar: string | null;
  animeCount: number;
  meanScore: number | null;
  scoreFormat: string;
  topGenres: { name: string; count: number; meanScore: number }[];
  topTags: { name: string; count: number; meanScore: number }[];
  seeds: TasteShow[];
  listedIds: number[];
};

export type RecommendationCard = {
  id: number;
  title: string;
  romaji: string | null;
  english: string | null;
  coverImage: string | null;
  coverColor: string | null;
  meanScore: number | null;
  year: number | null;
  format: string | null;
  episodes: number | null;
  genres: string[];
  synopsis: string;
  why: string;
  siteUrl: string;
  airing?: string | null;
};

export type ProfileSummary = {
  name: string;
  siteUrl: string;
  avatar: string | null;
  animeCount: number;
  meanScore: number | null;
  topGenres: string[];
};

export type RecommendResponse = {
  mode?: "taste" | "random";
  profile: ProfileSummary | null;
  recommendations: RecommendationCard[];
  remaining: number;
  emptyMessage?: string | null;
};

export type PopularResponse = {
  items: RecommendationCard[];
};
