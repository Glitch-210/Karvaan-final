import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  FirestoreTribe,
  PodSuggestion,
  SavedItinerary,
} from '../types/karvaan';
import type { ShortlistPlace } from './placesShortlist';
import {
  applyPodSuggestionToItinerary,
  buildSuggestionSummary,
  canCreateSuggestionKind,
  canReviewOrApplySuggestion,
  canUserAccessPodItinerary,
  countSuggestionVotes,
  decodeFirestoreRestSuggestionDoc,
  decodeFullFirestoreRestItineraryDoc,
  encodeFirestoreRestValue,
  mapActivityActionForAppliedSuggestion,
  validateAndBuildSuggestionDraft,
} from './podCollaborationUtils';

const SAMPLE_POD: FirestoreTribe = {
  id: 'pod_itin_gokarna_1',
  name: 'Gokarna Monsoon Pod',
  description: 'Private Pod',
  destinationId: 'gokarna',
  destinationName: 'Gokarna',
  itineraryId: 'itin_gokarna_1',
  isTripPod: true,
  isPublic: false,
  ownerId: 'owner_1',
  memberIds: ['owner_1', 'editor_1', 'viewer_1'],
  roles: {
    owner_1: 'owner',
    editor_1: 'editor',
    viewer_1: 'viewer',
  },
  createdAtMillis: 1700000000000,
};

const SAMPLE_ITINERARY: SavedItinerary = {
  id: 'itin_gokarna_1',
  ownerId: 'owner_1',
  destinationId: 'gokarna',
  destinationName: 'Gokarna',
  title: 'Gokarna · 2 Days',
  daysCount: 2,
  budgetTier: 'Balanced',
  budgetCap: 3500,
  subtitle: 'Coastal Cliff Route',
  days: [
    {
      dayNumber: 1,
      title: 'Day 1 · Beaches',
      stops: [
        {
          id: 'stop_om',
          time: '08:30 AM',
          title: 'Om Beach',
          duration: '2h',
          durationEstimated: true,
          cost: 0,
          costEstimated: true,
          tags: ['Nature'],
          completed: false,
          status: 'upcoming',
          lat: 14.5194,
          lng: 74.323,
          placeId: 'osm_om_beach',
          source: 'osm',
        },
        {
          id: 'stop_mahabaleshwar',
          time: '11:30 AM',
          title: 'Mahabaleshwar Temple',
          duration: '1.5h',
          durationEstimated: true,
          cost: 100,
          costEstimated: true,
          tags: ['Culture'],
          completed: true,
          status: 'visited',
          checkedInAt: '2026-04-10T06:00:00.000Z',
          verifiedCheckIn: true,
          lat: 14.5425,
          lng: 74.3168,
          placeId: 'osm_mahabaleshwar',
          source: 'osm',
        },
      ],
    },
    {
      dayNumber: 2,
      title: 'Day 2 · Coves',
      stops: [
        {
          id: 'stop_kudle',
          time: '09:00 AM',
          title: 'Kudle Beach',
          duration: '2h',
          durationEstimated: true,
          cost: 0,
          costEstimated: true,
          tags: ['Nature'],
          completed: false,
          status: 'upcoming',
          lat: 14.528,
          lng: 74.316,
          placeId: 'osm_kudle',
          source: 'osm',
        },
      ],
    },
  ],
  preTripChecklist: [],
  isOfflineSaved: false,
  isPublic: false,
  lastSyncedAt: 'Synced',
  syncError: false,
  updatedAtMillis: 1700000050000,
};

const CURATED_MIRJAN: ShortlistPlace = {
  id: 'osm_mirjan_fort',
  destinationId: 'gokarna',
  name: 'Mirjan Fort',
  lat: 14.4872,
  lng: 74.4215,
  category: 'Culture',
  indoor: false,
  source: 'osm',
  sourceId: 'way/12345',
  cost: 100,
  costEstimated: true,
  durationMin: 90,
  duration: '1.5h',
  durationEstimated: true,
  image: 'https://upload.wikimedia.org/example/mirjan.jpg',
  imageCredit: 'Photographer Name',
  imageLicense: 'CC BY-SA 4.0',
};

