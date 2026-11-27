import * as cheerio from 'cheerio';
import type { CategoryDef, EpisodeItem, MediaCard, MediaDetail, VerifiedStream } from '../types.ts';
import {
  extractAndVerifyEmbed,
  fetchWithTimeout,
  hostPriority,
  languagePriority,
  languageTier,
  qualityLabel,
  runInBatches,
} from '../utils/http.ts';
import { extractTmdbExtras, findTmdbMatch, getTmdb, getTmdbDetails, normalizeTitle, titleKey, tmdbImage } from './tmdb.ts';

const PORTAL_URL = 'https://fstream.info/';
const MIRRORS = [
  'https://fs26.lol',
  'https://fs016.lol',
  'https://fs16.lol',
  'https://french-stream.pink',
  'https://french-stream.net',
  'https://fstream.info',
];

let activeMainUrl = MIRRORS[0];
const discoveredMirrors: string[] = [];
let portalCache: { ts: number; urls: string[] } | null = null;
const siteCookies = new Map<string, string>();

export const FRENCHSTREAM_CATEGORIES: CategoryDef[] = [
  { id: 'films', label: 'Derniers Films' },
  { id: 's-tv', label: 'Dernières Séries' },
  { id: 'films/top-film', label: 'Top Films' },
  { id: 'films/cultes', label: 'Notre Sélection' },
  { id: 'sries-du-moment', label: 'Séries du moment' },
  { id: 's-tv/netflix-series-', label: 'Nouveautés Netflix' },
  { id: 's-tv/series-disney-plus', label: 'Nouveautés Disney+' },
  { id: 's-tv/series-apple-tv', label: 'Nouveautés Apple TV+' },
  { id: 's-tv/serie-amazon-prime-videos', label: 'Nouveautés Prime Video' },
  { id: 'films/animations', label: 'Films Animation' },
  { id: 'films/thrillers', label: 'Films Thriller' },
  { id: 'films/drames', label: 'Films Drame' },
  { id: 'films/policiers', label: 'Films Policier' },
  { id: 'films/actions', label: 'Films Action' },
  { id: 'films/comedies', label: 'Films Comédie' },
  { id: 'films/epouvante-horreurs', label: 'Films Épouvante & Horreur' },
  { id: 'films/science-fictions', label: 'Films Science-fiction' },
  { id: 'films/fantastiques', label: 'Films Fantastique' },
  { id: 'animation-serie-', label: 'Séries Animation' },
  { id: 'drame-serie-', label: 'Séries Drame' },
  { id: 'thriller-series-', label: 'Séries Thriller' },
  { id: 'action-serie-', label: 'Séries Action' },
  { id: 'comedie-serie-', label: 'Séries Comédie' },
  { id: 'science-fiction-series-', label: 'Séries Science-fiction' },
  { id: 'k-drama-', label: 'K-Drama' },
];

export function getFrenchStreamStatus() {
  return {
    id: 'frenchstream' as const,
    name: 'French-Stream',
    activeDomain: activeMainUrl,
    iconUrl: '/assets/icons/frenchstream.png',
  };
}

