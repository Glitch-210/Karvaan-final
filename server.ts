import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { OSM_ATTRIBUTION_TEXT } from './src/config/placeDefaults';
import type {
  BudgetTier,
  DisruptionType,
  PodActivityActionType,
  PodSuggestion,
  SavedItinerary,
} from './src/types/karvaan';
import {
  CheckInReplayGuard,
  type CuratedPlaceLookupRecord,
  decodeFirestoreRestItineraryDoc,
  DEFAULT_CHECKIN_RADIUS_METERS,
  DEFAULT_MAX_GPS_ACCURACY_METERS,
  GPS_PRESENCE_DISCLAIMER,
  processCheckInVerificationRequest,
} from './src/utils/checkinVerification';
import { validateItineraryAgainstShortlist } from './src/utils/itineraryCrud';
import { DESTINATION_COORDS } from './src/utils/passportUtils';
import {
  buildItineraryFromAiPlaceIds,
  buildPlacesShortlist,
  enrichPlaceWithDefaults,
  filterRescueCandidates,
  shortlistCandidateToRescueAlternative,
  type ShortlistPlace,
  type StoredPlaceRecord,
} from './src/utils/placesShortlist';
import {
  applyPodSuggestionToItinerary,
  buildSuggestionSummary,
  canReviewOrApplySuggestion,
  decodeFirestoreRestSuggestionDoc,
  decodeFullFirestoreRestItineraryDoc,
  encodeFirestoreRestValue,
  validateAndBuildSuggestionDraft,
} from './src/utils/podCollaborationUtils';
import {
  generateInviteToken,
  hashEmailForInvite,
  hashInviteToken,
} from './src/utils/tripPodServerCrypto';
import {
  buildInviteCode,
  decodeFirestoreRestInvitationDoc,
  decodeFirestoreRestTribeDoc,
  evaluateInviteAcceptance,
  isValidFirestoreDocId,
  maskEmailHint,
  parseInviteInput,
  resolveMemberRole,
  validateInviteCreationInput,
} from './src/utils/tripPodUtils';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT =
  path.basename(__dirname) === 'dist' ? path.resolve(__dirname, '..') : __dirname;

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_TILE_HOSTS = new Set(['api.maptiler.com']);

const ORS_PROFILES = new Set([
  'driving-car',
  'foot-walking',
  'cycling-regular',
]);

const PLACES_DATA_DIR = path.resolve(PROJECT_ROOT, 'data/places');
const shortlistCache = new Map<
  string,
  { mtimeMs: number; shortlist: ShortlistPlace[] }
>();
const rawPlacesIndexCache = new Map<
  string,
  { mtimeMs: number; byId: Map<string, CuratedPlaceLookupRecord> }
>();
const fullPlacesIndexCache = new Map<
  string,
  { mtimeMs: number; list: ShortlistPlace[]; byId: Map<string, ShortlistPlace> }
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

function loadFullPlacesIndex(destinationId: string): {
  list: ShortlistPlace[];
  byId: Map<string, ShortlistPlace>;
} | null {
  const validId = resolveValidDestinationId(destinationId);
  if (!validId) return null;

  const filePath = path.resolve(PLACES_DATA_DIR, `${validId}.json`);
  if (!filePath.startsWith(PLACES_DATA_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(filePath)) {
    return { list: [], byId: new Map() };
  }

  const stat = fs.statSync(filePath);
  const cached = fullPlacesIndexCache.get(validId);
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return { list: cached.list, byId: cached.byId };
  }

  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredPlaceRecord[];
  const list: ShortlistPlace[] = [];
  const byId = new Map<string, ShortlistPlace>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        item &&
        typeof item.id === 'string' &&
        item.id.length > 0 &&
        typeof item.name === 'string' &&
        item.name.trim().length > 0 &&
        typeof item.lat === 'number' &&
        typeof item.lng === 'number' &&
        Number.isFinite(item.lat) &&
        Number.isFinite(item.lng)
      ) {
        const enriched = enrichPlaceWithDefaults(item);
        list.push(enriched);
        byId.set(enriched.id, enriched);
      }
    }
  }
  fullPlacesIndexCache.set(validId, { mtimeMs: stat.mtimeMs, list, byId });
  return { list, byId };
}

function loadFullCuratedPlaceById(
  destinationId: string,
  placeId: string
): ShortlistPlace | null {
  const index = loadFullPlacesIndex(destinationId);
  if (!index || !placeId) return null;
  return index.byId.get(placeId) || null;
}

function loadCuratedPlaceById(
  destinationId: string,
  placeId: string
): CuratedPlaceLookupRecord | null {
  const validId = resolveValidDestinationId(destinationId);
  if (!validId || !placeId) return null;

  const filePath = path.resolve(PLACES_DATA_DIR, `${validId}.json`);
  if (!filePath.startsWith(PLACES_DATA_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(filePath)) {
    return null;
  }

  const stat = fs.statSync(filePath);
  let cached = rawPlacesIndexCache.get(validId);
  if (!cached || cached.mtimeMs !== stat.mtimeMs) {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredPlaceRecord[];
    const byId = new Map<string, CuratedPlaceLookupRecord>();
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.lat === 'number' &&
          typeof item.lng === 'number'
        ) {
          byId.set(item.id, {
            id: item.id,
            destinationId: validId,
            name: item.name,
            lat: item.lat,
            lng: item.lng,
          });
        }
      }
    }
    cached = { mtimeMs: stat.mtimeMs, byId };
    rawPlacesIndexCache.set(validId, cached);
  }

  return cached.byId.get(placeId) || null;
}

const AI_RATE_WINDOW_MS = 60 * 60 * 1000;
const AI_USER_HOURLY_LIMIT = 30;
const AI_GUEST_IP_HOURLY_LIMIT = 5;
const AI_GUEST_GLOBAL_HOURLY_LIMIT = 100;
const CHECKIN_USER_HOURLY_LIMIT = 60;

function readServerThresholdMeters(): number {
  const envVal = Number(process.env.CHECKIN_RADIUS_METERS);
  if (Number.isFinite(envVal) && envVal >= 25 && envVal <= 1000) {
    return Math.round(envVal);
  }
  return DEFAULT_CHECKIN_RADIUS_METERS;
}

