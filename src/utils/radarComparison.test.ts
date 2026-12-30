import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCHETYPES } from '../data/karvaanData';
import { ArchetypeDistributionStats, AxisScores } from '../types/karvaan';
import {
  buildRadarPolygonPoints,
  computeAxisDeltas,
  computeCommunityAverageScores,
  easeInOutCubic,
  easeOutCubic,
  formatPolygonPoints,
  formatSignedDeltaPct,
  interpolateAxisScores,
  normalizeAxisScores,
  resolvePeerComparisonTarget,
  ZERO_AXIS_SCORES,
} from './radarComparison';

test('normalizeAxisScores handles 0..1 floats, 0..100 percentages, and out-of-range inputs', () => {
  assert.deepEqual(normalizeAxisScores([0.7, 0.25, 0.6, 0.95, 0.5]), [
    0.7, 0.25, 0.6, 0.95, 0.5,
  ]);
  assert.deepEqual(normalizeAxisScores([80, 50, 120, 0, -10]), [
    0.8, 0.5, 1, 0, 0,
  ]);
  assert.deepEqual(normalizeAxisScores(null), [0.5, 0.5, 0.5, 0.5, 0.5]);
});

test('computeCommunityAverageScores weights live Firestore counts when available', () => {
  const stats: ArchetypeDistributionStats = {
    counts: {
      'Culture Cartographer': 0,
      'Solitude Seeker': 3,
      'Adrenaline Nomad': 1,
      'Slow Wanderer': 0,
      'Social Explorer': 0,
      'Luxury Escapist': 0,
      'Flavour Pilgrim': 0,
      'Surprise Me': 0,
    },
    totalCount: 4,
    updatedAtMillis: 1700000000000,
  };

  const solitude = ARCHETYPES['Solitude Seeker'].scores;
  const adrenaline = ARCHETYPES['Adrenaline Nomad'].scores;
  const result = computeCommunityAverageScores(stats);

  assert.equal(result.isLive, true);
  assert.equal(result.sampleCount, 4);
  for (let i = 0; i < 5; i++) {
    const expected = Number(((solitude[i] * 3 + adrenaline[i]) / 4).toFixed(4));
    assert.equal(result.scores[i], expected);
  }
});

test('computeCommunityAverageScores falls back to uniform archetype baseline when stats are empty', () => {
  const fallback = computeCommunityAverageScores(null);
  assert.equal(fallback.isLive, false);
  assert.equal(fallback.sampleCount, 0);
  fallback.scores.forEach((v) => {
    assert.ok(v > 0 && v < 1);
  });
});

test('resolvePeerComparisonTarget returns null for none and canonical scores for archetype mode', () => {
  assert.equal(
    resolvePeerComparisonTarget({
      mode: 'none',
      selectedArchetype: 'Solitude Seeker',
    }),
    null
  );

  const peer = resolvePeerComparisonTarget({
    mode: 'archetype',
    selectedArchetype: 'Adrenaline Nomad',
  });
  assert.ok(peer);
  assert.equal(peer.label, 'Adrenaline Nomad');
  assert.deepEqual(peer.scores, ARCHETYPES['Adrenaline Nomad'].scores);
});

test('interpolateAxisScores smoothly interpolates between vertex arrays across easing curve', () => {
  const from: AxisScores = ZERO_AXIS_SCORES;
  const to: AxisScores = [0.8, 0.4, 0.6, 1.0, 0.2];

  assert.deepEqual(interpolateAxisScores(from, to, 0), from);
  assert.deepEqual(interpolateAxisScores(from, to, 1), to);

  const mid = interpolateAxisScores(from, to, 0.5);
  assert.deepEqual(mid, [0.4, 0.2, 0.3, 0.5, 0.1]);

  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5);

  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
});

test('computeAxisDeltas and buildRadarPolygonPoints stay mathematically consistent', () => {
  const user: AxisScores = [0.82, 0.4, 0.65, 0.9, 0.5];
  const peer: AxisScores = [0.6, 0.7, 0.65, 0.55, 0.8];
  const deltas = computeAxisDeltas(user, peer);

  assert.deepEqual(deltas, [22, -30, 0, 35, -30]);
  assert.equal(formatSignedDeltaPct(deltas[0]), '+22%');
  assert.equal(formatSignedDeltaPct(deltas[1]), '-30%');
  assert.equal(formatSignedDeltaPct(deltas[2]), '0%');

  const angles = [-90, -18, 54, 126, 198].map((deg) => (deg * Math.PI) / 180);
  const pts = buildRadarPolygonPoints(user, { x: 170, y: 142 }, 88, angles);
  assert.equal(pts.length, 5);
  const str = formatPolygonPoints(pts);
  assert.equal(str.split(' ').length, 5);
});
