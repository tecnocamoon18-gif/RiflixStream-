import * as cheerio from 'cheerio';
import fs from 'fs';
import path from 'path';
import type { CategoryDef, MediaCard, MediaDetail, VerifiedStream } from '../types.ts';
import {
  decodeBase64Bytes,
  fetchWithTimeout,
  getOrigin,
  qualityLabel,
  runInBatches,
  verifyStreamUrl,
} from '../utils/http.ts';

const BZH_KNOWN_BASES = ['https://bzzh.lat', 'https://bzh.lat', 'https://volkamax.club'];
const BZH_RENTRY_URL = 'https://rentry.co/alpagang';
const BZH_CHATANGO_URL = 'https://ewenethan22bzh.chatango.com/';

const WITV_KNOWN_BASES = [
  'https://witv.channel',
  'https://witv.online',
  'https://witv.team',
  'https://witv.football',
  'https://witv.space',
];

let bzhActiveBase = BZH_KNOWN_BASES[0];
let witvActiveBase = WITV_KNOWN_BASES[0];

const WITV_CATEGORIES: Array<{ slug: string; label: string }> = [
  { slug: 'sport', label: 'Chaînes Sport' },
  { slug: 'cinema', label: 'Chaînes Cinéma' },
  { slug: 'documentaire', label: 'Chaînes Documentaires' },
  { slug: 'generaliste', label: 'Chaînes Généralistes' },
  { slug: 'enfants', label: 'Chaînes Jeunesse' },
  { slug: 'info', label: 'Chaînes Info' },
  { slug: 'musique', label: 'Chaînes Musique' },
  { slug: 'belgique', label: 'Chaînes Belgique' },
  { slug: 'suisse', label: 'Chaînes Suisse' },
];

export const FSTV_CATEGORIES: CategoryDef[] = [
  { id: 'events:live', label: 'Matchs en direct', horizontal: true },
  { id: 'events:today', label: "Matchs aujourd'hui", horizontal: true },
  { id: 'events:tomorrow', label: 'Matchs demain', horizontal: true },
  { id: 'events:upcoming', label: 'Matchs à venir', horizontal: true },
  { id: 'witv:all', label: 'Toutes les chaînes', horizontal: true },
  ...WITV_CATEGORIES.map((c) => ({
    id: `witv:${c.slug}`,
    label: c.label,
    horizontal: true,
  })),
];

export function getFstvStatus() {
  return {
    id: 'fstv' as const,
    name: 'French-Stream TV',
    activeDomain: `${witvActiveBase.replace('https://', '')} · ${bzhActiveBase.replace('https://', '')}`,
    iconUrl: '/assets/icons/fstv.png',
  };
}

// Check which studio channel posters exist locally in public/assets/channels
const localChannelPosters = new Set<string>();
try {
  const dir = path.resolve(process.cwd(), 'public/assets/channels');
  if (fs.existsSync(dir)) {
    for (const file of fs.readdirSync(dir)) {
      if (file.endsWith('.webp')) {
        localChannelPosters.add(file.slice(0, -5));
      }
    }
  }
} catch {
  // ignore
}

const STUDIO_POSTER_ALIASES: Record<string, string> = {
  arte: 'arte-france',
  rts1: 'rts-1',
  rts2: 'rts-2-suisse',
  'rts-2': 'rts-2-suisse',
  automoto: 'automoto-la-chaine-fhd',
  'rtbf-tipik': 'rtbf-tipik-belgique',
};

function studioPosterUrl(slug: string): string | undefined {
  const key = slug.toLowerCase().trim();
  const resolved = localChannelPosters.has(key)
    ? key
    : STUDIO_POSTER_ALIASES[key] && localChannelPosters.has(STUDIO_POSTER_ALIASES[key])
      ? STUDIO_POSTER_ALIASES[key]
      : undefined;
  return resolved ? `/assets/channels/${resolved}.webp` : undefined;
}

const SPORT_LABELS: Record<string, string> = {
  foot: 'Football',
  basket: 'Basketball',
  tennis: 'Tennis',
  rugby: 'Rugby',
  handball: 'Handball',
  cyclisme: 'Cyclisme',
  f1: 'Formule 1',
  moto: 'MotoGP',
  footus: 'Football américain',
  hockey: 'Hockey sur glace',
  boxe: 'Boxe',
  mma: 'MMA',
  magazine: 'Magazine sport',
  athletisme: 'Athlétisme',
  biathlon: 'Biathlon',
  hiver: "Sports d'hiver",
  flechettes: 'Fléchettes',
  golf: 'Golf',
  rallye: 'Rallye',
  motocross: 'Motocross',
  billard: 'Billard',
  combat: 'Sports de combat',
  volley: 'Volleyball',
  padel: 'Padel',
  squash: 'Squash',
  judo: 'Judo',
  pingpong: 'Tennis de table',
  auto: 'Sport automobile',
  baseball: 'Baseball',
  tir: 'Tir sportif',
  sport: 'Sport',
};

const SPORTS_BY_CAT: Record<number, string> = {
  1: 'foot',
  2: 'basket',
  3: 'tennis',
  4: 'rugby',
  5: 'handball',
  6: 'cyclisme',
  7: 'f1',
  8: 'moto',
  9: 'footus',
  10: 'hockey',
  11: 'boxe',
  12: 'mma',
  13: 'magazine',
  14: 'athletisme',
  15: 'biathlon',
  16: 'hiver',
  17: 'flechettes',
  18: 'golf',
  19: 'rallye',
  20: 'motocross',
  21: 'billard',
  22: 'combat',
  24: 'volley',
  25: 'padel',
  27: 'squash',
  32: 'judo',
  34: 'pingpong',
  37: 'auto',
  39: 'baseball',
  59: 'tir',
};

