import * as cheerio from 'cheerio';

export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': USER_AGENT,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
};

export interface FetchResult {
  ok: boolean;
  status: number;
  url: string;
  text: string;
  headers: Headers;
}

export async function fetchWithTimeout(
  url: string,
  options: {
    method?: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  } = {}
): Promise<FetchResult | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 9000);
  try {
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers: {
        ...BROWSER_HEADERS,
        ...options.headers,
      },
      body: options.body,
      redirect: 'follow',
      signal: controller.signal,
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      url: res.url || url,
      text,
      headers: res.headers,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchJson<T = unknown>(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 8000
): Promise<T | null> {
  const res = await fetchWithTimeout(url, { headers, timeoutMs });
  if (!res || !res.ok) return null;
  try {
    return JSON.parse(res.text) as T;
  } catch {
    return null;
  }
}

/**
 * Pure TypeScript Dean Edwards p,a,c,k,e,d unpacker (safe, no eval()).
 */
export function jsUnpack(source: string): string | null {
  const regex =
    /eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]*?\}\('([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/g;
  const results: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(source)) !== null) {
    let payload = match[1]
      .replace(/\\'/g, "'")
      .replace(/\\\\/g, '\\');
    const radix = parseInt(match[2], 10);
    const count = parseInt(match[3], 10);
    const symtab = match[4].split('|');

    if (!Number.isFinite(radix) || !Number.isFinite(count) || symtab.length === 0) {
      continue;
    }

    const encode = (c: number): string => {
      const first = c < radix ? '' : encode(Math.floor(c / radix));
      const rem = c % radix;
      const char = rem > 35 ? String.fromCharCode(rem + 29) : rem.toString(36);
      return first + char;
    };

    const dict = new Map<string, string>();
    for (let i = 0; i < count; i++) {
      const key = encode(i);
      const val = symtab[i] || key;
      dict.set(key, val);
    }

    payload = payload.replace(/\b\w+\b/g, (word) => dict.get(word) ?? word);
    results.push(payload);
  }

  return results.length > 0 ? results.join('\n') : null;
}

const FSVID_XOR_REGEX =
  /var\s+k\s*=\s*\[([0-9,\s]+)]\s*,\s*b\s*=\s*atob\(s\).*?\}\)\(\s*["']([A-Za-z0-9+/_=-]+)["']\s*\)/is;

export function decodeBase64Bytes(input: string): Uint8Array | null {
  const clean = input.trim().replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  if (!clean) return null;
  try {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  } catch {
    return null;
  }
}

export function decodeFsvidSource(script: string): string | null {
  const match = FSVID_XOR_REGEX.exec(script);
  if (!match) return null;
  const key = match[1]
    .split(',')
    .map((x) => parseInt(x.trim(), 10))
    .filter((x) => Number.isFinite(x));
  if (key.length === 0) return null;
  const encrypted = decodeBase64Bytes(match[2]);
  if (!encrypted) return null;

  let out = '';
  for (let i = 0; i < encrypted.length; i++) {
    out += String.fromCharCode(encrypted[i] ^ key[i % key.length]);
  }
  const trimmed = out.trim();
  return trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : null;
}

export function isPlayableMediaUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    return (
      host !== 'fstream.top' &&
      !host.endsWith('.fstream.top') &&
      !path.includes('/troll/') &&
      !url.toLowerCase().includes('vc=notice')
    );
  } catch {
    return false;
  }
}

