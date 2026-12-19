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
};

export type RecommendResponse = {
  profile: ProfileSummary;
  recommendations: Recommendation[];
  remaining: number;
};

export type ApiError = {
  error: {
    code?: string;
    message: string;
  };
};
