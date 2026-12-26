import type {
  BudgetTier,
  ChecklistItem,
  ItineraryDay,
  ItineraryStop,
  SavedItinerary,
  StampCategory,
  StopStatus,
} from '../types/karvaan';
import {
  normalizePlaceName,
  placeToItineraryStop,
  type ShortlistPlace,
} from './placesShortlist';

export const MIN_ITINERARY_DAYS = 1;
export const MAX_ITINERARY_DAYS = 14;
export const MAX_STOPS_PER_DAY = 12;

export type ItineraryCrudErrorCode =
  | 'DUPLICATE_STOP'
  | 'INVALID_DAY'
  | 'STOP_NOT_FOUND'
  | 'MIN_DAYS'
  | 'MAX_DAYS'
  | 'MAX_STOPS'
  | 'VALIDATION_ERROR';

export type ItineraryCrudResult<T = SavedItinerary> =
  | { ok: true; itinerary: T; warning?: string }
  | { ok: false; code: ItineraryCrudErrorCode; error: string };

const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_BUDGET_TIERS = new Set<BudgetTier>(['Save', 'Balanced', 'Splurge']);
const VALID_STOP_STATUSES = new Set<StopStatus>(['upcoming', 'visited', 'skipped']);

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeStopStatus(raw: unknown, completed?: unknown): StopStatus {
  if (typeof raw === 'string' && VALID_STOP_STATUSES.has(raw as StopStatus)) {
    return raw as StopStatus;
  }
  return completed ? 'visited' : 'upcoming';
}

export function normalizeItineraryStop(
  raw: Partial<ItineraryStop>,
  fallbackId: string
): ItineraryStop {
  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, 120)
      : 'Untitled Stop';
  const time =
    typeof raw.time === 'string' && raw.time.trim()
      ? raw.time.trim().slice(0, 24)
      : '10:00 AM';
  const duration =
    typeof raw.duration === 'string' && raw.duration.trim()
      ? raw.duration.trim().slice(0, 24)
      : '1.5h';
  const costNum = Number(raw.cost);
  const cost = Number.isFinite(costNum) && costNum >= 0 ? Math.round(costNum) : 0;
  const tags = Array.isArray(raw.tags)
    ? raw.tags
        .map((t) => String(t ?? '').trim().slice(0, 32))
        .filter(Boolean)
        .slice(0, 4)
    : [];
  const status = sanitizeStopStatus(raw.status, raw.completed);
  const completed = status === 'visited' ? true : status === 'skipped' ? false : Boolean(raw.completed);

  const stop: ItineraryStop = {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim().slice(0, 128)
        : fallbackId,
    time,
    title,
    duration,
    cost,
    tags: tags.length > 0 ? tags : ['Culture'],
    completed,
    status,
  };

  if (typeof raw.durationEstimated === 'boolean') {
    stop.durationEstimated = raw.durationEstimated;
  }
  if (typeof raw.costEstimated === 'boolean') {
    stop.costEstimated = raw.costEstimated;
  }
  if (typeof raw.indoor === 'boolean') {
    stop.indoor = raw.indoor;
  }
  if (typeof raw.lat === 'number' && Number.isFinite(raw.lat) && typeof raw.lng === 'number' && Number.isFinite(raw.lng)) {
    stop.lat = Number(raw.lat.toFixed(6));
    stop.lng = Number(raw.lng.toFixed(6));
  }
  if (typeof raw.placeId === 'string' && raw.placeId.trim()) {
    stop.placeId = raw.placeId.trim().slice(0, 128);
  }
  if (raw.source === 'osm') {
    stop.source = 'osm';
  }
  if (typeof raw.image === 'string' && raw.image.trim()) {
    stop.image = raw.image.trim().slice(0, 600);
  }
  if (typeof raw.imageCredit === 'string' && raw.imageCredit.trim()) {
    stop.imageCredit = raw.imageCredit.trim().slice(0, 200);
  }
  if (typeof raw.imageLicense === 'string' && raw.imageLicense.trim()) {
    stop.imageLicense = raw.imageLicense.trim().slice(0, 80);
  }
  if (typeof raw.imagePage === 'string' && raw.imagePage.trim()) {
    stop.imagePage = raw.imagePage.trim().slice(0, 600);
  }
  if (
    raw.photoAttribution &&
    typeof raw.photoAttribution === 'object' &&
    typeof raw.photoAttribution.displayName === 'string' &&
    raw.photoAttribution.displayName.trim()
  ) {
    stop.photoAttribution = {
      displayName: raw.photoAttribution.displayName.trim().slice(0, 240),
      ...(typeof raw.photoAttribution.uri === 'string' && raw.photoAttribution.uri.trim()
        ? { uri: raw.photoAttribution.uri.trim().slice(0, 600) }
        : {}),
    };
  }
  if (typeof raw.rescuedFrom === 'string' && raw.rescuedFrom.trim()) {
    stop.rescuedFrom = raw.rescuedFrom.trim().slice(0, 120);
  }
  if (typeof raw.checkedInAt === 'string' && raw.checkedInAt.trim()) {
    stop.checkedInAt = raw.checkedInAt.trim().slice(0, 64);
  }
  if (typeof raw.verifiedCheckIn === 'boolean') {
    stop.verifiedCheckIn = raw.verifiedCheckIn;
  }
  if (raw.checkInMethod === 'gps' || raw.checkInMethod === 'manual') {
    stop.checkInMethod = raw.checkInMethod;
  }
  if (typeof raw.checkInDistanceMeters === 'number' && Number.isFinite(raw.checkInDistanceMeters) && raw.checkInDistanceMeters >= 0) {
    stop.checkInDistanceMeters = Math.round(raw.checkInDistanceMeters);
  }
  if (typeof raw.checkInAccuracyMeters === 'number' && Number.isFinite(raw.checkInAccuracyMeters) && raw.checkInAccuracyMeters >= 0) {
    stop.checkInAccuracyMeters = Math.round(raw.checkInAccuracyMeters);
  }
  if (raw.skippedReason === 'skipped' || raw.skippedReason === 'closed') {
    stop.skippedReason = raw.skippedReason;
  }

  return stop;
}