function readServerMaxAccuracyMeters(): number {
  const envVal = Number(process.env.CHECKIN_MAX_ACCURACY_METERS);
  if (Number.isFinite(envVal) && envVal >= 20 && envVal <= 500) {
    return Math.round(envVal);
  }
  return DEFAULT_MAX_GPS_ACCURACY_METERS;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const userRateBuckets = new Map<string, RateBucket>();
const guestIpRateBuckets = new Map<string, RateBucket>();
const checkInRateBuckets = new Map<string, RateBucket>();
const podRateBuckets = new Map<string, RateBucket>();
const POD_USER_HOURLY_LIMIT = 120;
const checkInReplayGuard = new CheckInReplayGuard();
let guestGlobalBucket: RateBucket = {
  count: 0,
  resetAt: Date.now() + AI_RATE_WINDOW_MS,
};

function readFirebaseConfig(): { projectId: string; firestoreDatabaseId: string } {
  const configPath = path.resolve(PROJECT_ROOT, 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as {
    projectId?: unknown;
    firestoreDatabaseId?: unknown;
  };
  const projectId =
    typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  if (!projectId) {
    throw new Error('Missing projectId in firebase-applet-config.json');
  }
  const firestoreDatabaseId =
    typeof parsed.firestoreDatabaseId === 'string' &&
    parsed.firestoreDatabaseId.trim()
      ? parsed.firestoreDatabaseId.trim()
      : '(default)';
  return { projectId, firestoreDatabaseId };
}

const FIREBASE_CONFIG = readFirebaseConfig();
const FIREBASE_PROJECT_ID = FIREBASE_CONFIG.projectId;
const FIREBASE_DATABASE_ID = FIREBASE_CONFIG.firestoreDatabaseId;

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

interface AuthenticatedRequest extends Request {
  authUid?: string;
  authToken?: string;
  authEmail?: string;
  authEmailVerified?: boolean;
  authName?: string;
  authPicture?: string;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const match =
    typeof authHeader === 'string'
      ? authHeader.trim().match(/^Bearer\s+(.+)$/i)
      : null;
  const token = match?.[1]?.trim();
  if (!token) {
    res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(token);
    req.authUid = decoded.uid;
    req.authToken = token;
    req.authEmail = typeof decoded.email === 'string' ? decoded.email : undefined;
    req.authEmailVerified = Boolean(decoded.email_verified);
    req.authName =
      typeof decoded.name === 'string' && decoded.name.trim()
        ? decoded.name.trim()
        : undefined;
    req.authPicture =
      typeof decoded.picture === 'string' && decoded.picture.trim()
        ? decoded.picture.trim()
        : undefined;
    next();
  } catch {
    res.status(401).json({
      error: 'Your sign-in token is invalid or expired. Please sign in again.',
      code: 'AUTH_INVALID',
    });
  }
}

function enforcePodRateLimit(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const key = req.authUid || getNormalizedClientIp(req);
  const now = Date.now();
  const bucket = getOrResetBucket(podRateBuckets, key, now);
  if (bucket.count >= POD_USER_HOURLY_LIMIT) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      ok: false,
      error: 'Too many Trip Pod requests. Please wait a moment and try again.',
      code: 'RATE_LIMITED',
      retryAfterSeconds: retryAfter,
    });
    return;
  }
  bucket.count += 1;
  next();
}

async function fetchItineraryViaFirestoreRest(params: {
  itineraryId: string;
  authUid: string;
  idToken: string;
}) {
  const safeId = params.itineraryId.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(safeId)) {
    return {
      ok: false as const,
      status: 404 as const,
      code: 'ITINERARY_NOT_FOUND' as const,
      error: 'Itinerary not found.',
    };
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/itineraries/${encodeURIComponent(safeId)}`;
  try {
    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${params.idToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });

    if (upstream.status === 403) {
      return {
        ok: false as const,
        status: 403 as const,
        code: 'FORBIDDEN' as const,
        error: 'You do not have permission to access this itinerary.',
      };
    }
    if (upstream.status === 404) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'ITINERARY_NOT_FOUND' as const,
        error: 'Saved itinerary was not found in Firestore.',
      };
    }
    if (!upstream.ok) {
      return {
        ok: false as const,
        status: 502 as const,
        code: 'ITINERARY_NOT_FOUND' as const,
        error: 'Unable to verify itinerary record with Firestore.',
      };
    }

    const docJson = (await upstream.json()) as { fields?: Record<string, unknown> };
    const decoded = decodeFirestoreRestItineraryDoc(safeId, docJson);
    if (!decoded) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'ITINERARY_NOT_FOUND' as const,
        error: 'Itinerary record is malformed or incomplete.',
      };
    }

    return { ok: true as const, itinerary: decoded };
  } catch {
    return {
      ok: false as const,
      status: 502 as const,
      code: 'ITINERARY_NOT_FOUND' as const,
      error: 'Firestore verification service timed out. Please try again.',
    };
  }
}

function firestoreDocResourcePath(relativeDocPath: string): string {
  return `projects/${FIREBASE_PROJECT_ID}/databases/${FIREBASE_DATABASE_ID}/documents/${relativeDocPath}`;
}

async function fetchTribeViaFirestoreRest(podId: string, idToken: string) {
  const safeId = podId.trim();
  if (!isValidFirestoreDocId(safeId)) {
    return {
      ok: false as const,
      status: 404 as const,
      code: 'POD_NOT_FOUND' as const,
      error: 'Trip Pod not found.',
    };
  }
  const url = `https://firestore.googleapis.com/v1/${firestoreDocResourcePath(`tribes/${encodeURIComponent(safeId)}`)}`;
  try {
    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (upstream.status === 403) {
      return {
        ok: false as const,
        status: 403 as const,
        code: 'FORBIDDEN' as const,
        error: 'You do not have permission to access this Trip Pod.',
      };
    }
    if (upstream.status === 404) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'POD_NOT_FOUND' as const,
        error: 'Trip Pod was not found.',
      };
    }
    if (!upstream.ok) {
      return {
        ok: false as const,
        status: 502 as const,
        code: 'UPSTREAM_ERROR' as const,
        error: 'Unable to load Trip Pod from Firestore.',
      };
    }
    const json = (await upstream.json()) as {
      fields?: Record<string, unknown>;
      updateTime?: string;
    };
    const decoded = decodeFirestoreRestTribeDoc(safeId, json);
    if (!decoded) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'POD_NOT_FOUND' as const,
        error: 'Trip Pod record is malformed.',
      };
    }
    return { ok: true as const, pod: decoded.pod, updateTime: decoded.updateTime };
  } catch {
    return {
      ok: false as const,
      status: 502 as const,
      code: 'UPSTREAM_ERROR' as const,
      error: 'Firestore service timed out while loading Trip Pod.',
    };
  }
}

async function fetchPodInvitationViaFirestoreRest(
  podId: string,
  inviteId: string,
  idToken: string
) {
  const safePodId = podId.trim();
  const safeInviteId = inviteId.trim();
  if (!isValidFirestoreDocId(safePodId) || !/^[a-f0-9]{64}$/.test(safeInviteId)) {
    return {
      ok: false as const,
      status: 404 as const,
      code: 'INVITE_NOT_FOUND' as const,
      error: 'Invitation not found or invalid.',
    };
  }
  const url = `https://firestore.googleapis.com/v1/${firestoreDocResourcePath(`tribes/${encodeURIComponent(safePodId)}/invitations/${encodeURIComponent(safeInviteId)}`)}`;
  try {
    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (upstream.status === 403 || upstream.status === 404) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'INVITE_NOT_FOUND' as const,
        error: 'Invitation not found or invalid.',
      };
    }
    if (!upstream.ok) {
      return {
        ok: false as const,
        status: 502 as const,
        code: 'UPSTREAM_ERROR' as const,
        error: 'Unable to verify invitation with Firestore.',
      };
    }
    const json = (await upstream.json()) as {
      fields?: Record<string, unknown>;
      updateTime?: string;
    };
    const decoded = decodeFirestoreRestInvitationDoc(safeInviteId, json);
    if (!decoded) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'INVITE_NOT_FOUND' as const,
        error: 'Invitation record is malformed.',
      };
    }
    return {
      ok: true as const,
      invitation: decoded.invitation,
      updateTime: decoded.updateTime,
    };
  } catch {
    return {
      ok: false as const,
      status: 502 as const,
      code: 'UPSTREAM_ERROR' as const,
      error: 'Firestore service timed out while verifying invitation.',
    };
  }
}