test('shared itinerary access enforces active Pod membership and immediate revocation', () => {
  assert.equal(canUserAccessPodItinerary(SAMPLE_POD, 'owner_1'), true);
  assert.equal(canUserAccessPodItinerary(SAMPLE_POD, 'editor_1'), true);
  assert.equal(canUserAccessPodItinerary(SAMPLE_POD, 'viewer_1'), true);
  assert.equal(canUserAccessPodItinerary(SAMPLE_POD, 'stranger_99'), false);

  const afterRemoval: FirestoreTribe = {
    ...SAMPLE_POD,
    memberIds: ['owner_1', 'editor_1'],
  };
  assert.equal(canUserAccessPodItinerary(afterRemoval, 'viewer_1'), false);
  assert.equal(
    canUserAccessPodItinerary({ ...SAMPLE_POD, isTripPod: false }, 'editor_1'),
    false
  );
});

test('role permissions restrict edit proposals to owner/editor and review/apply to owner', () => {
  assert.equal(canCreateSuggestionKind('viewer', 'add_stop'), true);
  assert.equal(canCreateSuggestionKind('viewer', 'remove_stop'), false);
  assert.equal(canCreateSuggestionKind('viewer', 'reorder_stops'), false);
  assert.equal(canCreateSuggestionKind('viewer', 'update_time'), false);
  assert.equal(canCreateSuggestionKind('viewer', 'move_stop'), false);

  assert.equal(canCreateSuggestionKind('editor', 'remove_stop'), true);
  assert.equal(canCreateSuggestionKind('editor', 'reorder_stops'), true);
  assert.equal(canCreateSuggestionKind('owner', 'move_stop'), true);

  assert.equal(canReviewOrApplySuggestion('owner'), true);
  assert.equal(canReviewOrApplySuggestion('editor'), false);
  assert.equal(canReviewOrApplySuggestion('viewer'), false);
  assert.equal(canReviewOrApplySuggestion(null), false);
});

test('validateAndBuildSuggestionDraft rejects fabricated placeIds and duplicate places', () => {
  const unknownPlace = validateAndBuildSuggestionDraft({
    pod: SAMPLE_POD,
    itinerary: SAMPLE_ITINERARY,
    actorUid: 'viewer_1',
    actorName: 'Asha',
    input: {
      kind: 'add_stop',
      targetDayNumber: 2,
      placeId: 'fake_place_999',
      explanation: 'Secret café',
    },
    curatedPlace: null,
  });
  assert.equal(unknownPlace.ok, false);
  if (!unknownPlace.ok) {
    assert.equal(unknownPlace.code, 'PLACE_NOT_FOUND');
  }

  const alreadyInTrip = validateAndBuildSuggestionDraft({
    pod: SAMPLE_POD,
    itinerary: SAMPLE_ITINERARY,
    actorUid: 'viewer_1',
    actorName: 'Asha',
    input: {
      kind: 'add_stop',
      targetDayNumber: 2,
      placeId: 'osm_om_beach',
      explanation: 'Visit again',
    },
    curatedPlace: {
      ...CURATED_MIRJAN,
      id: 'osm_om_beach',
      name: 'Om Beach',
    },
  });
  assert.equal(alreadyInTrip.ok, false);
  if (!alreadyInTrip.ok) {
    assert.equal(alreadyInTrip.code, 'DUPLICATE_STOP');
  }

  const valid = validateAndBuildSuggestionDraft({
    pod: SAMPLE_POD,
    itinerary: SAMPLE_ITINERARY,
    actorUid: 'viewer_1',
    actorName: 'Asha',
    input: {
      kind: 'add_stop',
      targetDayNumber: 2,
      proposedTime: '04:00 PM',
      placeId: CURATED_MIRJAN.id,
      explanation: 'Great sunset spot near Kumta',
    },
    curatedPlace: CURATED_MIRJAN,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.suggestion.placeLat, 14.4872);
    assert.equal(valid.suggestion.placeLng, 74.4215);
    assert.equal(valid.suggestion.placeImageCredit, 'Photographer Name');
    assert.equal(countSuggestionVotes(valid.suggestion.votesByUser), 1);

    const dupSuggestion = validateAndBuildSuggestionDraft({
      pod: SAMPLE_POD,
      itinerary: SAMPLE_ITINERARY,
      actorUid: 'editor_1',
      actorName: 'Rohan',
      input: {
        kind: 'add_stop',
        targetDayNumber: 1,
        placeId: CURATED_MIRJAN.id,
        explanation: 'Me too',
      },
      curatedPlace: CURATED_MIRJAN,
      existingSuggestions: [valid.suggestion],
    });
    assert.equal(dupSuggestion.ok, false);
    if (!dupSuggestion.ok) {
      assert.equal(dupSuggestion.code, 'DUPLICATE_SUGGESTION');
    }
  }
});

