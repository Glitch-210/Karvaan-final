import type {
  BudgetTier,
  ChecklistItem,
  FirestoreTribe,
  ItineraryDay,
  ItineraryStop,
  PodActivityActionType,
  PodActivityItem,
  PodSuggestion,
  PodSuggestionKind,
  PodSuggestionStatus,
  SavedItinerary,
  StampCategory,
  TripPodRole,
} from '../types/karvaan';
import {
  decodeFirestoreRestValue,
  isStopAlreadyVisited,
} from './checkinVerification';
import {
  addStopToItineraryDay,
  deleteStopFromItinerary,
  editStopInItinerary,
  isDuplicateStopInTrip,
  MAX_STOPS_PER_DAY,
  moveStopBetweenDays,
  normalizeAndValidateItinerary,
  normalizeItineraryDays,
} from './itineraryCrud';
import type { ShortlistPlace } from './placesShortlist';
import { isValidFirestoreDocId, resolveMemberRole } from './tripPodUtils';

export const VALID_SUGGESTION_KINDS: readonly PodSuggestionKind[] = [
  'add_stop',
  'remove_stop',
  'reorder_stops',
  'update_time',
  'move_stop',
];

export const VALID_SUGGESTION_STATUSES: readonly PodSuggestionStatus[] = [
  'pending',
  'approved',
  'rejected',
  'applied',
];

export const VALID_ACTIVITY_ACTIONS: readonly PodActivityActionType[] = [
  'member_joined',
  'suggestion_created',
  'suggestion_approved',
  'suggestion_rejected',
  'suggestion_applied',
  'stop_added',
  'stop_removed',
  'stop_moved',
  'stops_reordered',
  'stop_time_updated',
];

export function canUserAccessPodItinerary(
  pod: Pick<FirestoreTribe, 'isTripPod' | 'itineraryId' | 'memberIds'> | null | undefined,
  uid: string
): boolean {
  if (!pod || !uid) return false;
  return Boolean(
    pod.isTripPod &&
      pod.itineraryId &&
      Array.isArray(pod.memberIds) &&
      pod.memberIds.includes(uid)
  );
}

export function canCreateSuggestionKind(
  role: TripPodRole | null,
  kind: PodSuggestionKind
): boolean {
  if (!role) return false;
  if (kind === 'add_stop') {
    return role === 'owner' || role === 'editor' || role === 'viewer';
  }
  return role === 'owner' || role === 'editor';
}

export function canReviewOrApplySuggestion(role: TripPodRole | null): boolean {
  return role === 'owner';
}

export function countSuggestionVotes(votesByUser?: Record<string, boolean>): number {
  if (!votesByUser || typeof votesByUser !== 'object') return 0;
  return Object.values(votesByUser).filter(Boolean).length;
}

export function mapActivityActionForAppliedSuggestion(
  kind: PodSuggestionKind
): PodActivityActionType {
  switch (kind) {
    case 'add_stop':
      return 'stop_added';
    case 'remove_stop':
      return 'stop_removed';
    case 'move_stop':
      return 'stop_moved';
    case 'reorder_stops':
      return 'stops_reordered';
    case 'update_time':
      return 'stop_time_updated';
  }
}

export function buildSuggestionSummary(suggestion: PodSuggestion): string {
  switch (suggestion.kind) {
    case 'add_stop':
      return `Add "${suggestion.placeName || 'Curated Place'}" to Day ${suggestion.targetDayNumber}${suggestion.proposedTime ? ` at ${suggestion.proposedTime}` : ''}`;
    case 'remove_stop':
      return `Remove "${suggestion.targetStopTitle || 'Stop'}" from Day ${suggestion.targetDayNumber}`;
    case 'move_stop':
      return `Move "${suggestion.targetStopTitle || 'Stop'}" from Day ${suggestion.targetDayNumber} to Day ${suggestion.toDayNumber ?? suggestion.targetDayNumber}`;
    case 'reorder_stops':
      return `Reorder stops on Day ${suggestion.targetDayNumber}`;
    case 'update_time':
      return `Reschedule "${suggestion.targetStopTitle || 'Stop'}" on Day ${suggestion.targetDayNumber} to ${suggestion.proposedTime || ''}`;
  }
}

