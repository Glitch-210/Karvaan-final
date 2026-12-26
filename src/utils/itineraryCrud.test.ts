import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { OSM_ATTRIBUTION_TEXT } from '../config/placeDefaults';
import type { SavedItinerary } from '../types/karvaan';
import { parseGuestTripFromStorage } from './aiItineraryHelpers';
import {
  addDayToItinerary,
  addStopToItineraryDay,
  createCustomItinerary,
  deleteStopFromItinerary,
  editStopInItinerary,
  findMissingPlaceRefs,
  MAX_ITINERARY_DAYS,
  MAX_STOPS_PER_DAY,
  moveStopBetweenDays,
  normalizeAndValidateItinerary,
  removeDayFromItinerary,
  reorderStopInDay,
  updateTripDetails,
  validateItineraryAgainstShortlist,
} from './itineraryCrud';
import {
  buildPlacesShortlist,
  type ShortlistPlace,
  type StoredPlaceRecord,
} from './placesShortlist';

function loadShortlist(destinationId: string): ShortlistPlace[] {
  const filePath = path.resolve(
    process.cwd(),
    'data',
    'places',
    `${destinationId}.json`
  );
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredPlaceRecord[];
  return buildPlacesShortlist(raw);
}

test('Trip CRUD: createCustomItinerary and updateTripDetails validate inputs and sync daysCount', () => {
  const emptyDest = createCustomItinerary({
    destinationId: '',
    destinationName: '',
  });
  assert.equal(emptyDest.ok, false);

  const badDates = createCustomItinerary({
    destinationId: 'gokarna',
    destinationName: 'Gokarna',
    daysCount: 3,
    startDate: '2026-12-25',
    endDate: '2026-12-20',
  });
  assert.equal(badDates.ok, false);

  const created = createCustomItinerary({
    ownerId: 'guest',
    destinationId: 'gokarna',
    destinationName: 'Gokarna',
    title: 'Coastal Escapade',
    daysCount: 25, // clamped to MAX_ITINERARY_DAYS
    budgetTier: 'Balanced',
    startDate: '2026-12-20',
    endDate: '2026-12-25',
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  assert.equal(created.itinerary.daysCount, MAX_ITINERARY_DAYS);
  assert.equal(created.itinerary.days.length, MAX_ITINERARY_DAYS);
  assert.equal(created.itinerary.title, 'Coastal Escapade');

  const updated = updateTripDetails(created.itinerary, {
    title: 'Gokarna Slow Trail',
    subtitle: 'Handpicked Coves',
    budgetTier: 'Splurge',
    budgetCap: 42000,
    isPublic: true,
    isOfflineSaved: true,
  });
  assert.equal(updated.ok, true);
  if (!updated.ok) return;

  assert.equal(updated.itinerary.title, 'Gokarna Slow Trail');
  assert.equal(updated.itinerary.subtitle, 'Handpicked Coves');
  assert.equal(updated.itinerary.budgetTier, 'Splurge');
  assert.equal(updated.itinerary.budgetCap, 42000);
  assert.equal(updated.itinerary.isPublic, true);
  assert.equal(updated.itinerary.isOfflineSaved, true);

  const emptyTitleUpdate = updateTripDetails(updated.itinerary, { title: '   ' });
  assert.equal(emptyTitleUpdate.ok, false);

  const negativeBudget = updateTripDetails(updated.itinerary, { budgetCap: -50 });
  assert.equal(negativeBudget.ok, false);
});

test('Stop CRUD: adding curated OSM stop preserves coordinates, attribution, and respects manual overrides', () => {
  const shortlist = loadShortlist('gokarna');
  assert.ok(shortlist.length >= 4);

  const baseRes = createCustomItinerary({
    destinationId: 'gokarna',
    destinationName: 'Gokarna',
    daysCount: 2,
  });
  assert.equal(baseRes.ok, true);
  if (!baseRes.ok) return;

  const firstPlace = shortlist[0];
  const added1 = addStopToItineraryDay(baseRes.itinerary, 1, {
    shortlistPlace: firstPlace,
    time: '08:30 AM',
  });
  assert.equal(added1.ok, true);
  if (!added1.ok) return;

  const stop1 = added1.itinerary.days[0].stops[0];
  assert.equal(stop1.placeId, firstPlace.id);
  assert.equal(stop1.source, 'osm');
  assert.equal(stop1.title, firstPlace.name);
  assert.equal(stop1.lat, Number(firstPlace.lat.toFixed(6)));
  assert.equal(stop1.lng, Number(firstPlace.lng.toFixed(6)));
  assert.ok(stop1.photoAttribution?.displayName.includes(OSM_ATTRIBUTION_TEXT));

  const secondPlace = shortlist[1];
  const added2 = addStopToItineraryDay(added1.itinerary, 2, {
    shortlistPlace: secondPlace,
    time: '04:30 PM',
    costOverride: secondPlace.cost + 350,
    durationOverride: '3h',
  });
  assert.equal(added2.ok, true);
  if (!added2.ok) return;

  const stop2 = added2.itinerary.days[1].stops[0];
  assert.equal(stop2.cost, secondPlace.cost + 350);
  assert.equal(stop2.costEstimated, false);
  assert.equal(stop2.duration, '3h');
  assert.equal(stop2.durationEstimated, false);

  // Enforce MAX_STOPS_PER_DAY
  let fullTrip = added2.itinerary;
  for (let i = 0; i < MAX_STOPS_PER_DAY; i++) {
    const res = addStopToItineraryDay(fullTrip, 1, {
      stop: {
        id: `custom-${i}`,
        time: '09:00 AM',
        title: `Unique Custom Spot ${i}`,
        duration: '1h',
        cost: 100,
        tags: ['Culture'],
        completed: false,
        status: 'upcoming',
      },
    });
    if (i < MAX_STOPS_PER_DAY - 1) {
      assert.equal(res.ok, true);
      if (res.ok) fullTrip = res.itinerary;
    } else {
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.code, 'MAX_STOPS');
    }
  }
});

test('Duplicate prevention: rejects duplicate placeId or normalized title across days and edits', () => {
  const shortlist = loadShortlist('gokarna');
  const p1 = shortlist[0];
  const p2 = shortlist[1];

  const baseRes = createCustomItinerary({
    destinationId: 'gokarna',
    destinationName: 'Gokarna',
    daysCount: 2,
  });
  assert.equal(baseRes.ok, true);
  if (!baseRes.ok) return;

  const withP1 = addStopToItineraryDay(baseRes.itinerary, 1, {
    shortlistPlace: p1,
    time: '09:00 AM',
  });
  assert.equal(withP1.ok, true);
  if (!withP1.ok) return;

  // Duplicate placeId on Day 2 rejected
  const dupId = addStopToItineraryDay(withP1.itinerary, 2, {
    shortlistPlace: p1,
    time: '11:00 AM',
  });
  assert.equal(dupId.ok, false);
  if (!dupId.ok) assert.equal(dupId.code, 'DUPLICATE_STOP');

  // Duplicate custom title matching curated name (case/punctuation variant) rejected
  const dupName = addStopToItineraryDay(withP1.itinerary, 2, {
    stop: {
      id: 'custom-dup',
      time: '12:00 PM',
      title: `  ${p1.name.toLowerCase()}!  `,
      duration: '1h',
      cost: 0,
      tags: ['Nature'],
      completed: false,
      status: 'upcoming',
    },
  });
  assert.equal(dupName.ok, false);
  if (!dupName.ok) assert.equal(dupName.code, 'DUPLICATE_STOP');

  // Add second place cleanly
  const withP2 = addStopToItineraryDay(withP1.itinerary, 2, {
    shortlistPlace: p2,
    time: '02:00 PM',
  });
  assert.equal(withP2.ok, true);
  if (!withP2.ok) return;

  // Editing p2 to swap into p1 (already used on Day 1) must be rejected
  const p2StopId = withP2.itinerary.days[1].stops[0].id;
  const swapDup = editStopInItinerary(withP2.itinerary, 2, p2StopId, {
    shortlistSwap: p1,
  });
  assert.equal(swapDup.ok, false);
  if (!swapDup.ok) assert.equal(swapDup.code, 'DUPLICATE_STOP');
});

test('Edit & Delete Stop: OSM places lock curated title/coords, custom stops allow title edit, delete removes cleanly', () => {
  const shortlist = loadShortlist('gokarna');
  const p1 = shortlist[0];
  const p2 = shortlist[1];

  const baseRes = createCustomItinerary({
    destinationId: 'gokarna',
    destinationName: 'Gokarna',
    daysCount: 1,
  });
  assert.equal(baseRes.ok, true);
  if (!baseRes.ok) return;

  const r1 = addStopToItineraryDay(baseRes.itinerary, 1, {
    shortlistPlace: p1,
    time: '08:00 AM',
  });
  assert.equal(r1.ok, true);
  if (!r1.ok) return;

  const r2 = addStopToItineraryDay(r1.itinerary, 1, {
    stop: {
      id: 'local-chai',
      time: '10:30 AM',
      title: 'Harbor Chai Stall',
      duration: '45m',
      cost: 80,
      costEstimated: false,
      durationEstimated: false,
      tags: ['Food'],
      completed: false,
      status: 'upcoming',
    },
  });
  assert.equal(r2.ok, true);
  if (!r2.ok) return;

  const osmStop = r2.itinerary.days[0].stops[0];
  const editedOsm = editStopInItinerary(r2.itinerary, 1, osmStop.id, {
    title: 'Tampered Curated Name',
    time: '09:15 AM',
    cost: osmStop.cost + 100,
    duration: '2.5h',
    category: 'Culture',
  });
  assert.equal(editedOsm.ok, true);
  if (!editedOsm.ok) return;

  const updatedOsm = editedOsm.itinerary.days[0].stops[0];
  // Title & curated coordinates remain locked to OSM record
  assert.equal(updatedOsm.title, p1.name);
  assert.equal(updatedOsm.lat, Number(p1.lat.toFixed(6)));
  assert.equal(updatedOsm.lng, Number(p1.lng.toFixed(6)));
  assert.equal(updatedOsm.time, '09:15 AM');
  assert.equal(updatedOsm.cost, osmStop.cost + 100);
  assert.equal(updatedOsm.costEstimated, false);
  assert.equal(updatedOsm.duration, '2.5h');
  assert.equal(updatedOsm.durationEstimated, false);
  assert.equal(updatedOsm.tags[0], 'Culture');

  // Swapping OSM stop to another unused shortlist place works cleanly
  const swapped = editStopInItinerary(editedOsm.itinerary, 1, osmStop.id, {
    shortlistSwap: p2,
    time: '09:30 AM',
  });
  assert.equal(swapped.ok, true);
  if (!swapped.ok) return;
  assert.equal(swapped.itinerary.days[0].stops[0].placeId, p2.id);
  assert.equal(swapped.itinerary.days[0].stops[0].title, p2.name);

  // Editing unedited cost/duration preserves legacy costEstimated flags
  const timeOnlyEdit = editStopInItinerary(swapped.itinerary, 1, 'local-chai', {
    title: 'Beachside Filter Coffee',
    time: '11:00 AM',
  });
  assert.equal(timeOnlyEdit.ok, true);
  if (!timeOnlyEdit.ok) return;
  const customAfter = timeOnlyEdit.itinerary.days[0].stops[1];
  assert.equal(customAfter.title, 'Beachside Filter Coffee');
  assert.equal(customAfter.costEstimated, false);
  assert.equal(customAfter.durationEstimated, false);

  // Deleting stop leaves remaining stops intact
  const deleted = deleteStopFromItinerary(timeOnlyEdit.itinerary, 1, 'local-chai');
  assert.equal(deleted.ok, true);
  if (!deleted.ok) return;
  assert.equal(deleted.itinerary.days[0].stops.length, 1);
  assert.equal(deleted.itinerary.days[0].stops[0].placeId, p2.id);
});

test('Reorder, Move Between Days, and Add/Remove Days maintain sequential dayNumbers & daysCount', () => {
  const shortlist = loadShortlist('kerala');
  const baseRes = createCustomItinerary({
    destinationId: 'kerala',
    destinationName: 'Alleppey & Kumarakom',
    daysCount: 2,
  });
  assert.equal(baseRes.ok, true);
  if (!baseRes.ok) return;

  let itin = baseRes.itinerary;
  for (let i = 0; i < 3; i++) {
    const res = addStopToItineraryDay(itin, 1, {
      shortlistPlace: shortlist[i],
      time: `0${8 + i}:00 AM`,
    });
    assert.equal(res.ok, true);
    if (res.ok) itin = res.itinerary;
  }

  const [s0, s1, s2] = itin.days[0].stops;
  // Move s2 up -> [s0, s2, s1]
  const up = reorderStopInDay(itin, 1, s2.id, 'up');
  assert.equal(up.ok, true);
  if (!up.ok) return;
  assert.deepEqual(
    up.itinerary.days[0].stops.map((s) => s.id),
    [s0.id, s2.id, s1.id]
  );

  // Move s0 down -> [s2, s0, s1]
  const down = reorderStopInDay(up.itinerary, 1, s0.id, 'down');
  assert.equal(down.ok, true);
  if (!down.ok) return;
  assert.deepEqual(
    down.itinerary.days[0].stops.map((s) => s.id),
    [s2.id, s0.id, s1.id]
  );

  // Move s0 from Day 1 to Day 2
  const moved = moveStopBetweenDays(down.itinerary, 1, s0.id, 2);
  assert.equal(moved.ok, true);
  if (!moved.ok) return;
  assert.equal(moved.itinerary.days[0].stops.length, 2);
  assert.equal(moved.itinerary.days[1].stops.length, 1);
  assert.equal(moved.itinerary.days[1].stops[0].id, s0.id);

  // Add Day 3
  const addedDay = addDayToItinerary(moved.itinerary);
  assert.equal(addedDay.ok, true);
  if (!addedDay.ok) return;
  assert.equal(addedDay.itinerary.daysCount, 3);
  assert.equal(addedDay.itinerary.days.length, 3);
  assert.equal(addedDay.itinerary.days[2].dayNumber, 3);

  // Remove middle Day 2 -> Day 3 renumbered to Day 2
  const removedMid = removeDayFromItinerary(addedDay.itinerary, 2);
  assert.equal(removedMid.ok, true);
  if (!removedMid.ok) return;
  assert.equal(removedMid.itinerary.daysCount, 2);
  assert.deepEqual(
    removedMid.itinerary.days.map((d) => d.dayNumber),
    [1, 2]
  );

  // Remove Day 2, then ensure removing final remaining Day 1 is blocked
  const removedLast = removeDayFromItinerary(removedMid.itinerary, 2);
  assert.equal(removedLast.ok, true);
  if (!removedLast.ok) return;
  const blockedMin = removeDayFromItinerary(removedLast.itinerary, 1);
  assert.equal(blockedMin.ok, false);
  if (!blockedMin.ok) assert.equal(blockedMin.code, 'MIN_DAYS');

  // Adding beyond MAX_ITINERARY_DAYS is blocked
  let maxed = removedLast.itinerary;
  for (let i = 1; i < MAX_ITINERARY_DAYS; i++) {
    const r = addDayToItinerary(maxed);
    assert.equal(r.ok, true);
    if (r.ok) maxed = r.itinerary;
  }
  const overMax = addDayToItinerary(maxed);
  assert.equal(overMax.ok, false);
  if (!overMax.ok) assert.equal(overMax.code, 'MAX_DAYS');
});

test('validateItineraryAgainstShortlist binds curated coords, detects tampered duplicates, and flags missing placeIds cleanly', () => {
  const shortlist = loadShortlist('ziro');
  assert.ok(shortlist.length >= 2);
  const realPlace = shortlist[0];

  const forgedPayload: SavedItinerary = {
    id: 'itin-ziro-test',
    ownerId: 'user-1',
    destinationId: 'ziro',
    destinationName: 'Ziro Valley',
    title: 'Ziro 2 Days',
    daysCount: 5, // mismatched on purpose; validation syncs to 2
    budgetTier: 'Balanced',
    budgetCap: 8000,
    subtitle: 'Valley Loop',
    isOfflineSaved: false,
    lastSyncedAt: 'Just now',
    syncError: false,
    preTripChecklist: [],
    days: [
      {
        dayNumber: 1,
        title: 'Day 1',
        stops: [
          {
            id: 's-real',
            placeId: realPlace.id,
            source: 'osm',
            time: '09:00 AM',
            title: 'Forged Fake Title',
            lat: 0.123456, // tampered coordinates must be overwritten
            lng: 0.654321,
            duration: '4h',
            durationEstimated: false,
            cost: 999,
            costEstimated: false,
            tags: ['Nature'],
            completed: true,
            status: 'visited',
          },
          {
            id: 's-removed',
            placeId: 'ziro_deleted_osm_999999',
            source: 'osm',
            time: '02:00 PM',
            title: 'Previously Cached Trail',
            lat: 27.54,
            lng: 93.83,
            duration: '1.5h',
            cost: 150,
            tags: ['Culture'],
            completed: false,
            status: 'upcoming',
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Day 2',
        stops: [],
      },
    ],
  };

  const missingSet = findMissingPlaceRefs(forgedPayload, shortlist);
  assert.equal(missingSet.has('s-removed'), true);
  assert.equal(missingSet.has('s-real'), false);

  const result = validateItineraryAgainstShortlist(forgedPayload, shortlist);
  assert.equal(result.valid, true);
  assert.deepEqual(result.missingPlaceIds, ['ziro_deleted_osm_999999']);
  assert.equal(result.itinerary.daysCount, 2);

  const hydratedReal = result.itinerary.days[0].stops[0];
  // Authoritative curated place title & coords restored, while preserving manual price/duration/visited status
  assert.equal(hydratedReal.title, realPlace.name);
  assert.equal(hydratedReal.lat, Number(realPlace.lat.toFixed(6)));
  assert.equal(hydratedReal.lng, Number(realPlace.lng.toFixed(6)));
  assert.equal(hydratedReal.cost, 999);
  assert.equal(hydratedReal.duration, '4h');
  assert.equal(hydratedReal.completed, true);
  assert.equal(hydratedReal.status, 'visited');

  // Missing snapshot stop is preserved gracefully without losing coordinates or data
  const missingKept = result.itinerary.days[0].stops[1];
  assert.equal(missingKept.title, 'Previously Cached Trail');
  assert.equal(missingKept.lat, 27.54);
  assert.equal(missingKept.lng, 93.83);

  // Duplicate stop across days in server payload must fail validation
  const dupPayload: SavedItinerary = {
    ...forgedPayload,
    days: [
      forgedPayload.days[0],
      {
        dayNumber: 2,
        title: 'Day 2',
        stops: [
          {
            ...forgedPayload.days[0].stops[0],
            id: 's-dup',
          },
        ],
      },
    ],
  };
  const dupCheck = validateItineraryAgainstShortlist(dupPayload, shortlist);
  assert.equal(dupCheck.valid, false);
  assert.ok(dupCheck.errors.some((e) => e.toLowerCase().includes('duplicate')));
});

test('Guest legacy persistence: parseGuestTripFromStorage upgrades legacy trips without losing data', () => {
  const legacyJson = JSON.stringify({
    id: 'guest-legacy-1',
    destinationId: 'hampi',
    destinationName: 'Hampi',
    title: 'Hampi Ruins',
    daysCount: 3, // out of sync with actual 1 day in array
    budgetTier: 'Save',
    budgetCap: 5000,
    subtitle: 'Old trip format',
    days: [
      {
        dayNumber: 1,
        title: 'Day 1',
        stops: [
          {
            id: 'old-stop-1',
            time: '08:00 AM',
            title: 'Virupaksha Temple',
            duration: '2h',
            cost: 50,
            tags: ['Heritage'],
            completed: true,
            // Notice: no `status`, no `placeId`, no `updatedAtMillis`
          },
        ],
      },
    ],
    // Notice: missing `preTripChecklist` and `isOfflineSaved`
  });

  const parsed = parseGuestTripFromStorage(legacyJson);
  assert.ok(parsed, 'Legacy guest trip should still parse cleanly');
  assert.equal(parsed.id, 'guest-legacy-1');
  assert.equal(parsed.daysCount, 1);
  assert.equal(parsed.days[0].stops[0].title, 'Virupaksha Temple');
  assert.equal(parsed.days[0].stops[0].status, 'visited');
  assert.equal(parsed.days[0].stops[0].completed, true);
  assert.deepEqual(parsed.preTripChecklist, []);

  assert.equal(parseGuestTripFromStorage('{bad json'), null);
  assert.equal(parseGuestTripFromStorage(JSON.stringify({ id: 'x', days: [] })), null);
  assert.equal(normalizeAndValidateItinerary({ destinationId: 'hampi', destinationName: 'Hampi', days: [] }).ok, false);
});