async function commitFirestoreRestWrites(
  idToken: string,
  writes: unknown[]
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents:commit`;
  try {
    const upstream = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ writes }),
      signal: AbortSignal.timeout(8000),
    });
    if (upstream.ok) {
      return { ok: true };
    }
    const errBody = (await upstream.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    return {
      ok: false,
      status: upstream.status,
      message: errBody.error?.message || 'Firestore commit failed.',
    };
  } catch {
    return {
      ok: false,
      status: 502,
      message: 'Firestore commit timed out.',
    };
  }
}

async function fetchFullItineraryViaFirestoreRest(
  itineraryId: string,
  idToken: string
) {
  const safeId = itineraryId.trim();
  if (!isValidFirestoreDocId(safeId)) {
    return {
      ok: false as const,
      status: 404 as const,
      code: 'ITINERARY_NOT_FOUND' as const,
      error: 'Itinerary not found.',
    };
  }
  const url = `https://firestore.googleapis.com/v1/${firestoreDocResourcePath(`itineraries/${encodeURIComponent(safeId)}`)}`;
  try {
    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (upstream.status === 403) {
      return {
        ok: false as const,
        status: 403 as const,
        code: 'FORBIDDEN' as const,
        error: 'You do not have permission to access this shared itinerary.',
      };
    }
    if (upstream.status === 404) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'ITINERARY_NOT_FOUND' as const,
        error: 'Linked itinerary was not found in Firestore.',
      };
    }
    if (!upstream.ok) {
      return {
        ok: false as const,
        status: 502 as const,
        code: 'UPSTREAM_ERROR' as const,
        error: 'Unable to load itinerary from Firestore.',
      };
    }
    const json = (await upstream.json()) as {
      fields?: Record<string, unknown>;
      updateTime?: string;
    };
    const decoded = decodeFullFirestoreRestItineraryDoc(safeId, json);
    if (!decoded) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'ITINERARY_NOT_FOUND' as const,
        error: 'Itinerary record is malformed or incomplete.',
      };
    }
    return {
      ok: true as const,
      itinerary: decoded.itinerary,
      updateTime: decoded.updateTime,
    };
  } catch {
    return {
      ok: false as const,
      status: 502 as const,
      code: 'UPSTREAM_ERROR' as const,
      error: 'Firestore service timed out while loading itinerary.',
    };
  }
}

async function fetchPodSuggestionViaFirestoreRest(
  podId: string,
  suggestionId: string,
  idToken: string
) {
  const safePodId = podId.trim();
  const safeSugId = suggestionId.trim();
  if (!isValidFirestoreDocId(safePodId) || !isValidFirestoreDocId(safeSugId)) {
    return {
      ok: false as const,
      status: 404 as const,
      code: 'SUGGESTION_NOT_FOUND' as const,
      error: 'Suggestion not found.',
    };
  }
  const url = `https://firestore.googleapis.com/v1/${firestoreDocResourcePath(`tribes/${encodeURIComponent(safePodId)}/suggestions/${encodeURIComponent(safeSugId)}`)}`;
  try {
    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (upstream.status === 403) {
      return {
        ok: false as const,
        status: 403 as const,
        code: 'FORBIDDEN' as const,
        error: 'You do not have permission to access this suggestion.',
      };
    }
    if (upstream.status === 404) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'SUGGESTION_NOT_FOUND' as const,
        error: 'Suggestion was not found.',
      };
    }
    if (!upstream.ok) {
      return {
        ok: false as const,
        status: 502 as const,
        code: 'UPSTREAM_ERROR' as const,
        error: 'Unable to load suggestion from Firestore.',
      };
    }
    const json = (await upstream.json()) as {
      fields?: Record<string, unknown>;
      updateTime?: string;
    };
    const decoded = decodeFirestoreRestSuggestionDoc(safeSugId, json);
    if (!decoded) {
      return {
        ok: false as const,
        status: 404 as const,
        code: 'SUGGESTION_NOT_FOUND' as const,
        error: 'Suggestion record is malformed.',
      };
    }
    return {
      ok: true as const,
      suggestion: decoded.suggestion,
      updateTime: decoded.updateTime,
    };
  } catch {
    return {
      ok: false as const,
      status: 502 as const,
      code: 'UPSTREAM_ERROR' as const,
      error: 'Firestore service timed out while loading suggestion.',
    };
  }
}

async function listPodSuggestionsViaFirestoreRest(
  podId: string,
  idToken: string
): Promise<PodSuggestion[]> {
  const safePodId = podId.trim();
  if (!isValidFirestoreDocId(safePodId)) return [];
  const url = `https://firestore.googleapis.com/v1/${firestoreDocResourcePath(`tribes/${encodeURIComponent(safePodId)}/suggestions`)}?pageSize=100`;
  try {
    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!upstream.ok) return [];
    const json = (await upstream.json()) as {
      documents?: Array<{
        name?: string;
        fields?: Record<string, unknown>;
        updateTime?: string;
      }>;
    };
    if (!Array.isArray(json.documents)) return [];
    const out: PodSuggestion[] = [];
    for (const docItem of json.documents) {
      const docName = typeof docItem.name === 'string' ? docItem.name : '';
      const docId = docName.split('/').pop() || '';
      if (!docId) continue;
      const decoded = decodeFirestoreRestSuggestionDoc(docId, docItem);
      if (decoded) {
        out.push(decoded.suggestion);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function buildPodActivityCreateWrite(
  podId: string,
  params: {
    actorId: string;
    actorName: string;
    actorPhotoURL?: string;
    actionType: PodActivityActionType;
    summary: string;
    suggestionId?: string;
    stopId?: string;
    placeId?: string;
  }
) {
  const actId = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const fields: Record<string, unknown> = {
    podId: { stringValue: podId },
    actorId: { stringValue: params.actorId },
    actorName: { stringValue: (params.actorName || 'Explorer').trim().slice(0, 80) || 'Explorer' },
    actionType: { stringValue: params.actionType },
    summary: { stringValue: params.summary.trim().slice(0, 240) },
  };
  if (params.actorPhotoURL?.trim()) {
    fields.actorPhotoURL = { stringValue: params.actorPhotoURL.trim().slice(0, 500) };
  }
  if (params.suggestionId && isValidFirestoreDocId(params.suggestionId)) {
    fields.suggestionId = { stringValue: params.suggestionId };
  }
  if (params.stopId && isValidFirestoreDocId(params.stopId)) {
    fields.stopId = { stringValue: params.stopId };
  }
  if (params.placeId && isValidFirestoreDocId(params.placeId)) {
    fields.placeId = { stringValue: params.placeId };
  }
  return {
    update: {
      name: firestoreDocResourcePath(`tribes/${podId}/activity/${actId}`),
      fields,
    },
    updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: false },
  };
}

function buildPodNotificationCreateWrite(params: {
  recipientUid: string;
  actorUid: string;
  actorName: string;
  type: 'pod_suggestion' | 'suggestion_decision';
  title: string;
  body: string;
  relatedId: string;
}) {
  const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const fields: Record<string, unknown> = {
    recipientUid: { stringValue: params.recipientUid },
    actorUid: { stringValue: params.actorUid },
    actorName: { stringValue: (params.actorName || 'Explorer').trim().slice(0, 80) || 'Explorer' },
    type: { stringValue: params.type },
    title: { stringValue: params.title.trim().slice(0, 100) },
    body: { stringValue: params.body.trim().slice(0, 240) },
    targetTab: { stringValue: 'tribes' },
    relatedId: { stringValue: params.relatedId },
    read: { booleanValue: false },
  };
  return {
    update: {
      name: firestoreDocResourcePath(`notifications/${notifId}`),
      fields,
    },
    updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: false },
  };
}

async function listFirestoreSubcollectionDocNames(
  relativeCollectionPath: string,
  idToken: string
): Promise<string[]> {
  const names: string[] = [];
  let pageToken = '';
  for (let page = 0; page < 10; page += 1) {
    const qs = new URLSearchParams({ pageSize: '250' });
    if (pageToken) qs.set('pageToken', pageToken);
    const url = `https://firestore.googleapis.com/v1/${firestoreDocResourcePath(relativeCollectionPath)}?${qs.toString()}`;
    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!upstream.ok) break;
    const json = (await upstream.json()) as {
      documents?: Array<{ name?: string }>;
      nextPageToken?: string;
    };
    if (Array.isArray(json.documents)) {
      for (const item of json.documents) {
        if (typeof item?.name === 'string' && item.name) {
          names.push(item.name);
        }
      }
    }
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return names;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 25000,
    },
  });
}