export function normalizeItineraryDays(days: ItineraryDay[]): ItineraryDay[] {
  const sliced = days.slice(0, MAX_ITINERARY_DAYS);
  return sliced.map((day, idx) => {
    const dayNumber = idx + 1;
    const rawStops = Array.isArray(day?.stops) ? day.stops : [];
    const seenStopIds = new Set<string>();
    const stops: ItineraryStop[] = [];
    rawStops.forEach((st, sIdx) => {
      if (!st || typeof st !== 'object') return;
      const normalized = normalizeItineraryStop(
        st,
        `stop-d${dayNumber}-${sIdx + 1}`
      );
      if (seenStopIds.has(normalized.id)) {
        normalized.id = `${normalized.id}-${sIdx + 1}`;
      }
      seenStopIds.add(normalized.id);
      stops.push(normalized);
    });
    const title =
      typeof day?.title === 'string' && day.title.trim()
        ? day.title.trim().slice(0, 100)
        : `Day ${dayNumber}`;
    return {
      dayNumber,
      title,
      stops,
    };
  });
}

export function normalizeAndValidateItinerary(
  raw: Partial<SavedItinerary>
): ItineraryCrudResult<SavedItinerary> {
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 128)
      : `itin-${Date.now()}`;
  const destinationId =
    typeof raw.destinationId === 'string' && raw.destinationId.trim()
      ? raw.destinationId.trim().slice(0, 64)
      : '';
  const destinationName =
    typeof raw.destinationName === 'string' && raw.destinationName.trim()
      ? raw.destinationName.trim().slice(0, 100)
      : '';

  if (!destinationId || !destinationName) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Destination ID and destination name are required.',
    };
  }

  const rawDays = Array.isArray(raw.days) ? raw.days : [];
  if (rawDays.length === 0) {
    return {
      ok: false,
      code: 'MIN_DAYS',
      error: 'Itinerary must contain at least 1 day.',
    };
  }

  const days = normalizeItineraryDays(rawDays);
  const daysCount = days.length;
  const budgetTier: BudgetTier = VALID_BUDGET_TIERS.has(raw.budgetTier as BudgetTier)
    ? (raw.budgetTier as BudgetTier)
    : 'Balanced';
  const budgetCapNum = Number(raw.budgetCap);
  const budgetCap =
    Number.isFinite(budgetCapNum) && budgetCapNum >= 0
      ? Math.min(10_000_000, Math.round(budgetCapNum))
      : 15000;

  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, 120)
      : `${destinationName} · ${daysCount} ${daysCount === 1 ? 'Day' : 'Days'}`;
  const subtitle =
    typeof raw.subtitle === 'string' && raw.subtitle.trim()
      ? raw.subtitle.trim().slice(0, 140)
      : `Custom ${destinationName} Trail`;

  const preTripChecklist: ChecklistItem[] = Array.isArray(raw.preTripChecklist)
    ? raw.preTripChecklist
        .filter((item) => item && typeof item.label === 'string' && item.label.trim())
        .slice(0, 60)
        .map((item, idx) => ({
          id:
            typeof item.id === 'string' && item.id.trim()
              ? item.id.trim().slice(0, 64)
              : `chk-${idx + 1}`,
          label: item.label.trim().slice(0, 120),
          category:
            item.category === 'Essential' ||
            item.category === 'Destination' ||
            item.category === 'Custom'
              ? item.category
              : 'Custom',
          checked: Boolean(item.checked),
        }))
    : [];

  const startDate =
    typeof raw.startDate === 'string' && VALID_DATE_RE.test(raw.startDate.trim())
      ? raw.startDate.trim()
      : undefined;
  const endDate =
    typeof raw.endDate === 'string' && VALID_DATE_RE.test(raw.endDate.trim())
      ? raw.endDate.trim()
      : undefined;
  if (startDate && endDate && endDate < startDate) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'End date cannot be earlier than start date.',
    };
  }

  const normalized: SavedItinerary = {
    id,
    ...(typeof raw.ownerId === 'string' && raw.ownerId.trim()
      ? { ownerId: raw.ownerId.trim().slice(0, 128) }
      : {}),
    destinationId,
    destinationName,
    title,
    daysCount,
    budgetTier,
    budgetCap,
    subtitle,
    days,
    preTripChecklist,
    isOfflineSaved: Boolean(raw.isOfflineSaved),
    isPublic: Boolean(raw.isPublic),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...(typeof raw.timezone === 'string' && raw.timezone.trim()
      ? { timezone: raw.timezone.trim().slice(0, 64) }
      : {}),
    ...(typeof raw.personalizationNote === 'string' && raw.personalizationNote.trim()
      ? { personalizationNote: raw.personalizationNote.trim().slice(0, 220) }
      : {}),
    ...(typeof raw.aiGenerated === 'boolean' ? { aiGenerated: raw.aiGenerated } : {}),
    ...(typeof raw.updatedAtMillis === 'number' && Number.isFinite(raw.updatedAtMillis)
      ? { updatedAtMillis: raw.updatedAtMillis }
      : {}),
    lastSyncedAt:
      typeof raw.lastSyncedAt === 'string' && raw.lastSyncedAt
        ? raw.lastSyncedAt
        : 'Just now',
    syncError: Boolean(raw.syncError),
  };

  return { ok: true, itinerary: normalized };
}

