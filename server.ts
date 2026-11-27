import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { fetchSectionCatalog, getPublicSections, type SectionId } from './server/catalogSections.ts';
import {
  getFrenchMangaCatalog,
  getFrenchMangaDetail,
  getFrenchMangaLinks,
  searchFrenchManga,
} from './server/providers/frenchmanga.ts';
import {
  getFrenchStreamCatalog,
  getFrenchStreamDetail,
  getFrenchStreamLinks,
  searchFrenchStream,
} from './server/providers/frenchstream.ts';
import {
  getFstvCatalog,
  getFstvDetail,
  getFstvLinks,
  searchFstv,
} from './server/providers/fstv.ts';
import {
  getMovixCatalog,
  getMovixDetail,
  getMovixLinks,
  searchMovix,
} from './server/providers/movix.ts';
import type { MediaCard, ProviderId } from './server/types.ts';
import { BROWSER_HEADERS, getOrigin } from './server/utils/http.ts';
import {
  sanitizeCard,
  sanitizeDetail,
  sanitizeStreams,
  sealToken,
  unsealToken,
} from './server/utils/opaque.ts';

dotenv.config();

const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json());

  // Serve copied visual assets (/assets/channels, /assets/sports, /assets/icons)
  const publicAssetsDir = path.resolve(process.cwd(), 'public/assets');
  if (fs.existsSync(publicAssetsDir)) {
    app.use('/assets', express.static(publicAssetsDir, { maxAge: '1d' }));
  }

  // Unified content sections (Films, Séries, Animes, TV & Sport) — zero source leakage
  app.get('/api/sections', (_req, res) => {
    res.json({ sections: getPublicSections() });
  });

  // Curated Home feed (Spotlight + Multi-section Rails) with 3-min cache
  let homeCache: { ts: number; payload: any } | null = null;
  app.get('/api/home', async (_req, res) => {
    try {
      if (homeCache && Date.now() - homeCache.ts < 3 * 60 * 1000) {
        return res.json(homeCache.payload);
      }

      const fallbackEmpty = { items: [] as MediaCard[] };
      const [moviesRes, tvRes, fsRes, fstvLiveRes, fstvTodayRes, fstvTvRes, fmRes] =
        await Promise.all([
          getMovixCatalog('movie/trending', 1).catch(() => fallbackEmpty),
          getMovixCatalog('tv/trending', 1).catch(() => fallbackEmpty),
          getFrenchStreamCatalog('films', 1).catch(() => fallbackEmpty),
          getFstvCatalog('events:live').catch(() => fallbackEmpty),
          getFstvCatalog('events:today').catch(() => fallbackEmpty),
          getFstvCatalog('witv:sport').catch(() => fallbackEmpty),
          getFrenchMangaCatalog('/manga-streaming-1/', 1).catch(() => fallbackEmpty),
        ]);

      const movies = moviesRes.items || [];
      const series = tvRes.items || [];

      const spotlightPool: MediaCard[] = [];
      const maxLen = Math.max(movies.length, series.length);
      for (let i = 0; i < maxLen && spotlightPool.length < 6; i++) {
        if (movies[i]?.backdropUrl) spotlightPool.push(movies[i]);
        if (spotlightPool.length >= 6) break;
        if (series[i]?.backdropUrl) spotlightPool.push(series[i]);
      }

      const trendingSeen = new Set<string>();
      const trending = [...movies.slice(0, 10), ...series.slice(0, 10)].filter((item) => {
        if (trendingSeen.has(item.id)) return false;
        trendingSeen.add(item.id);
        return true;
      });

      const fstvCombined = [
        ...(fstvLiveRes.items || []).slice(0, 8),
        ...(fstvTodayRes.items || []).slice(0, 8),
        ...(fstvTvRes.items || []).slice(0, 8),
      ];
      const fstvSeen = new Set<string>();
      const liveItems = fstvCombined.filter((item) => {
        if (fstvSeen.has(item.id)) return false;
        fstvSeen.add(item.id);
        return true;
      });

      const payload = {
        spotlight: spotlightPool.map(sanitizeCard),
        trending: trending.map(sanitizeCard),
        series: series.slice(0, 18).map(sanitizeCard),
        cinema: (fsRes.items || []).slice(0, 18).map(sanitizeCard),
        live: liveItems.slice(0, 16).map(sanitizeCard),
        animes: (fmRes.items || []).slice(0, 18).map(sanitizeCard),
      };

      homeCache = { ts: Date.now(), payload };
      res.json(payload);
    } catch (err: any) {
      // Return safe fallback JSON instead of 500 error when providers take too long on cold start
      res.json({
        spotlight: [],
        trending: [],
        series: [],
        cinema: [],
        live: [],
        animes: [],
        error: err?.message || 'Chargement partiel',
      });
    }
  });

  // Catalog listing by unified section & category
  app.get('/api/catalog', async (req, res) => {
    try {
      const section = String(req.query.section || 'films') as SectionId;
      const category = String(req.query.category || '');
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);

      const data = await fetchSectionCatalog(section, category, page);
      return res.json({
        items: (data.items || []).map(sanitizeCard),
        hasNext: Boolean(data.hasNext),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur catalogue' });
    }
  });

  // Unified Search (filtered optionally by media type scope: all | films | series | animes | live)
  app.get('/api/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const scope = String(req.query.scope || 'all');
      if (!q) return res.json({ items: [] });

      const [movix, fsItems, fstv, fm] = await Promise.all([
        scope === 'live' ? Promise.resolve([]) : searchMovix(q).catch(() => []),
        scope === 'live' || scope === 'animes' ? Promise.resolve([]) : searchFrenchStream(q).catch(() => []),
        scope === 'all' || scope === 'live' ? searchFstv(q).catch(() => []) : Promise.resolve([]),
        scope === 'all' || scope === 'animes' ? searchFrenchManga(q).catch(() => []) : Promise.resolve([]),
      ]);

      const merged = [...movix, ...fsItems, ...fstv, ...fm].filter((item) => {
        if (scope === 'films') return item.type === 'movie';
        if (scope === 'series') return item.type === 'tv';
        if (scope === 'animes') return item.type === 'anime' || item.type === 'anime_movie';
        if (scope === 'live') return item.type === 'live';
        return true;
      });

      const seen = new Set<string>();
      const publicItems = merged
        .map(sanitizeCard)
        .filter((c) => {
          if (seen.has(c.id)) return false;
          seen.add(c.id);
          return true;
        });

      return res.json({ items: publicItems });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur recherche' });
    }
  });

  // Detail page via opaque ref token
  app.get('/api/detail', async (req, res) => {
    try {
      const refToken = String(req.query.ref || '');
      if (!refToken) return res.status(400).json({ error: 'Paramètre manquant' });

      const decoded = unsealToken<{ p: ProviderId; u: string }>(refToken);
      if (!decoded?.p || !decoded?.u) {
        return res.status(400).json({ error: 'Référence invalide' });
      }

      let detail = null;
      if (decoded.p === 'movix') detail = await getMovixDetail(decoded.u);
      else if (decoded.p === 'frenchstream') detail = await getFrenchStreamDetail(decoded.u);
      else if (decoded.p === 'fstv') detail = await getFstvDetail(decoded.u);
      else if (decoded.p === 'frenchmanga') detail = await getFrenchMangaDetail(decoded.u);

      if (!detail) return res.status(404).json({ error: 'Contenu introuvable' });
      res.json({ detail: sanitizeDetail(detail) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur fiche média' });
    }
  });

  // Stream extraction & verification via opaque playRef token
  app.post('/api/links', async (req, res) => {
    try {
      const { playRef } = req.body as { playRef: string };
      if (!playRef) return res.status(400).json({ error: 'Paramètre manquant' });

      const decoded = unsealToken<{ p: ProviderId; d: string }>(playRef);
      if (!decoded?.p || !decoded?.d) {
        return res.status(400).json({ error: 'Référence de lecture invalide' });
      }

      let streams = [];
      if (decoded.p === 'movix') streams = await getMovixLinks(decoded.d);
      else if (decoded.p === 'frenchstream') streams = await getFrenchStreamLinks(decoded.d);
      else if (decoded.p === 'fstv') streams = await getFstvLinks(decoded.d);
      else if (decoded.p === 'frenchmanga') streams = await getFrenchMangaLinks(decoded.d);
      else return res.status(400).json({ error: 'Type de média inconnu' });

      res.json({ streams: sanitizeStreams(streams, decoded.p) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erreur résolution flux' });
    }
  });

  // Stream proxy for HLS (.m3u8 + segments + keys) and MP4 using opaque sealed token ?t=
  app.get('/api/proxy/stream', async (req, res) => {
    let targetUrl = '';
    let referer = '';
    let origin = '';

    const sealed = String(req.query.t || '');
    if (sealed) {
      const payload = unsealToken<{ url: string; referer?: string; origin?: string }>(sealed);
      if (!payload?.url) return res.status(400).send('Invalid stream token');
      targetUrl = payload.url;
      referer = payload.referer || '';
      origin = payload.origin || '';
    } else {
      targetUrl = String(req.query.url || '');
      referer = String(req.query.referer || '');
      origin = String(req.query.origin || '');
    }

    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      return res.status(400).send('Invalid URL');
    }

    const headers: Record<string, string> = {
      ...BROWSER_HEADERS,
    };
    if (referer) headers.Referer = referer;
    if (origin) headers.Origin = origin;
    else if (referer) {
      const derived = getOrigin(referer);
      if (derived) headers.Origin = derived;
    }
    if (req.headers.range) {
      headers.Range = String(req.headers.range);
    }

    const controller = new AbortController();
    req.on('close', () => controller.abort());
    const timeout = setTimeout(() => controller.abort(), 20000);

    try {
      const upstream = await fetch(targetUrl, {
        headers,
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const contentType = upstream.headers.get('content-type') || '';
      const finalUrl = upstream.url || targetUrl;
      const lowerCt = contentType.toLowerCase();
      const isBinaryMedia =
        lowerCt.startsWith('video/') ||
        lowerCt.startsWith('audio/') ||
        lowerCt === 'application/octet-stream';
      const isPlaylist =
        finalUrl.toLowerCase().includes('.m3u8') ||
        lowerCt.includes('mpegurl') ||
        lowerCt.includes('m3u8');

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-cache');

      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status).send(await upstream.text().catch(() => 'Upstream error'));
      }

      const rewriteManifest = (text: string) => {
        const proxyFor = (rawUri: string) => {
          try {
            const abs = new URL(rawUri, finalUrl).toString();
            const token = sealToken({
              url: abs,
              referer: referer || undefined,
              origin: origin || undefined,
            });
            return `/api/proxy/stream?t=${encodeURIComponent(token)}`;
          } catch {
            return rawUri;
          }
        };

        const rewritten = text
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/gi, (_m, uri) => `URI="${proxyFor(uri)}"`);
            }
            return proxyFor(trimmed);
          })
          .join('\n');

        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        return res.status(200).send(rewritten);
      };

      if (isPlaylist) {
        return rewriteManifest(await upstream.text());
      }

      if (!isBinaryMedia && (lowerCt.includes('text/plain') || !lowerCt)) {
        const text = await upstream.text();
        if (text.replace(/^\uFEFF/, '').trimStart().startsWith('#EXTM3U')) {
          return rewriteManifest(text);
        }
        res.status(upstream.status);
        if (contentType) res.setHeader('Content-Type', contentType);
        return res.send(text);
      }

      res.status(upstream.status);
      if (contentType) res.setHeader('Content-Type', contentType);
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const acceptRanges = upstream.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);

      if (!upstream.body) return res.end();
      const reader = upstream.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (res.writableEnded) break;
        res.write(Buffer.from(value));
      }
      res.end();
    } catch (err: any) {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).send(err?.message || 'Proxy stream error');
      } else {
        res.end();
      }
    }
  });

  // Guarantee JSON responses for any unmatched or failing /api/* route
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Point de terminaison introuvable.' });
  });

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      return res.status(500).json({ error: err?.message || 'Erreur serveur interne.' });
    }
    return next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
