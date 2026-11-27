import type { CategoryDef, EpisodeItem, MediaCard, MediaDetail, VerifiedStream } from '../types.ts';
import {
  extractAndVerifyEmbed,
  fetchJson,
  fetchWithTimeout,
  hostPriority,
  languagePriority,
  languageTier,
  qualityLabel,
  runInBatches,
} from '../utils/http.ts';
import { extractTmdbExtras, getTmdb, tmdbImage } from './tmdb.ts';

const HEALTH_URL = 'https://movix.online';
const MIRRORS = [
  'https://movix.tokyo',
  'https://movix.miami',
  'https://movix.date',
  'https://movix.show',
  'https://movix.cash',
];
const MOVIX_API_BASES = ['https://api.movix.show', 'https://api.movix.miami'];

let activeMainUrl = MIRRORS[0];
let activeApiUrl = MOVIX_API_BASES[0];
let healthCheckedAt = 0;
const HEALTH_CACHE_MS = 30 * 60 * 1000;

const theatersCache = new Map<number, { inTheaters: boolean; expiresAt: number }>();
const qualityCache = new Map<number, { quality?: string; isCam: boolean; expiresAt: number }>();

export const MOVIX_CATEGORIES: CategoryDef[] = [
  { id: 'movie/popular', label: 'Films populaires' },
  { id: 'movie/trending', label: 'Films tendance' },
  { id: 'movie/top_rated', label: 'Films les mieux notés' },
  { id: 'tv/popular', label: 'Séries populaires' },
  { id: 'tv/trending', label: 'Séries tendance' },
  { id: 'tv/on_the_air', label: 'Séries en cours' },
  { id: 'tv/top_rated', label: 'Séries les mieux notées' },
  { id: 'tv/provider/8', label: 'Nouveautés Netflix' },
  { id: 'tv/provider/337', label: 'Nouveautés Disney+' },
  { id: 'tv/provider/119', label: 'Nouveautés Prime Video' },
  { id: 'tv/provider/350', label: 'Nouveautés Apple TV+' },
  { id: 'tv/anime', label: 'Animes populaires' },
  { id: 'movie/genre/28', label: 'Films · Action' },
  { id: 'movie/genre/12', label: 'Films · Aventure' },
  { id: 'movie/genre/16', label: 'Films · Animation' },
  { id: 'movie/genre/35', label: 'Films · Comédie' },
  { id: 'movie/genre/80', label: 'Films · Crime' },
  { id: 'movie/genre/99', label: 'Films · Documentaire' },
  { id: 'movie/genre/18', label: 'Films · Drame' },
  { id: 'movie/genre/14', label: 'Films · Fantastique' },
  { id: 'movie/genre/27', label: 'Films · Horreur' },
  { id: 'movie/genre/878', label: 'Films · Science-Fiction' },
  { id: 'movie/genre/53', label: 'Films · Thriller' },
  { id: 'tv/genre/10759', label: 'Séries · Action & Aventure' },
  { id: 'tv/genre/16', label: 'Séries · Animation' },
  { id: 'tv/genre/35', label: 'Séries · Comédie' },
  { id: 'tv/genre/80', label: 'Séries · Crime' },
  { id: 'tv/genre/18', label: 'Séries · Drame' },
  { id: 'tv/genre/10765', label: 'Séries · Sci-Fi & Fantastique' },
];

