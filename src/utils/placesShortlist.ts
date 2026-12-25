import {
  OSM_ATTRIBUTION_TEXT,
  resolvePlaceCostAndDuration,
} from '../config/placeDefaults';
import type {
  BudgetTier,
  ChecklistItem,
  DisruptionType,
  ItineraryDay,
  ItineraryStop,
  PlaceAttribution,
  RescueAlternative,
  SavedItinerary,
  StampCategory,
} from '../types/karvaan';

export interface StoredPlaceRecord {
  id: string;
  destinationId: string;
  name: string;
  lat: number;
  lng: number;
  category: StampCategory;
  indoor?: boolean;
  openingHours?: string;
  wikidataId?: string;
  description?: string;
  image?: string;
  imageCredit?: string;
  imageLicense?: string;
  imagePage?: string;
  source: 'osm';
  sourceId: string;
  cost?: number;
  durationMin?: number;
}

export interface ShortlistPlace extends StoredPlaceRecord {
  cost: number;
  costEstimated: boolean;
  durationMin: number;
  duration: string;
  durationEstimated: boolean;
}

export const SHORTLIST_MAX_SIZE = 60;
export const SHORTLIST_MAX_FOOD_WHEN_ABUNDANT = 12;
export const RESCUE_RADIUS_KM = 10;

const DAY_SLOTS = ['08:30 AM', '11:30 AM', '02:30 PM', '05:30 PM'];

export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h =
    s1 * s1 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function normalizePlaceName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function scorePlace(place: StoredPlaceRecord): number {
  const categoryScore: Record<StampCategory, number> = {
    Nature: 30,
    Culture: 28,
    Adventure: 26,
    Nightlife: 20,
    Food: 8,
  };
  let score = categoryScore[place.category] ?? 10;
  if (place.description) score += 22;
  if (place.image && place.imageCredit && place.imageLicense) score += 18;
  if (place.wikidataId) score += 12;
  if (place.openingHours) score += 8;
  if (typeof place.indoor === 'boolean') score += 4;
  if (typeof place.cost === 'number') score += 6;
  if (typeof place.durationMin === 'number') score += 6;
  return score;
}

export function enrichPlaceWithDefaults(place: StoredPlaceRecord): ShortlistPlace {
  const resolved = resolvePlaceCostAndDuration(place);
  return {
    ...place,
    cost: resolved.cost,
    costEstimated: resolved.costEstimated,
    durationMin: resolved.durationMin,
    duration: resolved.duration,
    durationEstimated: resolved.durationEstimated,
  };
}

/**
 * Deduplicates by normalized name (keeping the most detailed record), favours
 * sights/nature over cafes/restaurants, prefers richer metadata, and returns at
 * most `limit` (default 60) places enriched with default cost/duration flags.
 */
export function buildPlacesShortlist(
  rawPlaces: StoredPlaceRecord[],
  limit = SHORTLIST_MAX_SIZE
): ShortlistPlace[] {
  const valid = rawPlaces.filter(
    (p) =>
      p &&
      typeof p.id === 'string' &&
      p.id.length > 0 &&
      typeof p.name === 'string' &&
      p.name.trim().length > 0 &&
      typeof p.lat === 'number' &&
      typeof p.lng === 'number' &&
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lng)
  );

  // Deduplicate by normalized name, keeping higher-scoring (more detailed) entry
  const byName = new Map<string, { place: StoredPlaceRecord; score: number }>();
  for (const place of valid) {
    const key = normalizePlaceName(place.name) || place.id;
    const score = scorePlace(place);
    const existing = byName.get(key);
    if (
      !existing ||
      score > existing.score ||
      (score === existing.score && place.id.localeCompare(existing.place.id) < 0)
    ) {
      byName.set(key, { place, score });
    }
  }

  const deduped = Array.from(byName.values());
  const nonFood = deduped
    .filter((entry) => entry.place.category !== 'Food')
    .sort((a, b) => b.score - a.score || a.place.id.localeCompare(b.place.id));
  const food = deduped
    .filter((entry) => entry.place.category === 'Food')
    .sort((a, b) => b.score - a.score || a.place.id.localeCompare(b.place.id));

  const picked: StoredPlaceRecord[] = [];
  const targetNonFood = Math.max(0, limit - SHORTLIST_MAX_FOOD_WHEN_ABUNDANT);

  for (const entry of nonFood.slice(0, targetNonFood)) {
    picked.push(entry.place);
  }
  for (const entry of food.slice(0, Math.min(SHORTLIST_MAX_FOOD_WHEN_ABUNDANT, limit - picked.length))) {
    picked.push(entry.place);
  }
  if (picked.length < limit) {
    const chosenIds = new Set(picked.map((p) => p.id));
    for (const entry of [...nonFood, ...food]) {
      if (picked.length >= limit) break;
      if (!chosenIds.has(entry.place.id)) {
        chosenIds.add(entry.place.id);
        picked.push(entry.place);
      }
    }
  }

  return picked.map(enrichPlaceWithDefaults);
}