const SPORT_KEYWORDS: Array<[string[], string]> = [
  [['natation', 'nage libre', 'brasse', 'papillon'], 'natation'],
  [['formule 1', 'grand prix de f1'], 'f1'],
  [['moto gp', 'motogp', 'moto 2', 'moto 3', 'superbike'], 'moto'],
  [['nba', 'euroleague', 'betclic elite', 'liga endesa', 'basket'], 'basket'],
  [['top 14', 'pro d2', 'rugby', 'six nations', 'champions cup'], 'rugby'],
  [['nfl', 'ncaa'], 'footus'],
  [['nhl', 'ligue magnus', 'hockey'], 'hockey'],
  [['ufc', 'pfl', 'ksw', 'mma'], 'mma'],
  [['boxe'], 'boxe'],
  [['judo'], 'judo'],
  [['taekwondo', 'karate', 'kick-boxing', 'lutte'], 'combat'],
  [['starligue', 'ehf', 'handball'], 'handball'],
  [['atp', 'wta', 'masters 1000', 'roland-garros', 'wimbledon', 'tennis'], 'tennis'],
  [['tour de', 'cyclisme', 'vtt'], 'cyclisme'],
  [['athletisme', 'marathon', '100m', '200m'], 'athletisme'],
  [['biathlon'], 'biathlon'],
  [['ski', 'snowboard'], 'hiver'],
  [['golf'], 'golf'],
  [['rallye', 'wrc'], 'rallye'],
  [['volley'], 'volley'],
  [['padel'], 'padel'],
  [['squash'], 'squash'],
  [['tennis de table', 'wtt'], 'pingpong'],
  [['mlb', 'baseball'], 'baseball'],
  [['snooker', 'billard'], 'billard'],
  [['magazine'], 'magazine'],
  [['ligue', 'league', 'liga', 'serie a', 'bundesliga', 'eredivisie', 'premiership', 'super lig', 'mls', 'coupe', 'cup'], 'foot'],
];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .trim();
}

function cleanText(value: string): string {
  return value.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectSport(iconUrl: string, text: string): string {
  const m = /\/cat\/(\d+)\./.exec(iconUrl);
  if (m && SPORTS_BY_CAT[parseInt(m[1], 10)]) {
    return SPORTS_BY_CAT[parseInt(m[1], 10)];
  }
  const norm = normalizeText(text);
  for (const [keywords, sport] of SPORT_KEYWORDS) {
    if (keywords.some((kw) => norm.includes(kw))) return sport;
  }
  return 'sport';
}

function sportPosterUrl(sport: string): string {
  const key = sport in SPORT_LABELS ? sport : 'sport';
  return `/assets/sports/${key}.webp`;
}

interface BzhEvent {
  title: string;
  competition?: string;
  dayLabel: string;
  day: 'today' | 'tomorrow' | 'later';
  time?: string;
  url: string;
  sport: string;
  isLive: boolean;
  position: number;
  utcMinutes?: number;
  dateSortKey?: number;
}

interface BzhChannel {
  name: string;
  url: string;
}

const MONTHS_BY_NAME: Record<string, number> = {
  jan: 1, janv: 1, feb: 2, fev: 2, mar: 3, mars: 3, apr: 4, avr: 4,
  may: 5, mai: 5, jun: 6, juin: 6, jul: 7, juil: 7, aug: 8, aou: 8, aout: 8,
  sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function parseUtcMinutes(raw?: string): number | undefined {
  if (!raw) return undefined;
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!m) return undefined;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return undefined;
  return h * 60 + min;
}

function formatParisTime(utcMinutes: number): string {
  // Convert UTC minutes to Europe/Paris local HH:mm
  const now = new Date();
  const utcDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), Math.floor(utcMinutes / 60), utcMinutes % 60));
  return utcDate.toLocaleTimeString('fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function parseDateSortKey(label: string): number | undefined {
  const m = /^(\d{1,2})-([a-zA-Zéû]+)-(\d{4})$/.exec(normalizeText(label));
  if (!m) return undefined;
  const day = parseInt(m[1], 10);
  const month = MONTHS_BY_NAME[m[2].toLowerCase()];
  const year = parseInt(m[3], 10);
  if (!month) return undefined;
  return year * 10000 + month * 100 + day;
}

function parseDay(label: string): 'today' | 'tomorrow' | 'later' {
  const norm = normalizeText(label);
  if (norm.startsWith('aujourd')) return 'today';
  if (norm.startsWith('demain')) return 'tomorrow';
  return 'later';
}

const COMPETITION_SCORES: Array<[string[], number]> = [
  [['magazine'], 10],
  [['ehf', 'starligue', 'handball'], 45],
  [['ligue des champions', 'champions league', 'multiplex - ldc'], 100],
  [['coupe du monde', 'ligue des nations', 'euro 20', 'eliminatoires', 'amical international'], 95],
  [['ligue 1'], 95],
  [['formule 1', 'grand prix de f1'], 90],
  [['tour de france'], 85],
  [['premier league'], 85],
  [['laliga 2', 'liga 2'], 35],
  [['laliga', 'liga espagnole'], 80],
  [['serie a bresil'], 30],
  [['serie a'], 75],
  [['bundesliga 2'], 35],
  [['bundesliga'], 75],
  [['europa league'], 75],
  [['top 14', 'six nations'], 75],
  [['nba'], 75],
  [['ufc'], 75],
  [['roland-garros', 'roland garros', 'wimbledon', 'us open'], 75],
  [['coupe de france'], 70],
  [['moto gp', 'motogp'], 70],
  [['conference league'], 60],
  [['ligue 2', 'fa cup', 'copa del rey', 'coppa italia'], 55],
  [['nfl'], 55],
  [['euroleague', 'betclic elite'], 50],
];

function popularity(ev: BzhEvent): number {
  const text = normalizeText(`${ev.competition || ''} ${ev.title}`);
  const title = normalizeText(ev.title);
  let score = 25;
  for (const [kws, s] of COMPETITION_SCORES) {
    if (kws.some((k) => text.includes(k))) {
      score = s;
      break;
    }
  }
  if (score > 10) {
    if (/\b(?:psg|paris saint-germain|marseille|om|real madrid|barcelone|liverpool|manchester|arsenal|chelsea|bayern|juventus|inter|lyon|monaco)\b/.test(title)) {
      score += 15;
    }
    if (/\bfrance\b/.test(title)) score += 20;
    if (title.includes('finale') && !title.includes('de finale')) score += 10;
  }
  return score;
}