export function createCustomItinerary(params: {
  id?: string;
  ownerId?: string;
  destinationId: string;
  destinationName: string;
  title?: string;
  subtitle?: string;
  daysCount?: number;
  budgetTier?: BudgetTier;
  budgetCap?: number;
  startDate?: string;
  endDate?: string;
  timezone?: string;
  checklist?: ChecklistItem[];
}): ItineraryCrudResult<SavedItinerary> {
  const daysCount = clampInt(params.daysCount, MIN_ITINERARY_DAYS, MAX_ITINERARY_DAYS, 3);
  const destName = params.destinationName.trim();
  if (!params.destinationId.trim() || !destName) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Please select a destination.',
    };
  }

  const days: ItineraryDay[] = Array.from({ length: daysCount }, (_, idx) => ({
    dayNumber: idx + 1,
    title: idx === 0 ? `Day 1 · Arrival in ${destName}` : `Day ${idx + 1} · Explore ${destName}`,
    stops: [],
  }));

  return normalizeAndValidateItinerary({
    id: params.id || `itin-${params.destinationId}-${Date.now()}`,
    ownerId: params.ownerId,
    destinationId: params.destinationId,
    destinationName: destName,
    title:
      params.title?.trim() ||
      `${destName} · ${daysCount} ${daysCount === 1 ? 'Day' : 'Days'}`,
    subtitle: params.subtitle?.trim() || `Custom ${destName} Route`,
    daysCount,
    budgetTier: params.budgetTier || 'Balanced',
    budgetCap: params.budgetCap ?? 3500 * daysCount,
    days,
    preTripChecklist: params.checklist || [],
    isOfflineSaved: false,
    isPublic: false,
    startDate: params.startDate,
    endDate: params.endDate,
    timezone: params.timezone || 'Asia/Kolkata',
    lastSyncedAt: params.ownerId === 'guest' || !params.ownerId
      ? 'Saved locally on this device'
      : 'Just now',
    syncError: false,
  });
}