export function buildPlaceAttribution(
  place: Pick<ShortlistPlace, 'image' | 'imageCredit' | 'imageLicense' | 'imagePage'>
): PlaceAttribution | undefined {
  if (place.image && place.imageCredit) {
    const label = place.imageLicense
      ? `${place.imageCredit} (${place.imageLicense}) · ${OSM_ATTRIBUTION_TEXT}`
      : `${place.imageCredit} · ${OSM_ATTRIBUTION_TEXT}`;
    return {
      displayName: label,
      uri: place.imagePage,
    };
  }
  return {
    displayName: OSM_ATTRIBUTION_TEXT,
    uri: 'https://www.openstreetmap.org/copyright',
  };
}

export function placeToItineraryStop(
  place: ShortlistPlace,
  stopId: string,
  time: string
): ItineraryStop {
  const stop: ItineraryStop = {
    id: stopId,
    placeId: place.id,
    time,
    title: place.name,
    duration: place.duration,
    durationEstimated: place.durationEstimated,
    cost: place.cost,
    costEstimated: place.costEstimated,
    tags: [place.category],
    lat: place.lat,
    lng: place.lng,
    source: 'osm',
    completed: false,
    status: 'upcoming',
    photoAttribution: buildPlaceAttribution(place),
  };
  if (typeof place.indoor === 'boolean') {
    stop.indoor = place.indoor;
  }
  if (place.image && place.imageCredit && place.imageLicense) {
    stop.image = place.image;
    stop.imageCredit = place.imageCredit;
    stop.imageLicense = place.imageLicense;
    stop.imagePage = place.imagePage;
  }
  return stop;
}

/**
 * Hydrates an AI response containing ONLY place IDs into a validated itinerary.
 * Drops unknown IDs and prevents repeating any place across the entire trip.
 * Never invents coordinates or stops; if places run out, days keep free time.
 */
