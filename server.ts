import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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
  const clientIp = getNormalizedClientIp(req);
  const ipBucket = getOrResetBucket(guestIpRateBuckets, clientIp, now);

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

    const destName = String(body.destination?.name || '').trim();
    if (!destName) {
      res.status(400).json({ error: 'Destination is required.' });
      return;
    }

    const daysCount = Math.max(
      1,
      Math.min(10, Math.round(Number(body.daysCount) || 4))
    );
    const budgetTier =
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

    const knownSpotLines = Array.isArray(body.destination?.knownSpots)
      ? body.destination!.knownSpots
          .slice(0, 14)
          .map(
            (s) =>
              `- ${s.title} (${s.category}${typeof s.lat === 'number' && typeof s.lng === 'number' ? `, ${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}` : ''})`
          )
          .join('\n')
      : '';

    const prompt = [
      `Plan a personalized ${daysCount}-day trip to ${destName}, ${body.destination?.state || 'India'} (${body.destination?.region || 'India'}).`,
      `Traveler Archetype: ${primaryArch} (secondary: ${secondaryArch}).`,
      `Budget tier: ${budgetTier} (~₹${dailyBudget} per day).`,
      body.destination?.vibes?.length
        ? `Destination vibes: ${body.destination.vibes.join(', ')}.`
        : '',
      body.destination?.localIntel
        ? `Local context: ${body.destination.localIntel}`
        : '',
      customNote ? `Traveler special request: ${customNote}` : '',
      knownSpotLines
        ? `Real curated spots & anchors in ${destName} (prefer real local places with accurate coordinates near ${destName}):\n${knownSpotLines}`
        : '',
      `Create exactly ${daysCount} days with 3 to 4 realistic, geographically clustered stops per day in chronological order (morning to evening).`,
      `Use only real places in or right around ${destName} with accurate lat/lng coordinates, realistic Indian Rupee costs matching ${budgetTier}, and category tags from [Culture, Nature, Food, Adventure, Nightlife].`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'You are Karvaan, an expert Indian travel planner. Return concise, practical, geographically coherent itineraries tailored to the user archetype. Keep titles crisp and realistic.',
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
                          title: { type: 'string' },
                          duration: { type: 'string' },
                          cost: { type: 'integer' },
                          tags: {
                            type: 'array',
                            items: { type: 'string' },
                          },
                          indoor: { type: 'boolean' },
                          lat: { type: 'number' },
                          lng: { type: 'number' },
                        },
                        required: ['time', 'title', 'duration', 'cost', 'tags', 'indoor', 'lat', 'lng'],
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
      const parsed = JSON.parse(rawText);
      res.json(parsed);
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
      plannedStopTitles?: string[];
      budgetTier?: string;
      archetype?: string;
    };

    const destName = String(body.destinationName || '').trim();
    const stopTitle = String(body.targetStop?.title || '').trim();
    if (!destName || !stopTitle) {
      res.status(400).json({ error: 'destinationName and targetStop.title are required.' });
      return;
    }

    const disruption = String(body.disruption || 'Closed').trim();
    const stopTime = String(body.targetStop?.time || '11:00 AM');
    const stopCost = Math.max(0, Math.round(Number(body.targetStop?.cost) || 300));
    const lat = Number(body.targetStop?.lat);
    const lng = Number(body.targetStop?.lng);
    const avoidList = Array.isArray(body.plannedStopTitles)
      ? body.plannedStopTitles.slice(0, 18).join(', ')
      : '';

    const prompt = [
      `A traveler in ${destName}, India has a "${disruption}" disruption for stop "${stopTitle}" scheduled at ${stopTime} (budget ~₹${stopCost}).`,
      Number.isFinite(lat) && Number.isFinite(lng)
        ? `Target stop coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}.`
        : '',
      body.archetype ? `Traveler archetype: ${body.archetype}.` : '',
      body.budgetTier ? `Trip budget tier: ${body.budgetTier}.` : '',
      avoidList ? `Avoid duplicating already planned stops: ${avoidList}.` : '',
      disruption === 'Rain'
        ? 'Prioritize genuinely indoor or covered alternatives nearby (museums, craft workshops, heritage cafes, temples with halls).'
        : 'Prioritize real, nearby alternatives in the same area that fit the time slot and keep travel detour minimal.',
      'Suggest 3 distinct alternative spots nearby with accurate lat/lng coordinates near the target stop.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'You are Karvaan Smart Rescue. Provide 3 concrete, real local replacement stops near the disrupted stop with honest reasons and accurate coordinates.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              resequenceNote: { type: 'string' },
              alternatives: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    category: { type: 'string' },
                    matchPercent: { type: 'integer' },
                    indoor: { type: 'boolean' },
                    newCost: { type: 'integer' },
                    duration: { type: 'string' },
                    reason: { type: 'string' },
                    lat: { type: 'number' },
                    lng: { type: 'number' },
                  },
                  required: [
                    'title',
                    'category',
                    'matchPercent',
                    'indoor',
                    'newCost',
                    'duration',
                    'reason',
                    'lat',
                    'lng',
                  ],
                },
              },
            },
            required: ['resequenceNote', 'alternatives'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Empty AI rescue response.' });
        return;
      }
      const parsed = JSON.parse(rawText);
      res.json(parsed);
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