function rankEvents(events: BzhEvent[]): BzhEvent[] {
  const now = new Date();
  const nowUtc = now.getUTCHours() * 60 + now.getUTCMinutes();

  const minutesSince = (ev: BzhEvent) => {
    if (ev.utcMinutes === undefined) return undefined;
    let d = nowUtc - ev.utcMinutes;
    if (d < -720) d += 1440;
    if (d > 720) d -= 1440;
    return d;
  };

  const proximityTier = (ev: BzhEvent) => {
    const delta = minutesSince(ev);
    if (ev.isLive) {
      if (delta === undefined) return 2;
      if (delta >= -20 && delta <= 120) return 0;
      if (delta <= 180) return 1;
      return 2;
    }
    if (ev.day === 'today') {
      if (delta === undefined) return 2;
      if (delta >= -60 && delta <= 120) return 0;
      if (delta >= -180 && delta < -60) return 1;
      return 2;
    }
    return 0;
  };

  return [...events].sort((a, b) => {
    const footDiff = (b.sport === 'foot' ? 1 : 0) - (a.sport === 'foot' ? 1 : 0);
    if (footDiff !== 0) return footDiff;
    const tierDiff = proximityTier(a) - proximityTier(b);
    if (tierDiff !== 0) return tierDiff;
    if (a.day === 'later' && b.day === 'later') {
      const dateDiff = (a.dateSortKey ?? Number.MAX_SAFE_INTEGER) - (b.dateSortKey ?? Number.MAX_SAFE_INTEGER);
      if (dateDiff !== 0) return dateDiff;
    }
    const popDiff = popularity(b) - popularity(a);
    if (popDiff !== 0) return popDiff;
    return a.position - b.position;
  });
}

const EVENT_ROW_SELECTOR = 'tbody.events tr.event, tbody tr:has(td.event-title)';

function isBzhSiteDocument($: cheerio.CheerioAPI): boolean {
  return $(`${EVENT_ROW_SELECTOR}, div.channels a[href], .video-item`).length > 0;
}

let bzhHomeCache: { ts: number; events: BzhEvent[]; channels: BzhChannel[] } | null = null;

async function discoverBzhBases(): Promise<string[]> {
  const [rentry, chatango] = await Promise.all([
    fetchWithTimeout(BZH_RENTRY_URL, { timeoutMs: 6000 }),
    fetchWithTimeout(BZH_CHATANGO_URL, { timeoutMs: 6000 }),
  ]);
  const found: string[] = [];
  const siteRegex = /ohquelbut|quelbut|volka|bzzh|bzh/i;

  if (rentry?.ok) {
    const $ = cheerio.load(rentry.text);
    $('a[href]').each((_, a) => {
      const href = $(a).attr('href') || '';
      const text = $(a).text();
      if (siteRegex.test(href) || siteRegex.test(text)) {
        const org = getOrigin(href);
        if (org && !org.includes('rentry.') && !org.includes('discord')) found.push(org);
      }
    });
  }
  if (chatango?.ok) {
    const matches = chatango.text.match(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
    for (const m of matches) {
      if (siteRegex.test(m) && !m.includes('chatango')) {
        const org = getOrigin(m);
        if (org) found.push(org);
      }
    }
  }
  return [...new Set(found)];
}

async function fetchBzhHome(): Promise<BzhEvent[]> {
  if (bzhHomeCache && Date.now() - bzhHomeCache.ts < 3 * 60 * 1000) {
    return bzhHomeCache.events;
  }

  const bases = [...new Set([bzhActiveBase, ...BZH_KNOWN_BASES])];
  let html = '';
  let baseUrl = bzhActiveBase;

  for (const base of bases) {
    const res = await fetchWithTimeout(`${base}/`, { timeoutMs: 8000 });
    if (res?.ok) {
      const $ = cheerio.load(res.text);
      if (isBzhSiteDocument($)) {
        html = res.text;
        baseUrl = getOrigin(res.url) || base;
        bzhActiveBase = baseUrl;
        break;
      }
    }
  }

  if (!html) {
    const discovered = await discoverBzhBases();
    for (const base of discovered) {
      const res = await fetchWithTimeout(`${base}/`, { timeoutMs: 8000 });
      if (res?.ok) {
        const $ = cheerio.load(res.text);
        if (isBzhSiteDocument($)) {
          html = res.text;
          baseUrl = getOrigin(res.url) || base;
          bzhActiveBase = baseUrl;
          break;
        }
      }
    }
  }

  if (!html) return bzhHomeCache?.events || [];

  const $ = cheerio.load(html);
  const events: BzhEvent[] = [];
  const seen = new Set<string>();

  $(EVENT_ROW_SELECTOR).each((index, el) => {
    const row = $(el);
    const href = row.find('a[href]').first().attr('href');
    if (!href) return;
    let url: string;
    try {
      url = new URL(href, baseUrl).toString();
    } catch {
      return;
    }
    if (seen.has(url)) return;
    seen.add(url);

    const title = cleanText(row.find('.event-title').text());
    if (!title) return;

    const cells = row.find('td');
    const dayLabel = cleanText(cells.eq(1).text());
    const competition = cleanText(row.find('td.hidden-xs').text()) || undefined;
    const statusSrc = cells.last().find('img').attr('src') || '';
    const rawTime = row.find('td.dt').text().trim() || undefined;
    const utcMinutes = parseUtcMinutes(rawTime);
    const localTime = utcMinutes !== undefined ? formatParisTime(utcMinutes) : rawTime;
    const iconSrc = cells.first().find('img').attr('src') || '';

    events.push({
      title,
      competition,
      dayLabel,
      day: parseDay(dayLabel),
      time: localTime,
      url,
      sport: detectSport(iconSrc, `${competition || ''} ${title}`),
      isLive: /\/live\.(gif|png|webp)/i.test(statusSrc),
      position: index,
      utcMinutes,
      dateSortKey: parseDateSortKey(dayLabel),
    });
  });

  const channels: BzhChannel[] = [];
  const seenChannels = new Set<string>();
  $('div.channels a[href]').each((_, el) => {
    const a = $(el);
    const href = a.attr('href');
    const name = cleanText(a.text() || a.attr('title') || '');
    if (!href || !name) return;
    try {
      const url = new URL(href, baseUrl).toString();
      if (seenChannels.has(url)) return;
      seenChannels.add(url);
      channels.push({ name, url });
    } catch {
      // ignore invalid URL
    }
  });

  bzhHomeCache = { ts: Date.now(), events, channels };
  return events;
}

function normalizeChannelKey(name: string): string {
  return normalizeText(name)
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '');
}

