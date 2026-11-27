import * as cheerio from 'cheerio';
import type { CastMember, CategoryDef, EpisodeItem, MediaCard, MediaDetail, VerifiedStream } from '../types.ts';
import {
  extractAndVerifyEmbed,
  fetchWithTimeout,
  getOrigin,
  hostPriority,
  languagePriority,
  languageTier,
  qualityLabel,
  runInBatches,
} from '../utils/http.ts';
import { normalizeTitle, titleKey } from './tmdb.ts';

const MIRRORS = ['https://w16.french-manga.net', 'https://french-manga.net'];
let activeMainUrl = MIRRORS[0];
const discoveredMirrors: string[] = [];

const episodeCache = new Map<string, { items: MangaEpisode[]; expiresAt: number }>();

interface MangaSource {
  language: string;
  host: string;
  url: string;
}

interface MangaEpisode {
  number: number;
  title: string;
  synopsis?: string;
  posterUrl?: string;
  sources: MangaSource[];
}

export const FRENCHMANGA_CATEGORIES: CategoryDef[] = [
  { id: '/manga-streaming-1/', label: 'Récemment mises à jour' },
  { id: '/manga-streaming-1/coups-de-cur/', label: 'Coups de Cœur' },
  { id: '/xfsearch/tagz/shounen/', label: 'Shonen' },
  { id: '/xfsearch/tagz/seinen/', label: 'Seinen' },
  { id: '/xfsearch/tagz/dark+fantasy/', label: 'Dark Fantasy' },
  { id: '/xfsearch/tagz/gore/', label: 'Gore' },
  { id: '/xfsearch/tagz/isekai/', label: 'Isekai' },
  { id: '/xfsearch/manga_genre/Thriller/', label: 'Thriller' },
  { id: '/xfsearch/manga_genre/Aventure/', label: 'Aventure' },
  { id: '/xfsearch/manga_genre/Action+%26+Adventure/', label: 'Action & Aventure' },
  { id: '/xfsearch/manga_genre/Science-Fiction+%26+Fantastique/', label: 'Sci-Fi & Fantastique' },
  { id: '/xfsearch/serie-statut/Film/', label: "Films d'animation" },
  { id: '/xfsearch/serie-statut/En+cours/', label: 'Animes en cours' },
  { id: '/xfsearch/serie-statut/Termin%C3%A9/', label: 'Animes terminés' },
  { id: '/mangas-vf/', label: 'Animes VF' },
  { id: '/mangas-vostfr/', label: 'Animes VOSTFR' },
  { id: '/xfsearch/manga_genre/Com%C3%A9die/', label: 'Comédie' },
  { id: '/xfsearch/manga_genre/Drame/', label: 'Drame' },
  { id: '/xfsearch/manga_genre/Romance/', label: 'Romance' },
  { id: '/xfsearch/manga_genre/Myst%C3%A8re/', label: 'Mystère' },
  { id: '/xfsearch/tagz/sports/', label: 'Sport' },
  { id: '/xfsearch/tagz/martial+arts/', label: 'Arts martiaux' },
];

export function getFrenchMangaStatus() {
  return {
    id: 'frenchmanga' as const,
    name: 'French-Manga',
    activeDomain: activeMainUrl,
    iconUrl: '/assets/icons/frenchmanga.png',
  };
}

function allBases(): string[] {
  return [...new Set([activeMainUrl, ...discoveredMirrors, ...MIRRORS])];
}

function rememberOrigin(origin?: string) {
  if (!origin) return;
  activeMainUrl = origin;
  if (!MIRRORS.includes(origin) && !discoveredMirrors.includes(origin)) {
    discoveredMirrors.unshift(origin);
  }
}

function replaceOrigin(url: string, newOrigin: string): string {
  try {
    const parsed = new URL(url);
    return `${newOrigin}${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

function mirrorCandidates(url: string): Array<{ candidate: string; base: string }> {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const origin = `${parsed.protocol}//${parsed.host}`;
    if (host !== 'french-manga.net' && !host.endsWith('.french-manga.net')) {
      return [{ candidate: url, base: origin }];
    }
    const suffix = parsed.pathname + parsed.search;
    return [...new Set([origin, ...allBases()])].map((b) => ({
      candidate: `${b}${suffix}`,
      base: b,
    }));
  } catch {
    return [{ candidate: url, base: activeMainUrl }];
  }
}

