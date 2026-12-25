import { useMemo } from 'react';
import { resolveKnownIndianPlace } from '../data/indiaPlacesCoords';
import {
  getCachedPlaceLocation,
  ResolvedPlaceLocation,
  setCachedPlaceLocation,
} from '../utils/mapsUtils';

export interface PlaceQueryItem {
  id: string;
  query: string;
  destinationHint?: string;
  lat?: number;
  lng?: number;
  placeId?: string;
}

/**
 * Resolves coordinates, opening hours, and curated tribe tips deterministically
 * from explicit coordinates or Karvaan's bundled India catalog so stops plot
 * accurately at 60fps both online and offline.
 */
export function usePlaceResolver(
  items: PlaceQueryItem[],
  enabled = true
): {
  locations: Record<string, ResolvedPlaceLocation>;
  isResolving: boolean;
} {
  const primitiveKey = items
    .map(
      (item) =>
        `${item.id}:${item.query}:${item.destinationHint ?? ''}:${item.lat ?? ''},${item.lng ?? ''}:${item.placeId ?? ''}`
    )
    .join('|');

  const locations = useMemo(() => {
    if (!enabled && items.length === 0) {
      return {};
    }

    const out: Record<string, ResolvedPlaceLocation> = {};
    for (const item of items) {
      const known = resolveKnownIndianPlace(item.query, item.destinationHint);

      if (typeof item.lat === 'number' && typeof item.lng === 'number') {
        out[item.id] = {
          lat: item.lat,
          lng: item.lng,
          placeId: item.placeId || known.matchedCurated?.key,
          displayName: item.query,
          openingHours: known.openingHours,
          tribeTip: known.tribeTip,
        };
        continue;
      }

      const cached = getCachedPlaceLocation(item.query);
      if (cached) {
        out[item.id] = {
          ...cached,
          openingHours: cached.openingHours || known.openingHours,
          tribeTip: cached.tribeTip || known.tribeTip,
        };
        continue;
      }

      const resolved: ResolvedPlaceLocation = {
        lat: known.lat,
        lng: known.lng,
        placeId: item.placeId || known.matchedCurated?.key,
        displayName: known.matchedCurated?.title || item.query,
        openingHours: known.openingHours,
        tribeTip: known.tribeTip,
      };
      setCachedPlaceLocation(item.query, resolved);
      out[item.id] = resolved;
    }

    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, primitiveKey]);

  return { locations, isResolving: false };
}
