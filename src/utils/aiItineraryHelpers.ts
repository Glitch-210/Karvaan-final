import {
  BudgetTier,
  ChecklistItem,
  DisruptionType,
  ItineraryDay,
  ItineraryStop,
  RescueAlternative,
  SavedItinerary,
} from '../types/karvaan';

export interface GeoCoord {
  lat: number;
  lng: number;
}

export interface RawAiStop {
  time?: unknown;
  title?: unknown;
  duration?: unknown;
  cost?: unknown;
  tags?: unknown;
  indoor?: unknown;
  lat?: unknown;
  lng?: unknown;
}

export interface RawAiDay {
  dayNumber?: unknown;
  title?: unknown;
  stops?: unknown;
}

export interface RawAiItineraryResponse {
  subtitle?: unknown;
  personalizationNote?: unknown;
  days?: unknown;
}

export interface RawAiRescueOption {
  id?: unknown;
  title?: unknown;
  category?: unknown;
  matchPercent?: unknown;
  indoor?: unknown;
  costDelta?: unknown;
  newCost?: unknown;
  duration?: unknown;
  reason?: unknown;
  lat?: unknown;
  lng?: unknown;
}

export interface RawAiRescueResponse {
  resequenceNote?: unknown;
  alternatives?: unknown;
}

const VALID_CATEGORIES = new Set([
  'Culture',
  'Nature',
  'Food',
  'Adventure',
  'Nightlife',
]);

export function haversineKm(a: GeoCoord, b: GeoCoord): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Ensures any AI-suggested coordinate stays within a sensible radius of the
 * destination anchor, falling back to known anchor coords or small offset.
 */
export function clampCoordNearAnchor(
  candidateLat: unknown,
  candidateLng: unknown,
  anchor: GeoCoord,
  indexOffset = 0,
  maxKm = 48
): GeoCoord {
  const lat = Number(candidateLat);
  const lng = Number(candidateLng);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 6 &&
    lat <= 37.5 &&
    lng >= 68 &&
    lng <= 97.6
  ) {
    const dist = haversineKm({ lat, lng }, anchor);
    if (dist <= maxKm) {
      return {
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
      };
    }
  }
  const angle = ((indexOffset * 73) % 360) * (Math.PI / 180);
  const radiusDeg = 0.008 + (indexOffset % 4) * 0.004;
  return {
    lat: Number((anchor.lat + Math.sin(angle) * radiusDeg).toFixed(5)),
    lng: Number((anchor.lng + Math.cos(angle) * radiusDeg).toFixed(5)),
  };
}

function normalizeCost(raw: unknown, fallback = 300): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.max(0, Math.round(num / 50) * 50);
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ['Culture'];
  const cleaned = raw
    .map((t) => String(t ?? '').trim())
    .filter((t) => t.length > 0 && t.length <= 24)
    .slice(0, 3);
  if (cleaned.length === 0) return ['Culture'];
  return cleaned;
}