export function updateTripDetails(
  itinerary: SavedItinerary,
  patch: {
    title?: string;
    subtitle?: string;
    budgetTier?: BudgetTier;
    budgetCap?: number;
    startDate?: string;
    endDate?: string;
    timezone?: string;
    isPublic?: boolean;
    isOfflineSaved?: boolean;
    preTripChecklist?: ChecklistItem[];
  }
): ItineraryCrudResult<SavedItinerary> {
  if (patch.title !== undefined && patch.title.trim().length === 0) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Trip title cannot be empty.',
    };
  }
  if (patch.budgetCap !== undefined) {
    const cap = Number(patch.budgetCap);
    if (!Number.isFinite(cap) || cap < 0 || cap > 10_000_000) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: 'Budget cap must be between ₹0 and ₹1,00,00,000.',
      };
    }
  }
  if (patch.budgetTier !== undefined && !VALID_BUDGET_TIERS.has(patch.budgetTier)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Invalid budget tier.',
    };
  }

  const nextStart =
    patch.startDate === ''
      ? undefined
      : patch.startDate !== undefined
        ? patch.startDate.trim()
        : itinerary.startDate;
  const nextEnd =
    patch.endDate === ''
      ? undefined
      : patch.endDate !== undefined
        ? patch.endDate.trim()
        : itinerary.endDate;

  if (nextStart && !VALID_DATE_RE.test(nextStart)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Start date must use YYYY-MM-DD format.',
    };
  }
  if (nextEnd && !VALID_DATE_RE.test(nextEnd)) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'End date must use YYYY-MM-DD format.',
    };
  }
  if (nextStart && nextEnd && nextEnd < nextStart) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'End date cannot be earlier than start date.',
    };
  }

  return normalizeAndValidateItinerary({
    ...itinerary,
    title: patch.title !== undefined ? patch.title.trim().slice(0, 120) : itinerary.title,
    subtitle:
      patch.subtitle !== undefined
        ? patch.subtitle.trim().slice(0, 140)
        : itinerary.subtitle,
    budgetTier: patch.budgetTier ?? itinerary.budgetTier,
    budgetCap:
      patch.budgetCap !== undefined ? Math.round(patch.budgetCap) : itinerary.budgetCap,
    startDate: nextStart,
    endDate: nextEnd,
    timezone:
      patch.timezone !== undefined
        ? patch.timezone.trim().slice(0, 64) || undefined
        : itinerary.timezone,
    isPublic: patch.isPublic !== undefined ? patch.isPublic : itinerary.isPublic,
    isOfflineSaved:
      patch.isOfflineSaved !== undefined
        ? patch.isOfflineSaved
        : itinerary.isOfflineSaved,
    preTripChecklist: patch.preTripChecklist ?? itinerary.preTripChecklist,
  });
}

export function buildUsedPlaceSets(
  itinerary: SavedItinerary,
  exclude?: { dayNumber: number; stopId: string }
): { placeIds: Set<string>; normalizedTitles: Set<string> } {
  const placeIds = new Set<string>();
  const normalizedTitles = new Set<string>();
  for (const day of itinerary.days) {
    for (const stop of day.stops) {
      if (
        exclude &&
        day.dayNumber === exclude.dayNumber &&
        stop.id === exclude.stopId
      ) {
        continue;
      }
      if (stop.placeId) {
        placeIds.add(stop.placeId);
      }
      const norm = normalizePlaceName(stop.title);
      if (norm) {
        normalizedTitles.add(norm);
      }
    }
  }
  return { placeIds, normalizedTitles };
}

export function isDuplicateStopInTrip(
  itinerary: SavedItinerary,
  candidate: { placeId?: string; title: string },
  exclude?: { dayNumber: number; stopId: string }
): boolean {
  const { placeIds, normalizedTitles } = buildUsedPlaceSets(itinerary, exclude);
  if (candidate.placeId && placeIds.has(candidate.placeId)) {
    return true;
  }
  const norm = normalizePlaceName(candidate.title);
  if (norm && normalizedTitles.has(norm)) {
    return true;
  }
  return false;
}

/**
 * Returns stop IDs referencing a curated OSM placeId that no longer appears in
 * the active destination's shortlist (only checked when shortlist is loaded).
 */
