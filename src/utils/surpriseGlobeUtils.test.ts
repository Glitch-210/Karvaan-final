import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyEulerXYZ,
  computeDestinationTargetRotation,
  detectGlobeCapability,
  easeInOutCubic,
  easeOutQuint,
  formatRupeeBudget,
  latLngToCartesian,
  pickRandomDestination,
  shortestAngleDelta,
} from './surpriseGlobeUtils';

test('latLngToCartesian preserves sphere radius and matches poles', () => {
  const north = latLngToCartesian(90, 0, 1.5);
  assert.ok(Math.abs(north.y - 1.5) < 1e-6);
  assert.ok(Math.hypot(north.x, north.z) < 1e-6);

  const south = latLngToCartesian(-90, 40, 2);
  assert.ok(Math.abs(south.y + 2) < 1e-6);
  assert.ok(Math.hypot(south.x, south.z) < 1e-6);

  const hampi = latLngToCartesian(15.335, 76.46, 1);
  const len = Math.hypot(hampi.x, hampi.y, hampi.z);
  assert.ok(Math.abs(len - 1) < 1e-6);
});

test('computeDestinationTargetRotation turns every Karvaan destination to face +Z', () => {
  const coords = [
    { name: 'hampi', lat: 15.335, lng: 76.46 },
    { name: 'ziro', lat: 27.5449, lng: 93.8196 },
    { name: 'gokarna', lat: 14.5479, lng: 74.3188 },
    { name: 'spiti', lat: 32.2461, lng: 78.0349 },
    { name: 'kerala', lat: 9.4981, lng: 76.3388 },
    { name: 'udaipur', lat: 24.5854, lng: 73.7125 },
  ];

  for (const c of coords) {
    const point = latLngToCartesian(c.lat, c.lng, 1);
    const { yaw, pitch } = computeDestinationTargetRotation(c.lat, c.lng, 0);
    const rotated = applyEulerXYZ(point, pitch, yaw);
    assert.ok(
      Math.abs(rotated.x) < 1e-5,
      `${c.name} x should align near 0, got ${rotated.x}`
    );
    assert.ok(
      Math.abs(rotated.y) < 1e-5,
      `${c.name} y should align near 0, got ${rotated.y}`
    );
    assert.ok(
      Math.abs(rotated.z - 1) < 1e-5,
      `${c.name} z should face +1, got ${rotated.z}`
    );
  }
});

test('shortestAngleDelta wraps across ±π', () => {
  const d1 = shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
  assert.ok(Math.abs(d1 - 0.2) < 1e-6);

  const d2 = shortestAngleDelta(-Math.PI + 0.1, Math.PI - 0.1);
  assert.ok(Math.abs(d2 + 0.2) < 1e-6);
});

test('pickRandomDestination never repeats the previous destination', () => {
  const items = [{ id: 'hampi' }, { id: 'ziro' }, { id: 'spiti' }];
  let last: string | null = null;
  let step = 0;
  const rng = () => {
    step += 1;
    return (step * 0.37) % 1;
  };

  for (let i = 0; i < 40; i += 1) {
    const pick: { id: string } | null = pickRandomDestination(items, last, rng);
    assert.ok(pick);
    if (last !== null) {
      assert.notEqual(pick.id, last);
    }
    last = pick.id;
  }

  assert.equal(pickRandomDestination([], 'hampi'), null);
  assert.deepEqual(pickRandomDestination([{ id: 'only' }], 'only'), {
    id: 'only',
  });
});

test('detectGlobeCapability switches to fallback for reduced motion or low-end devices', () => {
  assert.equal(
    detectGlobeCapability({
      prefersReducedMotion: false,
      hardwareConcurrency: 8,
      deviceMemory: 8,
      webglAvailable: true,
    }),
    '3d'
  );
  assert.equal(
    detectGlobeCapability({
      prefersReducedMotion: true,
      hardwareConcurrency: 8,
      deviceMemory: 8,
      webglAvailable: true,
    }),
    'fallback'
  );
  assert.equal(
    detectGlobeCapability({
      prefersReducedMotion: false,
      hardwareConcurrency: 2,
      deviceMemory: 8,
      webglAvailable: true,
    }),
    'fallback'
  );
  assert.equal(
    detectGlobeCapability({
      prefersReducedMotion: false,
      hardwareConcurrency: 8,
      deviceMemory: 2,
      webglAvailable: true,
    }),
    'fallback'
  );
  assert.equal(
    detectGlobeCapability({
      prefersReducedMotion: false,
      hardwareConcurrency: 8,
      deviceMemory: 8,
      webglAvailable: false,
    }),
    'fallback'
  );
});

test('easing functions bound neatly to [0, 1] and formatRupeeBudget uses INR grouping', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(easeOutQuint(0), 0);
  assert.equal(easeOutQuint(1), 1);
  assert.ok(easeInOutCubic(0.5) === 0.5);
  assert.equal(formatRupeeBudget(14500), '₹14,500');
  assert.equal(formatRupeeBudget(125000), '₹1,25,000');
});
