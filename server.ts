import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { OSM_ATTRIBUTION_TEXT } from './src/config/placeDefaults';
import type { BudgetTier, DisruptionType } from './src/types/karvaan';
import { DESTINATION_COORDS } from './src/utils/passportUtils';
import {
  buildItineraryFromAiPlaceIds,
  buildPlacesShortlist,
  filterRescueCandidates,
  shortlistCandidateToRescueAlternative,
  type ShortlistPlace,
  type StoredPlaceRecord,
} from './src/utils/placesShortlist';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_TILE_HOSTS = new Set(['api.maptiler.com']);

const ORS_PROFILES = new Set([
  'driving-car',
  'foot-walking',
  'cycling-regular',
]);

const PLACES_DATA_DIR = path.resolve(__dirname, 'data/places');
const shortlistCache = new Map<
  string,
  { mtimeMs: number; shortlist: ShortlistPlace[] }
>();

function resolveValidDestinationId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || !(cleaned in DESTINATION_COORDS)) return null;
  return cleaned;
}

function loadDestinationShortlist(destinationId: string): ShortlistPlace[] | null {
  const validId = resolveValidDestinationId(destinationId);
  if (!validId) return null;

  const filePath = path.resolve(PLACES_DATA_DIR, `${validId}.json`);
  if (!filePath.startsWith(PLACES_DATA_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(filePath)) {
    return [];
  }

  const stat = fs.statSync(filePath);
  const cached = shortlistCache.get(validId);
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return cached.shortlist;
  }

  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredPlaceRecord[];
  const shortlist = Array.isArray(raw) ? buildPlacesShortlist(raw, 60) : [];
  shortlistCache.set(validId, { mtimeMs: stat.mtimeMs, shortlist });
  return shortlist;
}

const AI_RATE_WINDOW_MS = 60 * 60 * 1000;
const AI_USER_HOURLY_LIMIT = 30;
const AI_GUEST_IP_HOURLY_LIMIT = 5;
const AI_GUEST_GLOBAL_HOURLY_LIMIT = 100;

interface RateBucket {
  count: number;
  resetAt: number;
}

const userRateBuckets = new Map<string, RateBucket>();
const guestIpRateBuckets = new Map<string, RateBucket>();
let guestGlobalBucket: RateBucket = {
  count: 0,
  resetAt: Date.now() + AI_RATE_WINDOW_MS,
};

function readFirebaseProjectId(): string {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as { projectId?: unknown };
  const projectId =
    typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  if (!projectId) {
    throw new Error('Missing projectId in firebase-applet-config.json');
  }
  return projectId;
}

const FIREBASE_PROJECT_ID = readFirebaseProjectId();

function getFirebaseAdminAuth() {
  const app = getApps().length
    ? getApp()
    : initializeApp({ projectId: FIREBASE_PROJECT_ID });
  return getAuth(app);
}

