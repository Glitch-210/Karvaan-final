/**
 * Pure math helpers for procedural terracotta globe detent ticks and
 * velocity-responsive audio feedback. Kept framework- and DOM-free for fast
 * unit testing.
 */

export const GLOBE_DETENT_RADIANS = (20 * Math.PI) / 180; // ~20° per ceramic tick
export const GLOBE_TICK_MIN_INTERVAL_MS = 48; // Prevent harsh buzz at fast spin

export interface DetentTickResult {
  shouldTick: boolean;
  nextAnchorAngle: number;
  nextLastTickMs: number;
  velocityRatio: number;
}

/**
 * Evaluates whether rotating the globe to `currentAngle` crossed a ceramic
 * detent notch and respects the minimum spacing interval.
 */
export function evaluateDetentTick(
  currentAngle: number,
  anchorAngle: number,
  lastTickMs: number,
  nowMs: number,
  angularSpeedRadPerSec: number,
  detentStepRad: number = GLOBE_DETENT_RADIANS,
  minIntervalMs: number = GLOBE_TICK_MIN_INTERVAL_MS
): DetentTickResult {
  const delta = Math.abs(currentAngle - anchorAngle);
  if (delta < detentStepRad) {
    return {
      shouldTick: false,
      nextAnchorAngle: anchorAngle,
      nextLastTickMs: lastTickMs,
      velocityRatio: clamp01(angularSpeedRadPerSec / 12),
    };
  }

  // Advance anchor cleanly to avoid bursty catch-up ticks
  const steps = Math.floor(delta / detentStepRad);
  const direction = currentAngle >= anchorAngle ? 1 : -1;
  const nextAnchor = anchorAngle + direction * steps * detentStepRad;

  if (nowMs - lastTickMs < minIntervalMs) {
    return {
      shouldTick: false,
      nextAnchorAngle: nextAnchor,
      nextLastTickMs: lastTickMs,
      velocityRatio: clamp01(angularSpeedRadPerSec / 12),
    };
  }

  return {
    shouldTick: true,
    nextAnchorAngle: nextAnchor,
    nextLastTickMs: nowMs,
    velocityRatio: clamp01(angularSpeedRadPerSec / 12),
  };
}

/** Maps normalized spin speed [0..1] to a subtle ceramic-wood tick pitch (Hz). */
export function computeGlobeTickPitchHz(velocityRatio: number): number {
  const v = clamp01(velocityRatio);
  return 620 + v * 360;
}

/** Maps normalized spin speed [0..1] to a gentle, non-fatiguing peak gain. */
export function computeGlobeTickGain(velocityRatio: number): number {
  const v = clamp01(velocityRatio);
  return 0.018 + v * 0.024;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