const MEDIA_URL_REGEX = /https?:\/\/[^\s"'\\<>]+?\.(?:m3u8|mp4)(?:\?[^\s"'\\<>]*)?/gi;

export function extractPlayableMediaUrls(html: string): string[] {
  const found: string[] = [];

  const collect = (text: string) => {
    const fsvid = decodeFsvidSource(text);
    if (fsvid) found.push(fsvid);

    const cleaned = text.replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
    let m: RegExpExecArray | null;
    MEDIA_URL_REGEX.lastIndex = 0;
    while ((m = MEDIA_URL_REGEX.exec(cleaned)) !== null) {
      found.push(m[0]);
    }
  };

  try {
    const $ = cheerio.load(html);
    $('script').each((_, el) => {
      const content = $(el).html() || $(el).text() || '';
      if (content.includes('eval(function(p,a,c,k,e,')) {
        const unpacked = jsUnpack(content);
        if (unpacked) collect(unpacked);
      }
    });
  } catch {
    // ignore cheerio parse failure
  }

  const wholeUnpacked = jsUnpack(html);
  if (wholeUnpacked) collect(wholeUnpacked);

  // Also check Voe-style base64 or hex JSON payloads & standard sources:[...]
  const voeHlsMatch = /['"]hls['"]\s*:\s*['"]([^'"]+)['"]/i.exec(html);
  if (voeHlsMatch) {
    const val = voeHlsMatch[1];
    if (val.startsWith('http')) {
      found.push(val);
    } else {
      const decoded = decodeBase64Bytes(val);
      if (decoded) {
        const str = Buffer.from(decoded).toString('utf8');
        if (str.startsWith('http')) found.push(str);
      }
    }
  }

  collect(html);

  return [...new Set(found)].filter(isPlayableMediaUrl);
}

export function inferQuality(url: string): number {
  const matches = url.match(/(?<!\d)(2160|1440|1080|720|576|540|480|360|240)(?:p)?(?!\d)/gi);
  if (!matches) return 0;
  return Math.max(...matches.map((m) => parseInt(m, 10)).filter(Number.isFinite));
}

export function normalizeQuality(width: number, height: number): number {
  if (width >= 3000 || height >= 1500) return 2160;
  if (height >= 1100) return 1440;
  if (width >= 1600 || height >= 800) return 1080;
  if (width >= 1100 || height >= 600) return 720;
  if (width >= 700 || height >= 400) return 480;
  if (width >= 600 || height >= 300) return 360;
  return height;
}

export function qualityLabel(q: number): string {
  if (q >= 2160) return '4K';
  if (q >= 1440) return '1440p';
  if (q >= 1080) return '1080p';
  if (q >= 720) return '720p';
  if (q >= 480) return '480p';
  if (q >= 360) return '360p';
  return 'HD';
}

function highestHlsQuality(manifest: string): number {
  let max = 0;
  const regex = /RESOLUTION\s*=\s*(\d+)x(\d+)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(manifest)) !== null) {
    const q = normalizeQuality(parseInt(m[1], 10), parseInt(m[2], 10));
    if (q > max) max = q;
  }
  return max;
}

function pickBestVariantUrl(manifest: string, baseUrl: string): string | null {
  const lines = manifest
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let bestScore = -1;
  let bestUrl: string | null = null;
  let pendingScore = 0;
  for (const line of lines) {
    if (/^#EXT-X-STREAM-INF/i.test(line)) {
      const m = /RESOLUTION\s*=\s*(\d+)x(\d+)/i.exec(line);
      pendingScore = m ? normalizeQuality(parseInt(m[1], 10), parseInt(m[2], 10)) : 0;
    } else if (!line.startsWith('#')) {
      try {
        const resolved = new URL(line, baseUrl).toString();
        if (pendingScore >= bestScore) {
          bestScore = pendingScore;
          bestUrl = resolved;
        }
      } catch {
        // ignore invalid url
      }
      pendingScore = 0;
    }
  }
  return bestUrl;
}

function pickFirstSegmentUrl(manifest: string, baseUrl: string): string | null {
  const lines = manifest.split(/\r?\n/).map((l) => l.trim());
  let seenExtInf = false;
  for (const line of lines) {
    if (!line) continue;
    if (/^#EXTINF:/i.test(line)) {
      seenExtInf = true;
    } else if (seenExtInf && !line.startsWith('#')) {
      try {
        return new URL(line, baseUrl).toString();
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isHtmlOrErrorContentType(contentType: string | null): boolean {
  const ct = (contentType || '').toLowerCase().trim();
  if (!ct) return false;
  return (
    ct.startsWith('text/html') ||
    ct.startsWith('application/xhtml') ||
    ct.startsWith('application/json') ||
    ct.startsWith('text/plain')
  );
}

const probeCache = new Map<string, { valid: boolean; quality: number; isHls: boolean; expiresAt: number }>();

async function verifySegment(url: string, headers: Record<string, string>): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      headers: { ...BROWSER_HEADERS, ...headers, Range: 'bytes=0-511' },
      signal: controller.signal,
    });
    if (res.ok || res.status === 206) {
      await res.body?.cancel();
      return true;
    }
    if (res.status === 416 || res.status === 400 || res.status === 501) {
      const plain = await fetch(url, {
        headers: { ...BROWSER_HEADERS, ...headers },
        signal: controller.signal,
      });
      await plain.body?.cancel();
      return plain.ok;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export async function verifyStreamUrl(
  url: string,
  headers: Record<string, string> = {},
  isHlsHint?: boolean
): Promise<{ valid: boolean; quality: number; isHls: boolean } | null> {
  if (!isPlayableMediaUrl(url)) return null;

  const isHls = isHlsHint ?? url.toLowerCase().includes('.m3u8');
  const cacheKey = `${isHls ? 'hls' : 'vid'}|${url}|${headers.Referer || ''}`;
  const cached = probeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.valid ? cached : null;
  }

  let result: { valid: boolean; quality: number; isHls: boolean } = {
    valid: false,
    quality: 0,
    isHls,
  };

  if (isHls) {
    const master = await fetchWithTimeout(url, { headers, timeoutMs: 4500 });
    if (master && master.ok) {
      const trimmed = master.text.replace(/^\uFEFF/, '').trimStart();
      if (trimmed.startsWith('#EXTM3U')) {
        const hasExtInf = /#EXTINF:/i.test(trimmed);
        const hasStreamInf = /#EXT-X-STREAM-INF/i.test(trimmed);
        if (hasExtInf && !hasStreamInf) {
          const seg = pickFirstSegmentUrl(trimmed, master.url);
          if (seg && (await verifySegment(seg, headers))) {
            result = { valid: true, quality: inferQuality(url) || 720, isHls: true };
          }
        } else if (hasStreamInf) {
          const hq = highestHlsQuality(trimmed);
          const variant = pickBestVariantUrl(trimmed, master.url);
          if (variant) {
            const sub = await fetchWithTimeout(variant, { headers, timeoutMs: 4500 });
            if (sub && sub.ok) {
              const subTrimmed = sub.text.replace(/^\uFEFF/, '').trimStart();
              if (subTrimmed.startsWith('#EXTM3U') && /#EXTINF:/i.test(subTrimmed)) {
                const seg = pickFirstSegmentUrl(subTrimmed, sub.url);
                if (seg && (await verifySegment(seg, headers))) {
                  result = { valid: true, quality: hq || inferQuality(url) || 720, isHls: true };
                }
              }
            }
          }
        }
      }
    }
  } else {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(url, {
        headers: { ...BROWSER_HEADERS, ...headers, Range: 'bytes=0-1023' },
        signal: controller.signal,
      });
      if ((res.ok || res.status === 206) && !isHtmlOrErrorContentType(res.headers.get('content-type'))) {
        result = { valid: true, quality: inferQuality(url) || 720, isHls: false };
      }
      await res.body?.cancel();
    } catch {
      // ignore
    } finally {
      clearTimeout(timeout);
    }
  }

  if (probeCache.size > 250) probeCache.clear();
  probeCache.set(cacheKey, { ...result, expiresAt: Date.now() + 30_000 });
  return result.valid ? result : null;
}

export function getOrigin(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return undefined;
  }
}

export function normalizeExtractorUrl(url: string): string {
  return url
    .trim()
    .replace('http://uqload.is/', 'https://uqload.cx/')
    .replace('https://uqload.is/', 'https://uqload.cx/')
    .replace('http://www.uqload.is/', 'https://uqload.cx/')
    .replace('https://www.uqload.is/', 'https://uqload.cx/')
    .replace('http://vidmoly.me/', 'https://vidmoly.me/');
}

export function hostPriority(url: string): number {
  const lower = url.toLowerCase();
  if (lower.includes('uqload.')) return 0;
  if (lower.includes('luluvdo.') || lower.includes('luluvid') || lower.includes('lulustream.') || lower.includes('lplaygo.')) return 1;
  if (lower.includes('voe.')) return 2;
  if (lower.includes('vidoza.')) return 3;
  if (lower.includes('vidmoly.')) return 4;
  if (lower.includes('vidara.') || lower.includes('bysebuho.') || lower.includes('embedorigin.')) return 5;
  if (lower.includes('dood') || lower.includes('goodstream.')) return 6;
  if (lower.includes('fsvid.') || lower.includes('vidzy.')) return 80;
  return 20;
}

export function languageTier(language?: string): number {
  const upper = language?.toUpperCase().trim();
  if (upper === 'VFF' || upper === 'VF') return 0;
  if (upper === 'VFQ' || !upper) return 1;
  return 2;
}

export function languagePriority(language?: string): number {
  switch (language?.toUpperCase().trim()) {
    case 'VFF':
      return 0;
    case 'VF':
      return 1;
    case 'VFQ':
      return 2;
    case 'VOSTFR':
      return 3;
    case 'VOENG':
    case 'VO':
      return 4;
    default:
      return 5;
  }
}

export function sourceNameFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('fsvid')) return 'Fsvid';
    if (host.includes('uqload')) return 'Uqload';
    if (host.includes('vidzy')) return 'Vidzy';
    if (host.includes('kokoflix')) return 'Kokoflix';
    if (host.includes('vidmoly')) return 'Vidmoly';
    if (host.includes('voe')) return 'Voe';
    if (host.includes('vidoza')) return 'Vidoza';
    if (host.includes('lulu') || host.includes('lplaygo')) return 'Lulustream';
    if (host.includes('vidara')) return 'Vidara';
    if (host.includes('sibnet')) return 'Sibnet';
    if (host.includes('sendvid')) return 'Sendvid';
    const first = host.split('.')[0] || 'Serveur';
    return first.charAt(0).toUpperCase() + first.slice(1);
  } catch {
    return 'Serveur';
  }
}