function cookieHeader(): string | undefined {
  if (siteCookies.size === 0) return undefined;
  return [...siteCookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function extractBrowserVerificationCookie(html: string): [string, string] | null {
  const m = /document\.cookie\s*=\s*["']fsschal=([^;"']+)/i.exec(html);
  const val = m?.[1]?.trim();
  return val ? ['fsschal', val] : null;
}

async function verifiedGet(url: string) {
  const cookie = cookieHeader();
  const res = await fetchWithTimeout(url, {
    headers: cookie ? { Cookie: cookie } : {},
    timeoutMs: 10000,
  });
  if (!res || !res.ok) return res;
  const challenge = extractBrowserVerificationCookie(res.text);
  if (!challenge) return res;
  siteCookies.set(challenge[0], challenge[1]);
  const updatedCookie = cookieHeader();
  return fetchWithTimeout(url, {
    headers: updatedCookie ? { Cookie: updatedCookie } : {},
    timeoutMs: 10000,
  });
}

async function portalMirrorCandidates(): Promise<string[]> {
  if (portalCache && Date.now() - portalCache.ts < 10 * 60 * 1000) {
    return portalCache.urls;
  }
  const res = await fetchWithTimeout(PORTAL_URL, { timeoutMs: 8000 });
  const urls: string[] = [];
  if (res?.ok) {
    const regex = /(?:https?:\/\/)?((?:fs\d+|french-stream|fstream)[a-z0-9.-]*\.[a-z]{2,})/gi;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(res.text)) !== null) {
      const host = m[1].toLowerCase();
      if (host !== 'fstream.info' && !host.endsWith('.fstream.info')) {
        const full = `https://${host}`;
        if (!urls.includes(full)) urls.push(full);
      }
    }
  }
  portalCache = { ts: Date.now(), urls };
  return urls;
}

function replaceOrigin(url: string, newOrigin: string): string {
  try {
    const parsed = new URL(url);
    return `${newOrigin}${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

async function safeGet(url: string) {
  const initial = await verifiedGet(url);
  if (initial?.ok) return initial;

  const allOrigins = [...new Set([activeMainUrl, ...MIRRORS, ...discoveredMirrors])];
  for (const origin of allOrigins) {
    const candidate = replaceOrigin(url, origin);
    if (candidate === url && initial) continue;
    const attempt = await verifiedGet(candidate);
    if (attempt?.ok) {
      activeMainUrl = origin;
      return attempt;
    }
  }

  const portalOrigins = await portalMirrorCandidates();
  for (const origin of portalOrigins) {
    const attempt = await verifiedGet(replaceOrigin(url, origin));
    if (attempt?.ok) {
      activeMainUrl = origin;
      if (!MIRRORS.includes(origin) && !discoveredMirrors.includes(origin)) {
        discoveredMirrors.push(origin);
      }
      return attempt;
    }
  }

  return initial;
}

function highQualityImage(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/(\/t\/p\/)(?:w|h)\d+(\/)/i, '$1w780$2');
}

function fixUrl(raw: string | undefined, base: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:')) return undefined;
  try {
    return new URL(trimmed, base).toString();
  } catch {
    return undefined;
  }
}

function isCameraLabel(label?: string): boolean {
  if (!label) return false;
  return /\b(?:HDCAM|HDTS|HD-TC|CAM(?:RIP)?|TS|TELESYNC|TELECINE)\b/i.test(label);
}

function normalizeDisplayQuality(label?: string): string | undefined {
  if (!label) return undefined;
  const u = label.toUpperCase();
  if (/\b(?:2160P?|4K|UHD)\b/.test(u)) return '4K';
  if (/\bBLU-?RAY\b/.test(u)) return 'BluRay';
  if (/\b(?:WEB-?DL|WEBRIP)\b/.test(u)) return 'WEBRip';
  if (/\b(?:1080P?|FHD|HD)\b/.test(u)) return 'HD';
  return undefined;
}

function parseCards(html: string, baseUrl: string): MediaCard[] {
  const $ = cheerio.load(html);
  const items: MediaCard[] = [];
  const seen = new Set<string>();

  $('div.short').each((_, el) => {
    const card = $(el);
    const anchor = card.find('a.short-poster').first().length ? card.find('a.short-poster').first() : card.find('a').first();
    const href = fixUrl(anchor.attr('href'), baseUrl);
    if (!href) return;

    const rawTitle =
      anchor.attr('title')?.trim() ||
      anchor.attr('alt')?.trim() ||
      card.find('.short-title').text().trim();
    if (!rawTitle) return;

    const img = card.find('img').first();
    let poster = fixUrl(img.attr('src'), baseUrl);
    if (!poster) poster = fixUrl(img.attr('data-src'), baseUrl);
    poster = highQualityImage(poster);

    const dateText = card.find('.date').text().split('-')[0]?.trim();
    const year = dateText ? parseInt(dateText, 10) : undefined;
    const isSeries =
      /saison/i.test(rawTitle) || /\/series\//i.test(href) || /\/s-tv\//i.test(href);

    const rawQuality = card.find('.film-quality, .quality, .short-quality').text().trim();
    if (!isSeries && isCameraLabel(rawQuality)) return;

    const quality = normalizeDisplayQuality(rawQuality);
    const versionText = card.find('.film-version').text().trim();
    const language = !isSeries
      ? /VF/i.test(versionText)
        ? 'VF'
        : /VOSTFR/i.test(versionText)
          ? 'VOSTFR'
          : undefined
      : undefined;

    const title = isSeries ? normalizeTitle(rawTitle) : rawTitle;
    const dedupKey = isSeries ? `tv|${normalizeTitle(title).toLowerCase()}` : `movie|${href}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);

    items.push({
      id: `frenchstream:${encodeURIComponent(href)}`,
      provider: 'frenchstream',
      title,
      type: isSeries ? 'tv' : 'movie',
      url: href,
      posterUrl: poster,
      year: Number.isFinite(year) ? year : undefined,
      quality,
      language,
    });
  });

  return items;
}