export function sanitizeAiItineraryPayload(
  raw: RawAiItineraryResponse,
  params: {
    destinationId: string;
    destinationName: string;
    daysCount: number;
    budgetTier: BudgetTier;
    dailyBudgetCap: number;
    anchor: GeoCoord;
    knownSpotCoords?: Record<string, GeoCoord>;
    fallbackDays: ItineraryDay[];
    checklist: ChecklistItem[];
    idTimestamp?: number;
  }
): SavedItinerary & { personalizationNote?: string; aiGenerated: boolean } {
  const ts = params.idTimestamp ?? Date.now();
  const rawDays = Array.isArray(raw.days) ? (raw.days as RawAiDay[]) : [];

  const days: ItineraryDay[] = Array.from(
    { length: params.daysCount },
    (_, idx) => {
      const dayNumber = idx + 1;
      const aiDay =
        rawDays.find((d) => Number(d?.dayNumber) === dayNumber) || rawDays[idx];
      const fallbackDay =
        params.fallbackDays[idx % Math.max(1, params.fallbackDays.length)];

      const title =
        typeof aiDay?.title === 'string' && aiDay.title.trim().length >= 3
          ? aiDay.title.trim().slice(0, 80)
          : fallbackDay?.title || `Day ${dayNumber} Discovery`;

      const aiStops = Array.isArray(aiDay?.stops)
        ? (aiDay.stops as RawAiStop[])
        : [];
      const validAiStops = aiStops.filter(
        (s) => typeof s?.title === 'string' && s.title.trim().length >= 2
      );

      const stops: ItineraryStop[] =
        validAiStops.length >= 2
          ? validAiStops.slice(0, 5).map((st, sIdx) => {
              const stopTitle = String(st.title).trim().slice(0, 72);
              const known = params.knownSpotCoords?.[stopTitle.toLowerCase()];
              const coord = known
                ? known
                : clampCoordNearAnchor(
                    st.lat,
                    st.lng,
                    params.anchor,
                    idx * 5 + sIdx + 1
                  );

              return {
                id: `${params.destinationId}-ai-d${dayNumber}-s${sIdx}-${ts}`,
                time:
                  typeof st.time === 'string' && st.time.trim()
                    ? st.time.trim().slice(0, 14)
                    : ['08:30 AM', '11:30 AM', '03:00 PM', '06:00 PM'][sIdx] ||
                      '04:00 PM',
                title: stopTitle,
                duration:
                  typeof st.duration === 'string' && st.duration.trim()
                    ? st.duration.trim().slice(0, 16)
                    : '1.5h',
                cost: normalizeCost(st.cost, 250),
                tags: normalizeTags(st.tags),
                indoor: Boolean(st.indoor),
                lat: coord.lat,
                lng: coord.lng,
                completed: false,
                status: 'upcoming',
              };
            })
          : (fallbackDay?.stops || []).map((st, sIdx) => ({
              ...st,
              id: `${params.destinationId}-fb-d${dayNumber}-s${sIdx}-${ts}`,
              completed: false,
              status: 'upcoming',
            }));

      return {
        dayNumber,
        title,
        stops,
      };
    }
  );

  const subtitle =
    typeof raw.subtitle === 'string' && raw.subtitle.trim().length >= 4
      ? raw.subtitle.trim().slice(0, 90)
      : `AI-Tailored ${params.destinationName} Route`;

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

export function sanitizeAiRescueAlternatives(
  raw: RawAiRescueResponse,
  params: {
    disruption: DisruptionType;
    targetStopCost: number;
    anchor: GeoCoord;
    fallbackPool: RescueAlternative[];
  }
): { alternatives: RescueAlternative[]; resequenceNote?: string } {
  const rawList = Array.isArray(raw.alternatives)
    ? (raw.alternatives as RawAiRescueOption[])
    : [];

  const parsed: RescueAlternative[] = [];
  rawList.slice(0, 3).forEach((item, idx) => {
    const title = typeof item?.title === 'string' ? item.title.trim() : '';
    if (title.length < 2) return;
    const rawCat =
      typeof item.category === 'string' ? item.category.trim() : 'Culture';
    const category = VALID_CATEGORIES.has(rawCat) ? rawCat : 'Culture';
    const matchRaw = Number(item.matchPercent);
    const matchPercent = Number.isFinite(matchRaw)
      ? Math.max(65, Math.min(99, Math.round(matchRaw)))
      : 90 - idx * 4;
    const newCost = normalizeCost(item.newCost, params.targetStopCost);
    const costDelta = newCost - params.targetStopCost;
    const coord = clampCoordNearAnchor(
      item.lat,
      item.lng,
      params.anchor,
      idx + 1,
      25
    );

    parsed.push({
      id: `ai-rescue-${idx}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)}`,
      title: title.slice(0, 68),
      category,
      matchPercent,
      indoor:
        typeof item.indoor === 'boolean'
          ? item.indoor
          : params.disruption === 'Rain',
      costDelta,
      newCost,
      duration:
        typeof item.duration === 'string' && item.duration.trim()
          ? item.duration.trim().slice(0, 16)
          : '1.5h',
      reason:
        typeof item.reason === 'string' && item.reason.trim()
          ? item.reason.trim().slice(0, 180)
          : `Tailored nearby ${params.disruption.toLowerCase()} swap matching your travel vibe.`,
      disruptions: [params.disruption],
      lat: coord.lat,
      lng: coord.lng,
    });
  });

  if (parsed.length === 0) {
    return {
      alternatives: params.fallbackPool.slice(0, 3),
    };
  }

  const resequenceNote =
    typeof raw.resequenceNote === 'string' && raw.resequenceNote.trim()
      ? raw.resequenceNote.trim().slice(0, 180)
      : undefined;

  return { alternatives: parsed, resequenceNote };
}

export function parseGuestTripFromStorage(raw: string | null): SavedItinerary | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedItinerary>;
    if (
      !parsed ||
      typeof parsed.id !== 'string' ||
      typeof parsed.destinationId !== 'string' ||
      typeof parsed.destinationName !== 'string' ||
      !Array.isArray(parsed.days) ||
      parsed.days.length === 0
    ) {
      return null;
    }
    return {
      id: parsed.id,
      destinationId: parsed.destinationId,
      destinationName: parsed.destinationName,
      title:
        typeof parsed.title === 'string'
          ? parsed.title
          : `${parsed.destinationName} · ${parsed.days.length} Days`,
      daysCount:
        typeof parsed.daysCount === 'number'
          ? parsed.daysCount
          : parsed.days.length,
      budgetTier:
        parsed.budgetTier === 'Save' ||
        parsed.budgetTier === 'Balanced' ||
        parsed.budgetTier === 'Splurge'
          ? parsed.budgetTier
          : 'Balanced',
      budgetCap: typeof parsed.budgetCap === 'number' ? parsed.budgetCap : 10000,
      subtitle:
        typeof parsed.subtitle === 'string'
          ? parsed.subtitle
          : 'Guest Explorer Route',
      days: parsed.days,
      preTripChecklist: Array.isArray(parsed.preTripChecklist)
        ? parsed.preTripChecklist
        : [],
      isOfflineSaved: Boolean(parsed.isOfflineSaved),
      isPublic: false,
      startDate: parsed.startDate,
      endDate: parsed.endDate,
      timezone: parsed.timezone,
      lastSyncedAt: 'Saved locally on this device',
      syncError: false,
    };
  } catch {
    return null;
  }
}

export function computeDayCompletionStats(
  days: ItineraryDay[],
  dayNumber: number
): {
  visitedCount: number;
  totalCount: number;
  pct: number;
  isDayComplete: boolean;
  isTripComplete: boolean;
} {
  const day = days.find((d) => d.dayNumber === dayNumber);
  const stops = day?.stops || [];
  const visitedCount = stops.filter(
    (s) => s.status === 'visited' || s.completed
  ).length;
  const totalCount = stops.length;
  const pct = totalCount > 0 ? Math.round((visitedCount / totalCount) * 100) : 0;
  const isDayComplete = totalCount > 0 && visitedCount === totalCount;

  const allStops = days.flatMap((d) => d.stops);
  const isTripComplete =
    allStops.length > 0 &&
    allStops.every((s) => s.status === 'visited' || s.completed);

  return {
    visitedCount,
    totalCount,
    pct,
    isDayComplete,
    isTripComplete,
  };
}