export async function extractAndVerifyEmbed(
  embedUrl: string,
  referer: string,
  language?: string
): Promise<Array<{
  source: string;
  name: string;
  language?: string;
  url: string;
  referer: string;
  origin?: string;
  isHls: boolean;
  quality: number;
}>> {
  const normalized = normalizeExtractorUrl(embedUrl);
  const candidates = normalized === embedUrl ? [embedUrl] : [normalized, embedUrl];
  const origin = getOrigin(normalized) || getOrigin(embedUrl);

  // Direct media link check first
  const lowerPath = embedUrl.split('?')[0].toLowerCase();
  if (lowerPath.endsWith('.m3u8') || lowerPath.endsWith('.mp4')) {
    const isHls = lowerPath.endsWith('.m3u8');
    const verified = await verifyStreamUrl(embedUrl, referer ? { Referer: referer } : {}, isHls);
    if (verified) {
      const src = sourceNameFromUrl(embedUrl);
      return [
        {
          source: src,
          name: language ? `${language.toUpperCase()} · ${src}` : src,
          language: language?.toUpperCase(),
          url: embedUrl,
          referer,
          origin: getOrigin(embedUrl),
          isHls: verified.isHls,
          quality: verified.quality,
        },
      ];
    }
    return [];
  }

  for (const target of candidates) {
    const targetOrigin = getOrigin(target);
    let res = await fetchWithTimeout(target, {
      headers: { Referer: referer || `${targetOrigin}/` },
      timeoutMs: 7500,
    });
    if (res && res.status === 403 && targetOrigin) {
      res = await fetchWithTimeout(target, {
        headers: { Referer: `${targetOrigin}/` },
        timeoutMs: 7500,
      });
    }
    if (!res || !res.ok) continue;

    // Follow Voe redirect if JS window.location.href = '...'
    if (target.includes('voe.') && /window\.location\.href\s*=\s*['"](https?:\/\/[^'"]+)['"]/i.test(res.text)) {
      const redir = /window\.location\.href\s*=\s*['"](https?:\/\/[^'"]+)['"]/i.exec(res.text)?.[1];
      if (redir) {
        const redirRes = await fetchWithTimeout(redir, { headers: { Referer: target }, timeoutMs: 7500 });
        if (redirRes?.ok) res = redirRes;
      }
    }

    const mediaUrls = extractPlayableMediaUrls(res.text);
    const streamHeaders: Record<string, string> = { Referer: res.url || target };
    if (targetOrigin) streamHeaders.Origin = targetOrigin;

    const results: Array<{
      source: string;
      name: string;
      language?: string;
      url: string;
      referer: string;
      origin?: string;
      isHls: boolean;
      quality: number;
    }> = [];

    for (const mediaUrl of mediaUrls) {
      const isHls = mediaUrl.toLowerCase().includes('.m3u8');
      const verified = await verifyStreamUrl(mediaUrl, streamHeaders, isHls);
      if (!verified) continue;
      const src = sourceNameFromUrl(target);
      results.push({
        source: src,
        name: language ? `${language.toUpperCase()} · ${src}` : src,
        language: language?.toUpperCase(),
        url: mediaUrl,
        referer: res.url || target,
        origin: targetOrigin || origin,
        isHls: verified.isHls,
        quality: verified.quality,
      });
      break; // one verified stream per embed URL
    }

    if (results.length > 0) return results;
  }

  return [];
}

export async function runInBatches<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const batchOut = await Promise.all(slice.map(fn));
    results.push(...batchOut);
  }
  return results;
}