function getNormalizedClientIp(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || 'unknown';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

function getOrResetBucket(
  store: Map<string, RateBucket>,
  key: string,
  now: number
): RateBucket {
  if (store.size > 500) {
    for (const [k, v] of store.entries()) {
      if (now >= v.resetAt) store.delete(k);
    }
  }
  const existing = store.get(key);
  if (!existing || now >= existing.resetAt) {
    const fresh: RateBucket = { count: 0, resetAt: now + AI_RATE_WINDOW_MS };
    store.set(key, fresh);
    return fresh;
  }
  return existing;
}

async function enforceAiAccess(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  let uid: string | null = null;
  const authHeader = req.headers.authorization;

  if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
    const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    if (!token) {
      res.status(401).json({
        error: 'Invalid sign-in token. Please sign in again.',
        code: 'AUTH_INVALID',
      });
      return;
    }

    try {
      const decoded = await getFirebaseAdminAuth().verifyIdToken(token);
      uid = decoded.uid;
    } catch {
      res.status(401).json({
        error: 'Your sign-in token is invalid or expired. Please sign in again.',
        code: 'AUTH_INVALID',
      });
      return;
    }
  }

  const now = Date.now();

  if (uid) {
    const bucket = getOrResetBucket(userRateBuckets, uid, now);
    if (bucket.count >= AI_USER_HOURLY_LIMIT) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: `Hourly AI limit reached (${AI_USER_HOURLY_LIMIT} requests/hour). Please try again later.`,
        code: 'RATE_LIMITED',
        retryAfterSeconds: retryAfter,
      });
      return;
    }
    bucket.count += 1;
    next();
    return;
  }

  if (now >= guestGlobalBucket.resetAt) {
    guestGlobalBucket = { count: 0, resetAt: now + AI_RATE_WINDOW_MS };
  }

  // Check global guest cap before creating a per-IP bucket
  if (guestGlobalBucket.count >= AI_GUEST_GLOBAL_HOURLY_LIMIT) {
    const retryAfter = Math.max(
      1,
      Math.ceil((guestGlobalBucket.resetAt - now) / 1000)
    );
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      error:
        'Hourly guest AI capacity reached. Sign in for up to 30 AI requests/hour.',
      code: 'RATE_LIMITED',
      retryAfterSeconds: retryAfter,
    });
    return;
  }

  const clientIp = getNormalizedClientIp(req);
  const ipBucket = getOrResetBucket(guestIpRateBuckets, clientIp, now);

  if (ipBucket.count >= AI_GUEST_IP_HOURLY_LIMIT) {
    const retryAfter = Math.max(1, Math.ceil((ipBucket.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      error: `Hourly guest AI limit reached (${AI_GUEST_IP_HOURLY_LIMIT} requests/hour). Sign in for up to 30 AI requests/hour.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: retryAfter,
    });
    return;
  }

  guestGlobalBucket.count += 1;
  ipBucket.count += 1;
  next();
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getConfiguredStyleConfig() {
  const explicitStyleUrl =
    process.env.MAP_STYLE_URL?.trim() ||
    process.env.VITE_MAP_STYLE_URL?.trim() ||
    '';
  const maptilerKey = process.env.MAPTILER_API_KEY?.trim() || '';

  if (explicitStyleUrl) {
    const resolvedStyle =
      maptilerKey && explicitStyleUrl.includes('<KEY>')
        ? explicitStyleUrl.replace('<KEY>', encodeURIComponent(maptilerKey))
        : explicitStyleUrl;

    // Never leak server secret key if explicitStyleUrl contains ?key=
    const hasEmbeddedSecret =
      resolvedStyle.includes('api.maptiler.com') &&
      resolvedStyle.includes('key=');

    return {
      hasExternalTiles: true,
      providerName: resolvedStyle.includes('maptiler')
        ? 'MapTiler'
        : 'Custom Vector Tiles',
      providerAttribution: resolvedStyle.includes('maptiler')
        ? '© MapTiler © OpenStreetMap contributors'
        : '© OpenStreetMap contributors',
      lightStyleUrl: hasEmbeddedSecret
        ? '/api/map/style?theme=light'
        : resolvedStyle,
      darkStyleUrl: hasEmbeddedSecret
        ? '/api/map/style?theme=dark'
        : resolvedStyle,
    };
  }

  if (maptilerKey) {
    return {
      hasExternalTiles: true,
      providerName: 'MapTiler',
      providerAttribution: '© MapTiler © OpenStreetMap contributors',
      lightStyleUrl: '/api/map/style?theme=light',
      darkStyleUrl: '/api/map/style?theme=dark',
    };
  }

  return {
    hasExternalTiles: false,
    providerName: 'Karvaan Bundled Vector Fallback',
    providerAttribution: '© OpenStreetMap contributors',
    lightStyleUrl: null,
    darkStyleUrl: null,
  };
}

function getRequestOrigin(req: Request): string {
  const rawProto =
    (typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto']
      : req.protocol || 'http'
    )
      .split(',')[0]
      .trim() || 'http';
  const rawHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : req.get('host') || ''
    )
      .split(',')[0]
      .trim();

  if (!rawHost || /[\s\\/@]/.test(rawHost)) {
    return '';
  }
  const safeProto = rawProto === 'https' ? 'https' : 'http';
  return `${safeProto}://${rawHost}`;
}

function toProxyUrl(rawUrl: string, origin = ''): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname !== 'api.maptiler.com') {
      return rawUrl;
    }
    parsed.searchParams.delete('key');
    const cleanPath = parsed.pathname.replace(/^\/+/, '');
    const remainingQs = parsed.searchParams.toString();
    // Preserve MapLibre template braces {fontstack}, {range}, {z}, {x}, {y} unencoded
    const decodedPath = cleanPath
      .replace(/%7B/gi, '{')
      .replace(/%7D/gi, '}');
    const relativePath = `/api/map/tiler/${decodedPath}${remainingQs ? `?${remainingQs}` : ''}`;
    return origin ? `${origin}${relativePath}` : relativePath;
  } catch {
    return rawUrl;
  }
}