async function resolveBzhChannelFallback(channelName: string): Promise<VerifiedStream[]> {
  await fetchBzhHome();
  const channels = bzhHomeCache?.channels || [];
  if (channels.length === 0) return [];

  const target = normalizeChannelKey(channelName);
  const compactTarget = normalizeText(channelName).replace(/[^a-z0-9]+/g, '');
  const matched =
    channels.find((c) => {
      const k = normalizeChannelKey(c.name);
      const ck = normalizeText(c.name).replace(/[^a-z0-9]+/g, '');
      return k === target || ck === compactTarget;
    }) ||
    channels.find((c) => {
      const k = normalizeChannelKey(c.name);
      return k.includes(target) || target.includes(k);
    });

  if (!matched) return [];
  return resolveBzhStreams(matched.url, channelName);
}

// --- WITV ---

interface WitvChannel {
  name: string;
  url: string;
  slug: string;
  posterUrl?: string;
}

const witvChannelCache = new Map<string, { ts: number; items: WitvChannel[] }>();

const CATEGORY_SLUGS = new Set([
  ...WITV_CATEGORIES.map((c) => c.slug),
  'chaines',
  'live',
  'toutes-les-chaines',
  'chaines-live',
]);

function extractWitvChannels($: cheerio.CheerioAPI, baseUrl: string): WitvChannel[] {
  const seen = new Set<string>();
  const out: WitvChannel[] = [];

  $('a[href]').each((_, el) => {
    const anchor = $(el);
    const rawHref = anchor.attr('href');
    if (!rawHref) return;
    let fullUrl: string;
    try {
      fullUrl = new URL(rawHref, baseUrl).toString();
    } catch {
      return;
    }
    const parsedPath = new URL(fullUrl).pathname.replace(/\/+$/, '');
    const m = /^\/chaines-live\/(?:(\d+)-)?([a-z0-9][a-z0-9-]*?)(?:\.html)?$/i.exec(parsedPath);
    if (!m) return;
    const slug = m[2].toLowerCase();
    if (CATEGORY_SLUGS.has(slug) || seen.has(slug)) return;
    seen.add(slug);

    const ownText = anchor.text().trim();
    const genericWords = new Set([
      'live', 'regarder', 'voir', 'stream', 'direct', 'gratuit', 'hd', 'fhd', 'uhd',
      'tv', 'chaine', 'chaîne', 'en', 'la', 'le', 'les', 'cliquez', 'ici', 'play',
    ]);
    const isGeneric =
      ownText.length > 0 && ownText.toLowerCase().split(/\s+/).every((w) => genericWords.has(w));
    const cardLabel = anchor.parent().find('.ann-short_price').text().trim();
    const imgAlt = anchor.find('img').attr('alt')?.trim() || anchor.parent().find('img').attr('alt')?.trim();
    const name = (!isGeneric && ownText) || cardLabel || imgAlt || slug.replace(/-/g, ' ');

    let poster = studioPosterUrl(slug);
    if (!poster) {
      const img = anchor.find('img').first().length ? anchor.find('img').first() : anchor.parent().find('img').first();
      const rawImg = img.attr('src') || img.attr('data-src');
      if (rawImg && !rawImg.startsWith('data:') && !rawImg.includes('media.info')) {
        try {
          poster = new URL(rawImg, baseUrl).toString();
        } catch {
          // ignore
        }
      }
    }

    out.push({ name, url: fullUrl, slug, posterUrl: poster });
  });

  return out;
}

async function fetchWitvChannels(categorySlug?: string): Promise<WitvChannel[]> {
  const key = categorySlug || 'all';
  const cached = witvChannelCache.get(key);
  if (cached && Date.now() - cached.ts < 5 * 60 * 1000) return cached.items;

  const bases = [...new Set([witvActiveBase, ...WITV_KNOWN_BASES])];
  const pathSuffix = categorySlug ? `/chaines-live/${categorySlug}/` : '/chaines-live/';

  for (const base of bases) {
    const all: WitvChannel[] = [];
    const seen = new Set<string>();
    let currentUrl = `${base}${pathSuffix}`;

    for (let page = 1; page <= 5; page++) {
      const res = await fetchWithTimeout(currentUrl, { timeoutMs: 8000 });
      if (!res?.ok) break;
      const $ = cheerio.load(res.text);
      if (!res.text.includes('/chaines-live') && !$('title').text().toLowerCase().includes('witv')) break;

      const resolvedBase = getOrigin(res.url) || base;
      const items = extractWitvChannels($, res.url || currentUrl);
      let added = 0;
      for (const item of items) {
        if (!seen.has(item.slug)) {
          seen.add(item.slug);
          all.push(item);
          added++;
        }
      }
      if (added === 0) break;

      const nextPage = page + 1;
      const nextHref = $('a[href]')
        .filter((_, a) => {
          const h = $(a).attr('href') || '';
          return h.includes(`/page/${nextPage}/`) || h.endsWith(`/page/${nextPage}`) || h.includes(`page=${nextPage}`);
        })
        .first()
        .attr('href');

      if (nextHref) {
        currentUrl = new URL(nextHref, res.url || currentUrl).toString();
      } else if (resolvedBase.includes('witv.online')) {
        currentUrl = `${resolvedBase}${pathSuffix}?page=${nextPage}`;
      } else {
        break;
      }
    }

    if (all.length > 0) {
      witvActiveBase = base;
      witvChannelCache.set(key, { ts: Date.now(), items: all });
      return all;
    }
  }

  return cached?.items || [];
}

