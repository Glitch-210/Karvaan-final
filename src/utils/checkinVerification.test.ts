import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { SavedItinerary } from '../types/karvaan';
import {
  buildCompatibilityItineraryCheckInPatch,
  CheckInReplayGuard,
  type CuratedPlaceLookupRecord,
  type DecodedFirestoreItinerary,
  decodeFirestoreRestItineraryDoc,
  GPS_PRESENCE_DISCLAIMER,
  isStopAlreadyVisited,
  processCheckInVerificationRequest,
  verifyCheckInAgainstPlace,
} from './checkinVerification';
import { parseGuestTripFromStorage } from './aiItineraryHelpers';
import { DESTINATION_COORDS } from './passportUtils';
import type { StoredPlaceRecord } from './placesShortlist';

function loadCuratedRecord(destinationId: string, index = 0): CuratedPlaceLookupRecord {
  const filePath = path.resolve(
    process.cwd(),
    'data',
    'places',
    `${destinationId}.json`
  );
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredPlaceRecord[];
  const rec = raw[index];
  assert.ok(rec, `Expected curated place at ${destinationId}[${index}]`);
  return {
    id: rec.id,
    destinationId,
    name: rec.name,
    lat: rec.lat,
    lng: rec.lng,
  };
}

function makeDeps(itineraries: Record<string, DecodedFirestoreItinerary>, nowMs: number) {
  const replayGuard = new CheckInReplayGuard();
  return {
    replayGuard,
    loadItinerary: async ({
      itineraryId,
      authUid,
    }: {
      itineraryId: string;
      authUid: string;
      idToken: string;
    }) => {
      const doc = itineraries[itineraryId];
      if (!doc) {
        return {
          ok: false as const,
          status: 404 as const,
          code: 'ITINERARY_NOT_FOUND' as const,
          error: 'Saved itinerary was not found in Firestore.',
        };
      }
      // Simulate Firestore rules denying read on another user's private itinerary
      if (doc.ownerId !== authUid && itineraryId.startsWith('priv_')) {
        return {
          ok: false as const,
          status: 403 as const,
          code: 'FORBIDDEN' as const,
          error: 'You do not have permission to access this itinerary.',
        };
      }
      return { ok: true as const, itinerary: doc };
    },
    resolveDestinationId: (raw: unknown) => {
      if (typeof raw !== 'string') return null;
      const cleaned = raw.trim().toLowerCase();
      return cleaned in DESTINATION_COORDS ? cleaned : null;
    },
    loadCuratedPlace: (destinationId: string, placeId: string) => {
      const filePath = path.resolve(
        process.cwd(),
        'data',
        'places',
        `${destinationId}.json`
      );
      if (!fs.existsSync(filePath)) return null;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredPlaceRecord[];
      const hit = raw.find((r) => r.id === placeId);
      if (!hit) return null;
      return {
        id: hit.id,
        destinationId,
        name: hit.name,
        lat: hit.lat,
        lng: hit.lng,
      };
    },
    nowMs,
  };
}

test('Valid nearby coordinates within 150m pass server check-in and ignore client-supplied place coordinates', async () => {
  const nowMs = 1_750_000_000_000;
  const gokarnaPlace = loadCuratedRecord('gokarna', 0);

  const deps = makeDeps(
    {
      itin_gokarna_1: {
        id: 'itin_gokarna_1',
        ownerId: 'userA',
        destinationId: 'gokarna',
        days: [
          {
            dayNumber: 1,
            stops: [
              {
                id: 'stop-1',
                title: gokarnaPlace.name,
                placeId: gokarnaPlace.id,
                status: 'upcoming',
                completed: false,
              },
            ],
          },
        ],
      },
    },
    nowMs
  );

  // Offset by ~40 meters (~0.00036 deg latitude)
  const resp = await processCheckInVerificationRequest({
    authUid: 'userA',
    idToken: 'valid-token-a',
    deps,
    body: {
      itineraryId: 'itin_gokarna_1',
      dayNumber: 1,
      stopId: 'stop-1',
      requestId: 'req-nearby-1',
      // Forged destination coordinates attempting to trick server must be ignored
      destinationCoords: { lat: 0, lng: 0 },
      placeLat: 10.0,
      placeLng: 10.0,
      location: {
        lat: gokarnaPlace.lat + 0.00036,
        lng: gokarnaPlace.lng,
        accuracy: 16,
        timestamp: nowMs - 4000,
      },
    },
  });

  assert.equal(resp.httpStatus, 200);
  assert.equal(resp.result.ok, true);
  assert.equal(resp.result.verified, true);
  assert.equal(resp.result.code, 'VERIFIED');
  assert.equal(resp.result.thresholdMeters, 150);
  assert.ok(
    typeof resp.result.distanceMeters === 'number' &&
      resp.result.distanceMeters > 30 &&
      resp.result.distanceMeters <= 150
  );
  assert.equal(resp.result.placeId, gokarnaPlace.id);
  assert.ok(resp.result.checkedInAt);
  assert.equal(resp.result.disclaimer, GPS_PRESENCE_DISCLAIMER);
});

