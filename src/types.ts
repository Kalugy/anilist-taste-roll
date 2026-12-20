export type ProfileSummary = {
  name: string;
  siteUrl: string;
  avatar: string | null;
  animeCount: number;
  meanScore: number | null;
  topGenres: string[];
};

export type Recommendation = {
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

export type RecommendResponse = {
  mode?: "taste" | "random";
  profile: ProfileSummary | null;
  recommendations: Recommendation[];
  remaining: number;
  emptyMessage?: string | null;
};

export type PopularResponse = {
  items: Recommendation[];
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

export type ApiError = {
  error: {
    code?: string;
    message: string;
  };
};
