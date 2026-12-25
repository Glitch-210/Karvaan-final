import { generateItineraryForDestination } from '../data/karvaanData';
import {
  ArchetypeName,
  AxisScores,
  BudgetTier,
  Destination,
  DisruptionType,
  ItineraryStop,
  RescueAlternative,
  SavedItinerary,
} from '../types/karvaan';
import {
  RawAiItineraryResponse,
  RawAiRescueResponse,
  sanitizeAiItineraryPayload,
  sanitizeAiRescueAlternatives,
} from '../utils/aiItineraryHelpers';
import { auth } from '../firebase';
import { DESTINATION_COORDS, haversineDistanceMeters } from '../utils/passportUtils';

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
    return `${base} Showing curated ${fallbackLabel}.`;
  }
  if (response.status === 429) {
    const base = errData.error || 'Hourly AI request limit reached.';
    const retryNote = formatRetryAfter(response.headers.get('Retry-After'));
    return `${base}${retryNote} Showing curated ${fallbackLabel}.`;
  }
  return (
    errData.error ||
    `AI planner unavailable right now — showing curated ${fallbackLabel}.`
  );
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

  const curatedBase = generateItineraryForDestination(
    destination,
    daysCount,
    budgetTier
  );
  const anchor = DESTINATION_COORDS[destination.id] || {
    lat: 20.5937,
    lng: 78.9629,
  };

  const knownSpots = [
    ...destination.highlights.spots,
    ...destination.highlights.food,
    ...destination.highlights.stays,
  ];
  const knownSpotCoords: Record<string, { lat: number; lng: number }> = {};
  knownSpots.forEach((sp) => {
    if (typeof sp.lat === 'number' && typeof sp.lng === 'number') {
      knownSpotCoords[sp.title.toLowerCase()] = { lat: sp.lat, lng: sp.lng };
    }
  });

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      itinerary: curatedBase,
      aiGenerated: false,
      fallbackNotice: 'Offline mode: created from curated route template.',
    };
  }

  try {
    const aiAvailable = await isAiServerConfigured();
    if (!aiAvailable) {
      return {
        itinerary: curatedBase,
        aiGenerated: false,
      };
    }

    const headers = await getAiRequestHeaders();
    const response = await fetch('/api/ai/itinerary', {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(18000),
      body: JSON.stringify({
        destination: {
          id: destination.id,
          name: destination.name,
          state: destination.state,
          region: destination.region,
          vibes: destination.vibes,
          localIntel: destination.localIntel,
          knownSpots: knownSpots.map((sp) => ({
            title: sp.title,
            category: sp.category,
            lat: sp.lat,
            lng: sp.lng,
          })),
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
      return {
        itinerary: curatedBase,
        aiGenerated: false,
        fallbackNotice: buildAiFallbackReason(
          response,
          errData,
          'local route'
        ),
      };
    }

    const raw = (await response.json()) as RawAiItineraryResponse;
    const sanitized = sanitizeAiItineraryPayload(raw, {
      destinationId: destination.id,
      destinationName: destination.name,
      daysCount,
      budgetTier,
      dailyBudgetCap: destination.dailyBudget[budgetTier],
      anchor,
      knownSpotCoords,
      fallbackDays: curatedBase.days,
      checklist: curatedBase.preTripChecklist,
    });

    return {
      itinerary: {
        ...sanitized,
      },
      aiGenerated: true,
      personalizationNote: sanitized.personalizationNote,
    };
  } catch {
    return {
      itinerary: curatedBase,
      aiGenerated: false,
      fallbackNotice:
        'Using curated local route while AI planner reconnects.',
    };
  }
}

export async function fetchSmartAiRescueOptions(params: {
  destination: Destination;
  disruption: DisruptionType;
  targetStop: ItineraryStop;
  plannedStopTitles: string[];
  budgetTier: BudgetTier;
  archetype?: string;
}): Promise<SmartRescueResult> {
  const {
    destination,
    disruption,
    targetStop,
    plannedStopTitles,
    budgetTier,
    archetype,
  } = params;

  const pool = destination.rescuePool;
  const filteredPool = pool.filter((r) => r.disruptions.includes(disruption));
  const fallbackPool = (filteredPool.length > 0 ? filteredPool : pool).slice(
    0,
    3
  );

  const destAnchor = DESTINATION_COORDS[destination.id] || {
    lat: 20.5937,
    lng: 78.9629,
  };
  const anchor =
    typeof targetStop.lat === 'number' && typeof targetStop.lng === 'number'
      ? { lat: targetStop.lat, lng: targetStop.lng }
      : destAnchor;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      alternatives: fallbackPool,
      aiGenerated: false,
      errorNotice: 'Offline: showing pre-cached local rescue picks.',
    };
  }

  try {
    const aiAvailable = await isAiServerConfigured();
    if (!aiAvailable) {
      return {
        alternatives: fallbackPool,
        aiGenerated: false,
      };
    }

    const headers = await getAiRequestHeaders();
    const response = await fetch('/api/ai/rescue', {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(14000),
      body: JSON.stringify({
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
        plannedStopTitles,
        budgetTier,
        archetype,
      }),
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      return {
        alternatives: fallbackPool,
        aiGenerated: false,
        errorNotice: buildAiFallbackReason(
          response,
          errData,
          'rescue picks'
        ),
      };
    }

    const raw = (await response.json()) as RawAiRescueResponse;
    const { alternatives, resequenceNote } = sanitizeAiRescueAlternatives(raw, {
      disruption,
      targetStopCost: targetStop.cost,
      anchor,
      fallbackPool,
    });

    // Sort by proximity & match so closest viable rescue comes first
    const sorted = [...alternatives].sort((a, b) => {
      const da =
        typeof a.lat === 'number' && typeof a.lng === 'number'
          ? haversineDistanceMeters(anchor.lat, anchor.lng, a.lat, a.lng)
          : 5000;
      const db =
        typeof b.lat === 'number' && typeof b.lng === 'number'
          ? haversineDistanceMeters(anchor.lat, anchor.lng, b.lat, b.lng)
          : 5000;
      return b.matchPercent - da / 1000 - (a.matchPercent - db / 1000);
    });

    return {
      alternatives: sorted,
      resequenceNote,
      aiGenerated: true,
    };
  } catch {
    return {
      alternatives: fallbackPool,
      aiGenerated: false,
    };
  }
}