export function buildItineraryFromAiPlaceIds(
  raw: {
    subtitle?: unknown;
    personalizationNote?: unknown;
    days?: Array<{
      dayNumber?: unknown;
      title?: unknown;
      stops?: Array<{ time?: unknown; placeId?: unknown }>;
    }>;
  },
  params: {
    destinationId: string;
    destinationName: string;
    daysCount: number;
    budgetTier: BudgetTier;
    dailyBudgetCap: number;
    shortlist: ShortlistPlace[];
    checklist: ChecklistItem[];
    idTimestamp?: number;
  }
): SavedItinerary & { personalizationNote?: string; aiGenerated: boolean } {
  const ts = params.idTimestamp ?? Date.now();
  const byId = new Map(params.shortlist.map((p) => [p.id, p]));
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();
  const rawDays = Array.isArray(raw.days) ? raw.days : [];

  const days: ItineraryDay[] = Array.from(
    { length: params.daysCount },
    (_, idx) => {
      const dayNumber = idx + 1;
      const aiDay =
        rawDays.find((d) => Number(d?.dayNumber) === dayNumber) || rawDays[idx];
      const title =
        typeof aiDay?.title === 'string' && aiDay.title.trim().length >= 3
          ? aiDay.title.trim().slice(0, 80)
          : `Day ${dayNumber} in ${params.destinationName}`;

      const rawStops = Array.isArray(aiDay?.stops) ? aiDay!.stops : [];
      const stops: ItineraryStop[] = [];
      for (const st of rawStops) {
        if (stops.length >= 4) break;
        const pid = typeof st?.placeId === 'string' ? st.placeId.trim() : '';
        const place = byId.get(pid);
        if (!place) continue;
        const normName = normalizePlaceName(place.name);
        if (usedIds.has(place.id) || (normName && usedNames.has(normName))) {
          continue;
        }
        usedIds.add(place.id);
        if (normName) usedNames.add(normName);

        const time =
          typeof st?.time === 'string' && st.time.trim()
            ? st.time.trim().slice(0, 14)
            : DAY_SLOTS[stops.length] || '05:30 PM';
        stops.push(
          placeToItineraryStop(
            place,
            `${params.destinationId}-${place.id}-${ts}`,
            time
          )
        );
      }

      return {
        dayNumber,
        title: stops.length === 0 ? `Day ${dayNumber} · Free Time` : title,
        stops,
      };
    }
  );

  const subtitle =
    typeof raw.subtitle === 'string' && raw.subtitle.trim().length >= 4
      ? raw.subtitle.trim().slice(0, 90)
      : `Tailored ${params.destinationName} Route`;

  const personalizationNote =
    typeof raw.personalizationNote === 'string' &&
    raw.personalizationNote.trim().length >= 8
      ? raw.personalizationNote.trim().slice(0, 220)
      : undefined;

  return {
    id: `itin-${params.destinationId}-${ts}`,
    destinationId: params.destinationId,
    destinationName: params.destinationName,
    title: `${params.destinationName} · ${params.daysCount} Days`,
    daysCount: params.daysCount,
    budgetTier: params.budgetTier,
    budgetCap: params.dailyBudgetCap * params.daysCount,
    subtitle,
    days,
    preTripChecklist: params.checklist,
    isOfflineSaved: false,
    lastSyncedAt: 'Just now',
    syncError: false,
    personalizationNote,
    aiGenerated: true,
  };
}

/**
 * Deterministic no-repeat itinerary built strictly from the destination's real
 * shortlist (used when AI is unavailable, 401, or 429). Leaves free time once
 * unique places run out.
 */
export function buildShortlistFallbackItinerary(params: {
  destinationId: string;
  destinationName: string;
  daysCount: number;
  budgetTier: BudgetTier;
  dailyBudgetCap: number;
  shortlist: ShortlistPlace[];
  checklist: ChecklistItem[];
  subtitle?: string;
  idTimestamp?: number;
}): SavedItinerary {
  const ts = params.idTimestamp ?? Date.now();
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();

  const uniquePlaces = params.shortlist.filter((p) => {
    const norm = normalizePlaceName(p.name);
    if (usedIds.has(p.id) || (norm && usedNames.has(norm))) return false;
    usedIds.add(p.id);
    if (norm) usedNames.add(norm);
    return true;
  });

  // Order sights/nature cleanly with food interspersed
  const sights = uniquePlaces.filter((p) => p.category !== 'Food');
  const food = uniquePlaces.filter((p) => p.category === 'Food');
  const interleaved: ShortlistPlace[] = [];
  let si = 0;
  let fi = 0;
  while (si < sights.length || fi < food.length) {
    if (si < sights.length) interleaved.push(sights[si++]);
    if (si < sights.length) interleaved.push(sights[si++]);
    if (fi < food.length) interleaved.push(food[fi++]);
    if (si < sights.length) interleaved.push(sights[si++]);
  }

  const maxPerDay = interleaved.length >= params.daysCount * 4 ? 4 : 3;
  let cursor = 0;
  const days: ItineraryDay[] = Array.from(
    { length: params.daysCount },
    (_, idx) => {
      const dayNumber = idx + 1;
      const count = Math.min(maxPerDay, interleaved.length - cursor);
      const dayPlaces = count > 0 ? interleaved.slice(cursor, cursor + count) : [];
      cursor += dayPlaces.length;

      const stops = dayPlaces.map((place, sIdx) =>
        placeToItineraryStop(
          place,
          `${params.destinationId}-${place.id}-${ts}`,
          DAY_SLOTS[sIdx] || '05:30 PM'
        )
      );

      const primaryLabel = dayPlaces[0]?.category || 'Free Time';
      return {
        dayNumber,
        title:
          stops.length > 0
            ? `Day ${dayNumber} · ${primaryLabel} & Local Picks`
            : `Day ${dayNumber} · Free Time`,
        stops,
      };
    }
  );

  return {
    id: `itin-${params.destinationId}-${ts}`,
    destinationId: params.destinationId,
    destinationName: params.destinationName,
    title: `${params.destinationName} · ${params.daysCount} Days`,
    daysCount: params.daysCount,
    budgetTier: params.budgetTier,
    budgetCap: params.dailyBudgetCap * params.daysCount,
    subtitle: params.subtitle || `${params.destinationName} Local Places Trail`,
    days,
    preTripChecklist: params.checklist,
    isOfflineSaved: false,
    lastSyncedAt: 'Just now',
    syncError: false,
  };
}

