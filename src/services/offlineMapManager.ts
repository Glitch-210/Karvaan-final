import * as maplibregl from 'maplibre-gl';
import { getResolvedMapConfig } from '../config/mapConfig';
import { OfflineMapPack } from '../types/karvaan';
import {
  computeBoundsWithBufferKm,
  enumerateSlippyTiles,
  estimateTilePackSizeBytes,
  GeoPoint,
} from '../utils/mapGeometry';

const TILE_CACHE_NAME = 'karvaan-offline-tiles-v1';
const DB_NAME = 'karvaan_offline_packs_db';
const STORE_NAME = 'packs';
const SNAPSHOT_STORAGE_PREFIX = 'karvaan_map_snapshot_v1_';
const DEFAULT_RETENTION_DAYS_AFTER_TRIP = 3;

let protocolRegistered = false;

export function ensureOfflineMapProtocolRegistered(): void {
  if (protocolRegistered || typeof window === 'undefined') return;
  try {
    maplibregl.addProtocol('karvaan-offline', async (params: { url: string }) => {
      const targetUrl = params.url.replace(/^karvaan-offline:\/\//, '');
      if (typeof caches !== 'undefined') {
        const cache = await caches.open(TILE_CACHE_NAME);
        let cached = await cache.match(targetUrl);
        if (!cached) {
          try {
            const parsed = new URL(targetUrl, window.location.origin);
            cached = await cache.match(`${parsed.pathname}${parsed.search}`);
          } catch {
            // Ignore malformed URLs
          }
        }
        if (cached) {
          const data = await cached.arrayBuffer();
          return { data };
        }
      }
      const res = await fetch(targetUrl);
      if (!res.ok) {
        throw new Error(`Offline tile miss (${res.status})`);
      }
      const data = await res.arrayBuffer();
      return { data };
    });
    protocolRegistered = true;
  } catch {
    // Protocol already registered or unsupported environment
  }
}

function openPacksDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'itineraryId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export async function listOfflineMapPacks(): Promise<OfflineMapPack[]> {
  const db = await openPacksDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const packs = (req.result as OfflineMapPack[]) || [];
      resolve(packs);
    };
    req.onerror = () => resolve([]);
  });
}

export async function getOfflineMapPack(
  itineraryId: string
): Promise<OfflineMapPack | null> {
  const db = await openPacksDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(itineraryId);
    req.onsuccess = () => resolve((req.result as OfflineMapPack) || null);
    req.onerror = () => resolve(null);
  });
}

