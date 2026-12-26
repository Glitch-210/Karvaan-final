import type { ItineraryStop, SavedItinerary } from '../types/karvaan';
import { haversineDistanceMeters } from './passportUtils';

export const DEFAULT_CHECKIN_RADIUS_METERS = 150;
export const DEFAULT_MAX_GPS_ACCURACY_METERS = 100;
export const MAX_GPS_READING_AGE_MS = 5 * 60 * 1000;
export const MAX_GPS_FUTURE_SKEW_MS = 60 * 1000;

export const GPS_PRESENCE_DISCLAIMER =
  'Location verification uses device GPS, which has accuracy limits and can be spoofed; it indicates reported proximity, not proof of physical presence.';

export type CheckInVerificationCode =
  | 'VERIFIED'
  | 'OUT_OF_RANGE'
  | 'POOR_GPS_ACCURACY'
  | 'INVALID_COORDINATES'
  | 'STALE_LOCATION'
  | 'MISSING_PLACE_ID'
  | 'PLACE_NOT_FOUND'
  | 'UNKNOWN_DESTINATION'
  | 'ITINERARY_NOT_FOUND'
  | 'FORBIDDEN'
  | 'STOP_NOT_FOUND'
  | 'DUPLICATE_CHECKIN'
  | 'AUTH_REQUIRED'
  | 'AUTH_INVALID';

export interface CheckInLocationInput {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
}

export interface ServerCheckInVerificationResult {
  ok: boolean;
  verified: boolean;
  code: CheckInVerificationCode;
  status: 'visited' | 'rejected';
  distanceMeters?: number;
  thresholdMeters: number;
  accuracyMeters?: number;
  maxAccuracyMeters: number;
  checkedInAt?: string;
  itineraryId?: string;
  dayNumber?: number;
  stopId?: string;
  placeId?: string;
  placeName?: string;
  reason: string;
  disclaimer: string;
}

export interface CuratedPlaceLookupRecord {
  id: string;
  destinationId: string;
  name: string;
  lat: number;
  lng: number;
}

export function validateGpsCoordinates(
  lat: unknown,
  lng: unknown
): { ok: true; lat: number; lng: number } | { ok: false; error: string } {
  const latNum = typeof lat === 'number' ? lat : Number(lat);
  const lngNum = typeof lng === 'number' ? lng : Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
    return { ok: false, error: 'GPS latitude and longitude must be finite numbers.' };
  }
  if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) {
    return {
      ok: false,
      error: 'GPS coordinates are outside valid global latitude/longitude bounds.',
    };
  }
  if (Math.abs(latNum) < 0.0001 && Math.abs(lngNum) < 0.0001) {
    return {
      ok: false,
      error: 'GPS returned an unset (0, 0) coordinate reading.',
    };
  }
  return {
    ok: true,
    lat: Number(latNum.toFixed(6)),
    lng: Number(lngNum.toFixed(6)),
  };
}

export function validateGpsAccuracy(
  accuracy: unknown,
  maxAccuracyMeters = DEFAULT_MAX_GPS_ACCURACY_METERS
): { ok: true; accuracyMeters: number } | { ok: false; error: string } {
  const acc = typeof accuracy === 'number' ? accuracy : Number(accuracy);
  if (!Number.isFinite(acc) || acc <= 0 || acc > 50_000) {
    return {
      ok: false,
      error: 'GPS accuracy value is missing or invalid.',
    };
  }
  if (acc > maxAccuracyMeters) {
    return {
      ok: false,
      error: `GPS accuracy (${Math.round(acc)}m) is too imprecise for verified check-in (max ${maxAccuracyMeters}m).`,
    };
  }
  return { ok: true, accuracyMeters: Math.round(acc) };
}

export function validateGpsTimestamp(
  timestampMs: unknown,
  nowMs = Date.now(),
  maxAgeMs = MAX_GPS_READING_AGE_MS
): { ok: true; timestampMs: number } | { ok: false; error: string } {
  const ts = typeof timestampMs === 'number' ? timestampMs : Number(timestampMs);
  if (!Number.isFinite(ts) || ts <= 0) {
    return { ok: false, error: 'GPS location timestamp is missing or invalid.' };
  }
  if (ts - nowMs > MAX_GPS_FUTURE_SKEW_MS) {
    return {
      ok: false,
      error: 'GPS reading timestamp is unexpectedly far in the future.',
    };
  }
  if (nowMs - ts > maxAgeMs) {
    return {
      ok: false,
      error: 'GPS location reading is too old. Please refresh your live location and try again.',
    };
  }
  return { ok: true, timestampMs: Math.round(ts) };
}