export async function ensureMovixMainUrl(): Promise<string> {
  const now = Date.now();
  if (now - healthCheckedAt < HEALTH_CACHE_MS) return activeMainUrl;

  const res = await fetchWithTimeout(HEALTH_URL, { timeoutMs: 4000 });
  let discovered: string | undefined;
  if (res?.ok) {
    const matches = res.text.match(/(?:https:\/\/)?movix\.[a-z0-9.-]+/gi) || [];
    for (const raw of matches) {
      const cleaned = raw.replace(/[/.'"\\]+$/, '');
      const full = cleaned.startsWith('http') ? cleaned : `https://${cleaned}`;
      if (!full.toLowerCase().includes('movix.online') && !full.toLowerCase().endsWith('.png')) {
        discovered = full;
        break;
      }
    }
  }

  if (discovered) {
    const check = await fetchWithTimeout(discovered, { timeoutMs: 3500 });
    if (check?.ok) activeMainUrl = discovered;
  } else {
    for (const mirror of MIRRORS) {
      const check = await fetchWithTimeout(mirror, { timeoutMs: 3500 });
      if (check?.ok) {
        activeMainUrl = mirror;
        break;
      }
    }
  }

  healthCheckedAt = Date.now();
  return activeMainUrl;
}

export function getMovixStatus() {
  return {
    id: 'movix' as const,
    name: 'Movix',
    activeDomain: activeMainUrl,
    iconUrl: '/assets/icons/movix.png',
  };
}

function movixHeaders() {
  return {
    Origin: activeMainUrl,
    Referer: `${activeMainUrl}/`,
  };
}

async function getMovixApi(path: string, timeoutMs = 9000): Promise<any | null> {
  const bases = [...new Set([activeApiUrl, ...MOVIX_API_BASES])];
  for (const base of bases) {
    const data = await fetchJson(`${base}/${path.replace(/^\/+/, '')}`, movixHeaders(), timeoutMs);
    if (data) {
      activeApiUrl = base;
      return data;
    }
  }
  return null;
}

function isCameraLabel(label: string): boolean {
  const u = label.toUpperCase();
  return /\b(?:HDCAM|HDTS|HD-TC|CAM(?:RIP)?|TS|TELESYNC)\b/.test(u);
}

function qualityRankFromLabel(label: string): number {
  const u = label.toUpperCase();
  if (/\b(?:2160P?|4K|UHD)\b/.test(u)) return 100;
  if (/\bBLU-?RAY\b/.test(u)) return 90;
  if (/\b(?:WEB-?DL|WEBRIP)\b/.test(u)) return 80;
  if (/\b(?:1080P?|FHD|HD)\b/.test(u)) return 70;
  if (/\b(?:HDCAM|HDTS|HD-TC)\b/.test(u)) return 30;
  if (/\b(?:TS|TELESYNC)\b/.test(u)) return 20;
  if (/\bCAM(?:RIP)?\b/.test(u)) return 10;
  return -1;
}

function normalizeDisplayQuality(label: string): string | undefined {
  const u = label.toUpperCase();
  if (/\b(?:2160P?|4K|UHD)\b/.test(u)) return '4K';
  if (/\bBLU-?RAY\b/.test(u)) return 'BluRay';
  if (/\b(?:WEB-?DL|WEBRIP)\b/.test(u)) return 'WEBRip';
  if (/\b(?:1080P?|FHD|HD)\b/.test(u)) return 'HD';
  if (/\b(?:HDCAM|HDTS|CAM(?:RIP)?|TS|TELESYNC)\b/.test(u)) return 'CAM';
  return undefined;
}

async function isInTheaters(id: number): Promise<boolean> {
  const now = Date.now();
  const cached = theatersCache.get(id);
  if (cached && cached.expiresAt > now) return cached.inTheaters;

  let result = false;
  const root = await getTmdb(`movie/${id}/release_dates`);
  if (root?.results) {
    let hasTheatrical = false;
    let hasDigitalOrPhysical = false;
    for (const country of root.results) {
      for (const rel of country.release_dates || []) {
        if (rel.type >= 4 && rel.type <= 6) hasDigitalOrPhysical = true;
        if (rel.type >= 1 && rel.type <= 3) hasTheatrical = true;
      }
    }
    result = hasTheatrical && !hasDigitalOrPhysical;
  }

  if (theatersCache.size > 400) theatersCache.clear();
  theatersCache.set(id, { inTheaters: result, expiresAt: now + 24 * 60 * 60 * 1000 });
  return result;
}

async function qualityForMovie(id: number): Promise<{ quality?: string; isCam: boolean }> {
  const now = Date.now();
  const cached = qualityCache.get(id);
  if (cached && cached.expiresAt > now) return cached;

  let quality: string | undefined;
  let isCam = false;

  const j1f = await getMovixApi(`api/j1f/movie/${id}`, 3000);
  if (j1f?.players) {
    const labels: string[] = [];
    for (const group of Object.values(j1f.players)) {
      if (Array.isArray(group)) {
        for (const item of group) {
          if (item?.label) labels.push(String(item.label).trim());
        }
      }
    }
    const nonCam = labels.filter((l) => !isCameraLabel(l));
    if (nonCam.length > 0) {
      nonCam.sort((a, b) => qualityRankFromLabel(b) - qualityRankFromLabel(a));
      quality = normalizeDisplayQuality(nonCam[0]);
    } else if (labels.length > 0) {
      isCam = true;
      quality = 'CAM';
    }
  }

  const entry = { quality, isCam, expiresAt: now + 30 * 60 * 1000 };
  if (qualityCache.size > 400) qualityCache.clear();
  qualityCache.set(id, entry);
  return entry;
}

function toCard(item: any, fallbackType?: 'movie' | 'tv'): MediaCard | null {
  const mediaType = item.media_type || fallbackType || (item.title ? 'movie' : item.name ? 'tv' : '');
  if (mediaType !== 'movie' && mediaType !== 'tv') return null;
  const id = Number(item.id);
  if (!id) return null;
  const title = mediaType === 'movie' ? item.title : item.name;
  if (!title) return null;
  const dateStr = mediaType === 'movie' ? item.release_date : item.first_air_date;
  const year = dateStr ? parseInt(String(dateStr).slice(0, 4), 10) : undefined;
  const score = typeof item.vote_average === 'number' && item.vote_average > 0 ? Math.round(item.vote_average * 10) / 10 : undefined;

  return {
    id: `movix:${mediaType}:${id}`,
    provider: 'movix',
    title,
    type: mediaType,
    url: `${mediaType}/${id}`,
    posterUrl: tmdbImage(item.poster_path, 'w500'),
    backdropUrl: tmdbImage(item.backdrop_path, 'w1280'),
    overview: item.overview ? String(item.overview) : undefined,
    year: Number.isFinite(year) ? year : undefined,
    score,
    tmdbId: id,
  };
}

async function filterAndEnrichCards(cards: MediaCard[]): Promise<MediaCard[]> {
  const currentYear = new Date().getUTCFullYear();
  const recentMovies = cards.filter((c) => c.type === 'movie' && c.tmdbId && (c.year || 0) >= currentYear);

  const theaterSet = new Set<number>();
  if (recentMovies.length > 0) {
    await runInBatches(recentMovies, 8, async (c) => {
      if (c.tmdbId && (await isInTheaters(c.tmdbId))) {
        theaterSet.add(c.tmdbId);
      }
    });
  }

  const visible = cards.filter((c) => !c.tmdbId || !theaterSet.has(c.tmdbId));
  const movies = visible.filter((c) => c.type === 'movie' && c.tmdbId);

  const camSet = new Set<number>();
  await Promise.race([
    runInBatches(movies, 8, async (c) => {
      if (!c.tmdbId) return;
      const q = await qualityForMovie(c.tmdbId);
      if (q.isCam) {
        camSet.add(c.tmdbId);
      } else if (q.quality) {
        c.quality = q.quality;
      }
    }),
    new Promise((resolve) => setTimeout(resolve, 2200)),
  ]);

  return visible.filter((c) => !(c.type === 'movie' && c.tmdbId && camSet.has(c.tmdbId)));
}

export async function getMovixCatalog(categoryId: string, page = 1): Promise<{ items: MediaCard[]; hasNext: boolean }> {
  await ensureMovixMainUrl().catch(() => {});
  const [type = 'movie', section = 'popular', param] = categoryId.split('/');

  let json: any = null;
  if (section === 'trending') {
    json = await getTmdb(`trending/${type}/week`, { page });
  } else if (section === 'top_rated') {
    json = await getTmdb(`${type}/top_rated`, { page });
  } else if (section === 'on_the_air') {
    json = await getTmdb('tv/on_the_air', { page });
  } else if (section === 'anime') {
    json = await getTmdb('discover/tv', {
      page,
      with_genres: '16',
      with_original_language: 'ja',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    });
  } else if (section === 'provider') {
    json = await getTmdb(`discover/${type}`, {
      page,
      with_watch_providers: param || '',
      watch_region: 'FR',
      sort_by: 'popularity.desc',
      include_adult: 'false',
    });
  } else if (section === 'genre') {
    json = await getTmdb(`discover/${type}`, {
      page,
      with_genres: param || '',
      sort_by: 'popularity.desc',
      include_adult: 'false',
      include_video: 'false',
    });
  } else {
    json = await getTmdb(`${type}/popular`, { page });
  }

  const seen = new Set<string>();
  const rawCards = (json?.results || [])
    .map((item: any) => toCard(item, type === 'tv' ? 'tv' : 'movie'))
    .filter((c: MediaCard | null): c is MediaCard => {
      if (!c || seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    });

  const items = await filterAndEnrichCards(rawCards);
  const totalPages = json?.total_pages || page;
  return {
    items,
    hasNext: page < totalPages && rawCards.length > 0,
  };
}

export async function searchMovix(query: string): Promise<MediaCard[]> {
  if (!query.trim()) return [];
  const json = await getTmdb('search/multi', {
    query: query.trim(),
    page: 1,
    include_adult: 'false',
  });
  const seen = new Set<string>();
  const raw = (json?.results || [])
    .map((item: any) => toCard(item))
    .filter((c: MediaCard | null): c is MediaCard => {
      if (!c) return false;
      if (seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    });

  return filterAndEnrichCards(raw);
}

export async function getMovixDetail(urlOrPath: string): Promise<MediaDetail | null> {
  const parts = urlOrPath.replace(/^\/+/, '').split('/');
  const type = parts[0] === 'tv' ? 'tv' : 'movie';
  const id = parseInt(parts[1], 10);
  if (!id) return null;

  if (type === 'movie') {
    const details = await getTmdb(`movie/${id}`, {
      append_to_response: 'credits,videos,recommendations,images,external_ids,release_dates',
      include_image_language: 'fr,en,null',
    });
    if (!details) return null;
    const extras = extractTmdbExtras(details, false);
    const recSeen = new Set<string>();
    const recommendations = (details.recommendations?.results || [])
      .map((r: any) => toCard(r, 'movie'))
      .filter((c: MediaCard | null): c is MediaCard => {
        if (!c || recSeen.has(c.id)) return false;
        recSeen.add(c.id);
        return true;
      })
      .slice(0, 12);

    return {
      id: `movix:movie:${id}`,
      provider: 'movix',
      title: details.title || details.original_title || 'Titre',
      type: 'movie',
      url: `movie/${id}`,
      posterUrl: tmdbImage(details.poster_path, 'w780'),
      backdropUrl: tmdbImage(details.backdrop_path, 'w1280'),
      logoUrl: extras.logoUrl,
      plot: details.overview || '',
      year: details.release_date ? parseInt(details.release_date.slice(0, 4), 10) : undefined,
      duration: details.runtime > 0 ? details.runtime : undefined,
      score: details.vote_average > 0 ? Math.round(details.vote_average * 10) / 10 : undefined,
      contentRating: extras.contentRating,
      genres: (details.genres || []).map((g: any) => g.name).filter(Boolean),
      cast: extras.cast,
      trailerUrl: extras.trailerUrl,
      tmdbId: id,
      imdbId: details.imdb_id || details.external_ids?.imdb_id || undefined,
      playData: `movie/${id}`,
      recommendations,
    };
  }

  const details = await getTmdb(`tv/${id}`, {
    append_to_response: 'credits,videos,recommendations,images,external_ids,content_ratings',
    include_image_language: 'fr,en,null',
  });
  if (!details) return null;
  const extras = extractTmdbExtras(details, true);
  const poster = tmdbImage(details.poster_path, 'w780');

  const seasonNumbers: number[] = (details.seasons || [])
    .map((s: any) => Number(s.season_number))
    .filter((n: number) => n > 0);

  const episodes: EpisodeItem[] = [];
  await runInBatches(seasonNumbers, 4, async (seasonNum) => {
    const seasonJson = await getTmdb(`tv/${id}/season/${seasonNum}`);
    for (const ep of seasonJson?.episodes || []) {
      const epNum = Number(ep.episode_number);
      if (!epNum) continue;
      episodes.push({
        id: `movix:tv:${id}:${seasonNum}:${epNum}`,
        season: seasonNum,
        episode: epNum,
        title: ep.name || `Épisode ${epNum}`,
        overview: ep.overview || undefined,
        posterUrl: tmdbImage(ep.still_path, 'w780') || poster,
        runtime: ep.runtime > 0 ? ep.runtime : undefined,
        airDate: ep.air_date || undefined,
        score: ep.vote_average > 0 ? Math.round(ep.vote_average * 10) / 10 : undefined,
        playData: `tv/${id}/${seasonNum}/${epNum}`,
      });
    }
  });
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);

  const runtimes = (details.episode_run_time || []).filter((r: number) => r > 0);
  const avgRuntime = runtimes.length > 0 ? Math.round(runtimes.reduce((a: number, b: number) => a + b, 0) / runtimes.length) : undefined;
  const recSeen = new Set<string>();
  const recommendations = (details.recommendations?.results || [])
    .map((r: any) => toCard(r, 'tv'))
    .filter((c: MediaCard | null): c is MediaCard => {
      if (!c || recSeen.has(c.id)) return false;
      recSeen.add(c.id);
      return true;
    })
    .slice(0, 12);

  return {
    id: `movix:tv:${id}`,
    provider: 'movix',
    title: details.name || details.original_name || 'Titre',
    type: 'tv',
    url: `tv/${id}`,
    posterUrl: poster,
    backdropUrl: tmdbImage(details.backdrop_path, 'w1280'),
    logoUrl: extras.logoUrl,
    plot: details.overview || '',
    year: details.first_air_date ? parseInt(details.first_air_date.slice(0, 4), 10) : undefined,
    duration: avgRuntime,
    score: details.vote_average > 0 ? Math.round(details.vote_average * 10) / 10 : undefined,
    contentRating: extras.contentRating,
    status: extras.status,
    genres: (details.genres || []).map((g: any) => g.name).filter(Boolean),
    cast: extras.cast,
    trailerUrl: extras.trailerUrl,
    tmdbId: id,
    imdbId: details.external_ids?.imdb_id || undefined,
    episodes,
    recommendations,
  };
}

interface SourceEntry {
  url: string;
  language?: string;
  qualityLabel?: string;
}

const PREFERRED_GROUPS = ['VFF', 'VF', 'VFQ', 'VOSTFR', 'VOENG', 'Default', 'vf', 'vostfr'];

function entriesFromGroups(groups: any, requestedGroups?: string[]): SourceEntry[] {
  if (!groups || typeof groups !== 'object') return [];
  const available = Object.keys(groups);
  const groupNames =
    requestedGroups || [...PREFERRED_GROUPS.filter((g) => available.includes(g)), ...available.filter((g) => !PREFERRED_GROUPS.includes(g))];
  const seen = new Set<string>();
  const out: SourceEntry[] = [];

  for (const group of groupNames) {
    const arr = groups[group];
    if (!Array.isArray(arr)) continue;
    const normalizedLang = group.toUpperCase() === 'DEFAULT' ? undefined : group.toUpperCase();
    const ranked = arr
      .map((item) => {
        const url = typeof item === 'string' ? item : item?.url;
        const label = typeof item === 'object' ? item?.quality : undefined;
        return {
          url: typeof url === 'string' ? url.trim() : '',
          qualityLabel: typeof label === 'string' ? label.trim() : undefined,
          rank: qualityRankFromLabel(label || ''),
        };
      })
      .filter((x) => x.url.startsWith('http://') || x.url.startsWith('https://'))
      .sort((a, b) => b.rank - a.rank);

    for (const r of ranked) {
      if (!seen.has(r.url)) {
        seen.add(r.url);
        out.push({ url: r.url, language: normalizedLang, qualityLabel: r.qualityLabel });
      }
    }
  }
  return out;
}

export async function getMovixLinks(playData: string): Promise<VerifiedStream[]> {
  await ensureMovixMainUrl().catch(() => {});
  const parts = playData.replace(/^\/+/, '').split('/');
  const type = parts[0];
  const id = parseInt(parts[1], 10);
  if (!id) return [];

  let allEntries: SourceEntry[] = [];
  if (type === 'tv') {
    const season = parseInt(parts[2], 10);
    const episode = parseInt(parts[3], 10);
    if (!season || !episode) return [];
    const [fstream, wiflix] = await Promise.all([
      getMovixApi(`api/fstream/tv/${id}/season/${season}`),
      getMovixApi(`api/wiflix/tv/${id}/${season}`),
    ]);
    allEntries = [
      ...entriesFromGroups(fstream?.episodes?.[String(episode)]?.languages),
      ...entriesFromGroups(wiflix?.episodes?.[String(episode)], ['vf', 'vostfr']),
    ];
  } else {
    const [fstream, wiflix, custom] = await Promise.all([
      getMovixApi(`api/fstream/movie/${id}`),
      getMovixApi(`api/wiflix/movie/${id}`),
      getMovixApi(`api/links/movie/${id}`),
    ]);
    const customLinks = Array.isArray(custom?.data?.links)
      ? custom.data.links
          .map((item: any) => ({
            url: typeof item === 'string' ? item : item?.url || '',
            qualityLabel: typeof item === 'object' ? item?.quality : undefined,
          }))
          .filter((x: any) => x.url.startsWith('http'))
      : [];
    allEntries = [
      ...entriesFromGroups(fstream?.players, ['VFF', 'VF', 'VFQ', 'VOSTFR', 'Default']),
      ...entriesFromGroups(wiflix?.players, ['vf', 'vostfr']),
      ...customLinks,
    ];
  }

  const seenUrl = new Set<string>();
  const deduped = allEntries
    .sort((a, b) => languagePriority(a.language) - languagePriority(b.language) || hostPriority(a.url) - hostPriority(b.url))
    .filter((e) => {
      if (seenUrl.has(e.url)) return false;
      seenUrl.add(e.url);
      return true;
    });

  // Group into strict tiers: VF/VFF (0) -> VFQ/Default (1) -> VOSTFR/VO (2)
  const tiers = new Map<number, SourceEntry[]>();
  for (const entry of deduped) {
    const tier = languageTier(entry.language);
    if (!tiers.has(tier)) tiers.set(tier, []);
    tiers.get(tier)!.push(entry);
  }

  const sortedTiers = [...tiers.entries()].sort((a, b) => a[0] - b[0]);
  const allVerified: VerifiedStream[] = [];

  for (const [, tierEntries] of sortedTiers) {
    const batchResults = await runInBatches(tierEntries.slice(0, 12), 6, (entry) =>
      extractAndVerifyEmbed(entry.url, `${activeMainUrl}/`, entry.language)
    );
    const tierStreams = batchResults.flat().map((s) => ({
      ...s,
      qualityLabel: qualityLabel(s.quality),
    }));
    if (tierStreams.length > 0) {
      allVerified.push(...tierStreams);
      // If we found VF/VFF streams in tier 0, we can still check if user wants all or stop at first valid tier.
      // Let's return the first valid tier (matching CloudStream's strict VF priority), OR if VF has streams we return them!
      break;
    }
  }

  const seenStream = new Set<string>();
  return allVerified
    .filter((s) => {
      const k = `${s.language || ''}|${s.url}`;
      if (seenStream.has(k)) return false;
      seenStream.add(k);
      return true;
    })
    .sort((a, b) => languagePriority(a.language) - languagePriority(b.language) || b.quality - a.quality || a.source.localeCompare(b.source));
}