export function findMissingPlaceRefs(
  itinerary: SavedItinerary,
  shortlist: ShortlistPlace[]
): Set<string> {
  const missing = new Set<string>();
  if (shortlist.length === 0) return missing;
  const knownIds = new Set(shortlist.map((p) => p.id));
  for (const day of itinerary.days) {
    for (const stop of day.stops) {
      if (stop.source === 'osm' && stop.placeId && !knownIds.has(stop.placeId)) {
        missing.add(stop.id);
      }
    }
  }
  return missing;
}

export function addStopToItineraryDay(
  itinerary: SavedItinerary,
  dayNumber: number,
  input: {
    stop?: ItineraryStop;
    shortlistPlace?: ShortlistPlace;
    time?: string;
    costOverride?: number;
    durationOverride?: string;
  },
  shortlist?: ShortlistPlace[]
): ItineraryCrudResult<SavedItinerary> {
  const day = itinerary.days.find((d) => d.dayNumber === dayNumber);
  if (!day) {
    return {
      ok: false,
      code: 'INVALID_DAY',
      error: `Day ${dayNumber} does not exist in this itinerary.`,
    };
  }
  if (day.stops.length >= MAX_STOPS_PER_DAY) {
    return {
      ok: false,
      code: 'MAX_STOPS',
      error: `Day ${dayNumber} already has ${MAX_STOPS_PER_DAY} stops.`,
    };
  }

  let candidate: ItineraryStop;
  const time = input.time?.trim() || input.stop?.time?.trim() || '06:00 PM';

  if (input.shortlistPlace) {
    const base = placeToItineraryStop(
      input.shortlistPlace,
      `${itinerary.destinationId}-${input.shortlistPlace.id}-${Date.now()}`,
      time
    );
    const hasManualCost =
      typeof input.costOverride === 'number' &&
      Number.isFinite(input.costOverride) &&
      input.costOverride >= 0 &&
      Math.round(input.costOverride) !== input.shortlistPlace.cost;
    const hasManualDuration =
      typeof input.durationOverride === 'string' &&
      input.durationOverride.trim().length > 0 &&
      input.durationOverride.trim() !== input.shortlistPlace.duration;
    candidate = {
      ...base,
      ...(hasManualCost
        ? { cost: Math.round(input.costOverride!), costEstimated: false }
        : {}),
      ...(hasManualDuration
        ? {
            duration: input.durationOverride!.trim().slice(0, 24),
            durationEstimated: false,
          }
        : {}),
    };
  } else if (input.stop) {
    const matchedShortlist =
      input.stop.placeId && shortlist
        ? shortlist.find((p) => p.id === input.stop!.placeId)
        : undefined;
    if (matchedShortlist) {
      const hydrated = placeToItineraryStop(
        matchedShortlist,
        input.stop.id || `${itinerary.destinationId}-${matchedShortlist.id}-${Date.now()}`,
        time
      );
      candidate = {
        ...hydrated,
        cost:
          typeof input.costOverride === 'number' && input.costOverride >= 0
            ? Math.round(input.costOverride)
            : typeof input.stop.cost === 'number' &&
                input.stop.cost !== matchedShortlist.cost
              ? Math.round(input.stop.cost)
              : hydrated.cost,
        costEstimated:
          typeof input.costOverride === 'number'
            ? input.costOverride === matchedShortlist.cost && hydrated.costEstimated
            : input.stop.costEstimated ?? hydrated.costEstimated,
      };
    } else {
      candidate = normalizeItineraryStop(
        {
          ...input.stop,
          time,
        },
        `custom-${Date.now()}`
      );
    }
  } else {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Stop details are required.',
    };
  }

  if (!candidate.title.trim()) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Stop title cannot be empty.',
    };
  }

  if (
    isDuplicateStopInTrip(itinerary, {
      placeId: candidate.placeId,
      title: candidate.title,
    })
  ) {
    return {
      ok: false,
      code: 'DUPLICATE_STOP',
      error: `"${candidate.title}" is already in this itinerary.`,
    };
  }

  const nextDays = itinerary.days.map((d) =>
    d.dayNumber === dayNumber ? { ...d, stops: [...d.stops, candidate] } : d
  );

  return {
    ok: true,
    itinerary: { ...itinerary, days: normalizeItineraryDays(nextDays) },
  };
}

