import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  OSM_ATTRIBUTION_TEXT,
  PLACE_CATEGORY_DEFAULTS,
  resolvePlaceCostAndDuration,
} from '../config/placeDefaults';
import {
  buildItineraryFromAiPlaceIds,
  buildPlacesShortlist,
  buildShortlistFallbackItinerary,
  filterRescueCandidates,
  normalizePlaceName,
  SHORTLIST_MAX_SIZE,
  shortlistCandidateToRescueAlternative,
  StoredPlaceRecord,
} from './placesShortlist';

function loadPlacesFile(destinationId: string): StoredPlaceRecord[] {
  const filePath = path.resolve(
    process.cwd(),
    'data',
    'places',
    `${destinationId}.json`
  );
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredPlaceRecord[];
}

test('resolvePlaceCostAndDuration uses manual overrides when present and config defaults otherwise', () => {
  const estimated = resolvePlaceCostAndDuration({ category: 'Culture' });
  assert.equal(estimated.cost, PLACE_CATEGORY_DEFAULTS.Culture.cost);
  assert.equal(estimated.costEstimated, true);
  assert.equal(estimated.durationMin, PLACE_CATEGORY_DEFAULTS.Culture.durationMin);
  assert.equal(estimated.durationEstimated, true);

  const manual = resolvePlaceCostAndDuration({
    category: 'Culture',
    cost: 250,
    durationMin: 120,
  });
  assert.equal(manual.cost, 250);
  assert.equal(manual.costEstimated, false);
  assert.equal(manual.durationMin, 120);
  assert.equal(manual.duration, '2h');
  assert.equal(manual.durationEstimated, false);
});

test('buildPlacesShortlist caps at 60, deduplicates names preferring richer details, and favours sights over cafes', () => {
  const raw: StoredPlaceRecord[] = [
    {
      id: 'd_node_1',
      destinationId: 'test',
      name: 'Old Temple',
      lat: 15.3,
      lng: 76.4,
      category: 'Culture',
      source: 'osm',
      sourceId: 'node/1',
    },
    {
      id: 'd_node_2',
      destinationId: 'test',
      name: 'old temple!',
      lat: 15.3001,
      lng: 76.4001,
      category: 'Culture',
      description: 'Historic stone temple overlooking the river.',
      wikidataId: 'Q123',
      source: 'osm',
      sourceId: 'node/2',
    },
  ];
  for (let i = 0; i < 40; i++) {
    raw.push({
      id: `d_cafe_${i}`,
      destinationId: 'test',
      name: `Corner Cafe ${i}`,
      lat: 15.3 + i * 0.001,
      lng: 76.4,
      category: 'Food',
      source: 'osm',
      sourceId: `node/cafe_${i}`,
    });
  }
  for (let i = 0; i < 55; i++) {
    raw.push({
      id: `d_sight_${i}`,
      destinationId: 'test',
      name: `Ridge Viewpoint ${i}`,
      lat: 15.31 + i * 0.001,
      lng: 76.41,
      category: 'Nature',
      source: 'osm',
      sourceId: `node/sight_${i}`,
    });
  }

  const shortlist = buildPlacesShortlist(raw);
  assert.equal(shortlist.length, SHORTLIST_MAX_SIZE);
  const temples = shortlist.filter(
    (p) => normalizePlaceName(p.name) === 'old temple'
  );
  assert.equal(temples.length, 1);
  assert.equal(temples[0].id, 'd_node_2');
  const foodCount = shortlist.filter((p) => p.category === 'Food').length;
  assert.ok(foodCount <= 12);
});

test('10-day kerala itinerary has valid unique place IDs, real coordinates, and no repeats', () => {
  const raw = loadPlacesFile('kerala');
  const shortlist = buildPlacesShortlist(raw);
  assert.equal(shortlist.length, 60);
  const shortlistById = new Map(shortlist.map((p) => [p.id, p]));

  const itinerary = buildShortlistFallbackItinerary({
    destinationId: 'kerala',
    destinationName: 'Alleppey & Kumarakom',
    daysCount: 10,
    budgetTier: 'Balanced',
    dailyBudgetCap: 3500,
    shortlist,
    checklist: [],
    idTimestamp: 1000,
  });

  assert.equal(itinerary.days.length, 10);
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  let totalStops = 0;
  for (const day of itinerary.days) {
    for (const stop of day.stops) {
      totalStops += 1;
      assert.ok(stop.placeId, `Stop missing placeId: ${stop.title}`);
      const src = shortlistById.get(stop.placeId);
      assert.ok(src, `Stop placeId not in shortlist: ${stop.placeId}`);
      assert.equal(stop.title, src.name);
      assert.equal(stop.lat, src.lat);
      assert.equal(stop.lng, src.lng);
      assert.equal(stop.source, 'osm');
      assert.ok(stop.photoAttribution?.displayName.includes(OSM_ATTRIBUTION_TEXT));
      assert.ok(!seenIds.has(stop.placeId), `Duplicate placeId: ${stop.placeId}`);
      const norm = normalizePlaceName(stop.title);
      assert.ok(!seenNames.has(norm), `Duplicate stop name: ${stop.title}`);
      seenIds.add(stop.placeId);
      seenNames.add(norm);
    }
  }
  assert.ok(totalStops >= 30, `Expected >=30 stops in 10-day Kerala trip, got ${totalStops}`);
});

