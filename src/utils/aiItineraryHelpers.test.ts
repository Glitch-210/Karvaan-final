import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampCoordNearAnchor,
  computeDayCompletionStats,
  parseGuestTripFromStorage,
  sanitizeAiItineraryPayload,
  sanitizeAiRescueAlternatives,
} from './aiItineraryHelpers';

const HAMPI_ANCHOR = { lat: 15.335, lng: 76.46 };

test('clampCoordNearAnchor preserves nearby coordinates and rejects outliers without inventing coords', () => {
  const near = clampCoordNearAnchor(15.34, 76.47, HAMPI_ANCHOR);
  assert.deepEqual(near, { lat: 15.34, lng: 76.47 });

  const far = clampCoordNearAnchor(28.61, 77.2, HAMPI_ANCHOR, 2, 40);
  assert.equal(far, null);
  assert.equal(clampCoordNearAnchor(99, 99, HAMPI_ANCHOR), null);
});

test('sanitizeAiItineraryPayload normalizes days, costs, known spots, and fallback days', () => {
  const result = sanitizeAiItineraryPayload(
    {
      subtitle: 'Sacred Boulders & Sunset Trails',
      personalizationNote: 'Curated for Culture Cartographer pacing.',
      days: [
        {
          dayNumber: 1,
          title: 'Granite Temples & Riverside',
          stops: [
            {
              time: '07:00 AM',
              title: 'Virupaksha Temple',
              duration: '2h',
              cost: 120,
              tags: ['Culture'],
              indoor: false,
              lat: 15.335,
              lng: 76.459,
            },
            {
              time: '11:30 AM',
              title: 'Lotus Mahal',
              duration: '1.5h',
              cost: 610,
              tags: ['Culture', 'Photography'],
              indoor: true,
              lat: 99,
              lng: 99,
            },
          ],
        },
      ],
    },
    {
      destinationId: 'hampi',
      destinationName: 'Hampi',
      daysCount: 2,
      budgetTier: 'Balanced',
      dailyBudgetCap: 3500,
      anchor: HAMPI_ANCHOR,
      knownSpotCoords: {
        'virupaksha temple': { lat: 15.3351, lng: 76.4598 },
      },
      fallbackDays: [
        {
          dayNumber: 1,
          title: 'Fallback Day 1',
          stops: [
            {
              id: 'fb-1',
              time: '09:00 AM',
              title: 'Fallback Spot',
              duration: '1h',
              cost: 200,
              tags: ['Culture'],
            },
          ],
        },
      ],
      checklist: [],
      idTimestamp: 12345,
    }
  );

  assert.equal(result.days.length, 2);
  assert.equal(result.budgetCap, 7000);
  assert.equal(result.days[0].stops[0].lat, 15.3351);
  assert.equal(result.days[0].stops[1].cost, 600);
  assert.equal(result.days[0].stops[1].lat, undefined);
  assert.equal(result.days[0].stops[1].lng, undefined);
  assert.equal(result.days[1].title, 'Fallback Day 1');
});

test('sanitizeAiRescueAlternatives enforces indoor bias on Rain and computes costDelta', () => {
  const { alternatives, resequenceNote } = sanitizeAiRescueAlternatives(
    {
      resequenceNote: 'Shifted afternoon outdoors to covered heritage.',
      alternatives: [
        {
          title: 'Archaeological Museum Kamalapura',
          category: 'Culture',
          matchPercent: 105,
          newCost: 110,
          duration: '1.5h',
          reason: 'Covered sculpture galleries keep you dry.',
          lat: 15.302,
          lng: 76.473,
        },
      ],
    },
    {
      disruption: 'Rain',
      targetStopCost: 500,
      anchor: HAMPI_ANCHOR,
      fallbackPool: [],
    }
  );

  assert.equal(alternatives.length, 1);
  assert.equal(alternatives[0].matchPercent, 99);
  assert.equal(alternatives[0].indoor, true);
  assert.equal(alternatives[0].newCost, 100);
  assert.equal(alternatives[0].costDelta, -400);
  assert.equal(resequenceNote, 'Shifted afternoon outdoors to covered heritage.');
});

test('parseGuestTripFromStorage rejects malformed payloads and parses valid trip', () => {
  assert.equal(parseGuestTripFromStorage(null), null);
  assert.equal(parseGuestTripFromStorage('{bad json'), null);
  const valid = parseGuestTripFromStorage(
    JSON.stringify({
      id: 'itin-hampi-1',
      destinationId: 'hampi',
      destinationName: 'Hampi',
      daysCount: 3,
      budgetTier: 'Save',
      days: [{ dayNumber: 1, title: 'Day 1', stops: [] }],
    })
  );
  assert.ok(valid);
  assert.equal(valid.budgetTier, 'Save');
  assert.equal(valid.lastSyncedAt, 'Saved locally on this device');
});

test('computeDayCompletionStats tracks day and full-trip completion accurately', () => {
  const stats = computeDayCompletionStats(
    [
      {
        dayNumber: 1,
        title: 'Day 1',
        stops: [
          {
            id: 's1',
            time: '09:00',
            title: 'A',
            duration: '1h',
            cost: 0,
            tags: ['Culture'],
            status: 'visited',
          },
          {
            id: 's2',
            time: '11:00',
            title: 'B',
            duration: '1h',
            cost: 0,
            tags: ['Food'],
            status: 'visited',
          },
        ],
      },
      {
        dayNumber: 2,
        title: 'Day 2',
        stops: [
          {
            id: 's3',
            time: '09:00',
            title: 'C',
            duration: '1h',
            cost: 0,
            tags: ['Nature'],
            status: 'upcoming',
          },
        ],
      },
    ],
    1
  );

  assert.equal(stats.visitedCount, 2);
  assert.equal(stats.totalCount, 2);
  assert.equal(stats.pct, 100);
  assert.equal(stats.isDayComplete, true);
  assert.equal(stats.isTripComplete, false);
});
