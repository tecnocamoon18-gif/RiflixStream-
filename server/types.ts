export type ProviderId = 'movix' | 'frenchstream' | 'fstv' | 'frenchmanga';

export type MediaType = 'movie' | 'tv' | 'anime' | 'anime_movie' | 'live';

export interface CategoryDef {
  id: string;
  label: string;
  horizontal?: boolean;
}

export interface MediaCard {
  id: string;
  provider: ProviderId;
  title: string;
  type: MediaType;
  url: string;
  posterUrl?: string;
  backdropUrl?: string;
  overview?: string;
  year?: number;
  score?: number;
  quality?: string;
  language?: string;
  subtitle?: string;
  sport?: string;
  competition?: string;
  isLive?: boolean;
  time?: string;
  dayLabel?: string;
  tmdbId?: number;
}

export interface CastMember {
  name: string;
  character?: string;
  profileUrl?: string;
}

export interface EpisodeItem {
  id: string;
  season: number;
  episode: number;
  title: string;
  overview?: string;
  posterUrl?: string;
  runtime?: number;
  airDate?: string;
  score?: number;
  playData: string;
}

export interface MediaDetail {
  id: string;
  provider: ProviderId;
  title: string;
  type: MediaType;
  url: string;
  posterUrl?: string;
  backdropUrl?: string;
  logoUrl?: string;
  plot?: string;
  year?: number;
  duration?: number;
  score?: number;
  contentRating?: string;
  status?: string;
  genres: string[];
  cast: CastMember[];
  trailerUrl?: string;
  tmdbId?: number;
  imdbId?: string;
  playData?: string;
  episodes?: EpisodeItem[];
  recommendations?: MediaCard[];
}

export interface VerifiedStream {
  source: string;
  name: string;
  language?: string;
  url: string;
  referer: string;
  origin?: string;
  isHls: boolean;
  isEmbed?: boolean;
  quality: number;
  qualityLabel: string;
}

export interface ProviderStatus {
  id: ProviderId;
  name: string;
  activeDomain: string;
  iconUrl: string;
}