test('viewer is blocked from structural edit proposals and visited stops cannot be removed', () => {
  const viewerEdit = validateAndBuildSuggestionDraft({
    pod: SAMPLE_POD,
    itinerary: SAMPLE_ITINERARY,
    actorUid: 'viewer_1',
    actorName: 'Asha',
    input: {
      kind: 'update_time',
      targetDayNumber: 1,
      targetStopId: 'stop_om',
      proposedTime: '06:30 AM',
      explanation: 'Earlier sunrise',
    },
  });
  assert.equal(viewerEdit.ok, false);
  if (!viewerEdit.ok) {
    assert.equal(viewerEdit.httpStatus, 403);
  }

  const removeVisited = validateAndBuildSuggestionDraft({
    pod: SAMPLE_POD,
    itinerary: SAMPLE_ITINERARY,
    actorUid: 'editor_1',
    actorName: 'Rohan',
    input: {
      kind: 'remove_stop',
      targetDayNumber: 1,
      targetStopId: 'stop_mahabaleshwar',
      explanation: 'Skip temple',
    },
  });
  assert.equal(removeVisited.ok, false);
  if (!removeVisited.ok) {
    assert.equal(removeVisited.httpStatus, 409);
  }
});

test('applyPodSuggestionToItinerary applies approved add, update_time, move, reorder, and guards stale conflicts', () => {
  const addDraft = validateAndBuildSuggestionDraft({
    pod: SAMPLE_POD,
    itinerary: SAMPLE_ITINERARY,
    actorUid: 'viewer_1',
    actorName: 'Asha',
    input: {
      kind: 'add_stop',
      targetDayNumber: 2,
      proposedTime: '04:00 PM',
      placeId: CURATED_MIRJAN.id,
      explanation: 'Laterite fort sunset',
    },
    curatedPlace: CURATED_MIRJAN,
  });
  assert.equal(addDraft.ok, true);
  if (!addDraft.ok) return;

  const appliedAdd = applyPodSuggestionToItinerary({
    itinerary: SAMPLE_ITINERARY,
    suggestion: { ...addDraft.suggestion, status: 'approved' },
    curatedPlace: CURATED_MIRJAN,
    actorName: 'Owner',
  });
  assert.equal(appliedAdd.ok, true);
  if (!appliedAdd.ok) return;
  assert.equal(appliedAdd.actionType, 'stop_added');
  assert.equal(appliedAdd.updatedItinerary.days[1].stops.length, 2);
  assert.equal(appliedAdd.updatedItinerary.days[1].stops[1].placeId, 'osm_mirjan_fort');
  assert.equal(appliedAdd.updatedItinerary.ownerId, 'owner_1');

  const reorderDraft = validateAndBuildSuggestionDraft({
    pod: SAMPLE_POD,
    itinerary: SAMPLE_ITINERARY,
    actorUid: 'editor_1',
    actorName: 'Rohan',
    input: {
      kind: 'reorder_stops',
      targetDayNumber: 1,
      orderedStopIds: ['stop_mahabaleshwar', 'stop_om'],
      explanation: 'Temple before sun gets strong',
    },
  });
  assert.equal(reorderDraft.ok, true);
  if (!reorderDraft.ok) return;

  const appliedReorder = applyPodSuggestionToItinerary({
    itinerary: SAMPLE_ITINERARY,
    suggestion: { ...reorderDraft.suggestion, status: 'approved' },
    actorName: 'Owner',
  });
  assert.equal(appliedReorder.ok, true);
  if (appliedReorder.ok) {
    assert.deepEqual(
      appliedReorder.updatedItinerary.days[0].stops.map((s) => s.id),
      ['stop_mahabaleshwar', 'stop_om']
    );
  }

  // Stale itinerary check when Day 1 stops changed after reorder proposal
  const staleReorder = applyPodSuggestionToItinerary({
    itinerary: {
      ...SAMPLE_ITINERARY,
      days: [
        { ...SAMPLE_ITINERARY.days[0], stops: [SAMPLE_ITINERARY.days[0].stops[0]] },
        SAMPLE_ITINERARY.days[1],
      ],
    },
    suggestion: { ...reorderDraft.suggestion, status: 'approved' },
    actorName: 'Owner',
  });
  assert.equal(staleReorder.ok, false);
  if (!staleReorder.ok) {
    assert.equal(staleReorder.code, 'ITINERARY_CHANGED');
  }

  assert.equal(mapActivityActionForAppliedSuggestion('move_stop'), 'stop_moved');
  assert.ok(buildSuggestionSummary(addDraft.suggestion).includes('Mirjan Fort'));
});

