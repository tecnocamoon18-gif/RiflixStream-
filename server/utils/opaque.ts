import crypto from 'crypto';
import type {
  EpisodeItem,
  MediaCard,
  MediaDetail,
  ProviderId,
  VerifiedStream,
} from '../types.ts';

const RAW_SECRET = process.env.OPAQUE_TOKEN_SECRET || 'cloudstream-fr-opaque-key-2026-v1';
const SECRET_KEY = crypto.createHash('sha256').update(RAW_SECRET).digest();

export interface PublicMediaCard {
  id: string;
  ref: string;
  title: string;
  type: MediaCard['type'];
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

export interface PublicEpisodeItem {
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

export interface PublicMediaDetail {
  id: string;
  ref: string;
  title: string;
  type: MediaDetail['type'];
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
  cast: MediaDetail['cast'];
  trailerUrl?: string;
  playRef?: string;
  episodes?: PublicEpisodeItem[];
  recommendations?: PublicMediaCard[];
}

export interface PublicStream {
  id: string;
  name: string;
  language?: string;
  playUrl: string;
  isHls: boolean;
  isEmbed?: boolean;
  quality: number;
  qualityLabel: string;
}

export function opaqueId(raw: string): string {
  return `cs_${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 14)}`;
}

export function sealToken(payload: unknown): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', SECRET_KEY, iv);
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(json), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

export function unsealToken<T>(token: string): T | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', SECRET_KEY, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export function sanitizeCard(card: MediaCard): PublicMediaCard {
  return {
    id: opaqueId(card.id),
    ref: sealToken({ p: card.provider, u: card.url }),
    title: card.title,
    type: card.type,
    posterUrl: card.posterUrl,
    backdropUrl: card.backdropUrl,
    overview: card.overview,
    year: card.year,
    score: card.score,
    quality: card.quality,
    language: card.language,
    subtitle: card.subtitle,
    sport: card.sport,
    competition: card.competition,
    isLive: card.isLive,
    time: card.time,
    dayLabel: card.dayLabel,
  };
}

export function sanitizeDetail(detail: MediaDetail): PublicMediaDetail {
  return {
    id: opaqueId(detail.id),
    ref: sealToken({ p: detail.provider, u: detail.url }),
    title: detail.title,
    type: detail.type,
    posterUrl: detail.posterUrl,
    backdropUrl: detail.backdropUrl,
    logoUrl: detail.logoUrl,
    plot: detail.plot,
    year: detail.year,
    duration: detail.duration,
    score: detail.score,
    contentRating: detail.contentRating,
    status: detail.status,
    genres: detail.genres,
    cast: detail.cast,
    trailerUrl: detail.trailerUrl,
    playRef: detail.playData ? sealToken({ p: detail.provider, d: detail.playData }) : undefined,
    episodes: detail.episodes?.map((ep: EpisodeItem) => ({
      id: opaqueId(ep.id),
      season: ep.season,
      episode: ep.episode,
      title: ep.title,
      overview: ep.overview,
      posterUrl: ep.posterUrl,
      runtime: ep.runtime,
      airDate: ep.airDate,
      score: ep.score,
      playRef: sealToken({ p: detail.provider, d: ep.playData }),
    })),
    recommendations: detail.recommendations?.map(sanitizeCard),
  };
}

export function sanitizeStreams(
  streams: VerifiedStream[],
  provider: ProviderId
): PublicStream[] {
  const isLiveProvider = provider === 'fstv';
  return streams.map((s, idx) => {
    const num = idx + 1;
    const label = isLiveProvider
      ? `Flux ${num}`
      : s.language && s.language !== 'LIVE'
        ? `${s.language} · Serveur ${num}`
        : `Serveur ${num}`;

    const playUrl = s.isEmbed
      ? s.url
      : `/api/proxy/stream?t=${encodeURIComponent(
          sealToken({ url: s.url, referer: s.referer, origin: s.origin })
        )}`;

    return {
      id: `srv_${num}`,
      name: label,
      language: s.language,
      playUrl,
      isHls: s.isHls,
      isEmbed: s.isEmbed,
      quality: s.quality,
      qualityLabel: s.qualityLabel,
    };
  });
}