test('Coordinates outside 150m threshold are rejected with OUT_OF_RANGE', async () => {
  const nowMs = 1_750_000_000_000;
  const gokarnaPlace = loadCuratedRecord('gokarna', 0);

  const deps = makeDeps(
    {
      itin_far: {
        id: 'itin_far',
        ownerId: 'userA',
        destinationId: 'gokarna',
        days: [
          {
            dayNumber: 1,
            stops: [{ id: 'stop-1', placeId: gokarnaPlace.id, status: 'upcoming' }],
          },
        ],
      },
    },
    nowMs
  );

  // Offset by ~500 meters (~0.0045 deg latitude)
  const resp = await processCheckInVerificationRequest({
    authUid: 'userA',
    idToken: 'valid-token-a',
    deps,
    body: {
      itineraryId: 'itin_far',
      dayNumber: 1,
      stopId: 'stop-1',
      location: {
        lat: gokarnaPlace.lat + 0.0045,
        lng: gokarnaPlace.lng,
        accuracy: 15,
        timestamp: nowMs - 2000,
      },
    },
  });

  assert.equal(resp.httpStatus, 422);
  assert.equal(resp.result.ok, false);
  assert.equal(resp.result.verified, false);
  assert.equal(resp.result.code, 'OUT_OF_RANGE');
  assert.ok((resp.result.distanceMeters ?? 0) > 400);
});

test('Poor GPS accuracy, invalid coordinate bounds, and stale timestamps are rejected', () => {
  const nowMs = 1_750_000_000_000;
  const gokarnaPlace = loadCuratedRecord('gokarna', 0);

  const poorAccuracy = verifyCheckInAgainstPlace({
    placeId: gokarnaPlace.id,
    placeName: gokarnaPlace.name,
    placeLat: gokarnaPlace.lat,
    placeLng: gokarnaPlace.lng,
    userLat: gokarnaPlace.lat,
    userLng: gokarnaPlace.lng,
    accuracy: 260,
    locationTimestampMs: nowMs - 2000,
    nowMs,
  });
  assert.equal(poorAccuracy.httpStatus, 422);
  assert.equal(poorAccuracy.result.verified, false);
  assert.equal(poorAccuracy.result.code, 'POOR_GPS_ACCURACY');

  const outOfBounds = verifyCheckInAgainstPlace({
    placeId: gokarnaPlace.id,
    placeLat: gokarnaPlace.lat,
    placeLng: gokarnaPlace.lng,
    userLat: 95.1,
    userLng: 74.3,
    accuracy: 12,
    locationTimestampMs: nowMs - 2000,
    nowMs,
  });
  assert.equal(outOfBounds.httpStatus, 400);
  assert.equal(outOfBounds.result.code, 'INVALID_COORDINATES');

  const nullIsland = verifyCheckInAgainstPlace({
    placeId: gokarnaPlace.id,
    placeLat: gokarnaPlace.lat,
    placeLng: gokarnaPlace.lng,
    userLat: 0,
    userLng: 0,
    accuracy: 12,
    locationTimestampMs: nowMs - 2000,
    nowMs,
  });
  assert.equal(nullIsland.httpStatus, 400);
  assert.equal(nullIsland.result.code, 'INVALID_COORDINATES');

  const stale = verifyCheckInAgainstPlace({
    placeId: gokarnaPlace.id,
    placeLat: gokarnaPlace.lat,
    placeLng: gokarnaPlace.lng,
    userLat: gokarnaPlace.lat,
    userLng: gokarnaPlace.lng,
    accuracy: 12,
    locationTimestampMs: nowMs - 10 * 60 * 1000,
    nowMs,
  });
  assert.equal(stale.httpStatus, 400);
  assert.equal(stale.result.code, 'STALE_LOCATION');
});