async function enrichCards(items: MediaCard[]): Promise<void> {
  await Promise.race([
    runInBatches(items, 12, async (item) => {
      const match = await findTmdbMatch(item.title, item.year, item.type === 'tv');
      if (match) {
        if (match.id) item.tmdbId = match.id;
        if (typeof match.vote_average === 'number' && match.vote_average > 0) {
          item.score = Math.round(match.vote_average * 10) / 10;
        }
      }
    }),
    new Promise((resolve) => setTimeout(resolve, 1600)),
  ]);
}

export async function getFrenchStreamCatalog(
  categoryId: string,
  page = 1
): Promise<{ items: MediaCard[]; hasNext: boolean }> {
  const url = page > 1 ? `${activeMainUrl}/${categoryId}/page/${page}` : `${activeMainUrl}/${categoryId}`;
  const res = await safeGet(url);
  if (!res?.ok) return { items: [], hasNext: false };

  const items = parseCards(res.text, res.url || activeMainUrl);
  await enrichCards(items);
  return {
    items,
    hasNext: items.length > 0,
  };
}

export async function searchFrenchStream(query: string): Promise<MediaCard[]> {
  if (!query.trim()) return [];
  const url = `${activeMainUrl}/?do=search&subaction=search&story=${encodeURIComponent(query.trim())}`;
  const res = await safeGet(url);
  if (!res?.ok) return [];
  const items = parseCards(res.text, res.url || activeMainUrl);
  await enrichCards(items);
  return items;
}

function extractContentId(url: string): string | undefined {
  return /[?&]newsid=([0-9]+)/.exec(url)?.[1] || /\/([0-9]+)-[^/]+\.html/.exec(url)?.[1];
}

function extractSeasonNumber(title: string): number | undefined {
  const m = /\bsaison\s+(\d+)\b/i.exec(title);
  return m ? parseInt(m[1], 10) : undefined;
}

function cleanDescription(text: string): string {
  return text
    .replace(/^\s*r[ée]sum[ée]\s+(?:du\s+film|de\s+la\s+s[ée]rie)\s+.*?\s+en\s+streaming\s+complet.*?\bsans\s+inscription\b\s*/is, '')
    .trim();
}