function eventToCard(ev: BzhEvent): MediaCard {
  const prefix = ev.time ? `${ev.time} · ` : '';
  return {
    id: `fstv:bzh:${encodeURIComponent(ev.url)}`,
    provider: 'fstv',
    title: `${prefix}${ev.title}`,
    type: 'live',
    url: ev.url,
    posterUrl: sportPosterUrl(ev.sport),
    sport: SPORT_LABELS[ev.sport] || 'Sport',
    competition: ev.competition,
    isLive: ev.isLive,
    time: ev.time,
    dayLabel: ev.dayLabel,
  };
}

function channelToCard(ch: WitvChannel): MediaCard {
  return {
    id: `fstv:witv:${encodeURIComponent(ch.url)}`,
    provider: 'fstv',
    title: ch.name,
    type: 'live',
    url: ch.url,
    posterUrl: ch.posterUrl,
    isLive: true,
    subtitle: 'Chaîne TV en direct',
  };
}

export async function getFstvCatalog(categoryId: string): Promise<{ items: MediaCard[]; hasNext: boolean }> {
  if (categoryId.startsWith('events:')) {
    const mode = categoryId.split(':')[1];
    const events = await fetchBzhHome();
    const filtered = events.filter((e) => {
      if (mode === 'live') return e.isLive;
      if (mode === 'today') return !e.isLive && e.day === 'today';
      if (mode === 'tomorrow') return e.day === 'tomorrow';
      if (mode === 'upcoming') return e.day === 'later';
      return true;
    });
    return {
      items: rankEvents(filtered).slice(0, 60).map(eventToCard),
      hasNext: false,
    };
  }

  if (categoryId === 'witv:all') {
    const channels = await fetchWitvChannels();
    return {
      items: channels.map(channelToCard),
      hasNext: false,
    };
  }

  const slug = categoryId.replace('witv:', '');
  const channels = await fetchWitvChannels(slug);
  return {
    items: channels.map(channelToCard),
    hasNext: false,
  };
}

export async function searchFstv(query: string): Promise<MediaCard[]> {
  const norm = normalizeText(query);
  if (!norm) return [];
  const [events, channels] = await Promise.all([fetchBzhHome(), fetchWitvChannels()]);

  const matchedChannels = channels
    .filter((c) => normalizeText(c.name).includes(norm))
    .map(channelToCard);

  const matchedEvents = rankEvents(
    events.filter((e) => {
      const searchable = normalizeText(`${e.title} ${e.competition || ''} ${SPORT_LABELS[e.sport] || ''} ${e.sport}`);
      return searchable.includes(norm);
    })
  ).map(eventToCard);

  return [...matchedChannels, ...matchedEvents];
}

function isBzhUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      BZH_KNOWN_BASES.some((b) => new URL(b).hostname.toLowerCase() === host) ||
      /bzzh|bzh|volka|quelbut/i.test(host)
    );
  } catch {
    return false;
  }
}

function isWitvUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return WITV_KNOWN_BASES.some((b) => new URL(b).hostname.toLowerCase() === host) || host.includes('witv.');
  } catch {
    return false;
  }
}

export async function getFstvDetail(url: string): Promise<MediaDetail | null> {
  if (isBzhUrl(url)) {
    const events = await fetchBzhHome();
    const parsedPath = new URL(url).pathname;
    const match = events.find((e) => {
      try {
        return new URL(e.url).pathname === parsedPath;
      } catch {
        return false;
      }
    });
    if (match) {
      const sportLabel = SPORT_LABELS[match.sport] || 'Sport';
      return {
        id: `fstv:bzh:${encodeURIComponent(match.url)}`,
        provider: 'fstv',
        title: match.title,
        type: 'live',
        url: match.url,
        posterUrl: sportPosterUrl(match.sport),
        backdropUrl: sportPosterUrl(match.sport),
        plot: [sportLabel, match.competition, match.dayLabel, match.time].filter(Boolean).join(' · '),
        genres: ['Sport en direct', sportLabel, ...(match.competition ? [match.competition] : [])],
        cast: [],
        playData: JSON.stringify({ kind: 'bzh', url: match.url, name: match.title }),
      };
    }
    const res = await fetchWithTimeout(url, { timeoutMs: 8000 });
    if (!res?.ok) return null;
    const $ = cheerio.load(res.text);
    const title = cleanText($('.panel-body h1, h1').first().text()) || 'Événement Sport';
    return {
      id: `fstv:bzh:${encodeURIComponent(url)}`,
      provider: 'fstv',
      title,
      type: 'live',
      url,
      posterUrl: sportPosterUrl('sport'),
      plot: 'Diffusion sportive en direct',
      genres: ['Sport en direct'],
      cast: [],
      playData: JSON.stringify({ kind: 'bzh', url, name: title }),
    };
  }

  if (isWitvUrl(url)) {
    const channels = await fetchWitvChannels();
    const parsedPath = new URL(url).pathname.replace(/\/+$/, '');
    const ch = channels.find((c) => new URL(c.url).pathname.replace(/\/+$/, '') === parsedPath);
    const name = ch?.name || 'Chaîne TV';
    const poster = ch?.posterUrl;
    return {
      id: `fstv:witv:${encodeURIComponent(url)}`,
      provider: 'fstv',
      title: name,
      type: 'live',
      url,
      posterUrl: poster,
      backdropUrl: poster,
      plot: 'Chaîne TV en direct',
      genres: ['TV en direct'],
      cast: [],
      playData: JSON.stringify({ kind: 'witv', url, name }),
    };
  }

  return null;
}

