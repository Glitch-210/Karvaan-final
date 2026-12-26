import { createDefaultChecklist, generateItineraryForDestination } from '../data/karvaanData';
import {
  ArchetypeName,
  AxisScores,
  BudgetTier,
  Destination,
  DisruptionType,
  ItineraryDay,
  ItineraryStop,
  RescueAlternative,
  SavedItinerary,
} from '../types/karvaan';
import { auth } from '../firebase';
import { DESTINATION_COORDS } from '../utils/passportUtils';
import {
  buildShortlistFallbackItinerary,
  filterRescueCandidates,
  RESCUE_RADIUS_KM,
  shortlistCandidateToRescueAlternative,
  ShortlistPlace,
} from '../utils/placesShortlist';

export interface PersonalizedItineraryResult {
  itinerary: SavedItinerary;
  aiGenerated: boolean;
  personalizationNote?: string;
  fallbackNotice?: string;
}

export interface SmartRescueResult {
  alternatives: RescueAlternative[];
  resequenceNote?: string;
  aiGenerated: boolean;
  errorNotice?: string;
}

let cachedAiConfigured: boolean | null = null;
let aiStatusPromise: Promise<boolean> | null = null;
const shortlistCache = new Map<string, ShortlistPlace[]>();
const shortlistInflight = new Map<string, Promise<ShortlistPlace[]>>();

export async function fetchDestinationPlacesShortlist(
  destinationId: string
): Promise<ShortlistPlace[]> {
  const key = destinationId.trim().toLowerCase();
  if (!key) return [];
  const cached = shortlistCache.get(key);
  if (cached) return cached;

  const existing = shortlistInflight.get(key);
  if (existing) return existing;

  const promise = fetch(`/api/places/${encodeURIComponent(key)}`, {
    signal: AbortSignal.timeout(6000),
  })
    .then(async (res) => {
      if (!res.ok) return [];
      const data = (await res.json().catch(() => ({}))) as {
        places?: ShortlistPlace[];
      };
      const places = Array.isArray(data.places) ? data.places : [];
      if (places.length > 0) {
        shortlistCache.set(key, places);
      }
      return places;
    })
    .catch(() => [])
    .finally(() => {
      shortlistInflight.delete(key);
    });

  shortlistInflight.set(key, promise);
  return promise;
}

async function isAiServerConfigured(): Promise<boolean> {
  if (cachedAiConfigured !== null) return cachedAiConfigured;
  if (!aiStatusPromise) {
    aiStatusPromise = fetch('/api/ai/status', {
      signal: AbortSignal.timeout(4000),
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = (await res.json().catch(() => ({}))) as {
          configured?: boolean;
        };
        return Boolean(data.configured);
      })
      .catch(() => false)
      .then((val) => {
        cachedAiConfigured = val;
        return val;
      });
  }
  return aiStatusPromise;
}

async function getAiRequestHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Leave header unset if token refresh fails; fallback handles 401/guest limits
    }
  }
  return headers;
}

function formatRetryAfter(headerValue: string | null): string {
  if (!headerValue) return '';
  const seconds = Number(headerValue);
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds >= 120) {
    return ` Try again in ~${Math.ceil(seconds / 60)} min.`;
  }
  return ` Try again in ~${Math.ceil(seconds)}s.`;
}

function buildAiFallbackReason(
  response: Response,
  errData: { error?: string },
  fallbackLabel: string
): string {
  if (response.status === 401) {
    const base =
      errData.error || 'Your sign-in session could not be verified.';
    return `${base} Showing ${fallbackLabel}.`;
  }
  if (response.status === 429) {
    const base = errData.error || 'Hourly AI request limit reached.';
    const retryNote = formatRetryAfter(response.headers.get('Retry-After'));
    return `${base}${retryNote} Showing ${fallbackLabel}.`;
  }
  return (
    errData.error ||
    `AI planner unavailable right now — showing ${fallbackLabel}.`
  );
}

async function buildFallbackItinerary(params: {
  destination: Destination;
  daysCount: number;
  budgetTier: BudgetTier;
}): Promise<SavedItinerary> {
  const { destination, daysCount, budgetTier } = params;
  const shortlist = await fetchDestinationPlacesShortlist(destination.id);
  if (shortlist.length > 0) {
    return buildShortlistFallbackItinerary({
      destinationId: destination.id,
      destinationName: destination.name,
      daysCount,
      budgetTier,
      dailyBudgetCap: destination.dailyBudget[budgetTier],
      shortlist,
      checklist: createDefaultChecklist(destination.id),
    });
  }
  return generateItineraryForDestination(destination, daysCount, budgetTier);
}