function parseUpstreamRetryAfterSeconds(msg: string): number {
  const minSec = msg.match(/retry\s+in\s+(?:(\d+)m)?\s*(\d+(?:\.\d+)?)s/i);
  if (minSec) {
    const mins = minSec[1] ? Number(minSec[1]) : 0;
    const secs = Number(minSec[2]);
    const total = Math.ceil(mins * 60 + secs);
    if (Number.isFinite(total) && total > 0) return total;
  }
  return 60;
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
  app.use(express.json({ limit: '128kb' }));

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

  app.post(
    '/api/itineraries/validate',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const rawItin = (req.body as { itinerary?: unknown } | undefined)?.itinerary as
        | Partial<SavedItinerary>
        | undefined;
      if (!rawItin || typeof rawItin !== 'object' || Array.isArray(rawItin)) {
        res.status(400).json({
          valid: false,
          error: 'An itinerary object is required.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      if (
        typeof rawItin.ownerId === 'string' &&
        rawItin.ownerId.trim() &&
        rawItin.ownerId !== 'guest' &&
        rawItin.ownerId !== req.authUid
      ) {
        res.status(403).json({
          valid: false,
          error: 'You do not have permission to modify another traveler’s itinerary.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const destId = resolveValidDestinationId(rawItin.destinationId);
      if (!destId) {
        res.status(400).json({
          valid: false,
          error: 'Unknown or invalid destinationId.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const shortlist = loadDestinationShortlist(destId) || [];
      const validation = validateItineraryAgainstShortlist(
        {
          ...(rawItin as SavedItinerary),
          ownerId: req.authUid,
          destinationId: destId,
        },
        shortlist
      );

      if (!validation.valid) {
        res.status(400).json({
          valid: false,
          error: validation.errors[0] || 'Invalid itinerary payload.',
          errors: validation.errors,
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      res.json({
        valid: true,
        itinerary: validation.itinerary,
        missingPlaceIds: validation.missingPlaceIds,
        attribution: OSM_ATTRIBUTION_TEXT,
      });
    }
  );

  app.get('/api/checkins/config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      thresholdMeters: readServerThresholdMeters(),
      maxAccuracyMeters: readServerMaxAccuracyMeters(),
      configured: {
        radiusEnvSet: Boolean(process.env.CHECKIN_RADIUS_METERS?.trim()),
        maxAccuracyEnvSet: Boolean(process.env.CHECKIN_MAX_ACCURACY_METERS?.trim()),
      },
    });
  });

  app.post(
    '/api/checkins/verify',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUid!;
      const idToken = req.authToken!;
      const now = Date.now();
      const bucket = getOrResetBucket(checkInRateBuckets, uid, now);
      if (bucket.count >= CHECKIN_USER_HOURLY_LIMIT) {
        const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({
          ok: false,
          verified: false,
          code: 'RATE_LIMITED',
          status: 'rejected',
          thresholdMeters: readServerThresholdMeters(),
          maxAccuracyMeters: readServerMaxAccuracyMeters(),
          reason: `Hourly check-in verification limit reached (${CHECKIN_USER_HOURLY_LIMIT}/hour).`,
          disclaimer: GPS_PRESENCE_DISCLAIMER,
        });
        return;
      }
      bucket.count += 1;

      const { httpStatus, result } = await processCheckInVerificationRequest({
        authUid: uid,
        idToken,
        body: req.body,
        deps: {
          loadItinerary: fetchItineraryViaFirestoreRest,
          resolveDestinationId: resolveValidDestinationId,
          loadCuratedPlace: loadCuratedPlaceById,
          replayGuard: checkInReplayGuard,
          thresholdMeters: readServerThresholdMeters(),
          maxAccuracyMeters: readServerMaxAccuracyMeters(),
          nowMs: now,
        },
      });

      res.setHeader('Cache-Control', 'no-store');
      res.status(httpStatus).json(result);
    }
  );

  // Phase 7A: Server-validated Trip Pod Invitation endpoints
  app.post(
    '/api/pods/:podId/invitations',
    requireFirebaseAuth,
    enforcePodRateLimit,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUid!;
      const idToken = req.authToken!;
      const podId = typeof req.params.podId === 'string' ? req.params.podId.trim() : '';

      if (!isValidFirestoreDocId(podId)) {
        res.status(400).json({ ok: false, error: 'Invalid Trip Pod ID.', code: 'INVALID_POD_ID' });
        return;
      }

      const podLookup = await fetchTribeViaFirestoreRest(podId, idToken);
      if (!podLookup.ok) {
        res.status(podLookup.status).json({
          ok: false,
          error: podLookup.error,
          code: podLookup.code,
        });
        return;
      }

      const pod = podLookup.pod;
      if (pod.ownerId !== uid) {
        res.status(403).json({
          ok: false,
          error: 'Only the Trip Pod owner can create invitations.',
          code: 'FORBIDDEN',
        });
        return;
      }
      if (!pod.isTripPod) {
        res.status(400).json({
          ok: false,
          error: 'Invitations can only be created for private Trip Pods.',
          code: 'NOT_A_TRIP_POD',
        });
        return;
      }

      const validated = validateInviteCreationInput((req.body || {}) as Record<string, unknown>);
      if (!validated.ok) {
        res.status(400).json({ ok: false, error: validated.error, code: 'VALIDATION_ERROR' });
        return;
      }

      const nowMs = Date.now();
      const expiresAtMs = nowMs + validated.expiresInHours * 60 * 60 * 1000;
      const expiresAtIso = new Date(expiresAtMs).toISOString();
      const { rawToken, tokenHash } = generateInviteToken();
      const createdByName = (req.authName || pod.memberProfiles?.[uid]?.displayName || 'Explorer')
        .trim()
        .slice(0, 80);
      const invitedEmailHint = maskEmailHint(validated.invitedEmail);
      const invitedEmailHash = hashEmailForInvite(validated.invitedEmail);

      const inviteFields: Record<string, unknown> = {
        podId: { stringValue: podId },
        role: { stringValue: validated.role },
        status: { stringValue: 'active' },
        createdBy: { stringValue: uid },
        createdByName: { stringValue: createdByName },
        expiresAt: { timestampValue: expiresAtIso },
      };
      if (invitedEmailHint) {
        inviteFields.invitedEmailHint = { stringValue: invitedEmailHint };
      }
      if (invitedEmailHash) {
        inviteFields.invitedEmailHash = { stringValue: invitedEmailHash };
      }

      const inviteDocPath = firestoreDocResourcePath(
        `tribes/${podId}/invitations/${tokenHash}`
      );
      const commitRes = await commitFirestoreRestWrites(idToken, [
        {
          update: {
            name: inviteDocPath,
            fields: inviteFields,
          },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: { exists: false },
        },
      ]);

      if (!commitRes.ok) {
        res.status(commitRes.status === 403 ? 403 : 502).json({
          ok: false,
          error:
            commitRes.status === 403
              ? 'Firestore rejected invitation creation (owner permission required).'
              : commitRes.message,
          code: 'INVITE_CREATE_FAILED',
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        ok: true,
        inviteCode: buildInviteCode(podId, rawToken),
        invitation: {
          id: tokenHash,
          podId,
          role: validated.role,
          status: 'active',
          createdBy: uid,
          createdByName,
          ...(invitedEmailHint ? { invitedEmailHint } : {}),
          createdAtMillis: nowMs,
          expiresAtMillis: expiresAtMs,
        },
      });
    }
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'karvaan',
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  app.post(
    '/api/pods/:podId/invitations/:inviteId/revoke',
    requireFirebaseAuth,
    enforcePodRateLimit,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUid!;
      const idToken = req.authToken!;
      const podId = typeof req.params.podId === 'string' ? req.params.podId.trim() : '';
      const inviteId =
        typeof req.params.inviteId === 'string' ? req.params.inviteId.trim() : '';

      if (!isValidFirestoreDocId(podId) || !/^[a-f0-9]{64}$/.test(inviteId)) {
        res.status(400).json({ ok: false, error: 'Invalid Pod or invitation ID.', code: 'VALIDATION_ERROR' });
        return;
      }

      const podLookup = await fetchTribeViaFirestoreRest(podId, idToken);
      if (!podLookup.ok) {
        res.status(podLookup.status).json({
          ok: false,
          error: podLookup.error,
          code: podLookup.code,
        });
        return;
      }
      if (podLookup.pod.ownerId !== uid) {
        res.status(403).json({
          ok: false,
          error: 'Only the Trip Pod owner can revoke invitations.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const invLookup = await fetchPodInvitationViaFirestoreRest(podId, inviteId, idToken);
      if (!invLookup.ok) {
        res.status(invLookup.status).json({
          ok: false,
          error: invLookup.error,
          code: invLookup.code,
        });
        return;
      }
      if (invLookup.invitation.status !== 'active') {
        res.status(409).json({
          ok: false,
          error: `Invitation is already ${invLookup.invitation.status}.`,
          code: 'INVITE_NOT_ACTIVE',
        });
        return;
      }

      const inviteDocPath = firestoreDocResourcePath(
        `tribes/${podId}/invitations/${inviteId}`
      );
      const commitRes = await commitFirestoreRestWrites(idToken, [
        {
          update: {
            name: inviteDocPath,
            fields: {
              status: { stringValue: 'revoked' },
              revokedBy: { stringValue: uid },
            },
          },
          updateMask: {
            fieldPaths: ['status', 'revokedBy'],
          },
          updateTransforms: [
            { fieldPath: 'revokedAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: invLookup.updateTime
            ? { updateTime: invLookup.updateTime }
            : { exists: true },
        },
      ]);

      if (!commitRes.ok) {
        res.status(commitRes.status === 409 ? 409 : commitRes.status === 403 ? 403 : 502).json({
          ok: false,
          error: commitRes.message,
          code: 'INVITE_REVOKE_FAILED',
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, revoked: true, inviteId });
    }
  );

  app.post(
    '/api/pods/invitations/accept',
    requireFirebaseAuth,
    enforcePodRateLimit,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUid!;
      const idToken = req.authToken!;
      const parsed = parseInviteInput((req.body || {}) as Record<string, unknown>);
      if (!parsed.ok) {
        res.status(400).json({ ok: false, error: parsed.error, code: 'INVALID_INVITE_CODE' });
        return;
      }

      const { podId, rawToken } = parsed;
      const tokenHash = hashInviteToken(rawToken);
      const invLookup = await fetchPodInvitationViaFirestoreRest(podId, tokenHash, idToken);
      if (!invLookup.ok) {
        res.status(invLookup.status).json({
          ok: false,
          error: invLookup.error,
          code: invLookup.code,
        });
        return;
      }

      const invite = invLookup.invitation;
      if (invite.invitedEmailHash && req.authEmailVerified === false) {
        res.status(403).json({
          ok: false,
          error: 'Verify your email address first before accepting an email-locked Trip Pod invite.',
          code: 'EMAIL_NOT_VERIFIED',
        });
        return;
      }

      const recipientEmailHash =
        req.authEmail && req.authEmailVerified !== false
          ? hashEmailForInvite(req.authEmail)
          : undefined;

      // Pre-validate invitation state using dummy membership placeholder (Firestore rules enforce atomic non-member check on commit)
      const preCheck = evaluateInviteAcceptance({
        pod: {
          id: podId,
          name: '',
          description: '',
          ownerId: invite.createdBy,
          memberIds: [],
          isPublic: false,
          isTripPod: true,
          createdAtMillis: invite.createdAtMillis,
        },
        invite,
        recipientUid: uid,
        recipientEmailHash,
        nowMs: Date.now(),
      });

      if (!preCheck.ok) {
        res.status(preCheck.httpStatus).json({
          ok: false,
          error: preCheck.error,
          code: preCheck.code,
        });
        return;
      }

      // If recipient is already a member, fail cleanly before mutating invitation
      const existingMemberCheck = await fetchTribeViaFirestoreRest(podId, idToken);
      if (
        existingMemberCheck.ok &&
        existingMemberCheck.pod.memberIds.includes(uid)
      ) {
        res.status(409).json({
          ok: false,
          error: 'You are already a member of this Trip Pod.',
          code: 'ALREADY_MEMBER',
        });
        return;
      }

      const displayName = (
        req.authName ||
        (req.authEmail ? req.authEmail.split('@')[0] : '') ||
        'Explorer'
      )
        .trim()
        .slice(0, 80);
      const profileFields: Record<string, unknown> = {
        displayName: { stringValue: displayName || 'Explorer' },
      };
      if (req.authPicture) {
        profileFields.photoURL = { stringValue: req.authPicture.slice(0, 500) };
      }

      const inviteDocPath = firestoreDocResourcePath(
        `tribes/${podId}/invitations/${tokenHash}`
      );
      const podDocPath = firestoreDocResourcePath(`tribes/${podId}`);
      const quotedUid = `\`${uid}\``;

      const commitRes = await commitFirestoreRestWrites(idToken, [
        {
          update: {
            name: inviteDocPath,
            fields: {
              status: { stringValue: 'accepted' },
              acceptedBy: { stringValue: uid },
            },
          },
          updateMask: {
            fieldPaths: ['status', 'acceptedBy'],
          },
          updateTransforms: [
            { fieldPath: 'acceptedAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: invLookup.updateTime
            ? { updateTime: invLookup.updateTime }
            : { exists: true },
        },
        {
          update: {
            name: podDocPath,
            fields: {
              roles: {
                mapValue: {
                  fields: {
                    [uid]: { stringValue: preCheck.assignedRole },
                  },
                },
              },
              memberProfiles: {
                mapValue: {
                  fields: {
                    [uid]: { mapValue: { fields: profileFields } },
                  },
                },
              },
              lastInviteId: { stringValue: tokenHash },
            },
          },
          updateMask: {
            fieldPaths: [
              `roles.${quotedUid}`,
              `memberProfiles.${quotedUid}`,
              'lastInviteId',
            ],
          },
          updateTransforms: [
            {
              fieldPath: 'memberIds',
              appendMissingElements: { values: [{ stringValue: uid }] },
            },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: { exists: true },
        },
        buildPodActivityCreateWrite(podId, {
          actorId: uid,
          actorName: displayName || 'Explorer',
          actorPhotoURL: req.authPicture,
          actionType: 'member_joined',
          summary: `${displayName || 'Explorer'} joined the Trip Pod as ${preCheck.assignedRole}`,
        }),
      ]);

      if (!commitRes.ok) {
        const status =
          commitRes.status === 409 || commitRes.status === 412
            ? 409
            : commitRes.status === 403
              ? 403
              : 502;
        res.status(status).json({
          ok: false,
          error:
            status === 409
              ? 'This invitation was just redeemed or conflicted with a concurrent update.'
              : status === 403
                ? 'Could not join Trip Pod (invitation may be expired, revoked, full, or already used).'
                : commitRes.message,
          code: 'INVITE_ACCEPT_FAILED',
        });
        return;
      }

      const joinedPodLookup = await fetchTribeViaFirestoreRest(podId, idToken);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        podId,
        role: preCheck.assignedRole,
        ...(joinedPodLookup.ok ? { pod: joinedPodLookup.pod } : {}),
      });
    }
  );

  // Cascading owner-only Trip Pod deletion (preserves linked authoritative itinerary)
  app.delete(
    '/api/pods/:podId',
    requireFirebaseAuth,
    enforcePodRateLimit,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUid!;
      const idToken = req.authToken!;
      const podId = typeof req.params.podId === 'string' ? req.params.podId.trim() : '';

      if (!isValidFirestoreDocId(podId)) {
        res.status(400).json({ ok: false, error: 'Invalid Trip Pod ID.', code: 'INVALID_POD_ID' });
        return;
      }

      const podLookup = await fetchTribeViaFirestoreRest(podId, idToken);
      if (!podLookup.ok) {
        res.status(podLookup.status).json({
          ok: false,
          error: podLookup.error,
          code: podLookup.code,
        });
        return;
      }

      if (podLookup.pod.ownerId !== uid) {
        res.status(403).json({
          ok: false,
          error: 'Only the Trip Pod creator can delete this Trip Pod.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const subcollections = [
        'invitations',
        'members',
        'posts',
        'polls',
        'expenses',
        'suggestions',
        'activity',
      ];
      const childDocGroups = await Promise.all(
        subcollections.map((sub) =>
          listFirestoreSubcollectionDocNames(`tribes/${podId}/${sub}`, idToken)
        )
      );
      const childDeletes = childDocGroups.flat().map((name) => ({ delete: name }));

      // Delete child subcollection docs in bounded chunks before deleting parent pod doc
      for (let i = 0; i < childDeletes.length; i += 350) {
        const chunk = childDeletes.slice(i, i + 350);
        const chunkRes = await commitFirestoreRestWrites(idToken, chunk);
        if (!chunkRes.ok) {
          res.status(chunkRes.status === 403 ? 403 : 502).json({
            ok: false,
            error: chunkRes.message,
            code: 'POD_CLEANUP_FAILED',
          });
          return;
        }
      }

      const podDeleteRes = await commitFirestoreRestWrites(idToken, [
        { delete: firestoreDocResourcePath(`tribes/${podId}`) },
      ]);
      if (!podDeleteRes.ok) {
        res.status(podDeleteRes.status === 403 ? 403 : 502).json({
          ok: false,
          error: podDeleteRes.message,
          code: 'POD_DELETE_FAILED',
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, deletedPodId: podId });
    }
  );

  // Phase 7B: Collaborative Trip Pod suggestion creation and owner approval/apply endpoints
  app.post(
    '/api/pods/:podId/suggestions',
    requireFirebaseAuth,
    enforcePodRateLimit,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUid!;
      const idToken = req.authToken!;
      const podId = typeof req.params.podId === 'string' ? req.params.podId.trim() : '';

      if (!isValidFirestoreDocId(podId)) {
        res.status(400).json({ ok: false, error: 'Invalid Trip Pod ID.', code: 'INVALID_POD_ID' });
        return;
      }

      const podLookup = await fetchTribeViaFirestoreRest(podId, idToken);
      if (!podLookup.ok) {
        res.status(podLookup.status).json({
          ok: false,
          error: podLookup.error,
          code: podLookup.code,
        });
        return;
      }

      const pod = podLookup.pod;
      if (!pod.isTripPod || !pod.itineraryId || !pod.memberIds.includes(uid)) {
        res.status(403).json({
          ok: false,
          error: 'Active Trip Pod membership is required.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const itinLookup = await fetchFullItineraryViaFirestoreRest(pod.itineraryId, idToken);
      if (!itinLookup.ok) {
        res.status(itinLookup.status).json({
          ok: false,
          error: itinLookup.error,
          code: itinLookup.code,
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const kind = typeof body.kind === 'string' ? body.kind.trim() : 'add_stop';
      const placeId = typeof body.placeId === 'string' ? body.placeId.trim() : '';
      const curatedPlace =
        kind === 'add_stop' && placeId
          ? loadFullCuratedPlaceById(itinLookup.itinerary.destinationId, placeId)
          : null;

      const existingSuggestions = await listPodSuggestionsViaFirestoreRest(podId, idToken);
      const actorName = (
        req.authName ||
        pod.memberProfiles?.[uid]?.displayName ||
        (req.authEmail ? req.authEmail.split('@')[0] : '') ||
        'Explorer'
      )
        .trim()
        .slice(0, 80);

      const draft = validateAndBuildSuggestionDraft({
        pod,
        itinerary: itinLookup.itinerary,
        actorUid: uid,
        actorName,
        input: body,
        curatedPlace,
        existingSuggestions,
      });

      if (!draft.ok) {
        res.status(draft.httpStatus).json({
          ok: false,
          error: draft.error,
          code: draft.code,
        });
        return;
      }

      const sug = draft.suggestion;
      const { id: _ignoreId, createdAtMillis: _c, updatedAtMillis: _u, ...persistedSug } = sug;
      const sugFields: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(persistedSug)) {
        if (v !== undefined) {
          sugFields[k] = encodeFirestoreRestValue(v);
        }
      }

      const suggestionWrites: unknown[] = [
        {
          update: {
            name: firestoreDocResourcePath(`tribes/${podId}/suggestions/${sug.id}`),
            fields: sugFields,
          },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: { exists: false },
        },
        buildPodActivityCreateWrite(podId, {
          actorId: uid,
          actorName,
          actorPhotoURL: req.authPicture,
          actionType: 'suggestion_created',
          summary: draft.activitySummary,
          suggestionId: sug.id,
          stopId: sug.targetStopId,
          placeId: sug.placeId,
        }),
      ];
      if (pod.ownerId !== uid) {
        suggestionWrites.push(
          buildPodNotificationCreateWrite({
            recipientUid: pod.ownerId,
            actorUid: uid,
            actorName,
            type: 'pod_suggestion',
            title: `New suggestion in ${pod.name}`,
            body: draft.activitySummary,
            relatedId: podId,
          })
        );
      }

      const commitRes = await commitFirestoreRestWrites(idToken, suggestionWrites);

      if (!commitRes.ok) {
        res.status(commitRes.status === 403 ? 403 : commitRes.status === 409 ? 409 : 502).json({
          ok: false,
          error: commitRes.message,
          code: 'SUGGESTION_CREATE_FAILED',
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ ok: true, suggestion: sug });
    }
  );

  app.post(
    '/api/pods/:podId/suggestions/:suggestionId/decision',
    requireFirebaseAuth,
    enforcePodRateLimit,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUid!;
      const idToken = req.authToken!;
      const podId = typeof req.params.podId === 'string' ? req.params.podId.trim() : '';
      const suggestionId =
        typeof req.params.suggestionId === 'string' ? req.params.suggestionId.trim() : '';

      if (!isValidFirestoreDocId(podId) || !isValidFirestoreDocId(suggestionId)) {
        res.status(400).json({ ok: false, error: 'Invalid Pod or suggestion ID.', code: 'VALIDATION_ERROR' });
        return;
      }

      const body = (req.body || {}) as {
        action?: unknown;
        decisionNote?: unknown;
        expectedItineraryUpdatedAtMillis?: unknown;
      };
      const action =
        body.action === 'approve' || body.action === 'reject' || body.action === 'apply'
          ? body.action
          : null;
      if (!action) {
        res.status(400).json({
          ok: false,
          error: 'Action must be "approve", "reject", or "apply".',
          code: 'INVALID_ACTION',
        });
        return;
      }

      const podLookup = await fetchTribeViaFirestoreRest(podId, idToken);
      if (!podLookup.ok) {
        res.status(podLookup.status).json({
          ok: false,
          error: podLookup.error,
          code: podLookup.code,
        });
        return;
      }
      const pod = podLookup.pod;
      if (!pod.isTripPod || !pod.itineraryId) {
        res.status(400).json({
          ok: false,
          error: 'Actions are only supported for private Trip Pods.',
          code: 'NOT_A_TRIP_POD',
        });
        return;
      }
      if (!canReviewOrApplySuggestion(resolveMemberRole(pod, uid))) {
        res.status(403).json({
          ok: false,
          error: 'Only the Trip Pod owner can approve, reject, or apply changes to the itinerary.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const sugLookup = await fetchPodSuggestionViaFirestoreRest(podId, suggestionId, idToken);
      if (!sugLookup.ok) {
        res.status(sugLookup.status).json({
          ok: false,
          error: sugLookup.error,
          code: sugLookup.code,
        });
        return;
      }
      const suggestion = sugLookup.suggestion;
      const actorName = (
        req.authName ||
        pod.memberProfiles?.[uid]?.displayName ||
        (req.authEmail ? req.authEmail.split('@')[0] : '') ||
        'Owner'
      )
        .trim()
        .slice(0, 80);
      const decisionNote =
        typeof body.decisionNote === 'string' && body.decisionNote.trim()
          ? body.decisionNote.trim().slice(0, 300)
          : undefined;
      const sugPath = firestoreDocResourcePath(`tribes/${podId}/suggestions/${suggestionId}`);

      if (action === 'approve' || action === 'reject') {
        if (action === 'approve' && suggestion.status !== 'pending') {
          res.status(409).json({
            ok: false,
            error: `Only pending suggestions can be approved (currently ${suggestion.status}).`,
            code: 'INVALID_TRANSITION',
          });
          return;
        }
        if (
          action === 'reject' &&
          suggestion.status !== 'pending' &&
          suggestion.status !== 'approved'
        ) {
          res.status(409).json({
            ok: false,
            error: `Suggestion is already ${suggestion.status}.`,
            code: 'INVALID_TRANSITION',
          });
          return;
        }

        const nextStatus = action === 'approve' ? 'approved' : 'rejected';
        const fields: Record<string, unknown> = {
          status: { stringValue: nextStatus },
          reviewedBy: { stringValue: uid },
          reviewedByName: { stringValue: actorName || 'Owner' },
        };
        const fieldPaths = ['status', 'reviewedBy', 'reviewedByName'];
        if (decisionNote) {
          fields.decisionNote = { stringValue: decisionNote };
          fieldPaths.push('decisionNote');
        }

        const decisionWrites: unknown[] = [
          {
            update: {
              name: sugPath,
              fields,
            },
            updateMask: { fieldPaths },
            updateTransforms: [
              { fieldPath: 'reviewedAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
            currentDocument: sugLookup.updateTime
              ? { updateTime: sugLookup.updateTime }
              : { exists: true },
          },
          buildPodActivityCreateWrite(podId, {
            actorId: uid,
            actorName,
            actorPhotoURL: req.authPicture,
            actionType: action === 'approve' ? 'suggestion_approved' : 'suggestion_rejected',
            summary: `${actorName} ${action === 'approve' ? 'approved' : 'declined'}: ${buildSuggestionSummary(suggestion)}`,
            suggestionId,
            stopId: suggestion.targetStopId,
            placeId: suggestion.placeId,
          }),
        ];
        if (suggestion.authorId !== uid) {
          decisionWrites.push(
            buildPodNotificationCreateWrite({
              recipientUid: suggestion.authorId,
              actorUid: uid,
              actorName,
              type: 'suggestion_decision',
              title:
                action === 'approve'
                  ? `Suggestion approved in ${pod.name}`
                  : `Suggestion declined in ${pod.name}`,
              body: `${actorName} ${action === 'approve' ? 'approved' : 'declined'}: ${buildSuggestionSummary(suggestion)}`,
              relatedId: podId,
            })
          );
        }

        const commitRes = await commitFirestoreRestWrites(idToken, decisionWrites);

        if (!commitRes.ok) {
          res.status(commitRes.status === 409 || commitRes.status === 412 ? 409 : commitRes.status === 403 ? 403 : 502).json({
            ok: false,
            error: commitRes.message,
            code: 'DECISION_FAILED',
          });
          return;
        }

        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, status: nextStatus, suggestionId });
        return;
      }

      // action === 'apply'
      if (suggestion.status !== 'approved') {
        res.status(409).json({
          ok: false,
          error: 'Approve the suggestion before applying it to the itinerary.',
          code: 'APPROVAL_REQUIRED',
        });
        return;
      }

      const itinLookup = await fetchFullItineraryViaFirestoreRest(pod.itineraryId, idToken);
      if (!itinLookup.ok) {
        res.status(itinLookup.status).json({
          ok: false,
          error: itinLookup.error,
          code: itinLookup.code,
        });
        return;
      }
      const itinerary = itinLookup.itinerary;
      if (itinerary.ownerId !== uid) {
        res.status(403).json({
          ok: false,
          error: 'Only the authoritative itinerary owner can apply updates.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const expectedMs = Number(body.expectedItineraryUpdatedAtMillis);
      if (
        Number.isFinite(expectedMs) &&
        expectedMs > 0 &&
        typeof itinerary.updatedAtMillis === 'number' &&
        itinerary.updatedAtMillis > expectedMs
      ) {
        res.status(409).json({
          ok: false,
          error:
            'The itinerary changed in another session. Review the latest schedule before applying.',
          code: 'ITINERARY_CONFLICT',
          latestItinerary: itinerary,
        });
        return;
      }

      const curatedPlace =
        suggestion.kind === 'add_stop' && suggestion.placeId
          ? loadFullCuratedPlaceById(itinerary.destinationId, suggestion.placeId)
          : null;

      const applied = applyPodSuggestionToItinerary({
        itinerary,
        suggestion,
        curatedPlace,
        actorName,
      });
      if (!applied.ok) {
        res.status(applied.httpStatus).json({
          ok: false,
          error: applied.error,
          code: applied.code,
        });
        return;
      }

      const fullPlaces = loadFullPlacesIndex(itinerary.destinationId)?.list || [];
      const validation = validateItineraryAgainstShortlist(
        {
          ...applied.updatedItinerary,
          ownerId: itinerary.ownerId,
        },
        fullPlaces
      );
      if (!validation.valid) {
        res.status(409).json({
          ok: false,
          error: validation.errors[0] || 'Applying suggestion resulted in an invalid itinerary.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const itinPath = firestoreDocResourcePath(`itineraries/${pod.itineraryId}`);
      const applyWrites: unknown[] = [
        {
          update: {
            name: itinPath,
            fields: {
              days: encodeFirestoreRestValue(validation.itinerary.days),
              daysCount: { integerValue: String(validation.itinerary.daysCount) },
            },
          },
          updateMask: { fieldPaths: ['days', 'daysCount'] },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: itinLookup.updateTime
            ? { updateTime: itinLookup.updateTime }
            : { exists: true },
        },
        {
          update: {
            name: sugPath,
            fields: {
              status: { stringValue: 'applied' },
              appliedBy: { stringValue: uid },
            },
          },
          updateMask: { fieldPaths: ['status', 'appliedBy'] },
          updateTransforms: [
            { fieldPath: 'appliedAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: sugLookup.updateTime
            ? { updateTime: sugLookup.updateTime }
            : { exists: true },
        },
        buildPodActivityCreateWrite(podId, {
          actorId: uid,
          actorName,
          actorPhotoURL: req.authPicture,
          actionType: applied.actionType,
          summary: applied.summary,
          suggestionId,
          stopId: applied.relatedStopId,
          placeId: applied.relatedPlaceId,
        }),
      ];
      if (suggestion.authorId !== uid) {
        applyWrites.push(
          buildPodNotificationCreateWrite({
            recipientUid: suggestion.authorId,
            actorUid: uid,
            actorName,
            type: 'suggestion_decision',
            title: `Suggestion applied in ${pod.name}`,
            body: applied.summary,
            relatedId: podId,
          })
        );
      }

      const commitRes = await commitFirestoreRestWrites(idToken, applyWrites);

      if (!commitRes.ok) {
        const status =
          commitRes.status === 409 || commitRes.status === 412
            ? 409
            : commitRes.status === 403
              ? 403
              : 502;
        res.status(status).json({
          ok: false,
          error:
            status === 409
              ? 'Concurrent edit conflict while applying change. Please retry.'
              : commitRes.message,
          code: status === 409 ? 'ITINERARY_CONFLICT' : 'APPLY_FAILED',
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        status: 'applied',
        suggestionId,
        itinerary: validation.itinerary,
      });
    }
  );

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
        model: 'gemini-3.5-flash-lite',
        input: prompt,
        system_instruction:
          'You are Karvaan, an expert Indian travel planner. Return ONLY place IDs from the provided shortlist. Never repeat a place ID, never invent places, names, prices, durations, or coordinates.',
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

      const totalHydratedStops = hydrated.days.reduce(
        (sum, d) => sum + d.stops.length,
        0
      );
      if (shortlist.length > 0 && totalHydratedStops === 0) {
        res.status(502).json({
          error: 'AI returned no valid place IDs from the shortlist.',
          code: 'AI_INVALID_OUTPUT',
        });
        return;
      }

      res.json({
        subtitle: hydrated.subtitle,
        personalizationNote: hydrated.personalizationNote,
        days: hydrated.days,
        attribution: OSM_ATTRIBUTION_TEXT,
        source: 'osm',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI generation failed.';
      const isRateLimit = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
      if (isRateLimit) {
        const retryAfter = parseUpstreamRetryAfterSeconds(msg);
        res.setHeader('Retry-After', String(retryAfter));
      }
      res.status(isRateLimit ? 429 : 502).json({ error: msg, code: 'AI_ERROR' });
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
        model: 'gemini-3.5-flash-lite',
        input: prompt,
        system_instruction:
          'You are Karvaan Smart Rescue. Select up to 3 exact placeId values strictly from the provided candidate list. Never invent places, names, prices, or coordinates.',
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
      const isRateLimit = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
      if (isRateLimit) {
        const retryAfter = parseUpstreamRetryAfterSeconds(msg);
        res.setHeader('Retry-After', String(retryAfter));
      }
      res.status(isRateLimit ? 429 : 502).json({ error: msg, code: 'AI_ERROR' });
    }
  });

  app.get('/maplibre-gl-worker.mjs', (_req: Request, res: Response) => {
    const devWorker = path.resolve(
      PROJECT_ROOT,
      'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'
    );
    const prodWorker = path.resolve(PROJECT_ROOT, 'dist/maplibre-gl-worker.mjs');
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
    const distDir = path.resolve(PROJECT_ROOT, 'dist');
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

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    if (!res.headersSent) {
      res.status(500).json({ ok: false, error: message, code: 'INTERNAL_ERROR' });
    }
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Karvaan server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 4000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void createApp();