export async function getFrenchStreamDetail(url: string): Promise<MediaDetail | null> {
  const res = await safeGet(url);
  if (!res?.ok) return null;

  const pageUrl = res.url || url;
  const $ = cheerio.load(res.text);
  const siteTitle = $('h1#s-title').text().trim() || $('h1').first().text().trim();
  if (!siteTitle) return null;

  const canonicalTitle = normalizeTitle(siteTitle);
  let poster = highQualityImage(fixUrl($('div.fposter img').attr('src'), pageUrl));
  if (!poster) {
    const bgMatch = /url\((https?:\/\/\S+)\)/.exec(res.text);
    poster = highQualityImage(bgMatch?.[1]);
  }

  const description = cleanDescription($('div.fdesc').text() || $('#s-desc').text() || '');
  const yearSource = `${siteTitle} ${$('span.release').text()} ${$('meta[property="og:title"]').attr('content') || ''}`;
  const yearMatch = yearSource.match(/\b(?:19|20)\d{2}\b/g);
  const siteYear = yearMatch ? parseInt(yearMatch[yearMatch.length - 1], 10) : undefined;

  const siteGenres: string[] = [];
  $('#s-list li').each((_, el) => {
    const label = $(el).find('span').first().text().trim();
    if (/^genre/i.test(label)) {
      $(el)
        .find('a')
        .each((__, a) => {
          const g = $(a).text().trim();
          if (g && !siteGenres.includes(g)) siteGenres.push(g);
        });
    }
  });

  const isSeries =
    /saison/i.test(siteTitle) ||
    $('div.episodes-wrapper').length > 0 ||
    $('#serie-config, #sv-cfg').length > 0;

  const detailsPromise = getTmdbDetails(canonicalTitle, siteYear, isSeries);

  let siteEpisodes: Array<{ season: number; episode: number; playData: string }> = [];
  if (isSeries) {
    const currentSeason = extractSeasonNumber(siteTitle) || 1;
    const serieTag =
      $('#serie-data').attr('data-serie-tag')?.trim() ||
      $('#serie-data .sd-tagz a').text().trim() ||
      $('#serie-data .sd-tagz').text().trim();
    const newsId = extractContentId(pageUrl) || $('#serie-data').attr('data-newsid')?.trim();

    let seasonRefs: Array<{ season: number; url: string }> = [];
    if (serieTag && /^s-\d+$/.test(serieTag) && newsId) {
      const seasonsApiUrl = `${activeMainUrl}/engine/ajax/get_seasons.php?serie_tag=${encodeURIComponent(
        serieTag
      )}&news_id=${encodeURIComponent(newsId)}`;
      const apiRes = await safeGet(seasonsApiUrl);
      if (apiRes?.ok) {
        try {
          const arr = JSON.parse(apiRes.text);
          if (Array.isArray(arr)) {
            const cKey = titleKey(canonicalTitle);
            for (const item of arr) {
              const t = String(item.title || '').trim();
              const s = extractSeasonNumber(t);
              if (!s || titleKey(normalizeTitle(t)) !== cKey) continue;
              const full = fixUrl(item.full_url, activeMainUrl);
              if (full) seasonRefs.push({ season: s, url: full });
            }
          }
        } catch {
          // ignore
        }
      }
    }

    const bySeason = new Map<number, string>();
    for (const r of seasonRefs) {
      if (!bySeason.has(r.season)) bySeason.set(r.season, r.url);
    }
    bySeason.set(currentSeason, pageUrl);

    const refs = [...bySeason.entries()]
      .map(([season, refUrl]) => ({ season, url: refUrl }))
      .sort((a, b) => a.season - b.season);

    await runInBatches(refs, 4, async (ref) => {
      let sDoc = $;
      if (ref.url !== pageUrl) {
        const refRes = await safeGet(ref.url);
        if (!refRes?.ok) return;
        sDoc = cheerio.load(refRes.text);
      }
      const epNewsId =
        sDoc('#serie-config, #sv-cfg').attr('data-news-id')?.trim() || extractContentId(ref.url);
      if (!epNewsId) return;

      const epRes = await safeGet(`${activeMainUrl}/ep-data.php?id=${epNewsId}`);
      if (!epRes?.ok) return;
      try {
        const root = JSON.parse(epRes.text);
        const epMap = new Map<number, Record<string, string[]>>();
        for (const lang of ['vf', 'vostfr']) {
          const group = root[lang];
          if (!group || typeof group !== 'object') continue;
          for (const [epKey, hosts] of Object.entries(group)) {
            const epNum = parseInt(epKey, 10);
            if (!epNum || !hosts || typeof hosts !== 'object') continue;
            const urls = Object.values(hosts as Record<string, string>)
              .map((u) => (typeof u === 'string' ? u.trim() : ''))
              .filter((u) => u.startsWith('http'));
            if (urls.length > 0) {
              if (!epMap.has(epNum)) epMap.set(epNum, {});
              epMap.get(epNum)![lang.toUpperCase()] = [...new Set(urls)];
            }
          }
        }
        for (const [epNum, links] of epMap.entries()) {
          siteEpisodes.push({
            season: ref.season,
            episode: epNum,
            playData: JSON.stringify({ kind: 'frenchstream_episode', episode: epNum, links }),
          });
        }
      } catch {
        // ignore invalid json
      }
    });

    siteEpisodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
  }

  const details = await detailsPromise;
  const extras = extractTmdbExtras(details, isSeries);
  const tmdbGenres: string[] = (details?.genres || []).map((g: any) => g.name).filter(Boolean);
  const genres = [...new Set([...siteGenres, ...tmdbGenres])];
  const tmdbPoster = tmdbImage(details?.poster_path, 'w780');
  const backdropUrl = tmdbImage(details?.backdrop_path, 'w1280');
  const tmdbYear = (isSeries ? details?.first_air_date : details?.release_date)?.slice(0, 4);
  const recommendations = parseCards(res.text, pageUrl).slice(0, 12);

  if (!isSeries) {
    const contentId = extractContentId(pageUrl);
    if (!contentId) return null;
    return {
      id: `frenchstream:${encodeURIComponent(pageUrl)}`,
      provider: 'frenchstream',
      title: canonicalTitle,
      type: 'movie',
      url: pageUrl,
      posterUrl: tmdbPoster || poster,
      backdropUrl,
      logoUrl: extras.logoUrl,
      plot: description || details?.overview || '',
      year: siteYear || (tmdbYear ? parseInt(tmdbYear, 10) : undefined),
      duration: details?.runtime > 0 ? details.runtime : undefined,
      score: details?.vote_average > 0 ? Math.round(details.vote_average * 10) / 10 : undefined,
      contentRating: extras.contentRating,
      genres,
      cast: extras.cast,
      trailerUrl: extras.trailerUrl,
      tmdbId: details?.id || undefined,
      imdbId: details?.imdb_id || details?.external_ids?.imdb_id || undefined,
      playData: `${activeMainUrl}/engine/ajax/film_api.php?id=${contentId}`,
      recommendations,
    };
  }

  // Enrich episodes with TMDB season details
  const tmdbEpMap = new Map<string, any>();
  if (details?.id) {
    const distinctSeasons = [...new Set(siteEpisodes.map((e) => e.season))];
    await runInBatches(distinctSeasons, 4, async (sNum) => {
      const sJson = await getTmdb(`tv/${details.id}/season/${sNum}`);
      for (const ep of sJson?.episodes || []) {
        if (ep.episode_number) tmdbEpMap.set(`${sNum}:${ep.episode_number}`, ep);
      }
    });
  }

  const episodes: EpisodeItem[] = siteEpisodes.map((se) => {
    const meta = tmdbEpMap.get(`${se.season}:${se.episode}`);
    return {
      id: `frenchstream:${se.season}:${se.episode}`,
      season: se.season,
      episode: se.episode,
      title: meta?.name || `Épisode ${se.episode}`,
      overview: meta?.overview || undefined,
      posterUrl: tmdbImage(meta?.still_path, 'w780') || tmdbPoster || poster,
      runtime: meta?.runtime > 0 ? meta.runtime : undefined,
      airDate: meta?.air_date || undefined,
      score: meta?.vote_average > 0 ? Math.round(meta.vote_average * 10) / 10 : undefined,
      playData: se.playData,
    };
  });

  return {
    id: `frenchstream:${encodeURIComponent(pageUrl)}`,
    provider: 'frenchstream',
    title: canonicalTitle,
    type: 'tv',
    url: pageUrl,
    posterUrl: tmdbPoster || poster,
    backdropUrl,
    logoUrl: extras.logoUrl,
    plot: description || details?.overview || '',
    year: siteYear || (tmdbYear ? parseInt(tmdbYear, 10) : undefined),
    score: details?.vote_average > 0 ? Math.round(details.vote_average * 10) / 10 : undefined,
    contentRating: extras.contentRating,
    status: extras.status,
    genres,
    cast: extras.cast,
    trailerUrl: extras.trailerUrl,
    tmdbId: details?.id || undefined,
    imdbId: details?.external_ids?.imdb_id || undefined,
    episodes,
    recommendations,
  };
}