const IGNORED_FRAME_MARKERS = ['/ads/', 'histats', 'youtube.com', 'youtu.be', 'chatango'];

function isUsableFrame(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    if (!host.includes('.')) return false;
    return !IGNORED_FRAME_MARKERS.some((m) => url.toLowerCase().includes(m));
  } catch {
    return false;
  }
}

function decodeEconfigStreams(html: string): string[] {
  const m = /_econfig\s*=\s*['"]([^'"]+)['"]/i.exec(html);
  if (!m?.[1]) return [];
  try {
    const order = [2, 0, 3, 1];
    const decoded1 = Buffer.from(m[1], 'base64').toString('binary');
    const chunkLen = Math.ceil(decoded1.length / 4);
    const reordered: string[] = [];
    for (let i = 0; i < 4; i++) {
      let part = decoded1.substr(i * chunkLen, chunkLen);
      part = part.slice(0, 3) + part.slice(4);
      reordered[order[i]] = Buffer.from(part, 'base64').toString('binary');
    }
    const json = JSON.parse(Buffer.from(reordered.join(''), 'base64').toString('utf8')) as {
      stream_url_nop2p?: string;
      stream_url?: string;
    };
    const out: string[] = [];
    for (const candidate of [json.stream_url_nop2p, json.stream_url]) {
      if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate.trim())) {
        const clean = candidate.trim();
        if (!out.includes(clean)) out.push(clean);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function isDomainProtectedHtml(html: string): boolean {
  const lower = html.toLowerCase();
  return (
    lower.includes('this stream is domain protected') ||
    (lower.includes('<title>not allowed</title>') && lower.includes('window.top'))
  );
}

function extractHlsUrls(html: string): string[] {
  const econfigStreams = decodeEconfigStreams(html);
  const cleaned = html.replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
  const matches = cleaned.match(/https?:\/\/[^\s"'<>\\]+?\.m3u8(?:\?[^\s"'<>\\]*)?/gi) || [];
  return [...new Set([...econfigStreams, ...matches])].filter(
    (u) => !u.toLowerCase().includes('vc=notice')
  );
}

function extractIframeUrls(html: string, baseUrl: string): string[] {
  const regex = /<iframe[^>]*?\s(?:data-)?src\s*=\s*["']\s*([^"']+?)\s*["']/gi;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    try {
      const resolved = new URL(m[1], baseUrl).toString();
      if (isUsableFrame(resolved) && !out.includes(resolved)) out.push(resolved);
    } catch {
      // ignore
    }
  }
  return out;
}

async function resolveEmbedRecursive(
  url: string,
  referer: string,
  depth = 0
): Promise<{ hls: Array<{ url: string; referer: string }>; leafEmbeds: string[] }> {
  if (url.toLowerCase().includes('.m3u8')) {
    return url.toLowerCase().includes('vc=notice')
      ? { hls: [], leafEmbeds: [] }
      : { hls: [{ url, referer }], leafEmbeds: [] };
  }
  let res = await fetchWithTimeout(url, { headers: { Referer: referer }, timeoutMs: 8000 });
  if (!res?.ok) return { hls: [], leafEmbeds: [] };

  // Some embed hosts lock Referer to the BZH origin; retry once with bzhActiveBase if blocked
  if (isDomainProtectedHtml(res.text)) {
    const bzhRef = `${bzhActiveBase}/`;
    if (!referer.startsWith(bzhActiveBase)) {
      const retry = await fetchWithTimeout(url, { headers: { Referer: bzhRef }, timeoutMs: 8000 });
      if (retry?.ok && !isDomainProtectedHtml(retry.text)) {
        res = retry;
      } else {
        return { hls: [], leafEmbeds: [] };
      }
    } else {
      return { hls: [], leafEmbeds: [] };
    }
  }

  const pageUrl = res.url || url;
  const hls = extractHlsUrls(res.text);
  if (hls.length > 0) {
    return { hls: hls.map((u) => ({ url: u, referer: pageUrl })), leafEmbeds: [] };
  }
  if (depth >= 3) return { hls: [], leafEmbeds: [pageUrl] };
  const frames = extractIframeUrls(res.text, pageUrl).slice(0, 3);
  if (frames.length === 0) {
    return { hls: [], leafEmbeds: [pageUrl] };
  }
  const nested = await Promise.all(frames.map((f) => resolveEmbedRecursive(f, pageUrl, depth + 1)));
  return {
    hls: nested.flatMap((n) => n.hls),
    leafEmbeds: nested.flatMap((n) => n.leafEmbeds),
  };
}

function extractVmapPlayerLinks(html: string, baseUrl: string): string[] {
  const tokens: string[] = [];
  const tokenRegex = /data-v\s*=\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(html)) !== null) {
    const t = m[1].trim();
    if (t) tokens.push(t);
  }

  const directNonWt1 = tokens
    .filter((t) => !t.startsWith('wt1_'))
    .map((t) => {
      try {
        return new URL(t, baseUrl).toString();
      } catch {
        return '';
      }
    })
    .filter(Boolean);

  const vmapMatch = /var\s+_a=\[([0-9,\s]+)]\s*,\s*_m=(\d+)/.exec(html);
  if (!vmapMatch) return [...new Set(directNonWt1)];

  const mask = parseInt(vmapMatch[2], 10);
  const decoded = vmapMatch[1]
    .split(',')
    .map((p) => parseInt(p.trim(), 10))
    .filter(Number.isFinite)
    .map((code) => String.fromCharCode(code ^ mask))
    .join('');

  const b64 = decoded.split('|')[2];
  if (!b64) return [...new Set(directNonWt1)];
  const jsonBytes = decodeBase64Bytes(b64);
  if (!jsonBytes) return [...new Set(directNonWt1)];

  try {
    const vmap = JSON.parse(Buffer.from(jsonBytes).toString('utf8'));
    const ordered: string[] = [];
    for (const token of tokens) {
      const raw = String(vmap[token] || '').trim();
      if (raw) {
        try {
          ordered.push(new URL(raw, baseUrl).toString());
        } catch {
          // ignore
        }
      }
    }
    if (ordered.length === 0) {
      for (const raw of Object.values(vmap)) {
        if (typeof raw === 'string' && raw.trim()) {
          try {
            ordered.push(new URL(raw.trim(), baseUrl).toString());
          } catch {
            // ignore
          }
        }
      }
    }
    return [...new Set([...ordered, ...directNonWt1])];
  } catch {
    return [...new Set(directNonWt1)];
  }
}

function extractWitvPlayerStreams(html: string, playerPageUrl: string) {
  const directHls: string[] = [];
  const wtMatch = /_wtPayload\s*=\s*["']([^"']+)["']/.exec(html);
  if (wtMatch?.[1]) {
    const reversed = wtMatch[1].trim().split('').reverse().join('');
    const bytes = decodeBase64Bytes(reversed);
    if (bytes) {
      const decoded = Buffer.from(bytes).toString('utf8').trim();
      if (decoded && !decoded.toLowerCase().includes('vc=notice')) {
        try {
          directHls.push(new URL(decoded, playerPageUrl).toString());
        } catch {
          // ignore
        }
      }
    }
  }

  for (const h of extractHlsUrls(html)) {
    if (!directHls.includes(h)) directHls.push(h);
  }

  const embedUrls: string[] = [];
  const btnRegex =
    /class\s*=\s*["'][^"']*server-btn[^"']*["'][^>]*?data-url\s*=\s*["'](https?:\/\/[^"']+)["']|data-url\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*?class\s*=\s*["'][^"']*server-btn/gi;
  let bm: RegExpExecArray | null;
  while ((bm = btnRegex.exec(html)) !== null) {
    const raw = bm[1] || bm[2];
    if (raw && isUsableFrame(raw) && !embedUrls.includes(raw)) embedUrls.push(raw);
  }
  for (const f of extractIframeUrls(html, playerPageUrl)) {
    if (!f.toLowerCase().includes('vc=notice') && !embedUrls.includes(f)) embedUrls.push(f);
  }

  return { directHls, embedUrls };
}