function buildRescueFallbackFromShortlist(params: {
  shortlist: ShortlistPlace[];
  destination: Destination;
  disruption: DisruptionType;
  targetStop: ItineraryStop;
  usedPlaceIds?: string[];
  plannedStopTitles: string[];
}): { alternatives: RescueAlternative[]; resequenceNote?: string } {
  const destAnchor = DESTINATION_COORDS[params.destination.id];
  const anchor =
    typeof params.targetStop.lat === 'number' &&
    typeof params.targetStop.lng === 'number'
      ? { lat: params.targetStop.lat, lng: params.targetStop.lng }
      : destAnchor;

  if (!anchor) {
    return {
      alternatives: [],
      resequenceNote: 'Target stop has no coordinates for nearby rescue.',
    };
  }

  const candidates = filterRescueCandidates({
    shortlist: params.shortlist,
    targetCoord: anchor,
    disruption: params.disruption,
    usedPlaceIds: params.usedPlaceIds,
    usedTitles: params.plannedStopTitles,
    radiusKm: RESCUE_RADIUS_KM,
  });

  if (candidates.length === 0) {
    return {
      alternatives: [],
      resequenceNote:
        params.disruption === 'Rain'
          ? 'No unused indoor shortlist places found within 10 km.'
          : 'No unused shortlist places found within 10 km.',
    };
  }

  return {
    alternatives: candidates.slice(0, 3).map((candidate) =>
      shortlistCandidateToRescueAlternative(candidate, {
        disruption: params.disruption,
        targetStopCost: params.targetStop.cost,
      })
    ),
  };
}

export async function buildPersonalizedItinerary(params: {
  destination: Destination;
  daysCount: number;
  budgetTier: BudgetTier;
  primaryArchetype: ArchetypeName;
  secondaryArchetype: ArchetypeName;
  blendedScores: AxisScores;
  customNote?: string;
}): Promise<PersonalizedItineraryResult> {
  const {
    destination,
    daysCount,
    budgetTier,
    primaryArchetype,
    secondaryArchetype,
    blendedScores,
    customNote,
  } = params;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const cached = shortlistCache.get(destination.id.toLowerCase());
    const itinerary =
      cached && cached.length > 0
        ? buildShortlistFallbackItinerary({
            destinationId: destination.id,
            destinationName: destination.name,
            daysCount,
            budgetTier,
            dailyBudgetCap: destination.dailyBudget[budgetTier],
            shortlist: cached,
            checklist: createDefaultChecklist(destination.id),
          })
        : generateItineraryForDestination(destination, daysCount, budgetTier);
    return {
      itinerary,
      aiGenerated: false,
      fallbackNotice: 'Offline mode: created from cached local places.',
    };
  }

  try {
    const aiAvailable = await isAiServerConfigured();
    if (!aiAvailable) {
      const itinerary = await buildFallbackItinerary({
        destination,
        daysCount,
        budgetTier,
      });
      return {
        itinerary,
        aiGenerated: false,
      };
    }

    const headers = await getAiRequestHeaders();
    const response = await fetch('/api/ai/itinerary', {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        destination: {
          id: destination.id,
          name: destination.name,
          state: destination.state,
          region: destination.region,
          vibes: destination.vibes,
        },
        daysCount,
        budgetTier,
        dailyBudgetRupees: destination.dailyBudget[budgetTier],
        archetype: {
          primary: primaryArchetype,
          secondary: secondaryArchetype,
          scores: blendedScores,
        },
        customNote,
      }),
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      const itinerary = await buildFallbackItinerary({
        destination,
        daysCount,
        budgetTier,
      });
      return {
        itinerary,
        aiGenerated: false,
        fallbackNotice: buildAiFallbackReason(
          response,
          errData,
          'local places route'
        ),
      };
    }

    const data = (await response.json()) as {
      subtitle?: string;
      personalizationNote?: string;
      days?: ItineraryDay[];
    };

    const ts = Date.now();
    const days = Array.isArray(data.days) ? data.days : [];
    const hydrated: SavedItinerary = {
      id: `itin-${destination.id}-${ts}`,
      destinationId: destination.id,
      destinationName: destination.name,
      title: `${destination.name} · ${daysCount} Days`,
      daysCount,
      budgetTier,
      budgetCap: destination.dailyBudget[budgetTier] * daysCount,
      subtitle:
        typeof data.subtitle === 'string' && data.subtitle.trim()
          ? data.subtitle.trim()
          : `${destination.name} Local Places Trail`,
      days,
      preTripChecklist: createDefaultChecklist(destination.id),
      isOfflineSaved: false,
      lastSyncedAt: 'Just now',
      syncError: false,
      ...(typeof data.personalizationNote === 'string' &&
      data.personalizationNote.trim()
        ? { personalizationNote: data.personalizationNote.trim() }
        : {}),
    };

    return {
      itinerary: hydrated,
      aiGenerated: true,
      personalizationNote: data.personalizationNote,
    };
  } catch {
    const itinerary = await buildFallbackItinerary({
      destination,
      daysCount,
      budgetTier,
    });
    return {
      itinerary,
      aiGenerated: false,
      fallbackNotice:
        'Using local places route while AI planner reconnects.',
    };
  }
}