export function editStopInItinerary(
  itinerary: SavedItinerary,
  dayNumber: number,
  stopId: string,
  patch: {
    time?: string;
    title?: string;
    duration?: string;
    cost?: number;
    category?: StampCategory;
    indoor?: boolean;
    shortlistSwap?: ShortlistPlace;
  }
): ItineraryCrudResult<SavedItinerary> {
  const day = itinerary.days.find((d) => d.dayNumber === dayNumber);
  if (!day) {
    return {
      ok: false,
      code: 'INVALID_DAY',
      error: `Day ${dayNumber} does not exist.`,
    };
  }
  const target = day.stops.find((s) => s.id === stopId);
  if (!target) {
    return {
      ok: false,
      code: 'STOP_NOT_FOUND',
      error: 'Stop not found.',
    };
  }

  const nextTime = patch.time !== undefined ? patch.time.trim() : target.time;
  if (!nextTime) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Stop time is required.',
    };
  }

  const nextDuration =
    patch.duration !== undefined ? patch.duration.trim() : target.duration;
  if (!nextDuration) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Stop duration is required.',
    };
  }

  const nextCost =
    patch.cost !== undefined ? Number(patch.cost) : target.cost;
  if (!Number.isFinite(nextCost) || nextCost < 0) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Stop cost must be ₹0 or greater.',
    };
  }

  let updatedStop: ItineraryStop;

  if (patch.shortlistSwap) {
    const swap = patch.shortlistSwap;
    if (
      isDuplicateStopInTrip(
        itinerary,
        { placeId: swap.id, title: swap.name },
        { dayNumber, stopId }
      )
    ) {
      return {
        ok: false,
        code: 'DUPLICATE_STOP',
        error: `"${swap.name}" is already in another slot of this trip.`,
      };
    }

    const base = placeToItineraryStop(swap, target.id, nextTime.slice(0, 24));
    const costChanged = patch.cost !== undefined && Math.round(nextCost) !== swap.cost;
    const durationChanged =
      patch.duration !== undefined && nextDuration !== swap.duration;
    updatedStop = {
      ...base,
      status: target.status,
      completed: target.completed,
      checkedInAt: target.checkedInAt,
      verifiedCheckIn: target.verifiedCheckIn,
      checkInMethod: target.checkInMethod,
      checkInDistanceMeters: target.checkInDistanceMeters,
      checkInAccuracyMeters: target.checkInAccuracyMeters,
      skippedReason: target.skippedReason,
      cost: costChanged ? Math.round(nextCost) : base.cost,
      costEstimated: costChanged ? false : base.costEstimated,
      duration: durationChanged ? nextDuration.slice(0, 24) : base.duration,
      durationEstimated: durationChanged ? false : base.durationEstimated,
    };
  } else {
    // Preserve curated OSM place identity & coordinates; only allow custom title edits on non-OSM stops.
    const isOsmPlace = target.source === 'osm';
    const nextTitle =
      !isOsmPlace && patch.title !== undefined
        ? patch.title.trim().slice(0, 120)
        : target.title;

    if (!nextTitle) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: 'Stop title cannot be empty.',
      };
    }

    if (
      !isOsmPlace &&
      patch.title !== undefined &&
      isDuplicateStopInTrip(
        itinerary,
        { placeId: target.placeId, title: nextTitle },
        { dayNumber, stopId }
      )
    ) {
      return {
        ok: false,
        code: 'DUPLICATE_STOP',
        error: `"${nextTitle}" is already scheduled in this itinerary.`,
      };
    }

    const roundedCost = Math.round(nextCost);
    const costChanged = patch.cost !== undefined && roundedCost !== target.cost;
    const durationChanged =
      patch.duration !== undefined && nextDuration !== target.duration;

    const nextTags = patch.category
      ? [patch.category, ...target.tags.slice(1).filter((t) => t !== patch.category)]
      : target.tags;

    updatedStop = {
      ...target,
      time: nextTime.slice(0, 24),
      title: nextTitle,
      duration: nextDuration.slice(0, 24),
      durationEstimated: durationChanged ? false : target.durationEstimated,
      cost: roundedCost,
      costEstimated: costChanged ? false : target.costEstimated,
      tags: nextTags.length > 0 ? nextTags : ['Culture'],
      indoor:
        !isOsmPlace && patch.indoor !== undefined ? patch.indoor : target.indoor,
    };
  }

  const nextDays = itinerary.days.map((d) =>
    d.dayNumber === dayNumber
      ? {
          ...d,
          stops: d.stops.map((st) => (st.id === stopId ? updatedStop : st)),
        }
      : d
  );

  return {
    ok: true,
    itinerary: { ...itinerary, days: normalizeItineraryDays(nextDays) },
  };
}