async function resolveWitvStreams(pageUrl: string, label: string): Promise<VerifiedStream[]> {
  const res = await fetchWithTimeout(pageUrl, { timeoutMs: 8500 });
  if (!res?.ok) return [];
  const baseUri = res.url || pageUrl;
  const $ = cheerio.load(res.text);

  const fromVmap = extractVmapPlayerLinks(res.text, baseUri);
  const fromHrefs: string[] = [];
  $('a[href]').each((_, a) => {
    const raw = $(a).attr('href') || '';
    if (raw.toLowerCase().includes('/player/')) {
      try {
        fromHrefs.push(new URL(raw, baseUri).toString());
      } catch {
        // ignore
      }
    }
  });
  const fromHtml = (res.text.match(/\/player\/[a-z0-9_-]+\/\?[^"'\s<>]*/gi) || []).map((p) => {
    try {
      return new URL(p, baseUri).toString();
    } catch {
      return '';
    }
  });
  const frames = extractIframeUrls(res.text, baseUri);

  const links = [...new Set([...fromVmap, ...fromHrefs, ...fromHtml, ...frames])]
    .filter((u) => u && !u.includes('/player/*') && isUsableFrame(u))
    .slice(0, 6);

  const candidates: Array<{ label: string; url: string; referer: string }> = [];
  const embedFallbacks: Array<{ label: string; url: string; referer: string }> = [];

  await runInBatches(links, 4, async (link) => {
    const idx = links.indexOf(link) + 1;
    if (link.toLowerCase().includes('.m3u8')) {
      candidates.push({ label: `${label} · Source ${idx}`, url: link, referer: baseUri });
      return;
    }
    if (isWitvUrl(link) && link.toLowerCase().includes('/player/')) {
      const pRes = await fetchWithTimeout(link, {
        headers: {
          Referer: baseUri,
          'Sec-Fetch-Dest': 'iframe',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'same-origin',
        },
        timeoutMs: 8000,
      });
      if (pRes?.ok) {
        const finalPlayerUrl = pRes.url || link;
        const extracted = extractWitvPlayerStreams(pRes.text, finalPlayerUrl);
        for (const h of extracted.directHls) {
          candidates.push({ label: `${label} · Source ${idx}`, url: h, referer: finalPlayerUrl });
        }
        if (extracted.directHls.length === 0 && extracted.embedUrls.length > 0) {
          const mirrors = await Promise.all(
            extracted.embedUrls.slice(0, 4).map((e) => resolveEmbedRecursive(e, finalPlayerUrl))
          );
          for (const m of mirrors) {
            for (const h of m.hls) {
              candidates.push({ label: `${label} · Source ${idx}`, url: h.url, referer: h.referer });
            }
            for (const leaf of m.leafEmbeds) {
              embedFallbacks.push({ label: `${label} · Lecteur ${idx}`, url: leaf, referer: finalPlayerUrl });
            }
          }
        }
        return;
      }
    }
    const resolved = await resolveEmbedRecursive(link, baseUri);
    for (const r of resolved.hls) {
      candidates.push({ label: `${label} · Source ${idx}`, url: r.url, referer: r.referer });
    }
    for (const leaf of resolved.leafEmbeds) {
      embedFallbacks.push({ label: `${label} · Lecteur ${idx}`, url: leaf, referer: baseUri });
    }
  });

  const verified: VerifiedStream[] = [];
  const seen = new Set<string>();
  await runInBatches(candidates, 4, async (c) => {
    if (seen.has(c.url)) return;
    seen.add(c.url);
    const org = getOrigin(c.referer);
    const headers: Record<string, string> = { Referer: c.referer };
    if (org) headers.Origin = org;
    const check = await verifyStreamUrl(c.url, headers, true);
    if (check) {
      verified.push({
        source: 'WITV',
        name: c.label,
        language: 'FR',
        url: c.url,
        referer: c.referer,
        origin: org,
        isHls: true,
        quality: check.quality,
        qualityLabel: qualityLabel(check.quality),
      });
    }
  });

  if (verified.length > 0) {
    return verified.sort((a, b) => b.quality - a.quality);
  }

  // Fallback to sandboxed iframe players when HLS URL is dynamically obfuscated
  const seenEmbed = new Set<string>();
  return embedFallbacks
    .filter((e) => {
      if (seenEmbed.has(e.url)) return false;
      seenEmbed.add(e.url);
      return true;
    })
    .slice(0, 4)
    .map((e, i) => ({
      source: 'WITV',
      name: `${label} · Miroir ${i + 1}`,
      language: 'LIVE',
      url: e.url,
      referer: e.referer,
      origin: getOrigin(e.referer),
      isHls: false,
      isEmbed: true,
      quality: 720,
      qualityLabel: 'HD',
    }));
}

async function resolveBzhStreams(pageUrl: string, fallbackName: string): Promise<VerifiedStream[]> {
  const res = await fetchWithTimeout(pageUrl, { timeoutMs: 8500 });
  if (!res?.ok) return [];
  const baseUri = res.url || pageUrl;
  const html = res.text;
  const $ = cheerio.load(html);

  const titles = new Map<number, string>();
  const titleRegex = /titles\[(\d+)]\s*=\s*'((?:\\'|[^'])*)'/g;
  let tm: RegExpExecArray | null;
  while ((tm = titleRegex.exec(html)) !== null) {
    const idx = parseInt(tm[1], 10);
    const t = cleanText(tm[2].replace(/\\'/g, "'").replace(/\\\//g, '/')).replace(/^Link\s+(\d+)$/i, 'Lecteur $1');
    if (t) titles.set(idx, t);
  }

  const tabs = $('.video-btn')
    .map((_, el) => cleanText($(el).text()))
    .get();

  const embeds: Array<{ label: string; url: string }> = [];
  const embedRegex = /embeds\[(\d+)]\s*=\s*'((?:\\'|[^'])*)'/g;
  let em: RegExpExecArray | null;
  while ((em = embedRegex.exec(html)) !== null) {
    const idx = parseInt(em[1], 10);
    const unescaped = em[2].replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\//g, '/');
    const src = /<iframe[^>]*?\s(?:data-)?src\s*=\s*["']\s*([^"']+?)\s*["']/i.exec(unescaped)?.[1];
    if (src) {
      try {
        const abs = new URL(src, baseUri).toString();
        if (isUsableFrame(abs)) {
          embeds.push({
            label: titles.get(idx) || tabs[idx] || `Lecteur ${idx + 1}`,
            url: abs,
          });
        }
      } catch {
        // ignore
      }
    }
  }

  $('.video iframe[src]').each((i, el) => {
    const src = $(el).attr('src');
    if (src) {
      try {
        const abs = new URL(src, baseUri).toString();
        if (isUsableFrame(abs)) embeds.push({ label: `Lecteur ${i + 1}`, url: abs });
      } catch {
        // ignore
      }
    }
  });

  const uniqueEmbeds = embeds.filter((e, i, arr) => arr.findIndex((x) => x.url === e.url) === i).slice(0, 6);
  const candidates: Array<{ label: string; url: string; referer: string }> = [];
  const embedFallbacks: Array<{ label: string; url: string; referer: string }> = [];

  await runInBatches(uniqueEmbeds, 4, async (emb) => {
    const resolved = await resolveEmbedRecursive(emb.url, baseUri);
    for (const r of resolved.hls) {
      candidates.push({ label: `${fallbackName} · ${emb.label}`, url: r.url, referer: r.referer });
    }
    for (const leaf of resolved.leafEmbeds) {
      embedFallbacks.push({ label: `${fallbackName} · ${emb.label}`, url: leaf, referer: baseUri });
    }
  });

  const verified: VerifiedStream[] = [];
  const seen = new Set<string>();
  await runInBatches(candidates, 4, async (c) => {
    if (seen.has(c.url)) return;
    seen.add(c.url);
    const org = getOrigin(c.referer);
    const headers: Record<string, string> = { Referer: c.referer };
    if (org) headers.Origin = org;
    const check = await verifyStreamUrl(c.url, headers, true);
    if (check) {
      verified.push({
        source: 'BZH-Sport',
        name: c.label,
        language: 'LIVE',
        url: c.url,
        referer: c.referer,
        origin: org,
        isHls: true,
        quality: check.quality,
        qualityLabel: qualityLabel(check.quality),
      });
    }
  });

  if (verified.length > 0) {
    return verified.sort((a, b) => b.quality - a.quality);
  }

  const seenEmbed = new Set<string>();
  return embedFallbacks
    .filter((e) => {
      if (seenEmbed.has(e.url)) return false;
      seenEmbed.add(e.url);
      return true;
    })
    .slice(0, 4)
    .map((e) => ({
      source: 'BZH-Sport',
      name: e.label,
      language: 'LIVE',
      url: e.url,
      referer: e.referer,
      origin: getOrigin(e.referer),
      isHls: false,
      isEmbed: true,
      quality: 720,
      qualityLabel: 'HD',
    }));
}

export async function getFstvLinks(playData: string): Promise<VerifiedStream[]> {
  let parsed: { kind?: string; url: string; name?: string } = { url: playData };
  try {
    parsed = JSON.parse(playData);
  } catch {
    // raw url fallback
  }

  if (parsed.kind === 'bzh' || isBzhUrl(parsed.url)) {
    return resolveBzhStreams(parsed.url, parsed.name || 'Direct');
  }

  if (parsed.kind === 'witv' || isWitvUrl(parsed.url)) {
    const label = parsed.name || 'Chaîne TV';
    const witvStreams = await resolveWitvStreams(parsed.url, label);
    if (witvStreams.length > 0) return witvStreams;
    const bzhFallback = await resolveBzhChannelFallback(label);
    if (bzhFallback.length > 0) return bzhFallback;
  }

  return [];
}
