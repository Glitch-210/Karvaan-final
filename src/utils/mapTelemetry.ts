export interface MapTelemetrySample {
  id: string;
  kind: 'load_time' | 'tile_error';
  mapId: string;
  durationMs?: number;
  code?: string;
  recordedAt: number;
}

const MAX_SAMPLES = 40;
const telemetryBuffer: MapTelemetrySample[] = [];

/**
 * Logs non-PII map load timing (never records GPS coordinates or user data).
 */
export function recordMapLoadTime(mapId: string, durationMs: number): void {
  telemetryBuffer.push({
    id: `load-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'load_time',
    mapId,
    durationMs: Math.round(durationMs),
    recordedAt: Date.now(),
  });
  if (telemetryBuffer.length > MAX_SAMPLES) {
    telemetryBuffer.shift();
  }
}

/**
 * Logs non-PII map tile or style failure events for resilience monitoring.
 */
export function recordMapTileError(mapId: string, code: string): void {
  telemetryBuffer.push({
    id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'tile_error',
    mapId,
    code: code.slice(0, 48),
    recordedAt: Date.now(),
  });
  if (telemetryBuffer.length > MAX_SAMPLES) {
    telemetryBuffer.shift();
  }
}

export function getMapTelemetrySummary(): {
  avgLoadMs: number | null;
  tileErrorCount: number;
} {
  const loads = telemetryBuffer.filter(
    (s) => s.kind === 'load_time' && typeof s.durationMs === 'number'
  );
  const errors = telemetryBuffer.filter((s) => s.kind === 'tile_error');
  const avgLoadMs =
    loads.length > 0
      ? Math.round(
          loads.reduce((acc, s) => acc + (s.durationMs || 0), 0) / loads.length
        )
      : null;
  return { avgLoadMs, tileErrorCount: errors.length };
}
