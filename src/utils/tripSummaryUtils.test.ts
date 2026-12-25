import assert from 'node:assert/strict';
import test from 'node:test';
import { SavedItinerary } from '../types/karvaan';
import {
  buildTripSummaryFilename,
  computeTripSummary,
} from './tripSummaryUtils';

const makeItinerary = (overrides: Partial<SavedItinerary> = {}): SavedItinerary => ({
  id: 'itin-1',
  destinationId: 'hampi',
  destinationName: 'Hampi',
  daysCount: 3,
  budgetTier: 'Balanced',
  budgetCap: 12000,
  subtitle: 'Ruins & Boulders',
  isOfflineSaved: false,
  lastSyncedAt: 'Just now',
  syncError: false,
  preTripChecklist: [],
  days: [
    {
      dayNumber: 1,
      title: 'Temples & Sunrise',
      stops: [
        {
          id: 's-1',
          time: '06:00 AM',
          title: 'Matanga Hill Sunrise',
          duration: '2h',
          cost: 0,
          tags: ['Nature', 'Sunrise'],
          status: 'visited',
          completed: true,
        },
        {
          id: 's-2',
          time: '12:00 PM',
          title: 'Mango Tree Cafe Lunch',
          duration: '1.5h',
          cost: 900,
          tags: ['Food', 'Cafe'],
          status: 'visited',
          completed: true,
        },
      ],
    },
    {
      dayNumber: 2,
      title: 'Boulders & Market',
      stops: [
        {
          id: 's-3',
          time: '09:00 AM',
          title: 'Vittala Temple Chariot',
          duration: '2h',
          cost: 600,
          tags: ['Culture', 'Heritage'],
          status: 'upcoming',
          completed: false,
        },
        {
          id: 's-4',
          time: '04:00 PM',
          title: 'Coracle Ride',
          duration: '1h',
          cost: 500,
          tags: ['Adventure', 'River'],
          status: 'skipped',
          completed: false,
        },
      ],
    },
  ],
  ...overrides,
});

test('computeTripSummary computes live progress, highlights, categories, and budget accurately', () => {
  const summary = computeTripSummary(
    makeItinerary({ startDate: '2027-01-12', endDate: '2027-01-14' })
  );

  assert.equal(summary.statusLabel, 'Live Journey');
  assert.equal(summary.totalStops, 4);
  assert.equal(summary.visitedStops, 2);
  assert.equal(summary.skippedStops, 1);
  assert.equal(summary.upcomingStops, 1);
  assert.equal(summary.completionPct, 50);
  assert.equal(summary.totalPlannedCost, 6600 + 2000);
  assert.equal(summary.underBudgetDelta, 3400);
  assert.equal(summary.highlights[0], 'Matanga Hill Sunrise');
  assert.equal(summary.highlights[1], 'Mango Tree Cafe Lunch');
  assert.ok(summary.datesLabel.includes('12'));
  assert.ok(summary.shareText.includes('2/4 stops (50%)'));
});

test('computeTripSummary detects completed trip and upcoming plan states', () => {
  const completed = computeTripSummary(
    makeItinerary({
      days: [
        {
          dayNumber: 1,
          title: 'Done Day',
          stops: [
            {
              id: 's-1',
              time: '09:00 AM',
              title: 'Virupaksha Temple',
              duration: '1.5h',
              cost: 200,
              tags: ['Culture'],
              status: 'visited',
              completed: true,
            },
          ],
        },
      ],
    })
  );
  assert.equal(completed.statusLabel, 'Trip Complete');
  assert.equal(completed.completionPct, 100);

  const upcoming = computeTripSummary(
    makeItinerary({
      days: [
        {
          dayNumber: 1,
          title: 'Plan Day',
          stops: [
            {
              id: 's-1',
              time: '09:00 AM',
              title: 'Hawa Mahal',
              duration: '1h',
              cost: 200,
              tags: ['Culture'],
              status: 'upcoming',
              completed: false,
            },
          ],
        },
      ],
    })
  );
  assert.equal(upcoming.statusLabel, 'Upcoming Plan');
  assert.equal(upcoming.completionPct, 0);
});

test('buildTripSummaryFilename produces clean lowercase png filenames', () => {
  assert.equal(
    buildTripSummaryFilename('Ziro Valley!', '4:5'),
    'karvaan-ziro-valley-summary-post.png'
  );
  assert.equal(
    buildTripSummaryFilename('Jaipur', '1:1'),
    'karvaan-jaipur-summary-square.png'
  );
});