test('Firestore REST encode/decode roundtrips authoritative itinerary and suggestion records', () => {
  const encodedDays = encodeFirestoreRestValue(SAMPLE_ITINERARY.days) as {
    arrayValue?: { values?: unknown[] };
  };
  assert.ok(Array.isArray(encodedDays.arrayValue?.values));

  const decodedItin = decodeFullFirestoreRestItineraryDoc('itin_gokarna_1', {
    updateTime: '2026-04-10T10:00:00Z',
    fields: {
      ownerId: { stringValue: 'owner_1' },
      destinationId: { stringValue: 'gokarna' },
      destinationName: { stringValue: 'Gokarna' },
      title: { stringValue: 'Gokarna · 2 Days' },
      subtitle: { stringValue: 'Coastal Cliff Route' },
      budgetTier: { stringValue: 'Balanced' },
      budgetCap: { integerValue: '3500' },
      days: encodedDays,
      preTripChecklist: { arrayValue: { values: [] } },
      isOfflineSaved: { booleanValue: false },
      isPublic: { booleanValue: false },
      updatedAt: { timestampValue: '2026-04-10T10:00:00Z' },
    },
  });
  assert.ok(decodedItin);
  assert.equal(decodedItin.itinerary.id, 'itin_gokarna_1');
  assert.equal(decodedItin.itinerary.days.length, 2);
  assert.equal(decodedItin.itinerary.days[0].stops[0].placeId, 'osm_om_beach');

  const decodedSug = decodeFirestoreRestSuggestionDoc('sug_123', {
    updateTime: '2026-04-10T11:00:00Z',
    fields: {
      podId: { stringValue: 'pod_itin_gokarna_1' },
      itineraryId: { stringValue: 'itin_gokarna_1' },
      kind: { stringValue: 'add_stop' },
      status: { stringValue: 'pending' },
      authorId: { stringValue: 'viewer_1' },
      authorName: { stringValue: 'Asha' },
      authorRole: { stringValue: 'viewer' },
      targetDayNumber: { integerValue: '2' },
      placeId: { stringValue: 'osm_mirjan_fort' },
      placeName: { stringValue: 'Mirjan Fort' },
      explanation: { stringValue: 'Laterite fort sunset' },
      votesByUser: { mapValue: { fields: { viewer_1: { booleanValue: true } } } },
      createdAt: { timestampValue: '2026-04-10T10:59:00Z' },
      updatedAt: { timestampValue: '2026-04-10T11:00:00Z' },
    },
  });
  assert.ok(decodedSug);
  assert.equal(decodedSug.suggestion.placeId, 'osm_mirjan_fort');
  assert.equal(countSuggestionVotes(decodedSug.suggestion.votesByUser), 1);
});