async function getSiteDocument(url: string) {
  for (const { candidate, base } of mirrorCandidates(url)) {
    const res = await fetchWithTimeout(candidate, { timeoutMs: 10000 });
    if (!res?.ok) continue;
    const $ = cheerio.load(res.text);
    if ($('div.short, #manga-data').length > 0) {
      const resolvedUrl = res.url || candidate;
      rememberOrigin(getOrigin(resolvedUrl) || base);
      return { $, url: resolvedUrl, html: res.text };
    }
  }
  return null;
}

async function getSiteText(url: string, referer: string): Promise<string> {
  for (const { candidate, base } of mirrorCandidates(url)) {
    const res = await fetchWithTimeout(candidate, {
      headers: { Referer: replaceOrigin(referer, base) },
      timeoutMs: 10000,
    });
    if (res?.ok && res.text.trim()) {
      rememberOrigin(getOrigin(res.url) || base);
      return res.text;
    }
  }
  return '{}';
}

function highQualityImage(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/(\/t\/p\/)(?:w|h)\d+(\/)/i, '$1w780$2');
}

function fixUrl(raw: string | undefined, base: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:') || !/^https?:\/\//i.test(new URL(trimmed, base).toString())) {
    return undefined;
  }
  return new URL(trimmed, base).toString();
}

function baseTitle(title: string): string {
  return title.replace(/\s*[-\u2013\u2014]?\s*Saison\s+\d+.*$/i, '').trim();
}

function seasonNumber(title: string): number | undefined {
  const m = /\bSaison\s+(\d+)/i.exec(title);
  return m ? parseInt(m[1], 10) : undefined;
}

function extractNewsId(url: string): string | undefined {
  return /[?&]newsid=(\d+)/.exec(url)?.[1] || /\/(\d+)-[^/]+\.html/.exec(url)?.[1] || /\/(\d+)-/.exec(url)?.[1];
}