test('3-day ziro itinerary never repeats places and leaves free time when exhausted', () => {
  const raw = loadPlacesFile('ziro');
  const shortlist = buildPlacesShortlist(raw);
  const shortlistById = new Map(shortlist.map((p) => [p.id, p]));

  const itinerary = buildShortlistFallbackItinerary({
    destinationId: 'ziro',
    destinationName: 'Ziro Valley',
    daysCount: 3,
    budgetTier: 'Balanced',
    dailyBudgetCap: 3000,
    shortlist,
    checklist: [],
    idTimestamp: 2000,
  });

  assert.equal(itinerary.days.length, 3);
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  for (const day of itinerary.days) {
    for (const stop of day.stops) {
      assert.ok(stop.placeId && shortlistById.has(stop.placeId));
      assert.ok(!seenIds.has(stop.placeId));
      const norm = normalizePlaceName(stop.title);
      assert.ok(!seenNames.has(norm));
      seenIds.add(stop.placeId);
      seenNames.add(norm);
    }
  }
  assert.equal(seenIds.size, shortlist.length);
  assert.ok(seenIds.size <= 7);
});

test('rain rescue returns only unused indoor places within 10 km for kerala and ziro', () => {
  for (const destId of ['kerala', 'ziro'] as const) {
    const shortlist = buildPlacesShortlist(loadPlacesFile(destId));
    const used = shortlist.slice(0, 1);
    const anchor = { lat: used[0].lat, lng: used[0].lng };

    const candidates = filterRescueCandidates({
      shortlist,
      targetCoord: anchor,
      disruption: 'Rain',
      usedPlaceIds: used.map((p) => p.id),
      usedTitles: used.map((p) => p.name),
      radiusKm: 10,
    });

    for (const c of candidates) {
      assert.equal(c.indoor, true, `${destId} rain rescue returned non-indoor: ${c.name}`);
      assert.ok(c.distanceKm <= 10, `${destId} rain rescue exceeded 10 km: ${c.distanceKm}`);
      assert.ok(!used.some((u) => u.id === c.id), `${destId} reused stop: ${c.id}`);
      const alt = shortlistCandidateToRescueAlternative(c, {
        disruption: 'Rain',
        targetStopCost: 200,
      });
      assert.equal(alt.placeId, c.id);
      assert.equal(alt.indoor, true);
      assert.equal(alt.source, 'osm');
      assert.equal(alt.lat, c.lat);
      assert.equal(alt.lng, c.lng);
    }
  }
});

test('buildItineraryFromAiPlaceIds drops unknown or repeated IDs and leaves free time', () => {
  const shortlist = buildPlacesShortlist(loadPlacesFile('ziro'));
  const first = shortlist[0];
  const second = shortlist[1];

  const hydrated = buildItineraryFromAiPlaceIds(
    {
      subtitle: 'Apatani Hills',
      personalizationNote: 'Focused on Ziro highlights.',
      days: [
        {
          dayNumber: 1,
          title: 'Day 1',
          stops: [
            { time: '09:00 AM', placeId: first.id },
            { time: '11:30 AM', placeId: 'invented_fake_id_999' },
            { time: '02:00 PM', placeId: first.id },
          ],
        },
        {
          dayNumber: 2,
          title: 'Day 2',
          stops: [{ time: '10:00 AM', placeId: second.id }],
        },
        {
          dayNumber: 3,
          title: 'Day 3',
          stops: [{ time: '10:00 AM', placeId: 'another_fake' }],
        },
      ],
    },
    {
      destinationId: 'ziro',
      destinationName: 'Ziro Valley',
      daysCount: 3,
      budgetTier: 'Balanced',
      dailyBudgetCap: 3000,
      shortlist,
      checklist: [],
      idTimestamp: 3000,
    }
  );

  assert.equal(hydrated.days[0].stops.length, 1);
  assert.equal(hydrated.days[0].stops[0].placeId, first.id);
  assert.equal(hydrated.days[0].stops[0].lat, first.lat);
  assert.equal(hydrated.days[1].stops.length, 1);
  assert.equal(hydrated.days[1].stops[0].placeId, second.id);
  assert.equal(hydrated.days[2].stops.length, 0);
  assert.equal(hydrated.days[2].title, 'Day 3 · Free Time');
});
