import { CURATED_INDIA_PLACES } from '../data/indiaPlacesCoords';
import { isQuotaError } from '../utils/mapsUtils';

export interface GeocodingSuggestion {
  id: string;
  title: string;
  subtitle: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  source: 'photon' | 'curated';
}

export interface GeocodingService {
  readonly providerName: string;
  autocomplete(params: {
    query: string;
    biasLat?: number;
    biasLng?: number;
    limit?: number;
    signal?: AbortSignal;
  }): Promise<GeocodingSuggestion[]>;
}

interface PhotonFeature {
  properties?: {
    osm_id?: number;
    name?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    country?: string;
    street?: string;
    osm_value?: string;
  };
  geometry?: {
    coordinates?: [number, number];
  };
}

class PhotonGeocodingService implements GeocodingService {
  readonly providerName = 'Photon (OpenStreetMap)';
  private queryCache = new Map<string, GeocodingSuggestion[]>();

  async autocomplete(params: {
    query: string;
    biasLat?: number;
    biasLng?: number;
    limit?: number;
    signal?: AbortSignal;
  }): Promise<GeocodingSuggestion[]> {
    const trimmed = params.query.trim();
    if (trimmed.length < 3) {
      return [];
    }

    const limit = params.limit ?? 6;
    const cacheKey = `${trimmed.toLowerCase()}::${params.biasLat?.toFixed(2) ?? ''}::${params.biasLng?.toFixed(2) ?? ''}::${limit}`;
    const cached = this.queryCache.get(cacheKey);
    if (cached) return cached;

    // Include matching curated Karvaan spots immediately as local/offline fallback
    const lower = trimmed.toLowerCase();
    const curatedMatches: GeocodingSuggestion[] = CURATED_INDIA_PLACES.filter(
      (p) =>
        p.title.toLowerCase().includes(lower) ||
        p.city.toLowerCase().includes(lower)
    )
      .slice(0, 3)
      .map((p) => ({
        id: `curated-${p.key}`,
        title: p.title,
        subtitle: `${p.city}, India`,
        formattedAddress: `${p.title}, ${p.city}, India`,
        lat: p.lat,
        lng: p.lng,
        source: 'curated',
      }));

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return curatedMatches;
    }

    try {
      const url = new URL('/api/geocode', window.location.origin);
      url.searchParams.set('q', trimmed);
      url.searchParams.set('limit', String(limit));
      if (
        typeof params.biasLat === 'number' &&
        typeof params.biasLng === 'number'
      ) {
        url.searchParams.set('lat', String(params.biasLat));
        url.searchParams.set('lon', String(params.biasLng));
      }

      const res = await fetch(url.toString(), {
        headers: { Accept: 'application/json' },
        signal: params.signal,
      });

      if (res.status === 429) {
        if (curatedMatches.length > 0) return curatedMatches;
        throw new Error('Geocoding rate limit (429) reached.');
      }

      if (!res.ok) {
        return curatedMatches;
      }

      const data = (await res.json()) as { features?: PhotonFeature[] };
      const features = Array.isArray(data.features) ? data.features : [];

      const remoteResults: GeocodingSuggestion[] = [];
      features.forEach((f, idx) => {
        const coords = f.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return;
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

        const props = f.properties || {};
        const title =
          props.name ||
          props.street ||
          props.city ||
          props.town ||
          trimmed;
        const locality = props.city || props.town || props.village || '';
        const regionParts = [locality, props.state, props.country]
          .filter(Boolean)
          .join(', ');
        const subtitle = regionParts || 'India';

        remoteResults.push({
          id: `photon-${props.osm_id || idx}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
          title,
          subtitle,
          formattedAddress: `${title}, ${subtitle}`,
          lat,
          lng,
          source: 'photon',
        });
      });

      // Merge curated + remote while deduplicating close titles
      const combined = [...curatedMatches];
      for (const r of remoteResults) {
        const dup = combined.some(
          (c) =>
            c.title.toLowerCase() === r.title.toLowerCase() &&
            Math.abs(c.lat - r.lat) < 0.01
        );
        if (!dup) combined.push(r);
      }

      const finalResults = combined.slice(0, limit);
      this.queryCache.set(cacheKey, finalResults);
      return finalResults;
    } catch (err: unknown) {
      if ((err as Error)?.name === 'AbortError') {
        throw err;
      }
      if (curatedMatches.length > 0) return curatedMatches;
      if (isQuotaError(err)) throw err;
      return [];
    }
  }
}

export const defaultGeocodingService: GeocodingService =
  new PhotonGeocodingService();