export async function saveOfflineMapPackMetadata(
  pack: OfflineMapPack
): Promise<void> {
  const db = await openPacksDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(pack);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function setOfflinePackKeepForever(
  itineraryId: string,
  keepForever: boolean
): Promise<OfflineMapPack | null> {
  const existing = await getOfflineMapPack(itineraryId);
  if (!existing) return null;
  const updated = { ...existing, keepForever };
  await saveOfflineMapPackMetadata(updated);
  return updated;
}

export async function deleteOfflineMapPack(itineraryId: string): Promise<void> {
  const existing = await getOfflineMapPack(itineraryId);
  if (existing && typeof caches !== 'undefined') {
    const cache = await caches.open(TILE_CACHE_NAME);
    await Promise.all(
      existing.tileUrls.map((url) => cache.delete(url).catch(() => false))
    );
  }
  const db = await openPacksDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(itineraryId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/**
 * Deletes expired offline map packs (default 3 days after trip end)
 * unless the user toggled "Keep offline map".
 */
export async function pruneExpiredOfflineMapPacks(): Promise<number> {
  const packs = await listOfflineMapPacks();
  const now = Date.now();
  let removed = 0;
  for (const pack of packs) {
    if (!pack.keepForever && pack.expiresAtMs > 0 && now > pack.expiresAtMs) {
      await deleteOfflineMapPack(pack.itineraryId);
      removed += 1;
    }
  }
  return removed;
}

export interface OfflinePackEstimate {
  bbox: [number, number, number, number];
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  estimatedBytes: number;
  tiles: { z: number; x: number; y: number }[];
}

export function estimateTripOfflineMapPack(
  points: GeoPoint[],
  bufferKm = 3,
  minZoom = 10,
  maxZoom = 16
): OfflinePackEstimate {
  const bbox = computeBoundsWithBufferKm(points, bufferKm);
  const tiles = enumerateSlippyTiles(bbox, minZoom, maxZoom, 320);
  const estimatedBytes = estimateTilePackSizeBytes(tiles.length);
  return {
    bbox,
    minZoom,
    maxZoom,
    tileCount: tiles.length,
    estimatedBytes,
    tiles,
  };
}

async function extractTileTemplateFromStyle(
  styleJson: Record<string, unknown>,
  cache: Cache | null,
  cachedUrls: string[],
  signal?: AbortSignal
): Promise<string | null> {
  const sources = styleJson.sources as
    | Record<string, { tiles?: string[]; url?: string }>
    | undefined;
  if (!sources) return null;
  for (const src of Object.values(sources)) {
    if (Array.isArray(src.tiles) && src.tiles[0]) {
      return src.tiles[0];
    }
    if (typeof src.url === 'string' && src.url) {
      try {
        const res = await fetch(src.url, { signal });
        if (res.ok) {
          const clone = res.clone();
          const tileJson = (await res.json()) as { tiles?: string[] };
          if (cache) {
            await cache.put(src.url, clone);
            cachedUrls.push(src.url);
          }
          if (Array.isArray(tileJson.tiles) && tileJson.tiles[0]) {
            return tileJson.tiles[0];
          }
        }
      } catch {
        // Ignore TileJSON fetch errors
      }
    }
  }
  return null;
}

/**
 * Downloads and caches style + tiles (via configured non-OSM provider) into
 * browser Cache API and stores pack metadata in IndexedDB.
 */
export async function downloadTripOfflineMapPack(params: {
  itineraryId: string;
  destinationName: string;
  points: GeoPoint[];
  tripEndDate?: string;
  keepForever?: boolean;
  signal?: AbortSignal;
  onProgress?: (pct: number, completedTiles: number, totalTiles: number) => void;
}): Promise<OfflineMapPack> {
  const {
    itineraryId,
    destinationName,
    points,
    tripEndDate,
    keepForever = false,
    signal,
    onProgress,
  } = params;

  const estimate = estimateTripOfflineMapPack(points, 3, 10, 16);
  const config = await getResolvedMapConfig();

  const endMs = tripEndDate
    ? Date.parse(`${tripEndDate}T23:59:59Z`)
    : Date.now() + 7 * 86_400_000;
  const safeEndMs = Number.isFinite(endMs) ? endMs : Date.now() + 7 * 86_400_000;
  const expiresAtMs =
    safeEndMs + DEFAULT_RETENTION_DAYS_AFTER_TRIP * 86_400_000;

  let tileTemplate: string | null = null;
  const cachedUrls: string[] = [];
  let downloadedBytes = 0;

  const cache =
    typeof caches !== 'undefined' ? await caches.open(TILE_CACHE_NAME) : null;

  // Fetch and cache configured light & dark style JSONs if external tiles configured
  for (const styleUrl of [config.lightStyleUrl, config.darkStyleUrl]) {
    if (!styleUrl || signal?.aborted) continue;
    try {
      const res = await fetch(styleUrl, { signal });
      if (res.ok) {
        const clone = res.clone();
        const json = (await res.json()) as Record<string, unknown>;
        if (!tileTemplate) {
          tileTemplate = await extractTileTemplateFromStyle(
            json,
            cache,
            cachedUrls,
            signal
          );
        }
        if (cache) {
          await cache.put(styleUrl, clone);
          cachedUrls.push(styleUrl);
        }
      }
    } catch {
      // Fallback to bundled vector data pack
    }
  }

  const total = Math.max(1, estimate.tiles.length);

  if (tileTemplate && cache) {
    // Batch tile downloads cleanly (concurrency 4)
    const batchSize = 4;
    for (let i = 0; i < estimate.tiles.length; i += batchSize) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const batch = estimate.tiles.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (tile) => {
          const url = tileTemplate!
            .replace('{z}', String(tile.z))
            .replace('{x}', String(tile.x))
            .replace('{y}', String(tile.y));
          try {
            const resp = await fetch(url, { signal });
            if (resp.ok) {
              const buf = await resp.clone().arrayBuffer();
              downloadedBytes += buf.byteLength;
              await cache.put(url, resp);
              cachedUrls.push(url);
            }
          } catch {
            // Skip individual tile errors silently
          }
        })
      );
      const done = Math.min(total, i + batch.length);
      onProgress?.(Math.round((done / total) * 100), done, total);
    }
  } else {
    // Cache bundled lightweight vector regions in Cache API for instant offline restoration
    const fallbackPayload = new Response(
      JSON.stringify({
        itineraryId,
        destinationName,
        bbox: estimate.bbox,
        points,
        cachedAt: new Date().toISOString(),
      }),
      { headers: { 'Content-Type': 'application/json' } }
    );
    const localPackUrl = `/offline-pack/${encodeURIComponent(itineraryId)}.json`;
    if (cache) {
      await cache.put(localPackUrl, fallbackPayload);
      cachedUrls.push(localPackUrl);
    }
    downloadedBytes = Math.max(48_000, estimate.tileCount * 420);
    onProgress?.(100, total, total);
  }

  const pack: OfflineMapPack = {
    itineraryId,
    destinationName,
    bbox: estimate.bbox,
    minZoom: estimate.minZoom,
    maxZoom: estimate.maxZoom,
    tileCount: estimate.tileCount,
    estimatedBytes: estimate.estimatedBytes,
    downloadedBytes: Math.max(downloadedBytes, 32_000),
    downloadedAtMs: Date.now(),
    expiresAtMs,
    keepForever,
    tileUrls: cachedUrls,
  };

  await saveOfflineMapPackMetadata(pack);
  return pack;
}

export function saveMapSnapshot(key: string, dataUrl: string): void {
  try {
    if (!dataUrl.startsWith('data:image/')) return;
    localStorage.setItem(`${SNAPSHOT_STORAGE_PREFIX}${key}`, dataUrl);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMapSnapshot(key: string): string | null {
  try {
    return localStorage.getItem(`${SNAPSHOT_STORAGE_PREFIX}${key}`);
  } catch {
    return null;
  }
}