export function deleteStopFromItinerary(
  itinerary: SavedItinerary,
  dayNumber: number,
  stopId: string
): ItineraryCrudResult<SavedItinerary> {
  const day = itinerary.days.find((d) => d.dayNumber === dayNumber);
  if (!day) {
    return {
      ok: false,
      code: 'INVALID_DAY',
      error: `Day ${dayNumber} does not exist.`,
    };
  }
  const exists = day.stops.some((s) => s.id === stopId);
  if (!exists) {
    return {
      ok: false,
      code: 'STOP_NOT_FOUND',
      error: 'Stop not found.',
    };
  }

  const nextDays = itinerary.days.map((d) =>
    d.dayNumber === dayNumber
      ? { ...d, stops: d.stops.filter((s) => s.id !== stopId) }
      : d
  );

  return {
    ok: true,
    itinerary: { ...itinerary, days: normalizeItineraryDays(nextDays) },
  };
}

export function reorderStopInDay(
  itinerary: SavedItinerary,
  dayNumber: number,
  stopId: string,
  directionOrIndex: 'up' | 'down' | number
): ItineraryCrudResult<SavedItinerary> {
  const day = itinerary.days.find((d) => d.dayNumber === dayNumber);
  if (!day) {
    return {
      ok: false,
      code: 'INVALID_DAY',
      error: `Day ${dayNumber} does not exist.`,
    };
  }
  const currentIdx = day.stops.findIndex((s) => s.id === stopId);
  if (currentIdx < 0) {
    return {
      ok: false,
      code: 'STOP_NOT_FOUND',
      error: 'Stop not found.',
    };
  }

  const targetIdx =
    directionOrIndex === 'up'
      ? Math.max(0, currentIdx - 1)
      : directionOrIndex === 'down'
        ? Math.min(day.stops.length - 1, currentIdx + 1)
        : Math.max(0, Math.min(day.stops.length - 1, Math.round(directionOrIndex)));

  if (targetIdx === currentIdx) {
    return { ok: true, itinerary };
  }

  const nextStops = [...day.stops];
  const [moved] = nextStops.splice(currentIdx, 1);
  nextStops.splice(targetIdx, 0, moved);

  const nextDays = itinerary.days.map((d) =>
    d.dayNumber === dayNumber ? { ...d, stops: nextStops } : d
  );

  return {
    ok: true,
    itinerary: { ...itinerary, days: normalizeItineraryDays(nextDays) },
  };
}

export function moveStopBetweenDays(
  itinerary: SavedItinerary,
  fromDayNumber: number,
  stopId: string,
  toDayNumber: number,
  targetIndex?: number
): ItineraryCrudResult<SavedItinerary> {
  if (fromDayNumber === toDayNumber) {
    return { ok: true, itinerary };
  }
  const sourceDay = itinerary.days.find((d) => d.dayNumber === fromDayNumber);
  const destDay = itinerary.days.find((d) => d.dayNumber === toDayNumber);
  if (!sourceDay || !destDay) {
    return {
      ok: false,
      code: 'INVALID_DAY',
      error: 'Source or target itinerary day does not exist.',
    };
  }
  if (destDay.stops.length >= MAX_STOPS_PER_DAY) {
    return {
      ok: false,
      code: 'MAX_STOPS',
      error: `Day ${toDayNumber} already has ${MAX_STOPS_PER_DAY} stops.`,
    };
  }

  const stop = sourceDay.stops.find((s) => s.id === stopId);
  if (!stop) {
    return {
      ok: false,
      code: 'STOP_NOT_FOUND',
      error: 'Stop not found in source day.',
    };
  }

  const nextDays = itinerary.days.map((d) => {
    if (d.dayNumber === fromDayNumber) {
      return { ...d, stops: d.stops.filter((s) => s.id !== stopId) };
    }
    if (d.dayNumber === toDayNumber) {
      const nextStops = [...d.stops];
      if (
        typeof targetIndex === 'number' &&
        Number.isFinite(targetIndex)
      ) {
        const clamped = Math.max(0, Math.min(nextStops.length, Math.round(targetIndex)));
        nextStops.splice(clamped, 0, stop);
      } else {
        nextStops.push(stop);
      }
      return { ...d, stops: nextStops };
    }
    return d;
  });

  return {
    ok: true,
    itinerary: { ...itinerary, days: normalizeItineraryDays(nextDays) },
  };
}

