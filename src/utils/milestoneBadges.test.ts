import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBadgeBackStats,
  computeHaversineKm,
  evaluateCatchUpMilestones,
  formatDistanceFromKm,
  generateUniqueBadgeSerial,
  MILESTONE_BADGE_CONFIGS,
  resolveNormalizedMilestoneType,
  sampleSpinRotation,
} from '../config/milestoneBadges';
import { PassportStamp } from '../types/karvaan';

test('milestone config defines WANDERER (50), RANGER (100), LEGEND (200) with shelf escalation', () => {
  assert.equal(MILESTONE_BADGE_CONFIGS.length, 3);
  assert.deepEqual(
    MILESTONE_BADGE_CONFIGS.map((c) => [c.tier, c.badgeType, c.name, c.threshold, c.statusLabel]),
    [
      [1, 'wanderer', 'WANDERER', 50, 'EARNED'],
      [2, 'ranger', 'RANGER', 100, 'PRESTIGIOUS'],
      [3, 'legend', 'LEGEND', 200, 'LEGENDARY'],
    ]
  );
  assert.deepEqual(
    MILESTONE_BADGE_CONFIGS.map((c) => c.animatedLayerCount),
    [1, 2, 4]
  );
  assert.deepEqual(
    MILESTONE_BADGE_CONFIGS.map((c) => c.shelfScale),
    [1.0, 1.05, 1.1]
  );
});

test('every tier has valid chronological audio cue sheets with 200ms silence gap', () => {
  for (const cfg of MILESTONE_BADGE_CONFIGS) {
    assert.equal(cfg.timings.stage2EndMs - cfg.timings.freezeStartMs, 200);
    const hasSilence = cfg.soundBrief.cueSheet.some((c) => c.stem === 'silence');
    assert.equal(hasSilence, true, `${cfg.name} missing silence cue`);
    const serial = generateUniqueBadgeSerial('user_test', cfg.tier);
    assert.match(serial, /^No\. \d{6}$/);
  }
});

test('sampleSpinRotation produces tier-specific 360 spins and 250ms slow-mo window', () => {
  // Wanderer settles at 1 full turn
  const wEnd = sampleSpinRotation(1, MILESTONE_BADGE_CONFIGS[0].timings.spinDurationMs);
  assert.ok(Math.abs(wEnd.rotYRad - Math.PI * 2) < 0.01);
  const wSlow = sampleSpinRotation(1, 560);
  assert.equal(wSlow.inSlowMo, true);

  // Ranger tilts up to ~15deg X mid-spin and settles at 0
  const rMid = sampleSpinRotation(2, 875);
  assert.ok(rMid.rotXRad > 0.22 && rMid.rotXRad < 0.3);
  const rEnd = sampleSpinRotation(2, MILESTONE_BADGE_CONFIGS[1].timings.spinDurationMs);
  assert.ok(Math.abs(rEnd.rotXRad) < 0.01);

  // Legend performs 2 full Y turns + 360deg X barrel roll + 250ms slow-mo
  const lSlow = sampleSpinRotation(3, 1250);
  assert.equal(lSlow.inSlowMo, true);
  const lEnd = sampleSpinRotation(3, MILESTONE_BADGE_CONFIGS[2].timings.spinDurationMs);
  assert.ok(Math.abs(lEnd.rotYRad - Math.PI * 4) < 0.02);
  assert.ok(Math.abs(lEnd.rotXRad - Math.PI * 2) < 0.02);
  assert.ok(lEnd.motionBlurPx <= 2.8);
});

test('resolveNormalizedMilestoneType migrates legacy records cleanly by tier/threshold', () => {
  assert.deepEqual(resolveNormalizedMilestoneType('wanderer'), {
    badgeType: 'wanderer',
    tier: 1,
  });
  assert.deepEqual(resolveNormalizedMilestoneType('legacy_tier', 2), {
    badgeType: 'ranger',
    tier: 2,
  });
  assert.deepEqual(resolveNormalizedMilestoneType('legacy_unknown', undefined, 200), {
    badgeType: 'legend',
    tier: 3,
  });
  assert.deepEqual(resolveNormalizedMilestoneType('city_explorer'), {
    badgeType: 'city_explorer',
  });
});

test('computeBadgeBackStats calculates distance, respects units, and hides empty stats', () => {
  const empty = computeBadgeBackStats([]);
  assert.equal(empty.totalStamps, 0);
  assert.equal(empty.distanceKm, 0);
  assert.equal(empty.rarityPercent, null);
  assert.equal(formatDistanceFromKm(0, 'km'), '');

  const km = computeHaversineKm(
    { lat: 26.9124, lng: 75.7873 }, // Jaipur
    { lat: 25.3176, lng: 82.9739 }  // Varanasi
  );
  assert.ok(km > 700 && km < 800);
  assert.ok(formatDistanceFromKm(km, 'km').endsWith('km'));
  assert.ok(formatDistanceFromKm(km, 'mi').endsWith('mi'));

  const stamps: PassportStamp[] = [
    {
      id: 's1',
      user_id: 'u1',
      place_id: 'p1',
      place_name: 'Hawa Mahal',
      city: 'Jaipur',
      timestamp: '2026-10-01T08:00:00Z',
      verified: true,
      stamp_type: 'postmark',
      rarity: 'rare',
      rarity_title: 'Sunrise Chaser',
      category: 'Culture',
      rotation: 0,
      status: 'visited',
    },
    {
      id: 's2',
      user_id: 'u1',
      place_id: 'p2',
      place_name: 'Dashashwamedh Ghat',
      city: 'Varanasi',
      timestamp: '2026-10-05T18:00:00Z',
      verified: true,
      stamp_type: 'immigration',
      rarity: 'common',
      category: 'Culture',
      rotation: 2,
      status: 'visited',
    },
  ];

  const stats = computeBadgeBackStats(stamps, 'Culture Cartographer', {
    rarityPercent: null,
  });
  assert.equal(stats.totalStamps, 2);
  assert.equal(stats.citiesVisited, 2);
  assert.equal(stats.countriesVisited, 1);
  assert.equal(stats.rarestStampTitle, 'Hawa Mahal');
  assert.equal(stats.favoriteCategory, 'Culture');
  assert.equal(stats.routePoints.length, 2);
  assert.equal(stats.rarityPercent, null);
});

test('evaluateCatchUpMilestones queues crossed thresholds lowest tier first', () => {
  const crossed = evaluateCatchUpMilestones(120, []);
  assert.deepEqual(
    crossed.map((c) => c.badgeType),
    ['wanderer', 'ranger']
  );

  const alreadyHasTier1 = evaluateCatchUpMilestones(210, [
    {
      id: 'b1',
      user_id: 'u1',
      badge_type: 'wanderer',
      title: 'WANDERER',
      tier: 1,
      unlocked_at: '2026-10-01T00:00:00Z',
    },
  ]);
  assert.deepEqual(
    alreadyHasTier1.map((c) => c.badgeType),
    ['ranger', 'legend']
  );
});
