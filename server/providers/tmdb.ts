import { fetchJson } from '../utils/http.ts';

const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_KEY = 'f3d757824f08ea2cff45eb8f47ca3a1e';
const IMAGE_BASE = 'https://image.tmdb.org/t/p';

const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE = 400;
const tmdbCache = new Map<string, { data: any; expiresAt: number }>();

export function tmdbImage(path?: string | null, size = 'w500'): string | undefined {
  const clean = path?.trim();
  return clean ? `${IMAGE_BASE}/${size}${clean}` : undefined;
}

export function tmdbUrl(
  path: string,
  extra: Record<string, string | number | undefined> = {}
): string {
  const params = new URLSearchParams({
    api_key: TMDB_KEY,
    language: 'fr-FR',
  });
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== '') {
      params.set(k, String(v));
    }
  }
  return `${TMDB_API}/${path.replace(/^\/+/, '')}?${params.toString()}`;
}

export async function getTmdb<T = any>(
  path: string,
  extra: Record<string, string | number | undefined> = {}
): Promise<T | null> {
  const url = tmdbUrl(path, extra);
  const now = Date.now();
  const cached = tmdbCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }
  const data = await fetchJson<T>(url, {}, 8000);
  if (data) {
    if (tmdbCache.size >= MAX_CACHE) tmdbCache.clear();
    tmdbCache.set(url, { data, expiresAt: now + CACHE_TTL_MS });
  }
  return data;
}

export function normalizeTitle(title: string): string {
  return title
    .trim()
    .replace(
      /\s*(?:\[(?:VF|VOSTFR?|VFQ|VFF)(?:\s*\+\s*(?:VF|VOSTFR?|VFQ|VFF))*]|(?:VF|VOSTFR?|VFQ|VFF)(?:\s*\+\s*(?:VF|VOSTFR?|VFQ|VFF))*)\s*$/i,
      ''
    )
    .replace(/\s*(?:-|–|—)?\s*saison\s+\d+\b.*$/i, '')
    .replace(/(?:\s*[-–—]\s*(?:\((?:19|20)\d{2}\)|(?:19|20)\d{2})|\s+\((?:19|20)\d{2}\))\s*$/, '')
    .replace(
      /\s*(?:\[(?:VF|VOSTFR?|VFQ|VFF)(?:\s*\+\s*(?:VF|VOSTFR?|VFQ|VFF))*]|(?:VF|VOSTFR?|VFQ|VFF)(?:\s*\+\s*(?:VF|VOSTFR?|VFQ|VFF))*)\s*$/i,
      ''
    )
    .trim()
    .replace(/[-–—]+$/, '')
    .trim();
}

export function titleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^a-z0-9]+/g, '');
}

export async function findTmdbMatch(
  title: string,
  year: number | undefined,
  isSeries: boolean
): Promise<any | null> {
  const type = isSeries ? 'tv' : 'movie';
  const effectiveYear = isSeries ? undefined : year;
  const cleanTitle = normalizeTitle(title);
  if (!cleanTitle) return null;

  const root = await getTmdb(`search/${type}`, {
    query: cleanTitle,
    include_adult: 'false',
    ...(effectiveYear ? { year: effectiveYear } : {}),
  });
  const results: any[] = root?.results || [];
  const key = titleKey(cleanTitle);

  const matches = results.filter((item) => {
    const itemTitle = isSeries ? item.name : item.title;
    const itemDate = isSeries ? item.first_air_date : item.release_date;
    const itemYear = itemDate ? parseInt(String(itemDate).slice(0, 4), 10) : undefined;
    if (titleKey(normalizeTitle(itemTitle || '')) !== key) return false;
    return !effectiveYear || !itemYear || effectiveYear === itemYear;
  });

  if (matches.length === 0) return null;
  matches.sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0) || (b.popularity || 0) - (a.popularity || 0));
  return matches[0];
}

export async function getTmdbDetails(
  title: string,
  year: number | undefined,
  isSeries: boolean
): Promise<any | null> {
  const match = await findTmdbMatch(title, year, isSeries);
  if (!match?.id) return null;
  const type = isSeries ? 'tv' : 'movie';
  const append = isSeries
    ? 'credits,videos,images,external_ids,content_ratings'
    : 'credits,videos,images,external_ids,release_dates';
  return getTmdb(`${type}/${match.id}`, {
    append_to_response: append,
    include_image_language: 'fr,en,null',
  });
}

export function extractTmdbExtras(details: any, isSeries: boolean) {
  if (!details) {
    return {
      cast: [],
      trailerUrl: undefined,
      logoUrl: undefined,
      contentRating: undefined,
      status: undefined,
    };
  }

  const cast = (details.credits?.cast || [])
    .filter((c: any) => c.name && c.profile_path)
    .slice(0, 24)
    .map((c: any) => ({
      name: String(c.name).trim(),
      character: c.character ? String(c.character).trim() : undefined,
      profileUrl: tmdbImage(c.profile_path, 'w342'),
    }));

  const videos = (details.videos?.results || [])
    .filter((v: any) => String(v.site).toLowerCase() === 'youtube')
    .sort((a: any, b: any) => {
      const rank = (t: string) => (t === 'Trailer' ? 0 : t === 'Teaser' ? 1 : 2);
      return rank(a.type) - rank(b.type);
    });
  const trailer = videos.find((v: any) => v.type === 'Trailer' || v.type === 'Teaser');
  const trailerUrl = trailer?.key ? `https://www.youtube.com/watch?v=${trailer.key}` : undefined;

  const logos = details.images?.logos || [];
  const logo =
    logos.find((l: any) => l.iso_639_1 === 'fr') ||
    logos.find((l: any) => l.iso_639_1 === 'en') ||
    logos[0];
  const logoUrl = tmdbImage(logo?.file_path, 'w500');

  let contentRating: string | undefined;
  if (isSeries) {
    const ratings = details.content_ratings?.results || [];
    contentRating = ratings.find((r: any) => r.iso_3166_1 === 'FR')?.rating || undefined;
  } else {
    const countries = details.release_dates?.results || [];
    const fr = countries.find((c: any) => c.iso_3166_1 === 'FR');
    contentRating = (fr?.release_dates || []).find((d: any) => d.certification)?.certification || undefined;
  }

  let status: string | undefined;
  if (isSeries) {
    if (['Returning Series', 'In Production', 'Planned', 'Pilot'].includes(details.status)) {
      status = 'En cours';
    } else if (['Ended', 'Canceled'].includes(details.status)) {
      status = 'Terminée';
    }
  }

  return { cast, trailerUrl, logoUrl, contentRating, status };
}