export interface CreateSuggestionInput {
  kind?: unknown;
  targetDayNumber?: unknown;
  toDayNumber?: unknown;
  targetStopId?: unknown;
  orderedStopIds?: unknown;
  placeId?: unknown;
  proposedTime?: unknown;
  explanation?: unknown;
}

export type SuggestionDraftResult =
  | {
      ok: true;
      suggestion: PodSuggestion;
      activitySummary: string;
    }
  | {
      ok: false;
      httpStatus: 400 | 403 | 404 | 409;
      code:
        | 'FORBIDDEN'
        | 'INVALID_KIND'
        | 'INVALID_DAY'
        | 'STOP_NOT_FOUND'
        | 'PLACE_NOT_FOUND'
        | 'DUPLICATE_STOP'
        | 'DUPLICATE_SUGGESTION'
        | 'MAX_STOPS'
        | 'VALIDATION_ERROR';
      error: string;
    };

export function validateAndBuildSuggestionDraft(params: {
  pod: FirestoreTribe;
  itinerary: SavedItinerary;
  actorUid: string;
  actorName: string;
  input: CreateSuggestionInput;
  curatedPlace?: ShortlistPlace | null;
  existingSuggestions?: readonly PodSuggestion[];
  suggestionId?: string;
  nowMs?: number;
}): SuggestionDraftResult {
  const {
    pod,
    itinerary,
    actorUid,
    actorName,
    input,
    curatedPlace,
    existingSuggestions = [],
    nowMs = Date.now(),
  } = params;

  const role = resolveMemberRole(pod, actorUid);
  if (!role || !pod.isTripPod || pod.itineraryId !== itinerary.id) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'FORBIDDEN',
      error: 'You must be an active member of this Trip Pod to collaborate.',
    };
  }

  const rawKind = typeof input.kind === 'string' ? input.kind.trim() : 'add_stop';
  if (!VALID_SUGGESTION_KINDS.includes(rawKind as PodSuggestionKind)) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_KIND',
      error: 'Unsupported suggestion or proposal type.',
    };
  }
  const kind = rawKind as PodSuggestionKind;

  if (!canCreateSuggestionKind(role, kind)) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'FORBIDDEN',
      error:
        'Viewers can suggest curated places and vote, but only Owners and Editors can propose itinerary edits.',
    };
  }

  const targetDayNumber = Math.round(Number(input.targetDayNumber));
  const targetDay = itinerary.days.find((d) => d.dayNumber === targetDayNumber);
  if (!Number.isFinite(targetDayNumber) || !targetDay) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_DAY',
      error: `Day ${input.targetDayNumber ?? '?'} does not exist in this itinerary.`,
    };
  }

  const explanation =
    typeof input.explanation === 'string'
      ? input.explanation.trim().slice(0, 400)
      : '';
  if (!explanation) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'VALIDATION_ERROR',
      error: 'Please add a short explanation for the group.',
    };
  }

  const cleanActorName = (actorName || 'Explorer').trim().slice(0, 80) || 'Explorer';
  const suggestionId =
    params.suggestionId && isValidFirestoreDocId(params.suggestionId)
      ? params.suggestionId
      : `sug_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;

  const base: PodSuggestion = {
    id: suggestionId,
    podId: pod.id,
    itineraryId: itinerary.id,
    kind,
    status: 'pending',
    authorId: actorUid,
    authorName: cleanActorName,
    authorRole: role,
    targetDayNumber,
    explanation,
    votesByUser: { [actorUid]: true },
    createdAtMillis: nowMs,
    updatedAtMillis: nowMs,
  };

  if (kind === 'add_stop') {
    const placeId =
      typeof input.placeId === 'string' ? input.placeId.trim() : '';
    if (!placeId || !curatedPlace || curatedPlace.id !== placeId) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'PLACE_NOT_FOUND',
        error: 'Suggested place must match a verified curated place.',
      };
    }

    if (targetDay.stops.length >= MAX_STOPS_PER_DAY) {
      return {
        ok: false,
        httpStatus: 409,
        code: 'MAX_STOPS',
        error: `Day ${targetDayNumber} already has ${MAX_STOPS_PER_DAY} stops.`,
      };
    }

    if (
      isDuplicateStopInTrip(itinerary, {
        placeId: curatedPlace.id,
        title: curatedPlace.name,
      })
    ) {
      return {
        ok: false,
        httpStatus: 409,
        code: 'DUPLICATE_STOP',
        error: `"${curatedPlace.name}" is already in this itinerary.`,
      };
    }

    const dupActive = existingSuggestions.some(
      (s) =>
        s.kind === 'add_stop' &&
        (s.status === 'pending' || s.status === 'approved') &&
        s.placeId === curatedPlace.id
    );
    if (dupActive) {
      return {
        ok: false,
        httpStatus: 409,
        code: 'DUPLICATE_SUGGESTION',
        error: `"${curatedPlace.name}" already has an active suggestion in this Pod.`,
      };
    }

    const proposedTime =
      typeof input.proposedTime === 'string' && input.proposedTime.trim()
        ? input.proposedTime.trim().slice(0, 24)
        : '04:00 PM';

    const hydrated: PodSuggestion = {
      ...base,
      placeId: curatedPlace.id,
      placeName: curatedPlace.name.slice(0, 120),
      placeCategory: curatedPlace.category,
      placeCost: curatedPlace.cost,
      placeCostEstimated: curatedPlace.costEstimated,
      placeDuration: curatedPlace.duration,
      placeDurationEstimated: curatedPlace.durationEstimated,
      placeLat: Number(curatedPlace.lat.toFixed(6)),
      placeLng: Number(curatedPlace.lng.toFixed(6)),
      ...(typeof curatedPlace.indoor === 'boolean'
        ? { placeIndoor: curatedPlace.indoor }
        : {}),
      ...(curatedPlace.image && curatedPlace.imageCredit && curatedPlace.imageLicense
        ? {
            placeImage: curatedPlace.image.slice(0, 600),
            placeImageCredit: curatedPlace.imageCredit.slice(0, 200),
            placeImageLicense: curatedPlace.imageLicense.slice(0, 80),
            ...(curatedPlace.imagePage
              ? { placeImagePage: curatedPlace.imagePage.slice(0, 600) }
              : {}),
          }
        : {}),
      proposedTime,
    };

    return {
      ok: true,
      suggestion: hydrated,
      activitySummary: `${cleanActorName} suggested "${hydrated.placeName}" for Day ${targetDayNumber}`,
    };
  }

  if (kind === 'reorder_stops') {
    if (!Array.isArray(input.orderedStopIds)) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'VALIDATION_ERROR',
        error: 'orderedStopIds array is required to reorder stops.',
      };
    }
    const existingIds = targetDay.stops.map((s) => s.id);
    const nextIds = input.orderedStopIds.map((id) => String(id).trim()).filter(Boolean);
    if (
      existingIds.length < 2 ||
      nextIds.length !== existingIds.length ||
      new Set(nextIds).size !== existingIds.length ||
      !existingIds.every((id) => nextIds.includes(id))
    ) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'VALIDATION_ERROR',
        error: 'Reordered stops must contain the exact same stops on that day.',
      };
    }
    const suggestion: PodSuggestion = {
      ...base,
      orderedStopIds: nextIds,
    };
    return {
      ok: true,
      suggestion,
      activitySummary: `${cleanActorName} proposed reordering Day ${targetDayNumber} stops`,
    };
  }

  const targetStopId =
    typeof input.targetStopId === 'string' ? input.targetStopId.trim() : '';
  const targetStop = targetDay.stops.find((s) => s.id === targetStopId);
  if (!targetStopId || !targetStop) {
    return {
      ok: false,
      httpStatus: 404,
      code: 'STOP_NOT_FOUND',
      error: 'The referenced stop does not exist on that day.',
    };
  }

  if (kind === 'remove_stop') {
    if (isStopAlreadyVisited(targetStop)) {
      return {
        ok: false,
        httpStatus: 409,
        code: 'VALIDATION_ERROR',
        error: 'Visited stops cannot be proposed for removal.',
      };
    }
    const suggestion: PodSuggestion = {
      ...base,
      targetStopId: targetStop.id,
      targetStopTitle: targetStop.title.slice(0, 120),
    };
    return {
      ok: true,
      suggestion,
      activitySummary: `${cleanActorName} proposed removing "${targetStop.title}" from Day ${targetDayNumber}`,
    };
  }

  if (kind === 'update_time') {
    const proposedTime =
      typeof input.proposedTime === 'string' ? input.proposedTime.trim().slice(0, 24) : '';
    if (!proposedTime) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'VALIDATION_ERROR',
        error: 'A proposed visit time is required.',
      };
    }
    const suggestion: PodSuggestion = {
      ...base,
      targetStopId: targetStop.id,
      targetStopTitle: targetStop.title.slice(0, 120),
      proposedTime,
    };
    return {
      ok: true,
      suggestion,
      activitySummary: `${cleanActorName} proposed moving "${targetStop.title}" to ${proposedTime}`,
    };
  }

  // kind === 'move_stop'
  const toDayNumber = Math.round(Number(input.toDayNumber));
  const destDay = itinerary.days.find((d) => d.dayNumber === toDayNumber);
  if (!Number.isFinite(toDayNumber) || !destDay || toDayNumber === targetDayNumber) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'INVALID_DAY',
      error: 'Choose a valid different destination day.',
    };
  }
  if (destDay.stops.length >= MAX_STOPS_PER_DAY) {
    return {
      ok: false,
      httpStatus: 409,
      code: 'MAX_STOPS',
      error: `Day ${toDayNumber} already has ${MAX_STOPS_PER_DAY} stops.`,
    };
  }

  const suggestion: PodSuggestion = {
    ...base,
    targetStopId: targetStop.id,
    targetStopTitle: targetStop.title.slice(0, 120),
    toDayNumber,
  };
  return {
    ok: true,
    suggestion,
    activitySummary: `${cleanActorName} proposed moving "${targetStop.title}" from Day ${targetDayNumber} to Day ${toDayNumber}`,
  };
}

export type ApplySuggestionResult =
  | {
      ok: true;
      updatedItinerary: SavedItinerary;
      actionType: PodActivityActionType;
      summary: string;
      relatedStopId?: string;
      relatedPlaceId?: string;
    }
  | {
      ok: false;
      httpStatus: 400 | 404 | 409;
      code: string;
      error: string;
    };

export function applyPodSuggestionToItinerary(params: {
  itinerary: SavedItinerary;
  suggestion: PodSuggestion;
  curatedPlace?: ShortlistPlace | null;
  actorName?: string;
}): ApplySuggestionResult {
  const { itinerary, suggestion, curatedPlace } = params;
  const actorLabel = (params.actorName || 'Owner').trim() || 'Owner';

  if (suggestion.itineraryId !== itinerary.id) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'ITINERARY_MISMATCH',
      error: 'Suggestion does not belong to this itinerary.',
    };
  }

  if (suggestion.kind === 'add_stop') {
    if (!suggestion.placeId || !curatedPlace || curatedPlace.id !== suggestion.placeId) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'PLACE_NOT_FOUND',
        error: 'Curated place record could not be verified.',
      };
    }
    const added = addStopToItineraryDay(itinerary, suggestion.targetDayNumber, {
      shortlistPlace: curatedPlace,
      time: suggestion.proposedTime || '04:00 PM',
    });
    if (!added.ok) {
      return {
        ok: false,
        httpStatus: added.code === 'DUPLICATE_STOP' || added.code === 'MAX_STOPS' ? 409 : 400,
        code: added.code,
        error: added.error,
      };
    }
    const day = added.itinerary.days.find((d) => d.dayNumber === suggestion.targetDayNumber);
    const addedStop = day?.stops.find((s) => s.placeId === curatedPlace.id);
    return {
      ok: true,
      updatedItinerary: added.itinerary,
      actionType: 'stop_added',
      summary: `${actorLabel} added "${curatedPlace.name}" to Day ${suggestion.targetDayNumber}`,
      relatedStopId: addedStop?.id,
      relatedPlaceId: curatedPlace.id,
    };
  }

  if (suggestion.kind === 'remove_stop') {
    const day = itinerary.days.find((d) => d.dayNumber === suggestion.targetDayNumber);
    const targetStop = day?.stops.find((s) => s.id === suggestion.targetStopId);
    if (!targetStop) {
      return {
        ok: false,
        httpStatus: 404,
        code: 'STOP_NOT_FOUND',
        error: 'Stop no longer exists on that day.',
      };
    }
    if (isStopAlreadyVisited(targetStop)) {
      return {
        ok: false,
        httpStatus: 409,
        code: 'STOP_VISITED',
        error: 'Cannot remove a stop that has already been visited.',
      };
    }
    const removed = deleteStopFromItinerary(
      itinerary,
      suggestion.targetDayNumber,
      targetStop.id
    );
    if (!removed.ok) {
      return {
        ok: false,
        httpStatus: 400,
        code: removed.code,
        error: removed.error,
      };
    }
    return {
      ok: true,
      updatedItinerary: removed.itinerary,
      actionType: 'stop_removed',
      summary: `${actorLabel} removed "${targetStop.title}" from Day ${suggestion.targetDayNumber}`,
      relatedStopId: targetStop.id,
      relatedPlaceId: targetStop.placeId,
    };
  }

  if (suggestion.kind === 'update_time') {
    if (!suggestion.targetStopId || !suggestion.proposedTime) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'VALIDATION_ERROR',
        error: 'Missing stop ID or proposed time.',
      };
    }
    const edited = editStopInItinerary(
      itinerary,
      suggestion.targetDayNumber,
      suggestion.targetStopId,
      { time: suggestion.proposedTime }
    );
    if (!edited.ok) {
      return {
        ok: false,
        httpStatus: edited.code === 'STOP_NOT_FOUND' ? 404 : 400,
        code: edited.code,
        error: edited.error,
      };
    }
    return {
      ok: true,
      updatedItinerary: edited.itinerary,
      actionType: 'stop_time_updated',
      summary: `${actorLabel} updated "${suggestion.targetStopTitle || 'Stop'}" to ${suggestion.proposedTime}`,
      relatedStopId: suggestion.targetStopId,
    };
  }

  if (suggestion.kind === 'move_stop') {
    if (!suggestion.targetStopId || !suggestion.toDayNumber) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'VALIDATION_ERROR',
        error: 'Missing stop ID or target day.',
      };
    }
    const moved = moveStopBetweenDays(
      itinerary,
      suggestion.targetDayNumber,
      suggestion.targetStopId,
      suggestion.toDayNumber
    );
    if (!moved.ok) {
      return {
        ok: false,
        httpStatus: moved.code === 'STOP_NOT_FOUND' ? 404 : moved.code === 'MAX_STOPS' ? 409 : 400,
        code: moved.code,
        error: moved.error,
      };
    }
    return {
      ok: true,
      updatedItinerary: moved.itinerary,
      actionType: 'stop_moved',
      summary: `${actorLabel} moved "${suggestion.targetStopTitle || 'Stop'}" from Day ${suggestion.targetDayNumber} to Day ${suggestion.toDayNumber}`,
      relatedStopId: suggestion.targetStopId,
    };
  }

  // kind === 'reorder_stops'
  const day = itinerary.days.find((d) => d.dayNumber === suggestion.targetDayNumber);
  const orderIds = suggestion.orderedStopIds || [];
  if (!day) {
    return {
      ok: false,
      httpStatus: 404,
      code: 'INVALID_DAY',
      error: `Day ${suggestion.targetDayNumber} does not exist.`,
    };
  }
  const byId = new Map(day.stops.map((s) => [s.id, s]));
  if (
    orderIds.length !== day.stops.length ||
    new Set(orderIds).size !== day.stops.length ||
    orderIds.some((id) => !byId.has(id))
  ) {
    return {
      ok: false,
      httpStatus: 409,
      code: 'ITINERARY_CHANGED',
      error: 'Stops on that day changed since this reorder was proposed.',
    };
  }
  const nextStops = orderIds.map((id) => byId.get(id)!);
  const nextDays = normalizeItineraryDays(
    itinerary.days.map((d) =>
      d.dayNumber === suggestion.targetDayNumber ? { ...d, stops: nextStops } : d
    )
  );
  return {
    ok: true,
    updatedItinerary: {
      ...itinerary,
      days: nextDays,
      daysCount: nextDays.length,
    },
    actionType: 'stops_reordered',
    summary: `${actorLabel} reordered Day ${suggestion.targetDayNumber} stops`,
  };
}

export function encodeFirestoreRestValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val
          .filter((item) => item !== undefined)
          .map((item) => encodeFirestoreRestValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreRestValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function decodeFullFirestoreRestItineraryDoc(
  docId: string,
  restJson: { fields?: Record<string, unknown>; updateTime?: string }
): { itinerary: SavedItinerary; updateTime?: string } | null {
  const fields = restJson?.fields;
  if (!fields || typeof fields !== 'object') return null;

  const ownerId = decodeFirestoreRestValue(fields.ownerId);
  const destinationId = decodeFirestoreRestValue(fields.destinationId);
  const destinationName = decodeFirestoreRestValue(fields.destinationName);
  const title = decodeFirestoreRestValue(fields.title);
  const subtitle = decodeFirestoreRestValue(fields.subtitle);
  const budgetTier = decodeFirestoreRestValue(fields.budgetTier);
  const budgetCap = decodeFirestoreRestValue(fields.budgetCap);
  const rawDays = decodeFirestoreRestValue(fields.days);
  const rawChecklist = decodeFirestoreRestValue(fields.preTripChecklist);
  const isOfflineSaved = decodeFirestoreRestValue(fields.isOfflineSaved);
  const isPublic = decodeFirestoreRestValue(fields.isPublic);
  const startDate = decodeFirestoreRestValue(fields.startDate);
  const endDate = decodeFirestoreRestValue(fields.endDate);
  const timezone = decodeFirestoreRestValue(fields.timezone);
  const updatedAtRaw = decodeFirestoreRestValue(fields.updatedAt);

  if (typeof ownerId !== 'string' || typeof destinationId !== 'string') {
    return null;
  }

  const days = Array.isArray(rawDays) ? (rawDays as ItineraryDay[]) : [];
  const preTripChecklist = Array.isArray(rawChecklist)
    ? (rawChecklist as ChecklistItem[])
    : [];
  const updatedAtMillis =
    typeof updatedAtRaw === 'string' && Number.isFinite(Date.parse(updatedAtRaw))
      ? Date.parse(updatedAtRaw)
      : undefined;

  const norm = normalizeAndValidateItinerary({
    id: docId,
    ownerId,
    destinationId,
    destinationName:
      typeof destinationName === 'string' && destinationName
        ? destinationName
        : destinationId,
    title: typeof title === 'string' ? title : undefined,
    subtitle: typeof subtitle === 'string' ? subtitle : undefined,
    budgetTier:
      budgetTier === 'Save' || budgetTier === 'Balanced' || budgetTier === 'Splurge'
        ? (budgetTier as BudgetTier)
        : 'Balanced',
    budgetCap: typeof budgetCap === 'number' ? budgetCap : 15000,
    days,
    preTripChecklist,
    isOfflineSaved: Boolean(isOfflineSaved),
    isPublic: Boolean(isPublic),
    ...(typeof startDate === 'string' && startDate ? { startDate } : {}),
    ...(typeof endDate === 'string' && endDate ? { endDate } : {}),
    ...(typeof timezone === 'string' && timezone ? { timezone } : {}),
    ...(updatedAtMillis ? { updatedAtMillis } : {}),
    lastSyncedAt: 'Synced',
    syncError: false,
  });

  if (!norm.ok) return null;
  return {
    itinerary: norm.itinerary,
    updateTime: restJson.updateTime,
  };
}

export function decodeFirestoreRestSuggestionDoc(
  docId: string,
  restJson: { fields?: Record<string, unknown>; updateTime?: string }
): { suggestion: PodSuggestion; updateTime?: string } | null {
  const fields = restJson?.fields;
  if (!fields || typeof fields !== 'object') return null;

  const podId = decodeFirestoreRestValue(fields.podId);
  const itineraryId = decodeFirestoreRestValue(fields.itineraryId);
  const kind = decodeFirestoreRestValue(fields.kind);
  const status = decodeFirestoreRestValue(fields.status);
  const authorId = decodeFirestoreRestValue(fields.authorId);
  const authorName = decodeFirestoreRestValue(fields.authorName);
  const authorRole = decodeFirestoreRestValue(fields.authorRole);
  const targetDayNumber = decodeFirestoreRestValue(fields.targetDayNumber);
  const explanation = decodeFirestoreRestValue(fields.explanation);

  if (
    typeof podId !== 'string' ||
    typeof itineraryId !== 'string' ||
    !VALID_SUGGESTION_KINDS.includes(kind as PodSuggestionKind) ||
    !VALID_SUGGESTION_STATUSES.includes(status as PodSuggestionStatus) ||
    typeof authorId !== 'string' ||
    typeof targetDayNumber !== 'number'
  ) {
    return null;
  }

  const votesRaw = decodeFirestoreRestValue(fields.votesByUser);
  const votesByUser: Record<string, boolean> = {};
  if (votesRaw && typeof votesRaw === 'object' && !Array.isArray(votesRaw)) {
    for (const [k, v] of Object.entries(votesRaw as Record<string, unknown>)) {
      if (v === true) votesByUser[k] = true;
    }
  }

  const parseTs = (raw: unknown): number | undefined => {
    const decoded = decodeFirestoreRestValue(raw);
    if (typeof decoded === 'string' && Number.isFinite(Date.parse(decoded))) {
      return Date.parse(decoded);
    }
    return undefined;
  };

  const strOrUndef = (raw: unknown): string | undefined => {
    const v = decodeFirestoreRestValue(raw);
    return typeof v === 'string' && v.trim() ? v : undefined;
  };
  const numOrUndef = (raw: unknown): number | undefined => {
    const v = decodeFirestoreRestValue(raw);
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  };
  const boolOrUndef = (raw: unknown): boolean | undefined => {
    const v = decodeFirestoreRestValue(raw);
    return typeof v === 'boolean' ? v : undefined;
  };

  const rawOrder = decodeFirestoreRestValue(fields.orderedStopIds);
  const orderedStopIds = Array.isArray(rawOrder)
    ? rawOrder.map((x) => String(x)).filter(Boolean)
    : undefined;

  const catRaw = strOrUndef(fields.placeCategory);
  const placeCategory =
    catRaw === 'Food' ||
    catRaw === 'Nature' ||
    catRaw === 'Culture' ||
    catRaw === 'Adventure' ||
    catRaw === 'Nightlife'
      ? (catRaw as StampCategory)
      : undefined;

  const role: TripPodRole =
    authorRole === 'owner' || authorRole === 'editor' || authorRole === 'viewer'
      ? authorRole
      : 'viewer';

  return {
    updateTime: restJson.updateTime,
    suggestion: {
      id: docId,
      podId,
      itineraryId,
      kind: kind as PodSuggestionKind,
      status: status as PodSuggestionStatus,
      authorId,
      authorName: typeof authorName === 'string' && authorName ? authorName : 'Explorer',
      authorRole: role,
      targetDayNumber,
      ...(numOrUndef(fields.toDayNumber) !== undefined
        ? { toDayNumber: numOrUndef(fields.toDayNumber) }
        : {}),
      ...(strOrUndef(fields.targetStopId)
        ? { targetStopId: strOrUndef(fields.targetStopId) }
        : {}),
      ...(strOrUndef(fields.targetStopTitle)
        ? { targetStopTitle: strOrUndef(fields.targetStopTitle) }
        : {}),
      ...(orderedStopIds ? { orderedStopIds } : {}),
      ...(strOrUndef(fields.placeId) ? { placeId: strOrUndef(fields.placeId) } : {}),
      ...(strOrUndef(fields.placeName) ? { placeName: strOrUndef(fields.placeName) } : {}),
      ...(placeCategory ? { placeCategory } : {}),
      ...(numOrUndef(fields.placeCost) !== undefined
        ? { placeCost: numOrUndef(fields.placeCost) }
        : {}),
      ...(boolOrUndef(fields.placeCostEstimated) !== undefined
        ? { placeCostEstimated: boolOrUndef(fields.placeCostEstimated) }
        : {}),
      ...(strOrUndef(fields.placeDuration)
        ? { placeDuration: strOrUndef(fields.placeDuration) }
        : {}),
      ...(boolOrUndef(fields.placeDurationEstimated) !== undefined
        ? { placeDurationEstimated: boolOrUndef(fields.placeDurationEstimated) }
        : {}),
      ...(numOrUndef(fields.placeLat) !== undefined
        ? { placeLat: numOrUndef(fields.placeLat) }
        : {}),
      ...(numOrUndef(fields.placeLng) !== undefined
        ? { placeLng: numOrUndef(fields.placeLng) }
        : {}),
      ...(boolOrUndef(fields.placeIndoor) !== undefined
        ? { placeIndoor: boolOrUndef(fields.placeIndoor) }
        : {}),
      ...(strOrUndef(fields.placeImage) ? { placeImage: strOrUndef(fields.placeImage) } : {}),
      ...(strOrUndef(fields.placeImageCredit)
        ? { placeImageCredit: strOrUndef(fields.placeImageCredit) }
        : {}),
      ...(strOrUndef(fields.placeImageLicense)
        ? { placeImageLicense: strOrUndef(fields.placeImageLicense) }
        : {}),
      ...(strOrUndef(fields.placeImagePage)
        ? { placeImagePage: strOrUndef(fields.placeImagePage) }
        : {}),
      ...(strOrUndef(fields.proposedTime)
        ? { proposedTime: strOrUndef(fields.proposedTime) }
        : {}),
      explanation: typeof explanation === 'string' ? explanation : '',
      votesByUser,
      ...(strOrUndef(fields.decisionNote)
        ? { decisionNote: strOrUndef(fields.decisionNote) }
        : {}),
      ...(strOrUndef(fields.reviewedBy) ? { reviewedBy: strOrUndef(fields.reviewedBy) } : {}),
      ...(strOrUndef(fields.reviewedByName)
        ? { reviewedByName: strOrUndef(fields.reviewedByName) }
        : {}),
      ...(parseTs(fields.reviewedAt) ? { reviewedAtMillis: parseTs(fields.reviewedAt) } : {}),
      ...(strOrUndef(fields.appliedBy) ? { appliedBy: strOrUndef(fields.appliedBy) } : {}),
      ...(parseTs(fields.appliedAt) ? { appliedAtMillis: parseTs(fields.appliedAt) } : {}),
      createdAtMillis: parseTs(fields.createdAt) ?? Date.now(),
      updatedAtMillis: parseTs(fields.updatedAt) ?? Date.now(),
    },
  };
}