export function addDayToItinerary(
  itinerary: SavedItinerary,
  customTitle?: string
): ItineraryCrudResult<SavedItinerary> {
  if (itinerary.days.length >= MAX_ITINERARY_DAYS) {
    return {
      ok: false,
      code: 'MAX_DAYS',
      error: `Itineraries can have at most ${MAX_ITINERARY_DAYS} days.`,
    };
  }

  const nextDayNum = itinerary.days.length + 1;
  const newDay: ItineraryDay = {
    dayNumber: nextDayNum,
    title:
      customTitle?.trim().slice(0, 100) ||
      `Day ${nextDayNum} · Free Time`,
    stops: [],
  };
  const nextDays = normalizeItineraryDays([...itinerary.days, newDay]);

  return {
    ok: true,
    itinerary: {
      ...itinerary,
      days: nextDays,
      daysCount: nextDays.length,
    },
  };
}

export function removeDayFromItinerary(
  itinerary: SavedItinerary,
  dayNumber: number
): ItineraryCrudResult<SavedItinerary> {
  if (itinerary.days.length <= MIN_ITINERARY_DAYS) {
    return {
      ok: false,
      code: 'MIN_DAYS',
      error: 'An itinerary must have at least 1 day.',
    };
  }
  const exists = itinerary.days.some((d) => d.dayNumber === dayNumber);
  if (!exists) {
    return {
      ok: false,
      code: 'INVALID_DAY',
      error: `Day ${dayNumber} does not exist.`,
    };
  }

  const filtered = itinerary.days.filter((d) => d.dayNumber !== dayNumber);
  const nextDays = normalizeItineraryDays(filtered);

  return {
    ok: true,
    itinerary: {
      ...itinerary,
      days: nextDays,
      daysCount: nextDays.length,
    },
  };
}

export function validateItineraryAgainstShortlist(
  itinerary: SavedItinerary,
  shortlist: ShortlistPlace[]
): {
  valid: boolean;
  errors: string[];
  missingPlaceIds: string[];
  itinerary: SavedItinerary;
} {
  const norm = normalizeAndValidateItinerary(itinerary);
  if (!norm.ok) {
    return {
      valid: false,
      errors: [norm.error],
      missingPlaceIds: [],
      itinerary,
    };
  }

  const byId = new Map(shortlist.map((p) => [p.id, p]));
  const seenPlaceIds = new Set<string>();
  const seenNames = new Set<string>();
  const errors: string[] = [];
  const missingPlaceIds: string[] = [];

  const hydratedDays = norm.itinerary.days.map((day) => ({
    ...day,
    stops: day.stops.map((stop) => {
      if (stop.placeId && seenPlaceIds.has(stop.placeId)) {
        errors.push(`Duplicate placeId "${stop.placeId}" across itinerary.`);
      }
      const normName = normalizePlaceName(stop.title);
      if (normName && seenNames.has(normName)) {
        errors.push(`Duplicate stop "${stop.title}" across itinerary.`);
      }
      if (stop.placeId) seenPlaceIds.add(stop.placeId);
      if (normName) seenNames.add(normName);

      if (stop.placeId && shortlist.length > 0) {
        const ref = byId.get(stop.placeId);
        if (!ref) {
          if (stop.source === 'osm') {
            missingPlaceIds.push(stop.placeId);
          }
          return stop;
        }
        // Authoritatively bind OSM place fields from read-only curated place data
        const curated = placeToItineraryStop(ref, stop.id, stop.time);
        return {
          ...curated,
          cost: stop.costEstimated === false ? stop.cost : curated.cost,
          costEstimated: stop.costEstimated === false ? false : curated.costEstimated,
          duration:
            stop.durationEstimated === false ? stop.duration : curated.duration,
          durationEstimated:
            stop.durationEstimated === false ? false : curated.durationEstimated,
          tags: stop.tags.length > 0 ? stop.tags : curated.tags,
          status: stop.status,
          completed: stop.completed,
          checkedInAt: stop.checkedInAt,
          verifiedCheckIn: stop.verifiedCheckIn,
          checkInMethod: stop.checkInMethod,
          checkInDistanceMeters: stop.checkInDistanceMeters,
          checkInAccuracyMeters: stop.checkInAccuracyMeters,
          skippedReason: stop.skippedReason,
          rescuedFrom: stop.rescuedFrom,
        };
      }
      return stop;
    }),
  }));

  return {
    valid: errors.length === 0,
    errors,
    missingPlaceIds: Array.from(new Set(missingPlaceIds)),
    itinerary: {
      ...norm.itinerary,
      days: hydratedDays,
      daysCount: hydratedDays.length,
    },
  };
}