test('Cross-user check-ins are blocked for both private and public itineraries', async () => {
  const nowMs = 1_750_000_000_000;
  const place = loadCuratedRecord('gokarna', 0);

  const deps = makeDeps(
    {
      priv_userA: {
        id: 'priv_userA',
        ownerId: 'userA',
        destinationId: 'gokarna',
        days: [{ dayNumber: 1, stops: [{ id: 'stop-1', placeId: place.id }] }],
      },
      pub_userA: {
        id: 'pub_userA',
        ownerId: 'userA',
        destinationId: 'gokarna',
        days: [{ dayNumber: 1, stops: [{ id: 'stop-1', placeId: place.id }] }],
      },
    },
    nowMs
  );

  for (const itineraryId of ['priv_userA', 'pub_userA']) {
    const resp = await processCheckInVerificationRequest({
      authUid: 'userB',
      idToken: 'token-b',
      deps,
      body: {
        itineraryId,
        dayNumber: 1,
        stopId: 'stop-1',
        location: { lat: place.lat, lng: place.lng, accuracy: 10, timestamp: nowMs },
      },
    });
    assert.equal(resp.httpStatus, 403);
    assert.equal(resp.result.verified, false);
    assert.equal(resp.result.code, 'FORBIDDEN');
  }
});

test('Duplicate check-ins and request replays are blocked with 409 DUPLICATE_CHECKIN', async () => {
  const nowMs = 1_750_000_000_000;
  const place = loadCuratedRecord('gokarna', 0);

  const deps = makeDeps(
    {
      itin_dup: {
        id: 'itin_dup',
        ownerId: 'userA',
        destinationId: 'gokarna',
        days: [
          {
            dayNumber: 1,
            stops: [
              { id: 'stop-fresh', placeId: place.id, status: 'upcoming' },
              {
                id: 'stop-visited',
                placeId: place.id,
                status: 'visited',
                completed: true,
                checkedInAt: '2026-12-24T10:00:00.000Z',
              },
            ],
          },
        ],
      },
    },
    nowMs
  );

  // Stop already marked visited in Firestore
  const existingVisited = await processCheckInVerificationRequest({
    authUid: 'userA',
    idToken: 'tok-a',
    deps,
    body: {
      itineraryId: 'itin_dup',
      dayNumber: 1,
      stopId: 'stop-visited',
      location: { lat: place.lat, lng: place.lng, accuracy: 10, timestamp: nowMs },
    },
  });
  assert.equal(existingVisited.httpStatus, 409);
  assert.equal(existingVisited.result.code, 'DUPLICATE_CHECKIN');

  // First check-in succeeds
  const first = await processCheckInVerificationRequest({
    authUid: 'userA',
    idToken: 'tok-a',
    deps,
    body: {
      itineraryId: 'itin_dup',
      dayNumber: 1,
      stopId: 'stop-fresh',
      requestId: 'unique-req-1',
      location: { lat: place.lat, lng: place.lng, accuracy: 12, timestamp: nowMs },
    },
  });
  assert.equal(first.httpStatus, 200);
  assert.equal(first.result.verified, true);

  // Replaying the same requestId or stopId returns 409 DUPLICATE_CHECKIN
  const replay = await processCheckInVerificationRequest({
    authUid: 'userA',
    idToken: 'tok-a',
    deps,
    body: {
      itineraryId: 'itin_dup',
      dayNumber: 1,
      stopId: 'stop-fresh',
      requestId: 'unique-req-1',
      location: { lat: place.lat, lng: place.lng, accuracy: 12, timestamp: nowMs },
    },
  });
  assert.equal(replay.httpStatus, 409);
  assert.equal(replay.result.code, 'DUPLICATE_CHECKIN');
});

test('Missing place IDs, unknown curated place IDs, and unknown destinations are rejected cleanly', async () => {
  const nowMs = 1_750_000_000_000;
  const place = loadCuratedRecord('ziro', 0);

  const deps = makeDeps(
    {
      itin_missing_ref: {
        id: 'itin_missing_ref',
        ownerId: 'userA',
        destinationId: 'ziro',
        days: [
          {
            dayNumber: 1,
            stops: [
              { id: 'custom-stop', title: 'Local Tea Shop', status: 'upcoming' },
              { id: 'ghost-stop', placeId: 'ziro_nonexistent_999', status: 'upcoming' },
            ],
          },
        ],
      },
      itin_bad_dest: {
        id: 'itin_bad_dest',
        ownerId: 'userA',
        destinationId: 'atlantis',
        days: [
          {
            dayNumber: 1,
            stops: [{ id: 'stop-1', placeId: place.id, status: 'upcoming' }],
          },
        ],
      },
    },
    nowMs
  );

  const missingPlaceId = await processCheckInVerificationRequest({
    authUid: 'userA',
    idToken: 'tok-a',
    deps,
    body: {
      itineraryId: 'itin_missing_ref',
      dayNumber: 1,
      stopId: 'custom-stop',
      location: { lat: place.lat, lng: place.lng, accuracy: 10, timestamp: nowMs },
    },
  });
  assert.equal(missingPlaceId.httpStatus, 400);
  assert.equal(missingPlaceId.result.code, 'MISSING_PLACE_ID');

  const unknownPlaceId = await processCheckInVerificationRequest({
    authUid: 'userA',
    idToken: 'tok-a',
    deps,
    body: {
      itineraryId: 'itin_missing_ref',
      dayNumber: 1,
      stopId: 'ghost-stop',
      location: { lat: place.lat, lng: place.lng, accuracy: 10, timestamp: nowMs },
    },
  });
  assert.equal(unknownPlaceId.httpStatus, 400);
  assert.equal(unknownPlaceId.result.code, 'PLACE_NOT_FOUND');

  const unknownDest = await processCheckInVerificationRequest({
    authUid: 'userA',
    idToken: 'tok-a',
    deps,
    body: {
      itineraryId: 'itin_bad_dest',
      dayNumber: 1,
      stopId: 'stop-1',
      location: { lat: place.lat, lng: place.lng, accuracy: 10, timestamp: nowMs },
    },
  });
  assert.equal(unknownDest.httpStatus, 400);
  assert.equal(unknownDest.result.code, 'UNKNOWN_DESTINATION');
});

