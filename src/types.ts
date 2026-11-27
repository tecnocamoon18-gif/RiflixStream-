export type SectionId = 'films' | 'series' | 'animes' | 'live';

export type MediaType = 'movie' | 'tv' | 'anime' | 'anime_movie' | 'live';

export interface CategoryDef {
  id: string;
  label: string;
  horizontal?: boolean;
}

export interface SectionInfo {
  id: SectionId;
  label: string;
  categories: CategoryDef[];
}

export interface MediaCard {
  id: string;
  ref: string;
  title: string;
  type: MediaType;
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
  playRef: string;
}

export interface MediaDetail {
  id: string;
  ref: string;
  title: string;
  type: MediaType;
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
  playRef?: string;
  episodes?: EpisodeItem[];
  recommendations?: MediaCard[];
}

export interface VerifiedStream {
  id: string;
  name: string;
  language?: string;
  playUrl: string;
  isHls: boolean;
  isEmbed?: boolean;
  quality: number;
  qualityLabel: string;
}