export function verifyCheckInAgainstPlace(params: {
  placeId: string;
  placeName?: string;
  placeLat: number;
  placeLng: number;
  userLat: unknown;
  userLng: unknown;
  accuracy: unknown;
  locationTimestampMs: unknown;
  thresholdMeters?: number;
  maxAccuracyMeters?: number;
  nowMs?: number;
}): { httpStatus: number; result: ServerCheckInVerificationResult } {
  const thresholdMeters =
    typeof params.thresholdMeters === 'number' &&
    Number.isFinite(params.thresholdMeters) &&
    params.thresholdMeters > 0
      ? Math.round(params.thresholdMeters)
      : DEFAULT_CHECKIN_RADIUS_METERS;

  const maxAccuracyMeters =
    typeof params.maxAccuracyMeters === 'number' &&
    Number.isFinite(params.maxAccuracyMeters) &&
    params.maxAccuracyMeters > 0
      ? Math.round(params.maxAccuracyMeters)
      : DEFAULT_MAX_GPS_ACCURACY_METERS;

  const nowMs = params.nowMs ?? Date.now();

  const coordCheck = validateGpsCoordinates(params.userLat, params.userLng);
  if (!coordCheck.ok) {
    return {
      httpStatus: 400,
      result: {
        ok: false,
        verified: false,
        code: 'INVALID_COORDINATES',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        placeId: params.placeId,
        placeName: params.placeName,
        reason: coordCheck.error,
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const tsCheck = validateGpsTimestamp(params.locationTimestampMs, nowMs);
  if (!tsCheck.ok) {
    return {
      httpStatus: 400,
      result: {
        ok: false,
        verified: false,
        code: 'STALE_LOCATION',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        placeId: params.placeId,
        placeName: params.placeName,
        reason: tsCheck.error,
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const accCheck = validateGpsAccuracy(params.accuracy, maxAccuracyMeters);
  if (!accCheck.ok) {
    const rawAcc = Number(params.accuracy);
    return {
      httpStatus: 422,
      result: {
        ok: false,
        verified: false,
        code: 'POOR_GPS_ACCURACY',
        status: 'rejected',
        thresholdMeters,
        accuracyMeters: Number.isFinite(rawAcc) ? Math.round(rawAcc) : undefined,
        maxAccuracyMeters,
        placeId: params.placeId,
        placeName: params.placeName,
        reason: accCheck.error,
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const rawPlaceCheck = validateGpsCoordinates(params.placeLat, params.placeLng);
  if (!rawPlaceCheck.ok) {
    return {
      httpStatus: 400,
      result: {
        ok: false,
        verified: false,
        code: 'PLACE_NOT_FOUND',
        status: 'rejected',
        thresholdMeters,
        accuracyMeters: accCheck.accuracyMeters,
        maxAccuracyMeters,
        placeId: params.placeId,
        placeName: params.placeName,
        reason: 'Curated place coordinates are unavailable.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const distanceMeters = Math.round(
    haversineDistanceMeters(
      coordCheck.lat,
      coordCheck.lng,
      rawPlaceCheck.lat,
      rawPlaceCheck.lng
    )
  );

  if (distanceMeters > thresholdMeters) {
    return {
      httpStatus: 422,
      result: {
        ok: false,
        verified: false,
        code: 'OUT_OF_RANGE',
        status: 'rejected',
        distanceMeters,
        thresholdMeters,
        accuracyMeters: accCheck.accuracyMeters,
        maxAccuracyMeters,
        placeId: params.placeId,
        placeName: params.placeName,
        reason: `You appear to be ${distanceMeters}m away from ${params.placeName || 'this stop'} (must be within ${thresholdMeters}m for GPS verification). You can still record a manual check-in.`,
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  return {
    httpStatus: 200,
    result: {
      ok: true,
      verified: true,
      code: 'VERIFIED',
      status: 'visited',
      distanceMeters,
      thresholdMeters,
      accuracyMeters: accCheck.accuracyMeters,
      maxAccuracyMeters,
      checkedInAt: new Date(nowMs).toISOString(),
      placeId: params.placeId,
      placeName: params.placeName,
      reason: `Reported GPS position is ${distanceMeters}m from curated stop coordinates (within ${thresholdMeters}m, accuracy ±${accCheck.accuracyMeters}m).`,
      disclaimer: GPS_PRESENCE_DISCLAIMER,
    },
  };
}

export function isStopAlreadyVisited(stop: {
  status?: string;
  completed?: boolean;
  checkedInAt?: string;
}): boolean {
  return stop.status === 'visited' || stop.completed === true || Boolean(stop.checkedInAt);
}

/**
 * In-memory replay & duplicate check-in guard for server check-in verification.
 */
export class CheckInReplayGuard {
  private readonly completedStopKeys = new Map<string, string>(); // scopeKey -> checkedInAt
  private readonly requestIdKeys = new Map<string, number>(); // reqKey -> expiresAtMs

  constructor(private readonly ttlMs = 24 * 60 * 60 * 1000) {}

  private prune(nowMs: number): void {
    if (this.requestIdKeys.size <= 500) return;
    for (const [key, exp] of this.requestIdKeys.entries()) {
      if (exp <= nowMs) this.requestIdKeys.delete(key);
    }
  }

  isDuplicateOrReplay(params: {
    uid: string;
    itineraryId: string;
    dayNumber: number;
    stopId: string;
    requestId?: string;
    nowMs?: number;
  }): boolean {
    const nowMs = params.nowMs ?? Date.now();
    this.prune(nowMs);
    const stopKey = `${params.uid}:${params.itineraryId}:${params.dayNumber}:${params.stopId}`;
    if (this.completedStopKeys.has(stopKey)) {
      return true;
    }
    if (params.requestId) {
      const reqKey = `${params.uid}:${params.requestId}`;
      const exp = this.requestIdKeys.get(reqKey);
      if (exp && exp > nowMs) {
        return true;
      }
    }
    return false;
  }

  recordVerified(params: {
    uid: string;
    itineraryId: string;
    dayNumber: number;
    stopId: string;
    checkedInAt: string;
    requestId?: string;
    nowMs?: number;
  }): void {
    const nowMs = params.nowMs ?? Date.now();
    const stopKey = `${params.uid}:${params.itineraryId}:${params.dayNumber}:${params.stopId}`;
    this.completedStopKeys.set(stopKey, params.checkedInAt);
    if (params.requestId) {
      const reqKey = `${params.uid}:${params.requestId}`;
      this.requestIdKeys.set(reqKey, nowMs + this.ttlMs);
    }
  }
}

export interface DecodedFirestoreItinerary {
  id: string;
  ownerId: string;
  destinationId: string;
  days: Array<{
    dayNumber: number;
    stops: Array<{
      id: string;
      title?: string;
      placeId?: string;
      status?: string;
      completed?: boolean;
      checkedInAt?: string;
    }>;
  }>;
}

type FirestoreRestValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreRestValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreRestValue> } };

export function decodeFirestoreRestValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const v = val as Record<string, unknown>;
  if ('stringValue' in v) return String(v.stringValue ?? '');
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return String(v.timestampValue ?? '');
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) {
    const arr = (v.arrayValue as { values?: unknown[] } | undefined)?.values;
    return Array.isArray(arr) ? arr.map(decodeFirestoreRestValue) : [];
  }
  if ('mapValue' in v) {
    const fields = (v.mapValue as { fields?: Record<string, unknown> } | undefined)?.fields;
    const out: Record<string, unknown> = {};
    if (fields && typeof fields === 'object') {
      for (const [k, fv] of Object.entries(fields)) {
        out[k] = decodeFirestoreRestValue(fv);
      }
    }
    return out;
  }
  return undefined;
}

export function decodeFirestoreRestItineraryDoc(
  docId: string,
  restJson: { fields?: Record<string, unknown> }
): DecodedFirestoreItinerary | null {
  const fields = restJson?.fields;
  if (!fields || typeof fields !== 'object') return null;

  const ownerId = decodeFirestoreRestValue(fields.ownerId);
  const destinationId = decodeFirestoreRestValue(fields.destinationId);
  const rawDays = decodeFirestoreRestValue(fields.days);

  if (typeof ownerId !== 'string' || typeof destinationId !== 'string') {
    return null;
  }

  const days = Array.isArray(rawDays)
    ? rawDays.map((d, idx) => {
        const dayObj = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
        const rawStops = Array.isArray(dayObj.stops) ? dayObj.stops : [];
        return {
          dayNumber:
            typeof dayObj.dayNumber === 'number' && Number.isFinite(dayObj.dayNumber)
              ? Math.round(dayObj.dayNumber)
              : idx + 1,
          stops: rawStops
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
            .map((s) => ({
              id: typeof s.id === 'string' ? s.id : '',
              title: typeof s.title === 'string' ? s.title : undefined,
              placeId: typeof s.placeId === 'string' ? s.placeId : undefined,
              status: typeof s.status === 'string' ? s.status : undefined,
              completed: typeof s.completed === 'boolean' ? s.completed : undefined,
              checkedInAt:
                typeof s.checkedInAt === 'string' ? s.checkedInAt : undefined,
            })),
        };
      })
    : [];

  return {
    id: docId,
    ownerId,
    destinationId,
    days,
  };
}

export interface CheckInVerificationDeps {
  loadItinerary: (params: {
    itineraryId: string;
    authUid: string;
    idToken: string;
  }) => Promise<
    | { ok: true; itinerary: DecodedFirestoreItinerary }
    | { ok: false; status: 403 | 404 | 502; code: CheckInVerificationCode; error: string }
  >;
  resolveDestinationId: (rawId: unknown) => string | null;
  loadCuratedPlace: (
    destinationId: string,
    placeId: string
  ) => CuratedPlaceLookupRecord | null;
  replayGuard: CheckInReplayGuard;
  thresholdMeters?: number;
  maxAccuracyMeters?: number;
  nowMs?: number;
}

export async function processCheckInVerificationRequest(params: {
  authUid: string;
  idToken: string;
  body: unknown;
  deps: CheckInVerificationDeps;
}): Promise<{ httpStatus: number; result: ServerCheckInVerificationResult }> {
  const { authUid, idToken, body, deps } = params;
  const thresholdMeters =
    deps.thresholdMeters ?? DEFAULT_CHECKIN_RADIUS_METERS;
  const maxAccuracyMeters =
    deps.maxAccuracyMeters ?? DEFAULT_MAX_GPS_ACCURACY_METERS;
  const nowMs = deps.nowMs ?? Date.now();

  const payload =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};

  const itineraryId =
    typeof payload.itineraryId === 'string' ? payload.itineraryId.trim() : '';
  const dayNumber = Math.round(Number(payload.dayNumber));
  const stopId = typeof payload.stopId === 'string' ? payload.stopId.trim() : '';
  const requestId =
    typeof payload.requestId === 'string' && payload.requestId.trim()
      ? payload.requestId.trim().slice(0, 128)
      : undefined;

  const locationObj =
    payload.location &&
    typeof payload.location === 'object' &&
    !Array.isArray(payload.location)
      ? (payload.location as Record<string, unknown>)
      : {};

  if (!itineraryId || !stopId || !Number.isFinite(dayNumber) || dayNumber < 1) {
    return {
      httpStatus: 400,
      result: {
        ok: false,
        verified: false,
        code: 'STOP_NOT_FOUND',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        reason: 'itineraryId, dayNumber, and stopId are required.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  if (
    deps.replayGuard.isDuplicateOrReplay({
      uid: authUid,
      itineraryId,
      dayNumber,
      stopId,
      requestId,
      nowMs,
    })
  ) {
    return {
      httpStatus: 409,
      result: {
        ok: false,
        verified: false,
        code: 'DUPLICATE_CHECKIN',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        itineraryId,
        dayNumber,
        stopId,
        reason: 'A check-in for this stop has already been recorded.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const itinLookup = await deps.loadItinerary({
    itineraryId,
    authUid,
    idToken,
  });

  if (!itinLookup.ok) {
    return {
      httpStatus: itinLookup.status,
      result: {
        ok: false,
        verified: false,
        code: itinLookup.code,
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        itineraryId,
        dayNumber,
        stopId,
        reason: itinLookup.error,
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const itin = itinLookup.itinerary;
  if (itin.ownerId !== authUid) {
    return {
      httpStatus: 403,
      result: {
        ok: false,
        verified: false,
        code: 'FORBIDDEN',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        itineraryId,
        dayNumber,
        stopId,
        reason: 'You do not have permission to check in on another traveler’s itinerary.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const destId = deps.resolveDestinationId(itin.destinationId);
  if (!destId) {
    return {
      httpStatus: 400,
      result: {
        ok: false,
        verified: false,
        code: 'UNKNOWN_DESTINATION',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        itineraryId,
        dayNumber,
        stopId,
        reason: `Unknown destination "${itin.destinationId}" cannot be GPS-verified.`,
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const targetDay = itin.days.find((d) => d.dayNumber === dayNumber);
  const targetStop = targetDay?.stops.find((s) => s.id === stopId);
  if (!targetDay || !targetStop) {
    return {
      httpStatus: 404,
      result: {
        ok: false,
        verified: false,
        code: 'STOP_NOT_FOUND',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        itineraryId,
        dayNumber,
        stopId,
        reason: 'The requested itinerary day or stop could not be found.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  if (isStopAlreadyVisited(targetStop)) {
    return {
      httpStatus: 409,
      result: {
        ok: false,
        verified: false,
        code: 'DUPLICATE_CHECKIN',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        itineraryId,
        dayNumber,
        stopId,
        placeId: targetStop.placeId,
        placeName: targetStop.title,
        checkedInAt: targetStop.checkedInAt,
        reason: 'This stop has already been checked in.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  if (!targetStop.placeId) {
    return {
      httpStatus: 400,
      result: {
        ok: false,
        verified: false,
        code: 'MISSING_PLACE_ID',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        itineraryId,
        dayNumber,
        stopId,
        placeName: targetStop.title,
        reason:
          'This custom stop does not have a curated place ID for GPS proximity verification. Record a manual check-in instead.',
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const curatedPlace = deps.loadCuratedPlace(destId, targetStop.placeId);
  if (!curatedPlace) {
    return {
      httpStatus: 400,
      result: {
        ok: false,
        verified: false,
        code: 'PLACE_NOT_FOUND',
        status: 'rejected',
        thresholdMeters,
        maxAccuracyMeters,
        itineraryId,
        dayNumber,
        stopId,
        placeId: targetStop.placeId,
        placeName: targetStop.title,
        reason: `Curated place "${targetStop.placeId}" was not found in ${destId} records. Record a manual check-in instead.`,
        disclaimer: GPS_PRESENCE_DISCLAIMER,
      },
    };
  }

  const verification = verifyCheckInAgainstPlace({
    placeId: curatedPlace.id,
    placeName: curatedPlace.name,
    placeLat: curatedPlace.lat,
    placeLng: curatedPlace.lng,
    userLat: locationObj.lat,
    userLng: locationObj.lng,
    accuracy: locationObj.accuracy,
    locationTimestampMs: locationObj.timestamp,
    thresholdMeters,
    maxAccuracyMeters,
    nowMs,
  });

  if (verification.httpStatus === 200 && verification.result.verified) {
    const checkedInAt = verification.result.checkedInAt || new Date(nowMs).toISOString();
    deps.replayGuard.recordVerified({
      uid: authUid,
      itineraryId,
      dayNumber,
      stopId,
      checkedInAt,
      requestId,
      nowMs,
    });
  }

  return {
    httpStatus: verification.httpStatus,
    result: {
      ...verification.result,
      itineraryId,
      dayNumber,
      stopId,
    },
  };
}

export function buildCompatibilityItineraryCheckInPatch(params: {
  itinerary: SavedItinerary;
  dayNumber: number;
  stopId: string;
  verified: boolean;
  checkedInAt: string;
  distanceMeters?: number;
  accuracyMeters?: number;
}): { updated: SavedItinerary | null; alreadyVisited: boolean } {
  let found = false;
  let alreadyVisited = false;

  const nextDays = params.itinerary.days.map((d) => {
    if (d.dayNumber !== params.dayNumber) return d;
    return {
      ...d,
      stops: d.stops.map((st) => {
        if (st.id !== params.stopId) return st;
        found = true;
        if (isStopAlreadyVisited(st)) {
          alreadyVisited = true;
          return st;
        }
        return {
          ...st,
          status: 'visited' as const,
          completed: true,
          checkedInAt: params.checkedInAt,
          verifiedCheckIn: params.verified,
          checkInMethod: params.verified ? ('gps' as const) : ('manual' as const),
          ...(typeof params.distanceMeters === 'number'
            ? { checkInDistanceMeters: Math.round(params.distanceMeters) }
            : {}),
          ...(typeof params.accuracyMeters === 'number'
            ? { checkInAccuracyMeters: Math.round(params.accuracyMeters) }
            : {}),
          skippedReason: undefined,
        };
      }),
    };
  });

  if (!found || alreadyVisited) {
    return { updated: null, alreadyVisited };
  }

  return {
    updated: { ...params.itinerary, days: nextDays },
    alreadyVisited: false,
  };
}
