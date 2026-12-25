import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeGlobeTickGain,
  computeGlobeTickPitchHz,
  evaluateDetentTick,
  GLOBE_DETENT_RADIANS,
  GLOBE_TICK_MIN_INTERVAL_MS,
} from './globeAudioHelpers';

test('evaluateDetentTick emits tick only when crossing detent and respecting cooldown', () => {
  // Small movement below detent step -> no tick
  const tiny = evaluateDetentTick(0.1, 0, 0, 200, 1.5);
  assert.equal(tiny.shouldTick, false);
  assert.equal(tiny.nextAnchorAngle, 0);

  // Crossing one detent with enough elapsed time -> emits tick
  const crossed = evaluateDetentTick(GLOBE_DETENT_RADIANS + 0.05, 0, 0, 150, 6);
  assert.equal(crossed.shouldTick, true);
  assert.ok(Math.abs(crossed.nextAnchorAngle - GLOBE_DETENT_RADIANS) < 1e-6);
  assert.equal(crossed.nextLastTickMs, 150);

  // Crossing another detent inside cooldown -> advances anchor without buzzing
  const fast = evaluateDetentTick(
    GLOBE_DETENT_RADIANS * 2.2,
    crossed.nextAnchorAngle,
    150,
    150 + GLOBE_TICK_MIN_INTERVAL_MS - 10,
    14
  );
  assert.equal(fast.shouldTick, false);
  assert.equal(fast.nextLastTickMs, 150);
  assert.equal(fast.velocityRatio, 1);
  assert.ok(Math.abs(fast.nextAnchorAngle - GLOBE_DETENT_RADIANS * 2) < 1e-6);
});

test('computeGlobeTickPitchHz and gain stay subtle and scale monotonically', () => {
  const pSlow = computeGlobeTickPitchHz(0);
  const pFast = computeGlobeTickPitchHz(1);
  assert.ok(pSlow >= 500 && pFast <= 1100);
  assert.ok(pFast > pSlow);

  const gSlow = computeGlobeTickGain(0);
  const gFast = computeGlobeTickGain(1);
  assert.ok(gSlow >= 0.01 && gFast <= 0.05);
  assert.ok(gFast > gSlow);

  assert.equal(computeGlobeTickPitchHz(-5), pSlow);
  assert.equal(computeGlobeTickGain(99), gFast);
});
