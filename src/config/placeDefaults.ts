import type { StampCategory } from '../types/karvaan';

export interface PlaceCategoryDefault {
  cost: number;
  durationMin: number;
}

/**
 * Single source of truth for estimated cost (INR) and visit duration (minutes)
 * used when an imported place does not have hand-added `cost` or `durationMin`.
 */
export const PLACE_CATEGORY_DEFAULTS: Record<StampCategory, PlaceCategoryDefault> = {
  Culture: { cost: 100, durationMin: 90 },
  Nature: { cost: 0, durationMin: 120 },
  Food: { cost: 350, durationMin: 60 },
  Adventure: { cost: 500, durationMin: 150 },
  Nightlife: { cost: 600, durationMin: 120 },
};

export const OSM_ATTRIBUTION_TEXT = '© OpenStreetMap contributors';

export function formatDurationFromMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '1.5h';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hours = minutes / 60;
  if (Number.isInteger(hours)) return `${hours}h`;
  return `${Number(hours.toFixed(1))}h`;
}

export function resolvePlaceCostAndDuration(place: {
  category: StampCategory;
  cost?: number;
  durationMin?: number;
}): {
  cost: number;
  costEstimated: boolean;
  durationMin: number;
  duration: string;
  durationEstimated: boolean;
} {
  const fallback =
    PLACE_CATEGORY_DEFAULTS[place.category] || PLACE_CATEGORY_DEFAULTS.Culture;
  const hasManualCost =
    typeof place.cost === 'number' &&
    Number.isFinite(place.cost) &&
    place.cost >= 0;
  const hasManualDuration =
    typeof place.durationMin === 'number' &&
    Number.isFinite(place.durationMin) &&
    place.durationMin > 0;

  const cost = hasManualCost ? Math.round(place.cost!) : fallback.cost;
  const durationMin = hasManualDuration
    ? Math.round(place.durationMin!)
    : fallback.durationMin;

  return {
    cost,
    costEstimated: !hasManualCost,
    durationMin,
    duration: formatDurationFromMinutes(durationMin),
    durationEstimated: !hasManualDuration,
  };
}