export async function fetchSmartAiRescueOptions(params: {
  destination: Destination;
  disruption: DisruptionType;
  targetStop: ItineraryStop;
  usedPlaceIds?: string[];
  plannedStopTitles: string[];
  budgetTier: BudgetTier;
  archetype?: string;
}): Promise<SmartRescueResult> {
  const {
    destination,
    disruption,
    targetStop,
    usedPlaceIds = [],
    plannedStopTitles,
    budgetTier,
    archetype,
  } = params;

  const fallbackFromShortlist = async (
    errorNotice?: string
  ): Promise<SmartRescueResult> => {
    const shortlist = await fetchDestinationPlacesShortlist(destination.id);
    const res = buildRescueFallbackFromShortlist({
      shortlist,
      destination,
      disruption,
      targetStop,
      usedPlaceIds,
      plannedStopTitles,
    });
    return {
      alternatives: res.alternatives,
      resequenceNote: res.resequenceNote,
      aiGenerated: false,
      errorNotice,
    };
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const cached = shortlistCache.get(destination.id.toLowerCase()) || [];
    const res = buildRescueFallbackFromShortlist({
      shortlist: cached,
      destination,
      disruption,
      targetStop,
      usedPlaceIds,
      plannedStopTitles,
    });
    return {
      alternatives: res.alternatives,
      resequenceNote: res.resequenceNote,
      aiGenerated: false,
      errorNotice: 'Offline: showing cached nearby shortlist picks.',
    };
  }

  try {
    const aiAvailable = await isAiServerConfigured();
    if (!aiAvailable) {
      return fallbackFromShortlist();
    }

    const destAnchor = DESTINATION_COORDS[destination.id];
    const anchor =
      typeof targetStop.lat === 'number' && typeof targetStop.lng === 'number'
        ? { lat: targetStop.lat, lng: targetStop.lng }
        : destAnchor;
    if (!anchor) {
      return fallbackFromShortlist();
    }

    const headers = await getAiRequestHeaders();
    const response = await fetch('/api/ai/rescue', {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(35000),
      body: JSON.stringify({
        destinationId: destination.id,
        destinationName: destination.name,
        disruption,
        targetStop: {
          title: targetStop.title,
          time: targetStop.time,
          cost: targetStop.cost,
          lat: anchor.lat,
          lng: anchor.lng,
          tags: targetStop.tags,
        },
        usedPlaceIds,
        plannedStopTitles,
        budgetTier,
        archetype,
      }),
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      return fallbackFromShortlist(
        buildAiFallbackReason(response, errData, 'nearby shortlist picks')
      );
    }

    const data = (await response.json()) as {
      alternatives?: RescueAlternative[];
      resequenceNote?: string;
    };

    return {
      alternatives: Array.isArray(data.alternatives) ? data.alternatives : [],
      resequenceNote: data.resequenceNote,
      aiGenerated: true,
    };
  } catch {
    return fallbackFromShortlist();
  }
}

export interface ServerItineraryValidationResult {
  valid: boolean;
  itinerary: SavedItinerary;
  missingPlaceIds: string[];
  error?: string;
  skipped?: boolean;
}

export async function validateItineraryOnServer(
  itinerary: SavedItinerary
): Promise<ServerItineraryValidationResult> {
  if (
    !auth.currentUser ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return {
      valid: true,
      itinerary,
      missingPlaceIds: [],
      skipped: true,
    };
  }

  try {
    const headers = await getAiRequestHeaders();
    if (!headers.Authorization) {
      return {
        valid: true,
        itinerary,
        missingPlaceIds: [],
        skipped: true,
      };
    }

    const response = await fetch('/api/itineraries/validate', {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ itinerary }),
    });

    if (response.status === 400 || response.status === 401 || response.status === 403) {
      const errData = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      return {
        valid: false,
        itinerary,
        missingPlaceIds: [],
        error:
          errData.error ||
          'Itinerary could not be validated by the server.',
      };
    }

    if (!response.ok) {
      return {
        valid: true,
        itinerary,
        missingPlaceIds: [],
        skipped: true,
      };
    }

    const data = (await response.json()) as {
      valid?: boolean;
      itinerary?: SavedItinerary;
      missingPlaceIds?: string[];
    };
    return {
      valid: data.valid !== false,
      itinerary: data.itinerary || itinerary,
      missingPlaceIds: Array.isArray(data.missingPlaceIds)
        ? data.missingPlaceIds
        : [],
    };
  } catch {
    return {
      valid: true,
      itinerary,
      missingPlaceIds: [],
      skipped: true,
    };
  }
}