/**
 * Selects unused shortlist places within `radiusKm` (default 10 km) of the
 * target stop. When `disruption === 'Rain'`, only returns `indoor === true`
 * places. Never invents places or coordinates.
 */
export function filterRescueCandidates(params: {
  shortlist: ShortlistPlace[];
  targetCoord: { lat: number; lng: number };
  disruption: DisruptionType;
  usedPlaceIds?: string[];
  usedTitles?: string[];
  radiusKm?: number;
}): Array<ShortlistPlace & { distanceKm: number }> {
  const radiusKm = params.radiusKm ?? RESCUE_RADIUS_KM;
  const usedIds = new Set(params.usedPlaceIds || []);
  const usedNames = new Set(
    (params.usedTitles || []).map((t) => normalizePlaceName(t)).filter(Boolean)
  );

  const candidates: Array<ShortlistPlace & { distanceKm: number }> = [];
  for (const place of params.shortlist) {
    if (usedIds.has(place.id)) continue;
    const norm = normalizePlaceName(place.name);
    if (norm && usedNames.has(norm)) continue;
    if (params.disruption === 'Rain' && place.indoor !== true) continue;

    const dist = distanceKm(params.targetCoord, { lat: place.lat, lng: place.lng });
    if (dist > radiusKm) continue;
    candidates.push({ ...place, distanceKm: Number(dist.toFixed(2)) });
  }

  candidates.sort((a, b) => a.distanceKm - b.distanceKm || a.id.localeCompare(b.id));
  return candidates;
}

export function shortlistCandidateToRescueAlternative(
  candidate: ShortlistPlace & { distanceKm: number },
  params: {
    disruption: DisruptionType;
    targetStopCost: number;
    reason?: string;
    matchPercent?: number;
  }
): RescueAlternative {
  const costDelta = candidate.cost - params.targetStopCost;
  const defaultMatch = Math.max(
    70,
    Math.min(98, Math.round(98 - candidate.distanceKm * 2.2))
  );
  const alt: RescueAlternative = {
    id: candidate.id,
    placeId: candidate.id,
    title: candidate.name,
    category: candidate.category,
    matchPercent:
      typeof params.matchPercent === 'number' &&
      Number.isFinite(params.matchPercent)
        ? Math.max(65, Math.min(99, Math.round(params.matchPercent)))
        : defaultMatch,
    indoor: candidate.indoor === true,
    costDelta,
    newCost: candidate.cost,
    costEstimated: candidate.costEstimated,
    duration: candidate.duration,
    durationEstimated: candidate.durationEstimated,
    reason:
      params.reason?.trim() ||
      (params.disruption === 'Rain'
        ? `Indoor ${candidate.category.toLowerCase()} option ${candidate.distanceKm.toFixed(1)} km away.`
        : `Nearby ${candidate.category.toLowerCase()} spot ${candidate.distanceKm.toFixed(1)} km away.`),
    disruptions: [params.disruption],
    lat: candidate.lat,
    lng: candidate.lng,
    source: 'osm',
    photoAttribution: buildPlaceAttribution(candidate),
  };
  if (candidate.image && candidate.imageCredit && candidate.imageLicense) {
    alt.image = candidate.image;
    alt.imageCredit = candidate.imageCredit;
    alt.imageLicense = candidate.imageLicense;
    alt.imagePage = candidate.imagePage;
  }
  return alt;
}