function parseCards($: cheerio.CheerioAPI, baseUrl: string): MediaCard[] {
  const raw: Array<MediaCard & { season?: number }> = [];
  const seen = new Set<string>();

  $('div.short').each((_, el) => {
    const card = $(el);
    const anchor = card.find('a.short-poster[href]').first();
    const href = fixUrl(anchor.attr('href'), baseUrl);
    if (!href || seen.has(href)) return;
    seen.add(href);

    const img = anchor.find('img').first();
    const displayedTitle = card.find('.short-title').text().trim();
    const imageTitle = img.attr('alt')?.trim().replace(/\s*affiche$/i, '');
    const seasonTitle = displayedTitle || imageTitle;
    if (!seasonTitle) return;

    const typeText = card.find('.mli-type, .film-quality, .short-qual').text();
    const isMovie = /film/i.test(typeText) && !/anime/i.test(typeText);
    const poster = highQualityImage(fixUrl(img.attr('src'), baseUrl) || fixUrl(img.attr('data-src'), baseUrl));
    const yearMatch = href.match(/\b(19|20)\d{2}\b/g);
    const year = yearMatch ? parseInt(yearMatch[yearMatch.length - 1], 10) : undefined;
    const lang = card.find('.film-version').text().trim() || undefined;

    raw.push({
      id: `frenchmanga:${encodeURIComponent(href)}`,
      provider: 'frenchmanga',
      title: isMovie ? seasonTitle : baseTitle(seasonTitle),
      type: isMovie ? 'anime_movie' : 'anime',
      url: href,
      posterUrl: poster,
      year,
      language: lang,
      season: seasonNumber(seasonTitle),
    });
  });

  // Group seasons under canonical anime card
  const groups = new Map<string, Array<MediaCard & { season?: number }>>();
  for (const item of raw) {
    const key =
      item.type === 'anime_movie'
        ? `movie|${titleKey(item.title)}|${item.url}`
        : `anime|${titleKey(item.title)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  return [...groups.values()].map((list) => {
    list.sort((a, b) => (b.season || 0) - (a.season || 0) || (b.year || 0) - (a.year || 0));
    const { season: _s, ...best } = list[0];
    return best;
  });
}

export async function getFrenchMangaCatalog(
  categoryPath: string,
  page = 1
): Promise<{ items: MediaCard[]; hasNext: boolean }> {
  const url =
    page <= 1 ? `${activeMainUrl}${categoryPath}` : `${activeMainUrl}${categoryPath.replace(/\/+$/, '')}/page/${page}/`;
  const doc = await getSiteDocument(url);
  if (!doc) return { items: [], hasNext: false };
  const items = parseCards(doc.$, doc.url);
  return {
    items,
    hasNext: doc.$('div.short').length >= 18,
  };
}

export async function searchFrenchManga(query: string): Promise<MediaCard[]> {
  if (!query.trim()) return [];
  for (const base of allBases()) {
    const res = await fetchWithTimeout(`${base}/engine/ajax/search.php`, {
      method: 'POST',
      headers: {
        Referer: `${base}/`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ query: query.trim(), page: '1' }).toString(),
      timeoutMs: 10000,
    });
    if (!res?.ok) continue;
    rememberOrigin(getOrigin(res.url) || base);
    const $ = cheerio.load(res.text);
    const cards: MediaCard[] = [];
    const seen = new Set<string>();

    $('.search-item').each((_, el) => {
      const item = $(el);
      const onclick = item.attr('onclick') || '';
      const relUrl =
        /location\.href\s*=\s*['"]([^'"]+)['"]/i.exec(onclick)?.[1] ||
        item.find('a[href]').attr('href');
      const url = fixUrl(relUrl, base);
      if (!url || seen.has(url)) return;
      seen.add(url);

      const rawLabel = item.find('.search-title').text().trim();
      const title =
        rawLabel.replace(/\s*\((?:19|20)\d{2}\)\s*$/, '').trim() ||
        item.find('img[alt]').attr('alt')?.trim() ||
        '';
      if (!title) return;

      const isMovie = !seasonNumber(title) && /\b(film|movie)\b/i.test(title);
      const img = item.find('img').first();
      const poster = highQualityImage(fixUrl(img.attr('src'), base) || fixUrl(img.attr('data-src'), base));
      const yMatch = /\b(19|20)\d{2}\b/.exec(rawLabel) || /\b(19|20)\d{2}\b/.exec(url);
      const year = yMatch ? parseInt(yMatch[0], 10) : undefined;

      cards.push({
        id: `frenchmanga:${encodeURIComponent(url)}`,
        provider: 'frenchmanga',
        title: isMovie ? title : baseTitle(title),
        type: isMovie ? 'anime_movie' : 'anime',
        url,
        posterUrl: poster,
        year,
      });
    });

    return cards;
  }
  return [];
}

async function loadEpisodeData(pageUrl: string, newsId: string): Promise<MangaEpisode[]> {
  const cached = episodeCache.get(newsId);
  if (cached && cached.expiresAt > Date.now()) return cached.items;

  const text = await getSiteText(
    `${activeMainUrl}/engine/ajax/manga_episodes_api.php?id=${encodeURIComponent(newsId)}`,
    pageUrl
  );

  const items: MangaEpisode[] = [];
  try {
    const root = JSON.parse(text);
    const info = root?.info || {};
    const epNums = new Set<number>();
    for (const sec of ['vf', 'vostfr', 'info']) {
      if (root[sec] && typeof root[sec] === 'object') {
        for (const k of Object.keys(root[sec])) {
          const n = parseInt(k, 10);
          if (n > 0) epNums.add(n);
        }
      }
    }
    const sorted = [...epNums].sort((a, b) => a - b);
    for (const num of sorted) {
      const meta = info[String(num)] || {};
      const sources: MangaSource[] = [];
      for (const [sec, lang] of [
        ['vf', 'VF'],
        ['vostfr', 'VOSTFR'],
      ] as const) {
        const hosts = root[sec]?.[String(num)];
        if (hosts && typeof hosts === 'object') {
          for (const [host, url] of Object.entries(hosts)) {
            if (typeof url === 'string' && url.trim().startsWith('http')) {
              sources.push({ language: lang, host, url: url.trim() });
            }
          }
        }
      }
      items.push({
        number: num,
        title: meta.title?.trim() || `Épisode ${num}`,
        synopsis: meta.synopsis?.trim() || undefined,
        posterUrl: typeof meta.poster === 'string' && meta.poster.startsWith('http') ? meta.poster : undefined,
        sources,
      });
    }
  } catch {
    // ignore
  }

  if (items.length > 0) {
    if (episodeCache.size > 80) episodeCache.clear();
    episodeCache.set(newsId, { items, expiresAt: Date.now() + 5 * 60 * 1000 });
  }
  return items;
}

export async function getFrenchMangaDetail(url: string): Promise<MediaDetail | null> {
  const doc = await getSiteDocument(url);
  if (!doc) return null;
  const { $, url: pageUrl, html } = doc;
  const dataEl = $('#manga-data');
  const seasonTitle = dataEl.attr('data-title')?.trim();
  if (!seasonTitle) return null;

  const newsId = dataEl.attr('data-newsid')?.trim() || extractNewsId(pageUrl) || '';
  const isMovie = /\.short-meta\.short-qual, \.mli-type, \.film-quality/.test(html)
    ? /film/i.test($('.short-meta.short-qual, .mli-type, .film-quality').text())
    : false;
  const title = isMovie ? seasonTitle : baseTitle(seasonTitle);
  const poster = highQualityImage(fixUrl(dataEl.attr('data-affiche'), pageUrl));
  const backdropStyle = $('.hero-backdrop').attr('style') || '';
  const backdrop = /url\(\s*['"]?([^'")]+)/i.exec(backdropStyle)?.[1]?.replace(/&amp;/g, '&');
  const tags = (dataEl.attr('data-tagz') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const genres = [
    ...new Set(
      $('.facts .genres a, .genres a')
        .map((_, a) => $(a).text().trim())
        .get()
        .filter(Boolean)
    ),
  ];

  const yearText = $('.facts .release, .release').text();
  const yMatch = yearText.match(/\b(19|20)\d{2}\b/) || pageUrl.match(/\b(19|20)\d{2}\b/);
  const year = yMatch ? parseInt(yMatch[0], 10) : undefined;

  const cast: CastMember[] = [];
  const actorMatch = /window\.actorData\s*=\s*(\[[\s\S]*?])\s*;/i.exec(html);
  if (actorMatch) {
    try {
      const arr = JSON.parse(actorMatch[1]);
      if (Array.isArray(arr)) {
        for (const entry of arr) {
          if (typeof entry !== 'string') continue;
          const imgIdx = entry.lastIndexOf(' - http');
          const credit = imgIdx >= 0 ? entry.slice(0, imgIdx).trim() : entry.trim();
          const profileUrl = imgIdx >= 0 ? entry.slice(imgIdx + 3).trim() : undefined;
          const roleIdx = credit.indexOf(' (');
          if (roleIdx >= 0 && credit.endsWith(')')) {
            cast.push({
              name: credit.slice(0, roleIdx).trim(),
              character: credit.slice(roleIdx + 2, -1).trim() || undefined,
              profileUrl,
            });
          } else if (credit) {
            cast.push({ name: credit, profileUrl });
          }
        }
      }
    } catch {
      // ignore
    }
  }

  const trailerId = dataEl.attr('data-trailer')?.trim();
  const trailerUrl = trailerId ? `https://www.youtube.com/watch?v=${trailerId}` : undefined;
  const plot = $('.flist .fdesc, .fdesc').first().text().trim() || undefined;
  const recommendations = parseCards($, pageUrl)
    .filter((c) => c.url.replace(/\/+$/, '') !== pageUrl.replace(/\/+$/, ''))
    .slice(0, 12);

  if (isMovie) {
    const eps = await loadEpisodeData(pageUrl, newsId);
    const first = eps[0];
    return {
      id: `frenchmanga:${encodeURIComponent(pageUrl)}`,
      provider: 'frenchmanga',
      title,
      type: 'anime_movie',
      url: pageUrl,
      posterUrl: poster,
      backdropUrl: backdrop,
      plot,
      year,
      genres: [...new Set([...genres, ...tags])],
      cast,
      trailerUrl,
      playData: first ? JSON.stringify({ url: pageUrl, episode: first.number }) : undefined,
      recommendations,
    };
  }

  // Discover all seasons
  const seasonsApiUrl = `${activeMainUrl}/engine/ajax/get_seasons.php?serie_tag=${encodeURIComponent(
    tags.join(',')
  )}&news_id=${encodeURIComponent(newsId)}&title_base=${encodeURIComponent(title)}`;
  const seasonsText = await getSiteText(seasonsApiUrl, pageUrl);
  const seasonsMap = new Map<number, { number: number; url: string; posterUrl?: string; newsId?: string }>();

  try {
    const arr = JSON.parse(seasonsText);
    if (Array.isArray(arr)) {
      for (const s of arr) {
        const num = Number(s.season_number);
        const sUrl = fixUrl(s.full_url, activeMainUrl);
        if (num >= 1 && num <= 998 && sUrl) {
          seasonsMap.set(num, {
            number: num,
            url: sUrl,
            posterUrl: typeof s.affiche === 'string' && s.affiche.startsWith('http') ? s.affiche : undefined,
            newsId: s.id ? String(s.id) : extractNewsId(sUrl),
          });
        }
      }
    }
  } catch {
    // ignore
  }

  const currentSeason = seasonNumber(seasonTitle) || 1;
  seasonsMap.set(currentSeason, {
    number: currentSeason,
    url: pageUrl,
    posterUrl: poster,
    newsId,
  });

  const episodes: EpisodeItem[] = [];
  const seasonList = [...seasonsMap.values()].sort((a, b) => a.number - b.number);
  await runInBatches(seasonList, 4, async (s) => {
    let sNewsId = s.newsId;
    if (!sNewsId && s.url !== pageUrl) {
      const sDoc = await getSiteDocument(s.url);
      sNewsId = sDoc?.$('#manga-data').attr('data-newsid')?.trim() || extractNewsId(s.url);
    }
    if (!sNewsId) return;
    const epData = await loadEpisodeData(s.url, sNewsId);
    for (const ep of epData) {
      episodes.push({
        id: `frenchmanga:${s.number}:${ep.number}`,
        season: s.number,
        episode: ep.number,
        title: ep.title,
        overview: ep.synopsis,
        posterUrl: ep.posterUrl || s.posterUrl || poster,
        playData: JSON.stringify({ url: s.url, episode: ep.number }),
      });
    }
  });
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);

  return {
    id: `frenchmanga:${encodeURIComponent(pageUrl)}`,
    provider: 'frenchmanga',
    title,
    type: 'anime',
    url: pageUrl,
    posterUrl: poster,
    backdropUrl: backdrop,
    plot,
    year,
    genres: [...new Set([...genres, ...tags])],
    cast,
    trailerUrl,
    episodes,
    recommendations,
  };
}

