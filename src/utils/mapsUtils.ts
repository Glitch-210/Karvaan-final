import { KarvaanTravelMode } from '../types/karvaan';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface ResolvedPlaceLocation extends LatLngPoint {
  placeId?: string;
  displayName?: string;
  openingHours?: string;
  tribeTip?: string;
}

/**
 * Checks whether an async Routing/Geocoding/Tile error indicates rate limiting (429).
 */
export function isQuotaError(err: unknown): boolean {
  if (!err) return false;
  const text =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'object'
        ? JSON.stringify(err)
        : String(err);

  const upper = text.toUpperCase();
  return (
    upper.includes('429') ||
    upper.includes('RATE_LIMIT') ||
    upper.includes('QUOTA') ||
    upper.includes('TOO_MANY_REQUESTS')
  );
}

/**
 * Builds an OpenStreetMap / geo navigation URL (zero Google Maps links).
 */
export function buildDirectionsUrl(params: {
  title: string;
  destinationName: string;
  lat?: number;
  lng?: number;
  originLat?: number;
  originLng?: number;
  travelMode?: KarvaanTravelMode;
}): string {
  const { lat, lng, originLat, originLng, travelMode, title, destinationName } =
    params;

  if (typeof lat === 'number' && typeof lng === 'number') {
    const url = new URL('https://www.openstreetmap.org/directions');
    const engine =
      travelMode === 'WALKING'
        ? 'fossgis_osrm_foot'
        : travelMode === 'CYCLING' || travelMode === 'TWO_WHEELER'
          ? 'fossgis_osrm_bike'
          : 'fossgis_osrm_car';
    url.searchParams.set('engine', engine);

    if (typeof originLat === 'number' && typeof originLng === 'number') {
      url.searchParams.set(
        'route',
        `${originLat.toFixed(5)},${originLng.toFixed(5)};${lat.toFixed(5)},${lng.toFixed(5)}`
      );
    } else {
      url.searchParams.set('route', `;${lat.toFixed(5)},${lng.toFixed(5)}`);
    }
    url.hash = `map=15/${lat.toFixed(5)}/${lng.toFixed(5)}`;
    return url.toString();
  }

  const searchUrl = new URL('https://www.openstreetmap.org/search');
  searchUrl.searchParams.set('query', `${title}, ${destinationName}, India`);
  return searchUrl.toString();
}

export function formatDistance(meters?: number | null): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters)) return '—';
  if (meters < 1000) {
    return `${Math.max(10, Math.round(meters))} m`;
  }
  const km = meters / 1000;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

export function formatDuration(millis?: number | null): string {
  if (typeof millis !== 'number' || !Number.isFinite(millis)) return '—';
  const totalMins = Math.max(1, Math.round(millis / 60000));
  if (totalMins < 60) {
    return `${totalMins} min`;
  }
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

// Runtime session-only dictionary caches (never persisted to localStorage)
const placeMemoryCache: Record<string, ResolvedPlaceLocation | null> = {};

export function getCachedPlaceLocation(
  cacheKey: string
): ResolvedPlaceLocation | null | undefined {
  if (Object.prototype.hasOwnProperty.call(placeMemoryCache, cacheKey)) {
    return placeMemoryCache[cacheKey];
  }
  return undefined;
}

export function setCachedPlaceLocation(
  cacheKey: string,
  value: ResolvedPlaceLocation | null
): void {
  placeMemoryCache[cacheKey] = value;
}
