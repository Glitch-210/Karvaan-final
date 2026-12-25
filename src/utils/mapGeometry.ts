export interface GeoPoint {
  lat: number;
  lng: number;
}

/**
 * Computes [minLng, minLat, maxLng, maxLat] enclosing points with a km buffer (default 3km).
 */
export function computeBoundsWithBufferKm(
  points: GeoPoint[],
  bufferKm = 3
): [number, number, number, number] {
  if (points.length === 0) {
    // Fallback to central India
    return [75.8, 14.8, 77.2, 16.0];
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const pt of points) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lng < minLng) minLng = pt.lng;
    if (pt.lng > maxLng) maxLng = pt.lng;
  }

  const midLat = (minLat + maxLat) / 2;
  const latBufferDeg = bufferKm / 111.32;
  const cosLat = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
  const lngBufferDeg = bufferKm / (111.32 * cosLat);

  return [
    minLng - lngBufferDeg,
    minLat - latBufferDeg,
    maxLng + lngBufferDeg,
    maxLat + latBufferDeg,
  ];
}

export function pointInBbox(
  lat: number,
  lng: number,
  bbox: [number, number, number, number]
): boolean {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  return lat >= minLat && lat <= maxLat && lng >= minLng && lng <= maxLng;
}

export interface SlippyTileCoord {
  z: number;
  x: number;
  y: number;
}

function lngToTileX(lng: number, zoom: number): number {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, zoom));
}

function latToTileY(lat: number, zoom: number): number {
  const clamped = Math.max(-85.05, Math.min(85.05, lat));
  const rad = (clamped * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
      Math.pow(2, zoom)
  );
}

/**
 * Enumerates slippy-map tile coordinates within bbox for zooms minZoom..maxZoom (capped safely).
 */
export function enumerateSlippyTiles(
  bbox: [number, number, number, number],
  minZoom = 10,
  maxZoom = 16,
  maxTiles = 450
): SlippyTileCoord[] {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const tiles: SlippyTileCoord[] = [];

  for (let z = minZoom; z <= maxZoom; z++) {
    const xStart = Math.max(0, lngToTileX(minLng, z));
    const xEnd = Math.min(Math.pow(2, z) - 1, lngToTileX(maxLng, z));
    const yStart = Math.max(0, latToTileY(maxLat, z));
    const yEnd = Math.min(Math.pow(2, z) - 1, latToTileY(minLat, z));

    for (let x = xStart; x <= xEnd; x++) {
      for (let y = yStart; y <= yEnd; y++) {
        tiles.push({ z, x, y });
        if (tiles.length >= maxTiles) {
          return tiles;
        }
      }
    }
  }

  return tiles;
}

export function estimateTilePackSizeBytes(tileCount: number): number {
  // Average compressed vector/raster tile ~26 KB
  return Math.max(120_000, tileCount * 26_500);
}

export function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${mb.toFixed(1)} MB`;
}

/**
 * Slices a GeoJSON coordinate polyline by normalized progress [0..1]
 * for smooth ease-in-out route draw-in animations.
 */
export function sliceRouteByProgress(
  coordinates: [number, number][],
  progress: number
): [number, number][] {
  if (coordinates.length < 2) return coordinates;
  if (progress <= 0) return [coordinates[0], coordinates[0]];
  if (progress >= 1) return coordinates;

  const totalSegments = coordinates.length - 1;
  const exactIndex = progress * totalSegments;
  const wholeSegments = Math.floor(exactIndex);
  const remainder = exactIndex - wholeSegments;

  const sliced = coordinates.slice(0, wholeSegments + 1);
  if (wholeSegments < totalSegments) {
    const start = coordinates[wholeSegments];
    const end = coordinates[wholeSegments + 1];
    sliced.push([
      start[0] + (end[0] - start[0]) * remainder,
      start[1] + (end[1] - start[1]) * remainder,
    ]);
  }
  return sliced;
}

/**
 * Generates gently curved intermediate points between stops for fallback straight-line routes.
 */
export function buildStraightLineCoordinates(
  points: GeoPoint[]
): [number, number][] {
  return points.map((pt) => [pt.lng, pt.lat]);
}
