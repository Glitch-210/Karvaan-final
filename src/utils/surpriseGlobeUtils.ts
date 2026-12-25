export interface CartesianPoint {
  x: number;
  y: number;
  z: number;
}

export interface TargetRotation {
  yaw: number;
  pitch: number;
}

export interface GlobeCapabilityInput {
  prefersReducedMotion: boolean;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  webglAvailable: boolean;
}

export type GlobeRenderMode = '3d' | 'fallback';

const DEG_TO_RAD = Math.PI / 180;
const TWO_PI = Math.PI * 2;

/**
 * Converts geographic latitude/longitude (degrees) to a 3D Cartesian point on a
 * sphere using the exact same equirectangular parameterization as Three.js
 * `SphereGeometry` (u: 0..1 -> lng -180..+180, v: 1..0 -> lat +90..-90).
 */
export function latLngToCartesian(
  lat: number,
  lng: number,
  radius = 1
): CartesianPoint {
  const clampedLat = Math.max(-90, Math.min(90, lat));
  const normalizedLng = ((((lng + 180) % 360) + 360) % 360) - 180;

  const u = (normalizedLng + 180) / 360;
  const v = (clampedLat + 90) / 180;

  const phi = u * TWO_PI;
  const theta = (1 - v) * Math.PI;
  const sinTheta = Math.sin(theta);

  return {
    x: -radius * Math.cos(phi) * sinTheta,
    y: radius * Math.cos(theta),
    z: radius * Math.sin(phi) * sinTheta,
  };
}

/**
 * Computes Euler angles (order `'XYZ'`, where yaw around Y applies first and
 * pitch around X applies second) that rotate the globe so `(lat, lng)` faces
 * straight toward the camera positioned on `+Z` (with optional camera elevation
 * angle in radians).
 */
export function computeDestinationTargetRotation(
  lat: number,
  lng: number,
  cameraPitchOffset = 0
): TargetRotation {
  const p = latLngToCartesian(lat, lng, 1);
  const yaw = Math.atan2(-p.x, p.z);
  const horiz = Math.hypot(p.x, p.z);
  const pitch = Math.atan2(p.y, horiz) - cameraPitchOffset;
  return { yaw, pitch };
}

/**
 * Applies rotation order `'XYZ'` (Y rotation first in local space, then X
 * rotation in world space) matching Three.js `Euler(pitch, yaw, 0, 'XYZ')`.
 */
export function applyEulerXYZ(
  point: CartesianPoint,
  pitch: number,
  yaw: number
): CartesianPoint {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const x1 = point.x * cosY + point.z * sinY;
  const y1 = point.y;
  const z1 = -point.x * sinY + point.z * cosY;

  const cosX = Math.cos(pitch);
  const sinX = Math.sin(pitch);
  return {
    x: x1,
    y: y1 * cosX - z1 * sinX,
    z: y1 * sinX + z1 * cosX,
  };
}

/** Returns the shortest signed angular distance from `from` to `to` in `[-π, π]`. */
export function shortestAngleDelta(from: number, to: number): number {
  let diff = (to - from) % TWO_PI;
  if (diff > Math.PI) diff -= TWO_PI;
  if (diff < -Math.PI) diff += TWO_PI;
  return diff;
}

/** Smooth easing curve for spin acceleration and cushioned landing. */
export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/** Smooth deceleration curve used for camera zoom and pin focus arrival. */
export function easeOutQuint(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 5);
}

/**
 * Picks a random destination from `items`, avoiding `lastId` whenever more
 * than one destination is available.
 */
export function pickRandomDestination<T extends { id: string }>(
  items: readonly T[],
  lastId: string | null,
  rng: () => number = Math.random
): T | null {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0];

  const candidates = lastId
    ? items.filter((item) => item.id !== lastId)
    : items;
  const pool = candidates.length > 0 ? candidates : items;
  const raw = rng();
  const safe = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0;
  const index = Math.floor(safe * pool.length);
  return pool[index];
}

/**
 * Determines whether to mount the interactive WebGL 3D globe or fall back to
 * the accessible card-flip experience.
 */
export function detectGlobeCapability(
  input: GlobeCapabilityInput
): GlobeRenderMode {
  if (input.prefersReducedMotion || !input.webglAvailable) {
    return 'fallback';
  }
  if (
    typeof input.hardwareConcurrency === 'number' &&
    input.hardwareConcurrency > 0 &&
    input.hardwareConcurrency <= 2
  ) {
    return 'fallback';
  }
  if (
    typeof input.deviceMemory === 'number' &&
    input.deviceMemory > 0 &&
    input.deviceMemory <= 2
  ) {
    return 'fallback';
  }
  return '3d';
}

/** Formats an estimated INR trip budget cleanly using Indian digit grouping. */
export function formatRupeeBudget(amount: number): string {
  const rounded = Math.max(0, Math.round(amount));
  return `₹${rounded.toLocaleString('en-IN')}`;
}

/** Detects WebGL support safely in browser or non-browser environments. */
export function checkWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

/** Converts degrees to radians. */
export function degToRad(deg: number): number {
  return deg * DEG_TO_RAD;
}