test('Guest manual check-ins, duplicate protection, legacy trip compatibility, and Firestore REST decoder work seamlessly', () => {
  const legacyGuestJson = JSON.stringify({
    id: 'guest_hampi_1',
    destinationId: 'hampi',
    destinationName: 'Hampi',
    title: 'Hampi Weekend',
    daysCount: 1,
    budgetTier: 'Save',
    budgetCap: 5000,
    subtitle: 'Ruins walk',
    days: [
      {
        dayNumber: 1,
        title: 'Day 1',
        stops: [
          {
            id: 'legacy-done',
            time: '08:00 AM',
            title: 'Virupaksha Temple',
            duration: '2h',
            cost: 50,
            tags: ['Culture'],
            completed: true, // already visited in legacy format without checkedInAt/checkInMethod
          },
          {
            id: 'stop-next',
            time: '11:00 AM',
            title: 'Vittala Temple',
            placeId: 'hampi_way_123',
            duration: '2h',
            cost: 40,
            tags: ['Culture'],
            status: 'upcoming',
          },
        ],
      },
    ],
  });

  const parsedGuest = parseGuestTripFromStorage(legacyGuestJson) as SavedItinerary;
  assert.ok(parsedGuest);
  assert.equal(isStopAlreadyVisited(parsedGuest.days[0].stops[0]), true);
  assert.equal(isStopAlreadyVisited(parsedGuest.days[0].stops[1]), false);

  // Attempting to check in on already-visited legacy stop is rejected cleanly
  const dupAttempt = buildCompatibilityItineraryCheckInPatch({
    itinerary: parsedGuest,
    dayNumber: 1,
    stopId: 'legacy-done',
    verified: false,
    checkedInAt: '2026-12-24T12:00:00.000Z',
  });
  assert.equal(dupAttempt.updated, null);
  assert.equal(dupAttempt.alreadyVisited, true);

  // Manual guest check-in on next stop preserves metadata & records manual flags
  const manual = buildCompatibilityItineraryCheckInPatch({
    itinerary: parsedGuest,
    dayNumber: 1,
    stopId: 'stop-next',
    verified: false,
    checkedInAt: '2026-12-24T12:05:00.000Z',
  });
  assert.ok(manual.updated);
  assert.equal(manual.alreadyVisited, false);
  const visitedStop = manual.updated.days[0].stops[1];
  assert.equal(visitedStop.status, 'visited');
  assert.equal(visitedStop.completed, true);
  assert.equal(visitedStop.verifiedCheckIn, false);
  assert.equal(visitedStop.checkInMethod, 'manual');
  assert.equal(visitedStop.checkedInAt, '2026-12-24T12:05:00.000Z');
  assert.equal(visitedStop.cost, 40);

  // Verify Firestore REST document decoder handles nested days/stops faithfully
  const decoded = decodeFirestoreRestItineraryDoc('itin_rest_1', {
    fields: {
      ownerId: { stringValue: 'uid-99' },
      destinationId: { stringValue: 'gokarna' },
      days: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  dayNumber: { integerValue: '1' },
                  stops: {
                    arrayValue: {
                      values: [
                        {
                          mapValue: {
                            fields: {
                              id: { stringValue: 's1' },
                              title: { stringValue: 'Om Beach' },
                              placeId: { stringValue: 'gokarna_node_1' },
                              completed: { booleanValue: false },
                              status: { stringValue: 'upcoming' },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          ],
        },
      },
    },
  });
  assert.ok(decoded);
  assert.equal(decoded.ownerId, 'uid-99');
  assert.equal(decoded.destinationId, 'gokarna');
  assert.equal(decoded.days[0].dayNumber, 1);
  assert.equal(decoded.days[0].stops[0].placeId, 'gokarna_node_1');
});
