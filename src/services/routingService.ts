import { KarvaanTravelMode } from '../types/karvaan';
import { buildStraightLineCoordinates, GeoPoint } from '../utils/mapGeometry';
import { isQuotaError } from '../utils/mapsUtils';
import { haversineDistanceMeters } from '../utils/passportUtils';

export interface RouteRequest {
  points: GeoPoint[];
  travelMode: KarvaanTravelMode;
  signal?: AbortSignal;
}

export interface RouteResult {
  coordinates: [number, number][]; // [lng, lat][]
  distanceMeters: number;
  durationMillis: number;
  isFallback: boolean;
  quotaExceeded: boolean;
  providerName: string;
}

export interface RoutingService {
  readonly providerName: string;
  getRoute(request: RouteRequest): Promise<RouteResult>;
}

const SPEED_METERS_PER_SECOND: Record<KarvaanTravelMode, number> = {
  WALKING: 1.32, // ~4.75 km/h
  CYCLING: 4.4, // ~15.8 km/h
  TWO_WHEELER: 7.2, // ~26 km/h
  DRIVING: 9.2, // ~33 km/h regional average
};

function mapModeToOrsProfile(
  mode: KarvaanTravelMode
): 'driving-car' | 'foot-walking' | 'cycling-regular' {
  if (mode === 'WALKING') return 'foot-walking';
  if (mode === 'CYCLING' || mode === 'TWO_WHEELER') return 'cycling-regular';
  return 'driving-car';
}

function buildRouteCacheKey(points: GeoPoint[], mode: KarvaanTravelMode): string {
  const coordsPart = points
    .map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`)
    .join(';');
  return `${mapModeToOrsProfile(mode)}::${coordsPart}`;
}

export function buildFallbackStraightLineRoute(
  points: GeoPoint[],
  travelMode: KarvaanTravelMode,
  quotaExceeded = false
): RouteResult {
  if (points.length < 2) {
    return {
      coordinates: buildStraightLineCoordinates(points),
      distanceMeters: 0,
      durationMillis: 0,
      isFallback: true,
      quotaExceeded,
      providerName: 'Straight-line Estimate',
    };
  }

  let totalMeters = 0;
  for (let i = 0; i < points.length - 1; i++) {
    totalMeters += haversineDistanceMeters(
      points[i].lat,
      points[i].lng,
      points[i + 1].lat,
      points[i + 1].lng
    );
  }

  // Slight tortuosity multiplier for realistic road/path distance estimation
  const adjustedMeters = Math.round(totalMeters * 1.18);
  const speed = SPEED_METERS_PER_SECOND[travelMode] || SPEED_METERS_PER_SECOND.DRIVING;
  const durationMillis = Math.max(60_000, Math.round((adjustedMeters / speed) * 1000));

  return {
    coordinates: buildStraightLineCoordinates(points),
    distanceMeters: adjustedMeters,
    durationMillis,
    isFallback: true,
    quotaExceeded,
    providerName: 'Straight-line Estimate',
  };
}

class OpenRouteServiceRoutingService implements RoutingService {
  readonly providerName = 'OpenRouteService';
  private cache = new Map<string, RouteResult>();
  private inFlight = new Map<string, Promise<RouteResult>>();

  async getRoute({ points, travelMode, signal }: RouteRequest): Promise<RouteResult> {
    if (points.length < 2) {
      return buildFallbackStraightLineRoute(points, travelMode);
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return buildFallbackStraightLineRoute(points, travelMode);
    }

    const cacheKey = buildRouteCacheKey(points, travelMode);
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const existing = this.inFlight.get(cacheKey);
    if (existing) return existing;

    const orsProfile = mapModeToOrsProfile(travelMode);
    const orsCoords = points.map((p) => [p.lng, p.lat] as [number, number]);

    const reqPromise = fetch('/api/routes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coordinates: orsCoords,
        profile: orsProfile,
      }),
      signal,
    })
      .then(async (res) => {
        if (res.status === 429) {
          return buildFallbackStraightLineRoute(points, travelMode, true);
        }
        if (!res.ok) {
          return buildFallbackStraightLineRoute(points, travelMode, false);
        }

        const json = (await res.json()) as {
          features?: {
            geometry?: { coordinates?: [number, number][] };
            properties?: { summary?: { distance?: number; duration?: number } };
          }[];
        };

        const feat = json.features?.[0];
        const coords = feat?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) {
          return buildFallbackStraightLineRoute(points, travelMode, false);
        }

        const distanceMeters = Math.round(
          feat?.properties?.summary?.distance ??
            buildFallbackStraightLineRoute(points, travelMode).distanceMeters
        );
        const durationSec = feat?.properties?.summary?.duration;
        const durationMillis =
          typeof durationSec === 'number' && durationSec > 0
            ? Math.round(durationSec * 1000)
            : buildFallbackStraightLineRoute(points, travelMode).durationMillis;

        const result: RouteResult = {
          coordinates: coords,
          distanceMeters,
          durationMillis,
          isFallback: false,
          quotaExceeded: false,
          providerName: this.providerName,
        };
        this.cache.set(cacheKey, result);
        return result;
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name === 'AbortError') {
          throw err;
        }
        return buildFallbackStraightLineRoute(
          points,
          travelMode,
          isQuotaError(err)
        );
      })
      .finally(() => {
        this.inFlight.delete(cacheKey);
      });

    this.inFlight.set(cacheKey, reqPromise);
    return reqPromise;
  }
}

export const defaultRoutingService: RoutingService =
  new OpenRouteServiceRoutingService();