export async function getFrenchStreamLinks(playData: string): Promise<VerifiedStream[]> {
  const grouped = new Map<string, string[]>();

  const addLink = (lang: string, url?: string) => {
    if (!url) return;
    const clean = url.trim();
    if (!clean.startsWith('http://') && !clean.startsWith('https://')) return;
    const upper = lang.toUpperCase();
    if (!grouped.has(upper)) grouped.set(upper, []);
    const list = grouped.get(upper)!;
    if (!list.includes(clean)) list.push(clean);
  };

  if (playData.startsWith('{')) {
    try {
      const parsed = JSON.parse(playData);
      if (parsed.kind === 'frenchstream_episode' && parsed.links) {
        for (const [lang, urls] of Object.entries(parsed.links)) {
          if (Array.isArray(urls)) {
            for (const u of urls) addLink(lang, String(u));
          }
        }
      }
    } catch {
      // ignore
    }
  } else if (playData.includes('film_api.php')) {
    const res = await safeGet(playData);
    if (res?.ok) {
      try {
        const json = JSON.parse(res.text);
        const players = json?.players;
        if (players && typeof players === 'object') {
          for (const key of Object.keys(players).sort()) {
            const p = players[key];
            if (!p || typeof p !== 'object') continue;
            addLink('VF', p.default);
            addLink('VF', p.vff);
            addLink('VFQ', p.vfq);
            addLink('VOSTFR', p.vostfr);
          }
        }
      } catch {
        // ignore
      }
    }
  }

  if (grouped.size === 0) return [];

  const tiers = new Map<number, Array<{ language: string; url: string }>>();
  for (const [language, links] of grouped.entries()) {
    const tier = languageTier(language);
    if (!tiers.has(tier)) tiers.set(tier, []);
    const sortedLinks = [...links].sort((a, b) => hostPriority(a) - hostPriority(b));
    for (const url of sortedLinks) {
      tiers.get(tier)!.push({ language, url });
    }
  }

  const sortedTiers = [...tiers.entries()].sort((a, b) => a[0] - b[0]);
  for (const [, requests] of sortedTiers) {
    const resolved = await runInBatches(requests.slice(0, 14), 6, ({ language, url }) =>
      extractAndVerifyEmbed(url, activeMainUrl, language)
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