function rewriteMapTilerUrlsForProxy(node: unknown, origin = ''): unknown {
  if (typeof node === 'string') {
    if (node.startsWith('https://api.maptiler.com/')) {
      return toProxyUrl(node, origin);
    }
    return node;
  }
  if (Array.isArray(node)) {
    return node.map((item) => rewriteMapTilerUrlsForProxy(item, origin));
  }
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = rewriteMapTilerUrlsForProxy(v, origin);
    }
    return out;
  }
  return node;
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/map/config', (_req: Request, res: Response) => {
    const config = getConfiguredStyleConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ...config,
      routingConfigured: Boolean(process.env.OPENROUTESERVICE_API_KEY?.trim()),
      geocodingProvider: 'Photon',
    });
  });

  app.get('/api/map/style', async (req: Request, res: Response) => {
    const theme = req.query.theme === 'dark' ? 'dark' : 'light';
    const maptilerKey = process.env.MAPTILER_API_KEY?.trim() || '';
    const explicitUrl =
      process.env.MAP_STYLE_URL?.trim() ||
      process.env.VITE_MAP_STYLE_URL?.trim() ||
      '';

    let targetUrl = explicitUrl;
    if (!targetUrl && maptilerKey) {
      const styleId = theme === 'dark' ? 'streets-v2-dark' : 'streets-v2';
      targetUrl = `https://api.maptiler.com/maps/${styleId}/style.json?key=${encodeURIComponent(maptilerKey)}`;
    } else if (targetUrl) {
      if (maptilerKey && targetUrl.includes('<KEY>')) {
        targetUrl = targetUrl.replace('<KEY>', encodeURIComponent(maptilerKey));
      }
      if (
        theme === 'dark' &&
        targetUrl.includes('api.maptiler.com/maps/streets-v2/')
      ) {
        targetUrl = targetUrl.replace(
          '/maps/streets-v2/',
          '/maps/streets-v2-dark/'
        );
      }
    }

    if (!targetUrl) {
      res.status(404).json({ error: 'Map style provider not configured.' });
      return;
    }

    try {
      const parsed = new URL(targetUrl);
      if (!ALLOWED_TILE_HOSTS.has(parsed.hostname)) {
        res.status(400).json({ error: 'Unsupported remote style host.' });
        return;
      }
      if (maptilerKey && !parsed.searchParams.has('key')) {
        parsed.searchParams.set('key', maptilerKey);
      }

      const upstream = await fetch(parsed.toString(), {
        signal: AbortSignal.timeout(7000),
      });
      if (upstream.status === 429) {
        res.status(429).json({ error: 'Map tile provider quota reached.' });
        return;
      }
      if (!upstream.ok) {
        res
          .status(upstream.status)
          .json({ error: 'Failed to load remote map style.' });
        return;
      }

      const styleJson = (await upstream.json()) as Record<string, unknown>;
      const origin = getRequestOrigin(req);
      const rewritten = maptilerKey
        ? rewriteMapTilerUrlsForProxy(styleJson, origin)
        : styleJson;
      res.setHeader('Vary', 'Host, X-Forwarded-Proto');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.json(rewritten);
    } catch {
      res.status(502).json({ error: 'Unable to fetch map style.' });
    }
  });

  app.get('/api/map/tiler/*', async (req: Request, res: Response) => {
    const subpath = (req.params as Record<string, string>)[0] || '';
    const maptilerKey = process.env.MAPTILER_API_KEY?.trim() || '';

    if (!subpath || subpath.length > 1024 || subpath.includes('..')) {
      res.status(400).json({ error: 'Invalid tile path.' });
      return;
    }

    try {
      const parsed = new URL(`https://api.maptiler.com/${subpath}`);
      for (const [k, v] of Object.entries(req.query)) {
        if (k === 'key') continue;
        if (typeof v === 'string') {
          parsed.searchParams.set(k, v);
        }
      }
      if (maptilerKey) {
        parsed.searchParams.set('key', maptilerKey);
      }

      const upstream = await fetch(parsed.toString(), {
        signal: AbortSignal.timeout(8000),
      });

      if (upstream.status === 429) {
        res.status(429).json({ error: 'Tile provider rate limit reached.' });
        return;
      }
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }

      const contentType =
        upstream.headers.get('content-type') || 'application/octet-stream';

      if (contentType.includes('application/json')) {
        const json = await upstream.json();
        const origin = getRequestOrigin(req);
        res.setHeader('Vary', 'Host, X-Forwarded-Proto');
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.json(
          maptilerKey ? rewriteMapTilerUrlsForProxy(json, origin) : json
        );
        return;
      }

      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Content-Type', contentType);
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'Tile fetch failed.' });
    }
  });

  app.get('/api/map/proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const maptilerKey = process.env.MAPTILER_API_KEY?.trim() || '';

    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'Invalid tile proxy URL.' });
      return;
    }

    try {
      const parsed = new URL(rawUrl);
      if (
        parsed.protocol !== 'https:' ||
        !ALLOWED_TILE_HOSTS.has(parsed.hostname)
      ) {
        res.status(403).json({ error: 'Host not permitted.' });
        return;
      }
      if (maptilerKey && !parsed.searchParams.has('key')) {
        parsed.searchParams.set('key', maptilerKey);
      }

      const upstream = await fetch(parsed.toString(), {
        signal: AbortSignal.timeout(8000),
      });

      if (upstream.status === 429) {
        res.status(429).json({ error: 'Tile provider rate limit reached.' });
        return;
      }
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }

      const contentType =
        upstream.headers.get('content-type') || 'application/octet-stream';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');

      const buf = Buffer.from(await upstream.arrayBuffer());
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'Tile fetch failed.' });
    }
  });

  app.post('/api/routes', async (req: Request, res: Response) => {
    const apiKey = process.env.OPENROUTESERVICE_API_KEY?.trim() || '';
    if (!apiKey) {
      res.status(503).json({
        error: 'Routing provider key not configured.',
        fallback: true,
      });
      return;
    }

    const body = req.body as {
      coordinates?: unknown;
      profile?: unknown;
    };

    const profile =
      typeof body?.profile === 'string' && ORS_PROFILES.has(body.profile)
        ? body.profile
        : 'driving-car';

    if (
      !Array.isArray(body?.coordinates) ||
      body.coordinates.length < 2 ||
      body.coordinates.length > 40
    ) {
      res.status(400).json({ error: 'Provide between 2 and 40 coordinates.' });
      return;
    }

    const validatedCoords: [number, number][] = [];
    for (const pt of body.coordinates) {
      if (!Array.isArray(pt) || pt.length !== 2) {
        res.status(400).json({ error: 'Invalid coordinate pair.' });
        return;
      }
      const lng = Number(pt[0]);
      const lat = Number(pt[1]);
      if (
        !Number.isFinite(lng) ||
        !Number.isFinite(lat) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        res.status(400).json({ error: 'Coordinate out of bounds.' });
        return;
      }
      validatedCoords.push([lng, lat]);
    }

    try {
      const upstream = await fetch(
        `https://api.heigit.org/openrouteservice/v2/directions/${profile}/geojson`,
        {
          method: 'POST',
          headers: {
            Authorization: apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json, application/geo+json',
          },
          body: JSON.stringify({
            coordinates: validatedCoords,
            instructions: false,
          }),
          signal: AbortSignal.timeout(8000),
        }
      );

      if (upstream.status === 429) {
        res.status(429).json({
          error: 'Routing quota exceeded.',
          fallback: true,
        });
        return;
      }

      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: 'Routing request failed.',
          fallback: true,
        });
        return;
      }

      const data = await upstream.json();
      res.json(data);
    } catch {
      res.status(502).json({
        error: 'Routing provider unreachable.',
        fallback: true,
      });
    }
  });

  app.get('/api/geocode', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 3 || q.length > 120) {
      res
        .status(400)
        .json({ error: 'Query must be between 3 and 120 characters.' });
      return;
    }

    const limitRaw = Number(req.query.limit ?? 6);
    const limit = Number.isFinite(limitRaw)
      ? Math.max(1, Math.min(10, Math.round(limitRaw)))
      : 6;

    const photonBase =
      process.env.PHOTON_BASE_URL?.trim() || 'https://photon.komoot.io';

    try {
      const upstreamUrl = new URL('/api', photonBase);
      upstreamUrl.searchParams.set('q', q);
      upstreamUrl.searchParams.set('lang', 'en');
      upstreamUrl.searchParams.set('limit', String(limit));
      // Bias results to India bounding box
      upstreamUrl.searchParams.set('bbox', '68.1,6.5,97.4,37.1');

      const lat = Number(req.query.lat);
      const lon = Number(req.query.lon);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        lat >= -90 &&
        lat <= 90 &&
        lon >= -180 &&
        lon <= 180
      ) {
        upstreamUrl.searchParams.set('lat', String(lat));
        upstreamUrl.searchParams.set('lon', String(lon));
      }

      const upstream = await fetch(upstreamUrl.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
      });

      if (upstream.status === 429) {
        res.status(429).json({ error: 'Geocoding rate limit exceeded.' });
        return;
      }

      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Geocoding search failed.' });
        return;
      }

      const payload = await upstream.json();
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Geocoding provider unreachable.' });
    }
  });

  app.get('/api/places/:destinationId', (req: Request, res: Response) => {
    const destId = resolveValidDestinationId(req.params.destinationId);
    if (!destId) {
      res.status(404).json({ error: 'Unknown destination ID.' });
      return;
    }
    try {
      const places = loadDestinationShortlist(destId) || [];
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({
        destinationId: destId,
        attribution: OSM_ATTRIBUTION_TEXT,
        places,
      });
    } catch {
      res.status(500).json({ error: 'Failed to load destination places.' });
    }
  });

  app.get('/api/ai/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ configured: Boolean(getGeminiClient()) });
  });

  app.post('/api/ai/itinerary', enforceAiAccess, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini AI planner is not configured on the server.',
        code: 'AI_UNAVAILABLE',
      });
      return;
    }

    const body = (req.body || {}) as {
      destination?: {
        id?: string;
        name?: string;
        state?: string;
        region?: string;
        vibes?: string[];
        localIntel?: string;
        knownSpots?: { title: string; category: string; lat?: number; lng?: number }[];
      };
      daysCount?: number;
      budgetTier?: string;
      dailyBudgetRupees?: number;
      archetype?: {
        primary?: string;
        secondary?: string;
        scores?: number[];
      };
      customNote?: string;
    };

    const destId = resolveValidDestinationId(body.destination?.id);
    const destName = String(body.destination?.name || '').trim();
    if (!destName || !destId) {
      res.status(400).json({ error: 'A valid destination ID and name are required.' });
      return;
    }

    const shortlist = loadDestinationShortlist(destId) || [];
    if (shortlist.length === 0) {
      res.status(404).json({ error: 'No imported places available for this destination.' });
      return;
    }

    const daysCount = Math.max(
      1,
      Math.min(10, Math.round(Number(body.daysCount) || 4))
    );
    const budgetTier: BudgetTier =
      body.budgetTier === 'Save' ||
      body.budgetTier === 'Balanced' ||
      body.budgetTier === 'Splurge'
        ? body.budgetTier
        : 'Balanced';
    const dailyBudget = Math.max(
      800,
      Math.round(Number(body.dailyBudgetRupees) || 3500)
    );
    const primaryArch = String(
      body.archetype?.primary || 'Culture Cartographer'
    ).slice(0, 60);
    const secondaryArch = String(
      body.archetype?.secondary || primaryArch
    ).slice(0, 60);
    const customNote = String(body.customNote || '').trim().slice(0, 220);

    const shortlistLines = shortlist
      .map((p) => {
        const parts = [
          `id=${p.id}`,
          p.name,
          p.category,
          p.indoor === true ? 'indoor' : p.indoor === false ? 'outdoor' : 'mixed/unknown',
          p.openingHours ? `hours: ${p.openingHours}` : '',
          p.description ? p.description.slice(0, 100) : '',
        ].filter(Boolean);
        return `- ${parts.join(' | ')}`;
      })
      .join('\n');

    const prompt = [
      `Plan a personalized ${daysCount}-day trip to ${destName}, ${body.destination?.state || 'India'} (${body.destination?.region || 'India'}).`,
      `Traveler Archetype: ${primaryArch} (secondary: ${secondaryArch}).`,
      `Budget tier: ${budgetTier} (~₹${dailyBudget} per day).`,
      body.destination?.vibes?.length
        ? `Destination vibes: ${body.destination.vibes.join(', ')}.`
        : '',
      customNote ? `Traveler special request: ${customNote}` : '',
      `AVAILABLE REAL PLACES SHORTLIST (select ONLY using exact "id" values below; never repeat an ID across days; never invent places or IDs):`,
      shortlistLines,
      `Create exactly ${daysCount} days with up to 3-4 unique stops per day in chronological order (morning to evening).`,
      `If you run out of unused places from the shortlist, leave remaining days/slots empty (free time) rather than repeating any place.`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'You are Karvaan, an expert Indian travel planner. Return ONLY place IDs from the provided shortlist. Never repeat a place ID, never invent places, names, prices, durations, or coordinates.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              subtitle: {
                type: 'string',
                description: 'Short 4-8 word route tagline tailored to the archetype.',
              },
              personalizationNote: {
                type: 'string',
                description: '1-2 concise sentences explaining how this route fits their vibe.',
              },
              days: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    dayNumber: { type: 'integer' },
                    title: { type: 'string' },
                    stops: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          time: { type: 'string' },
                          placeId: { type: 'string' },
                        },
                        required: ['time', 'placeId'],
                      },
                    },
                  },
                  required: ['dayNumber', 'title', 'stops'],
                },
              },
            },
            required: ['subtitle', 'personalizationNote', 'days'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Empty AI itinerary response.' });
        return;
      }
      const parsed = JSON.parse(rawText) as {
        subtitle?: unknown;
        personalizationNote?: unknown;
        days?: Array<{
          dayNumber?: unknown;
          title?: unknown;
          stops?: Array<{ time?: unknown; placeId?: unknown }>;
        }>;
      };

      const hydrated = buildItineraryFromAiPlaceIds(parsed, {
        destinationId: destId,
        destinationName: destName,
        daysCount,
        budgetTier,
        dailyBudgetCap: dailyBudget,
        shortlist,
        checklist: [],
      });

      res.json({
        subtitle: hydrated.subtitle,
        personalizationNote: hydrated.personalizationNote,
        days: hydrated.days,
        attribution: OSM_ATTRIBUTION_TEXT,
        source: 'osm',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI generation failed.';
      const status = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') ? 429 : 502;
      res.status(status).json({ error: msg, code: 'AI_ERROR' });
    }
  });

  app.post('/api/ai/rescue', enforceAiAccess, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini AI rescue is not configured on the server.',
        code: 'AI_UNAVAILABLE',
      });
      return;
    }

    const body = (req.body || {}) as {
      destinationId?: string;
      destinationName?: string;
      disruption?: string;
      targetStop?: {
        title?: string;
        time?: string;
        cost?: number;
        lat?: number;
        lng?: number;
        tags?: string[];
      };
      usedPlaceIds?: string[];
      plannedStopTitles?: string[];
      budgetTier?: string;
      archetype?: string;
    };

    const destId = resolveValidDestinationId(body.destinationId);
    const destName = String(body.destinationName || '').trim();
    const stopTitle = String(body.targetStop?.title || '').trim();
    if (!destId || !destName || !stopTitle) {
      res.status(400).json({
        error: 'destinationId, destinationName, and targetStop.title are required.',
      });
      return;
    }

    const shortlist = loadDestinationShortlist(destId) || [];
    const lat = Number(body.targetStop?.lat);
    const lng = Number(body.targetStop?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({
        error: 'Target stop coordinates are required for nearby rescue.',
      });
      return;
    }

    const disruption: DisruptionType =
      body.disruption === 'Rain' ||
      body.disruption === 'Closed' ||
      body.disruption === 'Late' ||
      body.disruption === 'Other'
        ? body.disruption
        : 'Closed';

    const stopCost = Math.max(0, Math.round(Number(body.targetStop?.cost) || 0));
    const eligible = filterRescueCandidates({
      shortlist,
      targetCoord: { lat, lng },
      disruption,
      usedPlaceIds: Array.isArray(body.usedPlaceIds)
        ? body.usedPlaceIds.map((id) => String(id))
        : [],
      usedTitles: Array.isArray(body.plannedStopTitles)
        ? body.plannedStopTitles.map((t) => String(t))
        : [],
      radiusKm: 10,
    });

    if (eligible.length === 0) {
      res.json({
        resequenceNote:
          disruption === 'Rain'
            ? 'No unused indoor shortlist places found within 10 km.'
            : 'No unused shortlist places found within 10 km.',
        alternatives: [],
        attribution: OSM_ATTRIBUTION_TEXT,
      });
      return;
    }

    const candidateLines = eligible
      .slice(0, 20)
      .map(
        (c) =>
          `- id=${c.id} | ${c.name} | ${c.category} | ${c.indoor === true ? 'indoor' : c.indoor === false ? 'outdoor' : 'unknown'} | ${c.distanceKm.toFixed(1)} km away${c.description ? ` | ${c.description.slice(0, 80)}` : ''}`
      )
      .join('\n');

    const prompt = [
      `A traveler in ${destName}, India has a "${disruption}" disruption for "${stopTitle}".`,
      body.archetype ? `Traveler archetype: ${body.archetype}.` : '',
      body.budgetTier ? `Trip budget tier: ${body.budgetTier}.` : '',
      `Pick up to 3 best replacement IDs ONLY from the eligible nearby places below (already filtered to unused shortlist places within 10 km${disruption === 'Rain' ? ' and indoor only' : ''}):`,
      candidateLines,
      'Return only exact placeId values from the list above with matchPercent (65-99) and a brief honest reason.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'You are Karvaan Smart Rescue. Select up to 3 exact placeId values strictly from the provided candidate list. Never invent places, names, prices, or coordinates.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              resequenceNote: { type: 'string' },
              picks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    placeId: { type: 'string' },
                    matchPercent: { type: 'integer' },
                    reason: { type: 'string' },
                  },
                  required: ['placeId', 'matchPercent', 'reason'],
                },
              },
            },
            required: ['resequenceNote', 'picks'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Empty AI rescue response.' });
        return;
      }
      const parsed = JSON.parse(rawText) as {
        resequenceNote?: string;
        picks?: Array<{ placeId?: unknown; matchPercent?: unknown; reason?: unknown }>;
      };

      const eligibleById = new Map(eligible.map((c) => [c.id, c]));
      const pickedIds = new Set<string>();
      const alternatives = [];
      for (const pick of Array.isArray(parsed.picks) ? parsed.picks : []) {
        if (alternatives.length >= 3) break;
        const pid = typeof pick?.placeId === 'string' ? pick.placeId.trim() : '';
        const candidate = eligibleById.get(pid);
        if (!candidate || pickedIds.has(pid)) continue;
        pickedIds.add(pid);
        alternatives.push(
          shortlistCandidateToRescueAlternative(candidate, {
            disruption,
            targetStopCost: stopCost,
            matchPercent:
              typeof pick.matchPercent === 'number' ? pick.matchPercent : undefined,
            reason: typeof pick.reason === 'string' ? pick.reason : undefined,
          })
        );
      }

      // If Gemini returned no valid IDs, fall back to closest eligible shortlist entries
      if (alternatives.length === 0) {
        for (const candidate of eligible.slice(0, 3)) {
          alternatives.push(
            shortlistCandidateToRescueAlternative(candidate, {
              disruption,
              targetStopCost: stopCost,
            })
          );
        }
      }

      res.json({
        resequenceNote:
          typeof parsed.resequenceNote === 'string' && parsed.resequenceNote.trim()
            ? parsed.resequenceNote.trim().slice(0, 180)
            : undefined,
        alternatives,
        attribution: OSM_ATTRIBUTION_TEXT,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI rescue failed.';
      const status = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') ? 429 : 502;
      res.status(status).json({ error: msg, code: 'AI_ERROR' });
    }
  });

  app.get('/maplibre-gl-worker.mjs', (_req: Request, res: Response) => {
    const devWorker = path.resolve(
      __dirname,
      'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'
    );
    const prodWorker = path.resolve(__dirname, 'dist/maplibre-gl-worker.mjs');
    const target = fs.existsSync(devWorker) ? devWorker : prodWorker;
    if (!fs.existsSync(target)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(target);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Karvaan server listening on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