export async function getFrenchMangaLinks(playData: string): Promise<VerifiedStream[]> {
  let pageUrl = '';
  let epNum = 0;
  try {
    const parsed = JSON.parse(playData);
    pageUrl = parsed.url || '';
    epNum = Number(parsed.episode) || 0;
  } catch {
    return [];
  }
  if (!pageUrl || !epNum) return [];

  let newsId = extractNewsId(pageUrl);
  if (!newsId) {
    const doc = await getSiteDocument(pageUrl);
    newsId = doc?.$('#manga-data').attr('data-newsid')?.trim();
  }
  if (!newsId) return [];

  const episodes = await loadEpisodeData(pageUrl, newsId);
  const episode = episodes.find((e) => e.number === epNum);
  if (!episode) return [];

  const tiers = new Map<number, MangaSource[]>();
  for (const s of episode.sources) {
    const tier = languageTier(s.language);
    if (!tiers.has(tier)) tiers.set(tier, []);
    tiers.get(tier)!.push(s);
  }

  const sortedTiers = [...tiers.entries()].sort((a, b) => a[0] - b[0]);
  for (const [, sources] of sortedTiers) {
    const ordered = [...sources].sort((a, b) => hostPriority(a.url) - hostPriority(b.url));
    const resolved = await runInBatches(ordered.slice(0, 12), 6, (src) =>
      extractAndVerifyEmbed(src.url, pageUrl, src.language)
    );
    const valid = resolved.flat().map((s) => ({
      ...s,
      qualityLabel: qualityLabel(s.quality),
    }));
    if (valid.length > 0) {
      return valid.sort(
        (a, b) =>
          languagePriority(a.language) - languagePriority(b.language) ||
          b.quality - a.quality ||
          a.source.localeCompare(b.source)
      );
    }
  }

  return [];
}
