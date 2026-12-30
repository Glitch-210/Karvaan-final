import type {
  GeoJSONSource,
  LngLatBoundsLike,
  Map as MapLibreMap,
  MapMouseEvent,
  StyleSpecification,
} from 'maplibre-gl';

type GeoJSONSourceData = Parameters<GeoJSONSource['setData']>[0];
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getMapThemePreference,
  getResolvedMapConfig,
  ResolvedMapConfig,
  resolveEffectiveMapTheme,
  setMapThemePreference,
  subscribeMapThemePreference,
} from '../../config/mapConfig';
import {
  absolutizeStyleUrls,
  applyKarvaanPaletteToStyle,
  getBundledFallbackStyle,
} from '../../config/mapStyles';
import {
  ensureOfflineMapProtocolRegistered,
  loadMapSnapshot,
  saveMapSnapshot,
} from '../../services/offlineMapManager';
import {
  MapThemePreference,
  StampCategory,
  TravelMapMarker,
  TravelMapRoute,
} from '../../types/karvaan';
import { sliceRouteByProgress } from '../../utils/mapGeometry';
import { recordMapLoadTime, recordMapTileError } from '../../utils/mapTelemetry';
import { STAMP_CATEGORY_META } from '../../utils/passportUtils';

export interface TravelMapUserLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  heading?: number | null;
}

export interface TravelMapProps {
  id?: string;
  center?: { lat: number; lng: number };
  zoom?: number;
  bounds?: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  focusPoint?: { lat: number; lng: number } | null;
  markers: TravelMapMarker[];
  route?: TravelMapRoute | null;
  previousRoute?: TravelMapRoute | null;
  rerouteAnimating?: boolean;
  showUserLocation?: boolean;
  userLocation?: TravelMapUserLocation | null;
  onMarkerPress?: (markerId: string) => void;
  onMapPress?: (coords: { lat: number; lng: number }) => void;
  onRegionChange?: (bounds: [number, number, number, number]) => void;
  mode?: 'interactive' | 'static';
  themeMode?: MapThemePreference;
  onThemeModeChange?: (mode: MapThemePreference) => void;
  showThemeToggle?: boolean;
  isOffline?: boolean;
  snapshotKey?: string;
  heightClassName?: string;
  padding?: number | { top: number; right: number; bottom: number; left: number };
  reducedMotion?: boolean;
  overlayTopLeft?: React.ReactNode;
  overlayTopRight?: React.ReactNode;
  overlayBottomLeft?: React.ReactNode;
  className?: string;
}

const DEFAULT_INDIA_CENTER: [number, number] = [76.46, 15.335];

const ROUTE_PREV_SRC = 'karvaan-prev-route-src';
const ROUTE_PREV_LAYER = 'karvaan-prev-route-line';
const ROUTE_SRC = 'karvaan-route-src';
const ROUTE_CASING_LAYER = 'karvaan-route-casing';
const ROUTE_LINE_LAYER = 'karvaan-route-line';
const ROUTE_ARROWS_LAYER = 'karvaan-route-arrows';

const STOPS_SRC = 'karvaan-stops-src';
const STOPS_CLUSTER_LAYER = 'karvaan-stops-clusters';
const STOPS_PULSE_LAYER = 'karvaan-stops-pulse';
const STOPS_SYMBOL_LAYER = 'karvaan-stops-symbols';

const GHOST_SRC = 'karvaan-ghost-src';
const GHOST_HALO_LAYER = 'karvaan-ghost-halo';
const GHOST_SYMBOL_LAYER = 'karvaan-ghost-symbols';

const TRIBE_SRC = 'karvaan-tribe-src';
const TRIBE_SYMBOL_LAYER = 'karvaan-tribe-symbols';

const USER_SRC = 'karvaan-user-src';
const USER_ACCURACY_LAYER = 'karvaan-user-accuracy';
const USER_HEADING_LAYER = 'karvaan-user-heading';
const USER_DOT_LAYER = 'karvaan-user-dot';

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function getCategoryColor(cat: StampCategory): string {
  return STAMP_CATEGORY_META[cat]?.hex || '#EA580C';
}

function ensureArrowImage(map: MapLibreMap): void {
  if (map.hasImage('karvaan-route-arrow')) return;
  const size = 28;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(7, 6);
  ctx.lineTo(22, 14);
  ctx.lineTo(7, 22);
  ctx.lineTo(11, 14);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#9C4500';
  ctx.stroke();

  const imgData = ctx.getImageData(0, 0, size, size);
  map.addImage('karvaan-route-arrow', {
    width: size,
    height: size,
    data: new Uint8Array(imgData.data.buffer),
  });
}

function ensureHeadingImage(map: MapLibreMap): void {
  if (map.hasImage('karvaan-user-cone')) return;
  const size = 36;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const grad = ctx.createLinearGradient(18, 18, 18, 2);
  grad.addColorStop(0, 'rgba(37, 99, 235, 0.55)');
  grad.addColorStop(1, 'rgba(37, 99, 235, 0.0)');
  ctx.beginPath();
  ctx.moveTo(18, 18);
  ctx.lineTo(7, 2);
  ctx.lineTo(29, 2);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  const imgData = ctx.getImageData(0, 0, size, size);
  map.addImage('karvaan-user-cone', {
    width: size,
    height: size,
    data: new Uint8Array(imgData.data.buffer),
  });
}

function ensureClusterIcons(map: MapLibreMap): void {
  const counts = ['8', '9', '10', '12', '15', '20', '30', '50+'];
  for (const label of counts) {
    const id = `karvaan-cluster-${label}`;
    if (map.hasImage(id)) continue;
    const size = 76;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    // Soft outer ring
    ctx.beginPath();
    ctx.arc(38, 38, 33, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 122, 26, 0.24)';
    ctx.fill();

    // Core cluster circle
    ctx.beginPath();
    ctx.arc(38, 38, 25, 0, Math.PI * 2);
    ctx.fillStyle = '#9C4500';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 38, 39);

    const imgData = ctx.getImageData(0, 0, size, size);
    map.addImage(
      id,
      { width: size, height: size, data: new Uint8Array(imgData.data.buffer) },
      { pixelRatio: 2 }
    );
  }
}

function getMarkerSpriteId(m: TravelMapMarker, label: string): string {
  const safeLabel = label.replace(/[^a-zA-Z0-9+]/g, '_');
  return `karvaan-pin-${m.state}-${m.category}-${safeLabel}-${m.badgeCount ?? 0}`;
}

function ensureMarkerSprites(
  map: MapLibreMap,
  markers: TravelMapMarker[]
): void {
  let stopNum = 0;
  let ghostNum = 0;

  for (const m of markers) {
    const label =
      m.state === 'ghost'
        ? m.label || String.fromCharCode(65 + ghostNum++)
        : m.state === 'tribe'
          ? String(m.badgeCount ?? 12)
          : m.label || String(++stopNum);

    const iconId = getMarkerSpriteId(m, label);
    if (map.hasImage(iconId)) continue;

    const size = 84;
    const cx = 42;
    const cy = 44;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    const catColor = getCategoryColor(m.category);

    if (m.state === 'ghost') {
      ctx.globalAlpha = m.opacity ?? 0.68;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fillStyle = catColor;
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 3), cx, cy + 1);
    } else if (m.state === 'tribe') {
      // Tag-colored rounded pill-dot with count ("12 stamped")
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.fillStyle = catColor;
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#FEF3C7';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 3), cx, cy + 1);
    } else if (m.state === 'skipped') {
      ctx.beginPath();
      ctx.arc(cx, cy, 23, 0, Math.PI * 2);
      ctx.fillStyle = '#9CA3AF';
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#4B5563';
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 3), cx, cy + 1);
    } else {
      // Upcoming / Visited / Closed
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fillStyle = m.state === 'closed' ? '#D97706' : catColor;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 21px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.state === 'visited' ? '✓' : label.slice(0, 3), cx, cy + 1);

      // Visited: small passport-stamp corner accent
      if (m.state === 'visited') {
        ctx.beginPath();
        ctx.arc(cx + 18, cy - 18, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#15803D';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 18, cy - 18, 5, 0, Math.PI * 2);
        ctx.strokeStyle = '#DCFCE7';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Closed: amber warning badge (!)
      if (m.state === 'closed') {
        ctx.beginPath();
        ctx.arc(cx + 18, cy - 18, 11, 0, Math.PI * 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.fillStyle = '#1D1B19';
        ctx.font = '900 14px system-ui, -apple-system, sans-serif';
        ctx.fillText('!', cx + 18, cy - 17);
      }
    }

    const imgData = ctx.getImageData(0, 0, size, size);
    map.addImage(
      iconId,
      { width: size, height: size, data: new Uint8Array(imgData.data.buffer) },
      { pixelRatio: 2 }
    );
  }
}

function emptyFeatureCollection(): GeoJSONSourceData {
  return { type: 'FeatureCollection', features: [] };
}

function buildStopsGeoJson(
  markers: TravelMapMarker[],
  revealFactor = 1
): GeoJSONSourceData {
  const itineraryMarkers = markers.filter(
    (m) => m.state !== 'ghost' && m.state !== 'tribe'
  );
  return {
    type: 'FeatureCollection',
    features: itineraryMarkers.map((m, idx) => {
      const label = m.label || String(idx + 1);
      const staggerRatio =
        revealFactor >= 1
          ? 1
          : Math.max(0, Math.min(1, revealFactor * 1.45 - idx * 0.055));
      return {
        type: 'Feature',
        id: m.id,
        geometry: {
          type: 'Point',
          coordinates: [m.lng, m.lat],
        },
        properties: {
          id: m.id,
          iconId: getMarkerSpriteId(m, label),
          state: m.state,
          color: getCategoryColor(m.category),
          selected: Boolean(m.selected),
          pulsing: Boolean(m.pulsing),
          animScale: staggerRatio < 1 ? 0.78 + staggerRatio * 0.25 : 1,
          animOpacity: staggerRatio < 1 ? 0.75 + staggerRatio * 0.25 : 1,
        },
      };
    }),
  };
}

function buildGhostGeoJson(markers: TravelMapMarker[]): GeoJSONSourceData {
  const ghosts = markers.filter((m) => m.state === 'ghost');
  return {
    type: 'FeatureCollection',
    features: ghosts.map((m, idx) => {
      const label = m.label || String.fromCharCode(65 + idx);
      return {
        type: 'Feature',
        id: m.id,
        geometry: {
          type: 'Point',
          coordinates: [m.lng, m.lat],
        },
        properties: {
          id: m.id,
          iconId: getMarkerSpriteId(m, label),
          color: getCategoryColor(m.category),
          selected: Boolean(m.selected),
          opacity: m.opacity ?? 0.68,
        },
      };
    }),
  };
}

function buildTribeGeoJson(markers: TravelMapMarker[]): GeoJSONSourceData {
  const tribes = markers.filter((m) => m.state === 'tribe');
  return {
    type: 'FeatureCollection',
    features: tribes.map((m) => {
      const label = String(m.badgeCount ?? 12);
      return {
        type: 'Feature',
        id: m.id,
        geometry: {
          type: 'Point',
          coordinates: [m.lng, m.lat],
        },
        properties: {
          id: m.id,
          iconId: getMarkerSpriteId(m, label),
          selected: Boolean(m.selected),
        },
      };
    }),
  };
}

function buildUserGeoJson(
  userLocation: TravelMapUserLocation | null | undefined,
  show: boolean
): GeoJSONSourceData {
  if (!show || !userLocation) return emptyFeatureCollection();
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [userLocation.lng, userLocation.lat],
        },
        properties: {
          accuracyPx: Math.max(
            18,
            Math.min(48, Math.round((userLocation.accuracy ?? 45) / 3))
          ),
          heading:
            typeof userLocation.heading === 'number' &&
            Number.isFinite(userLocation.heading)
              ? userLocation.heading
              : 0,
          hasHeading:
            typeof userLocation.heading === 'number' &&
            Number.isFinite(userLocation.heading),
        },
      },
    ],
  };
}

function buildLineGeoJson(
  coordinates: [number, number][] | undefined | null
): GeoJSONSourceData {
  if (!coordinates || coordinates.length < 2) return emptyFeatureCollection();
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates,
        },
        properties: {},
      },
    ],
  };
}

export const TravelMap: React.FC<TravelMapProps> = ({
  id = 'karvaan-travel-map',
  center,
  zoom = 12.5,
  bounds,
  focusPoint,
  markers,
  route,
  previousRoute,
  rerouteAnimating = false,
  showUserLocation = false,
  userLocation = null,
  onMarkerPress,
  onMapPress,
  onRegionChange,
  mode = 'interactive',
  themeMode,
  onThemeModeChange,
  showThemeToggle = false,
  isOffline = false,
  snapshotKey,
  heightClassName = 'h-[320px]',
  padding = 44,
  reducedMotion: reducedMotionProp,
  overlayTopLeft,
  overlayTopRight,
  overlayBottomLeft,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const styleReadyRef = useRef(false);
  const fallbackAppliedRef = useRef(false);
  const tileErrorCountRef = useRef(0);
  const lastCameraKeyRef = useRef<string>('');
  const lastFocusKeyRef = useRef<string>('');
  const pulseFrameRef = useRef<number | null>(null);
  const rerouteFrameRef = useRef<number | null>(null);
  const entranceFrameRef = useRef<number | null>(null);
  const mountedAtRef = useRef<number>(Date.now());
  const firstLoadRecordedRef = useRef(false);
  const lastAppliedStyleKeyRef = useRef<string>('');

  const onMarkerPressRef = useRef(onMarkerPress);
  const onMapPressRef = useRef(onMapPress);
  const onRegionChangeRef = useRef(onRegionChange);

  onMarkerPressRef.current = onMarkerPress;
  onMapPressRef.current = onMapPress;
  onRegionChangeRef.current = onRegionChange;

  const [prefTheme, setPrefTheme] = useState<MapThemePreference>(
    () => themeMode ?? getMapThemePreference()
  );
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveMapTheme(themeMode ?? getMapThemePreference())
  );
  const [mapLimited, setMapLimited] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [styleGeneration, setStyleGeneration] = useState(0);
  const [resolvedConfig, setResolvedConfig] =
    useState<ResolvedMapConfig | null>(null);
  const [cachedSnapshotUrl, setCachedSnapshotUrl] = useState<string | null>(() =>
    snapshotKey ? loadMapSnapshot(snapshotKey) : null
  );

  const prefersReducedMotion = useMemo(() => {
    if (typeof reducedMotionProp === 'boolean') return reducedMotionProp;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  }, [reducedMotionProp]);

  useEffect(() => {
    if (themeMode) {
      setPrefTheme(themeMode);
      setEffectiveTheme(resolveEffectiveMapTheme(themeMode));
      return;
    }
    return subscribeMapThemePreference((pref, eff) => {
      setPrefTheme(pref);
      setEffectiveTheme(eff);
    });
  }, [themeMode]);

  const handleCycleTheme = () => {
    const order: MapThemePreference[] = ['auto', 'light', 'dark'];
    const next = order[(order.indexOf(prefTheme) + 1) % order.length];
    setPrefTheme(next);
    setEffectiveTheme(resolveEffectiveMapTheme(next));
    if (onThemeModeChange) {
      onThemeModeChange(next);
    } else {
      setMapThemePreference(next);
    }
  };

  const loadKarvaanStyle = useCallback(
    async (
      theme: 'light' | 'dark',
      offlineMode: boolean
    ): Promise<{
      style: StyleSpecification;
      limited: boolean;
      cfg: ResolvedMapConfig;
    }> => {
      const cfg = await getResolvedMapConfig();
      const navigatorOffline =
        typeof navigator !== 'undefined' && navigator.onLine === false;

      if (offlineMode || navigatorOffline || !cfg.hasExternalTiles) {
        return {
          style: getBundledFallbackStyle(theme),
          limited: !offlineMode && !navigatorOffline && !cfg.hasExternalTiles,
          cfg,
        };
      }

      const targetUrl =
        theme === 'dark' ? cfg.darkStyleUrl : cfg.lightStyleUrl;
      if (!targetUrl) {
        return {
          style: getBundledFallbackStyle(theme),
          limited: true,
          cfg,
        };
      }

      try {
        const res = await fetch(targetUrl, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(5500),
        });
        if (!res.ok) throw new Error(`Style HTTP ${res.status}`);
        const rawStyle = absolutizeStyleUrls(
          (await res.json()) as StyleSpecification
        );
        return {
          style: applyKarvaanPaletteToStyle(rawStyle, theme),
          limited: false,
          cfg,
        };
      } catch {
        recordMapTileError(id, 'style_load_fallback');
        return {
          style: getBundledFallbackStyle(theme),
          limited: true,
          cfg,
        };
      }
    },
    [id]
  );

  const markersRef = useRef(markers);
  const routeRef = useRef(route);
  const prevRouteRef = useRef(previousRoute);
  const userLocationRef = useRef(userLocation);
  const showUserLocationRef = useRef(showUserLocation);
  const effectiveThemeRef = useRef(effectiveTheme);
  const boundsRef = useRef(bounds);
  const centerRef = useRef(center);
  const zoomRef = useRef(zoom);
  const paddingRef = useRef(padding);
  const focusPointRef = useRef(focusPoint);

  markersRef.current = markers;
  routeRef.current = route;
  prevRouteRef.current = previousRoute;
  userLocationRef.current = userLocation;
  showUserLocationRef.current = showUserLocation;
  effectiveThemeRef.current = effectiveTheme;
  boundsRef.current = bounds;
  centerRef.current = center;
  zoomRef.current = zoom;
  paddingRef.current = padding;
  focusPointRef.current = focusPoint;

  const ensureLayersAndSyncData = useCallback((map: MapLibreMap) => {
    try {
      if (!map.getStyle()) return;
    } catch {
      return;
    }
    const currentMarkers = markersRef.current;

    ensureArrowImage(map);
    ensureHeadingImage(map);
    ensureClusterIcons(map);
    ensureMarkerSprites(map, currentMarkers);

    // 1. Previous Route (animated fade-out during rerouting)
    if (!map.getSource(ROUTE_PREV_SRC)) {
      map.addSource(ROUTE_PREV_SRC, {
        type: 'geojson',
        data: buildLineGeoJson(prevRouteRef.current?.coordinates),
      });
      map.addLayer({
        id: ROUTE_PREV_LAYER,
        type: 'line',
        source: ROUTE_PREV_SRC,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#9CA3AF',
          'line-width': 4,
          'line-opacity': 0,
          'line-dasharray': [2, 2],
        },
      });
    }

    // 2. Active Day Route (casing + foreground + directional arrows)
    if (!map.getSource(ROUTE_SRC)) {
      map.addSource(ROUTE_SRC, {
        type: 'geojson',
        data: buildLineGeoJson(routeRef.current?.coordinates),
      });
      map.addLayer({
        id: ROUTE_CASING_LAYER,
        type: 'line',
        source: ROUTE_SRC,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': routeRef.current?.casingColor || '#FFFFFF',
          'line-width': 8,
          'line-opacity': 0.92,
        },
      });
      map.addLayer({
        id: ROUTE_LINE_LAYER,
        type: 'line',
        source: ROUTE_SRC,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': routeRef.current?.color || '#FF7A1A',
          'line-width': 4.5,
          'line-opacity': 0.96,
          ...(routeRef.current?.dashed ? { 'line-dasharray': [2, 1.5] } : {}),
        },
      });
      map.addLayer({
        id: ROUTE_ARROWS_LAYER,
        type: 'symbol',
        source: ROUTE_SRC,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 68,
          'icon-image': 'karvaan-route-arrow',
          'icon-size': 0.68,
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
    }

    // 3. User Location (accuracy circle + heading cone + blue dot)
    if (!map.getSource(USER_SRC)) {
      map.addSource(USER_SRC, {
        type: 'geojson',
        data: buildUserGeoJson(
          userLocationRef.current,
          Boolean(showUserLocationRef.current)
        ),
      });
      map.addLayer({
        id: USER_ACCURACY_LAYER,
        type: 'circle',
        source: USER_SRC,
        paint: {
          'circle-radius': ['get', 'accuracyPx'],
          'circle-color': '#3B82F6',
          'circle-opacity': 0.16,
          'circle-stroke-width': 1,
          'circle-stroke-color': 'rgba(37, 99, 235, 0.35)',
        },
      });
      map.addLayer({
        id: USER_HEADING_LAYER,
        type: 'symbol',
        source: USER_SRC,
        filter: ['==', ['get', 'hasHeading'], true],
        layout: {
          'icon-image': 'karvaan-user-cone',
          'icon-size': 1.1,
          'icon-rotate': ['get', 'heading'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
      map.addLayer({
        id: USER_DOT_LAYER,
        type: 'circle',
        source: USER_SRC,
        paint: {
          'circle-radius': 7,
          'circle-color': '#2563EB',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#FFFFFF',
        },
      });
    }

    // 4. Tribe Picks Layer
    if (!map.getSource(TRIBE_SRC)) {
      map.addSource(TRIBE_SRC, {
        type: 'geojson',
        data: buildTribeGeoJson(currentMarkers),
      });
      map.addLayer({
        id: TRIBE_SYMBOL_LAYER,
        type: 'symbol',
        source: TRIBE_SRC,
        layout: {
          'icon-image': ['get', 'iconId'],
          'icon-size': ['case', ['==', ['get', 'selected'], true], 1.15, 0.92],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
    }

    // 5. Ghost Alternatives (Rerouting preview)
    if (!map.getSource(GHOST_SRC)) {
      map.addSource(GHOST_SRC, {
        type: 'geojson',
        data: buildGhostGeoJson(currentMarkers),
      });
      map.addLayer({
        id: GHOST_HALO_LAYER,
        type: 'circle',
        source: GHOST_SRC,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'selected'], true], 22, 17],
          'circle-color': ['get', 'color'],
          'circle-opacity': ['case', ['==', ['get', 'selected'], true], 0.28, 0.14],
        },
      });
      map.addLayer({
        id: GHOST_SYMBOL_LAYER,
        type: 'symbol',
        source: GHOST_SRC,
        layout: {
          'icon-image': ['get', 'iconId'],
          'icon-size': ['case', ['==', ['get', 'selected'], true], 1.16, 0.94],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': ['get', 'opacity'],
        },
      });
    }

    // 6. Primary Stop Markers (clustered cleanly when > 8 close together)
    if (!map.getSource(STOPS_SRC)) {
      map.addSource(STOPS_SRC, {
        type: 'geojson',
        data: buildStopsGeoJson(currentMarkers, 1),
        cluster: true,
        clusterMaxZoom: 13,
        clusterRadius: 46,
        clusterMinPoints: 8,
      });

      map.addLayer({
        id: STOPS_CLUSTER_LAYER,
        type: 'symbol',
        source: STOPS_SRC,
        filter: ['has', 'point_count'],
        layout: {
          'icon-image': [
            'step',
            ['get', 'point_count'],
            'karvaan-cluster-8',
            9,
            'karvaan-cluster-9',
            10,
            'karvaan-cluster-10',
            12,
            'karvaan-cluster-12',
            15,
            'karvaan-cluster-15',
            20,
            'karvaan-cluster-20',
            30,
            'karvaan-cluster-30',
            50,
            'karvaan-cluster-50+',
          ],
          'icon-size': 1,
          'icon-allow-overlap': true,
        },
      });

      map.addLayer({
        id: STOPS_PULSE_LAYER,
        type: 'circle',
        source: STOPS_SRC,
        filter: [
          'all',
          ['!', ['has', 'point_count']],
          ['==', ['get', 'pulsing'], true],
        ],
        paint: {
          'circle-radius': 24,
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.25,
        },
      });

      map.addLayer({
        id: STOPS_SYMBOL_LAYER,
        type: 'symbol',
        source: STOPS_SRC,
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': ['get', 'iconId'],
          'icon-size': [
            '*',
            ['get', 'animScale'],
            ['case', ['==', ['get', 'selected'], true], 1.2, 0.96],
          ],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': ['get', 'animOpacity'],
        },
      });
    }

    // Ensure existing GeoJSON sources stay synced with latest props
    (map.getSource(ROUTE_PREV_SRC) as GeoJSONSource | undefined)?.setData(
      buildLineGeoJson(prevRouteRef.current?.coordinates)
    );
    (map.getSource(ROUTE_SRC) as GeoJSONSource | undefined)?.setData(
      buildLineGeoJson(routeRef.current?.coordinates)
    );
    (map.getSource(USER_SRC) as GeoJSONSource | undefined)?.setData(
      buildUserGeoJson(
        userLocationRef.current,
        Boolean(showUserLocationRef.current)
      )
    );
    (map.getSource(TRIBE_SRC) as GeoJSONSource | undefined)?.setData(
      buildTribeGeoJson(currentMarkers)
    );
    (map.getSource(GHOST_SRC) as GeoJSONSource | undefined)?.setData(
      buildGhostGeoJson(currentMarkers)
    );
    (map.getSource(STOPS_SRC) as GeoJSONSource | undefined)?.setData(
      buildStopsGeoJson(currentMarkers, 1)
    );

    styleReadyRef.current = true;
  }, []);

  // Initialize MapLibre GL JS instance
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    mountedAtRef.current = Date.now();
    ensureOfflineMapProtocolRegistered();

    void (async () => {
      const initTheme = effectiveThemeRef.current;
      const initStyleKey = `${initTheme}:${isOffline}`;
      const [maplibreModule, initialStyleResult] = await Promise.all([
        import('maplibre-gl'),
        loadKarvaanStyle(initTheme, isOffline),
      ]);

      if (cancelled || !containerRef.current) return;

      const maplibregl = maplibreModule;
      if (typeof window !== 'undefined') {
        maplibregl.setWorkerUrl(
          new URL('/maplibre-gl-worker.mjs', window.location.origin).href
        );
      }
      lastAppliedStyleKeyRef.current = initStyleKey;
      fallbackAppliedRef.current = initialStyleResult.limited;
      tileErrorCountRef.current = 0;
      lastCameraKeyRef.current = '';
      lastFocusKeyRef.current = '';
      setMapLimited(initialStyleResult.limited);
      setResolvedConfig(initialStyleResult.cfg);

      const initialCenter: [number, number] = centerRef.current
        ? [centerRef.current.lng, centerRef.current.lat]
        : markersRef.current[0]
          ? [markersRef.current[0].lng, markersRef.current[0].lat]
          : DEFAULT_INDIA_CENTER;

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: initialStyleResult.style,
        center: initialCenter,
        zoom: zoomRef.current,
        interactive: mode === 'interactive',
        attributionControl: false,
        transformRequest: (url: string) => {
          if (
            typeof window !== 'undefined' &&
            typeof url === 'string' &&
            url.startsWith('/')
          ) {
            return { url: `${window.location.origin}${url}` };
          }
          return { url };
        },
        canvasContextAttributes: {
          preserveDrawingBuffer: mode === 'static' || Boolean(snapshotKey),
        },
      });

      if (mode === 'interactive') {
        map.addControl(
          new maplibregl.NavigationControl({ showCompass: false }),
          'bottom-right'
        );
      }

      if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          if (!cancelled && mapRef.current) {
            mapRef.current.resize();
          }
        });
        resizeObserver.observe(containerRef.current);
      }

      map.on('styleimagemissing', (ev: { id?: string }) => {
        if (cancelled) return;
        const missingId = ev?.id;
        if (!missingId || map.hasImage(missingId)) return;
        try {
          map.addImage(missingId, {
            width: 1,
            height: 1,
            data: new Uint8Array([0, 0, 0, 0]),
          });
        } catch {
          // Ignore duplicate or transient image registration errors
        }
      });

      map.on('style.load', () => {
        if (cancelled) return;
        styleReadyRef.current = false;
        ensureLayersAndSyncData(map);
        setMapReady(true);
        setStyleGeneration((g) => g + 1);
        if (typeof requestAnimationFrame !== 'undefined') {
          requestAnimationFrame(() => {
            if (!cancelled && mapRef.current) {
              mapRef.current.resize();
            }
          });
        }

        if (!firstLoadRecordedRef.current) {
          firstLoadRecordedRef.current = true;
          recordMapLoadTime(id, Date.now() - mountedAtRef.current);
        }
      });

      map.on('idle', () => {
        if (cancelled || !snapshotKey) return;
        try {
          const dataUrl = map.getCanvas().toDataURL('image/png');
          saveMapSnapshot(snapshotKey, dataUrl);
        } catch {
          // Ignore canvas readback restrictions
        }
      });

      map.on('error', (evt: { error?: { name?: string; message?: string; status?: number } }) => {
        if (cancelled) return;
        const errName = evt?.error?.name || '';
        const errMsg = evt?.error?.message || '';
        const status = evt?.error?.status;
        if (
          errName === 'AbortError' ||
          errMsg.toLowerCase().includes('abort') ||
          errMsg.toLowerCase().includes('image')
        ) {
          return;
        }

        tileErrorCountRef.current += 1;
        recordMapTileError(id, 'runtime_tile_error');

        if (fallbackAppliedRef.current) return;
        const fatalStyleFailure =
          !styleReadyRef.current &&
          (status === 401 ||
            status === 403 ||
            status === 404 ||
            status === 502 ||
            errMsg.includes('Invalid') ||
            errMsg.includes('Style'));

        if (fatalStyleFailure || tileErrorCountRef.current >= 8) {
          fallbackAppliedRef.current = true;
          setMapLimited(true);
          try {
            map.setStyle(getBundledFallbackStyle(effectiveThemeRef.current));
          } catch {
            // Ignore double-fallback error
          }
        }
      });

      map.on('moveend', () => {
        if (cancelled || !onRegionChangeRef.current) return;
        const b = map.getBounds();
        onRegionChangeRef.current([
          b.getWest(),
          b.getSouth(),
          b.getEast(),
          b.getNorth(),
        ]);
      });

      map.on('mousemove', (e: MapMouseEvent) => {
        if (mode !== 'interactive') return;
        const queryLayers = [
          GHOST_SYMBOL_LAYER,
          TRIBE_SYMBOL_LAYER,
          STOPS_SYMBOL_LAYER,
          STOPS_CLUSTER_LAYER,
        ].filter((layer) => Boolean(map.getLayer(layer)));
        if (queryLayers.length === 0) return;
        const hits = map.queryRenderedFeatures(e.point, { layers: queryLayers });
        map.getCanvas().style.cursor = hits.length > 0 ? 'pointer' : '';
      });

      map.on('click', (e: MapMouseEvent) => {
        if (mode === 'static') {
          onMapPressRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
          return;
        }

        const priorityLayers = [
          GHOST_SYMBOL_LAYER,
          TRIBE_SYMBOL_LAYER,
          STOPS_SYMBOL_LAYER,
          STOPS_CLUSTER_LAYER,
        ].filter((layer) => Boolean(map.getLayer(layer)));

        const hits =
          priorityLayers.length > 0
            ? map.queryRenderedFeatures(e.point, { layers: priorityLayers })
            : [];

        if (hits.length > 0) {
          const top = hits[0];
          const layerId = top.layer?.id;
          const props = (top.properties || {}) as Record<string, unknown>;

          if (
            layerId === STOPS_CLUSTER_LAYER &&
            typeof props.cluster_id === 'number'
          ) {
            const src = map.getSource(STOPS_SRC) as GeoJSONSource | undefined;
            if (src && top.geometry.type === 'Point') {
              const coords = top.geometry.coordinates as [number, number];
              void src
                .getClusterExpansionZoom(props.cluster_id)
                .then((expansionZoom) => {
                  map.easeTo({
                    center: coords,
                    zoom: Number(expansionZoom) || map.getZoom() + 2,
                    duration: prefersReducedMotion ? 0 : 480,
                    easing: easeInOutCubic,
                  });
                })
                .catch(() => {});
            }
            return;
          }

          if (typeof props.id === 'string') {
            onMarkerPressRef.current?.(props.id);
            return;
          }
        }

        onMapPressRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      });

      mapRef.current = map;
    })();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (pulseFrameRef.current) cancelAnimationFrame(pulseFrameRef.current);
      if (rerouteFrameRef.current) cancelAnimationFrame(rerouteFrameRef.current);
      if (entranceFrameRef.current)
        cancelAnimationFrame(entranceFrameRef.current);
      styleReadyRef.current = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, mode]);

  // Update map style cleanly when theme or offline mode switches
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const styleKey = `${effectiveTheme}:${isOffline}`;
    if (lastAppliedStyleKeyRef.current === styleKey) return;
    let cancelled = false;

    void loadKarvaanStyle(effectiveTheme, isOffline).then((res) => {
      if (cancelled || !mapRef.current) return;
      lastAppliedStyleKeyRef.current = styleKey;
      fallbackAppliedRef.current = res.limited;
      tileErrorCountRef.current = 0;
      setMapLimited(res.limited);
      setResolvedConfig(res.cfg);
      styleReadyRef.current = false;
      map.setStyle(res.style);
    });

    return () => {
      cancelled = true;
    };
  }, [effectiveTheme, isOffline, loadKarvaanStyle]);

  // Update markers with staggered 40ms spring drop-in when markers set changes
  const markerFingerprint = useMemo(
    () =>
      markers
        .map(
          (m) =>
            `${m.id}:${m.lat.toFixed(5)},${m.lng.toFixed(5)}:${m.category}:${m.state}:${m.selected ? 1 : 0}:${m.pulsing ? 1 : 0}:${m.badgeCount ?? ''}:${m.label ?? ''}`
        )
        .join('|'),
    [markers]
  );

  useEffect(() => {
    const map = mapRef.current;
    const currentMarkers = markersRef.current;
    if (!map || !mapReady || !styleReadyRef.current) return;

    ensureMarkerSprites(map, currentMarkers);

    const ghostSrc = map.getSource(GHOST_SRC) as GeoJSONSource | undefined;
    if (ghostSrc) ghostSrc.setData(buildGhostGeoJson(currentMarkers));

    const tribeSrc = map.getSource(TRIBE_SRC) as GeoJSONSource | undefined;
    if (tribeSrc) tribeSrc.setData(buildTribeGeoJson(currentMarkers));

    const stopsSrc = map.getSource(STOPS_SRC) as GeoJSONSource | undefined;
    if (!stopsSrc) return;

    if (
      prefersReducedMotion ||
      mode === 'static' ||
      currentMarkers.length > 16
    ) {
      stopsSrc.setData(buildStopsGeoJson(currentMarkers, 1));
      return;
    }

    if (entranceFrameRef.current)
      cancelAnimationFrame(entranceFrameRef.current);
    const startMs = performance.now();
    const totalDurationMs = Math.min(720, 260 + currentMarkers.length * 40);

    const tick = (now: number) => {
      const raw = Math.min(1, (now - startMs) / totalDurationMs);
      const eased = easeInOutCubic(raw);
      stopsSrc.setData(buildStopsGeoJson(currentMarkers, eased));
      if (raw < 1) {
        entranceFrameRef.current = requestAnimationFrame(tick);
      }
    };
    entranceFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (entranceFrameRef.current)
        cancelAnimationFrame(entranceFrameRef.current);
    };
  }, [markerFingerprint, mapReady, styleGeneration, prefersReducedMotion, mode]);

  // Sync user location dot + heading + accuracy circle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !styleReadyRef.current) return;
    const src = map.getSource(USER_SRC) as GeoJSONSource | undefined;
    if (src) {
      src.setData(buildUserGeoJson(userLocation, showUserLocation));
    }
  }, [userLocation, showUserLocation, mapReady, styleGeneration]);

  // Gentle arrival pulse animation for markers within 150m
  const hasPulsingMarker = useMemo(
    () => markers.some((m) => m.pulsing),
    [markers]
  );

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !hasPulsingMarker || prefersReducedMotion) return;

    let running = true;
    const start = performance.now();
    const animatePulse = (now: number) => {
      if (!running || !mapRef.current || !map.getLayer(STOPS_PULSE_LAYER))
        return;
      const phase = ((now - start) % 1600) / 1600;
      const radius = 18 + Math.sin(phase * Math.PI) * 12;
      const opacity = 0.34 - phase * 0.24;
      try {
        map.setPaintProperty(STOPS_PULSE_LAYER, 'circle-radius', radius);
        map.setPaintProperty(STOPS_PULSE_LAYER, 'circle-opacity', opacity);
      } catch {
        // Ignore transient style swaps
      }
      pulseFrameRef.current = requestAnimationFrame(animatePulse);
    };
    pulseFrameRef.current = requestAnimationFrame(animatePulse);

    return () => {
      running = false;
      if (pulseFrameRef.current) cancelAnimationFrame(pulseFrameRef.current);
    };
  }, [hasPulsingMarker, mapReady, styleGeneration, prefersReducedMotion]);

  // Sync route + 600ms ease-in-out reroute fade-out / draw-in animation
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !styleReadyRef.current) return;

    const routeSrc = map.getSource(ROUTE_SRC) as GeoJSONSource | undefined;
    const prevSrc = map.getSource(ROUTE_PREV_SRC) as GeoJSONSource | undefined;
    if (!routeSrc) return;

    try {
      if (map.getLayer(ROUTE_LINE_LAYER)) {
        map.setPaintProperty(
          ROUTE_LINE_LAYER,
          'line-color',
          route?.color || '#FF7A1A'
        );
      }
    } catch {
      // Ignore layer update errors
    }

    if (
      !rerouteAnimating ||
      prefersReducedMotion ||
      !route?.coordinates ||
      route.coordinates.length < 2
    ) {
      prevSrc?.setData(emptyFeatureCollection());
      if (map.getLayer(ROUTE_PREV_LAYER)) {
        map.setPaintProperty(ROUTE_PREV_LAYER, 'line-opacity', 0);
      }
      routeSrc.setData(buildLineGeoJson(route?.coordinates));
      return;
    }

    if (rerouteFrameRef.current) cancelAnimationFrame(rerouteFrameRef.current);
    prevSrc?.setData(buildLineGeoJson(previousRoute?.coordinates));

    const start = performance.now();
    const duration = 600;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = easeInOutCubic(t);
      if (map.getLayer(ROUTE_PREV_LAYER)) {
        map.setPaintProperty(
          ROUTE_PREV_LAYER,
          'line-opacity',
          (1 - eased) * 0.78
        );
      }
      const sliced = sliceRouteByProgress(route.coordinates, eased);
      routeSrc.setData(buildLineGeoJson(sliced));

      if (t < 1) {
        rerouteFrameRef.current = requestAnimationFrame(step);
      } else {
        prevSrc?.setData(emptyFeatureCollection());
      }
    };
    rerouteFrameRef.current = requestAnimationFrame(step);

    return () => {
      if (rerouteFrameRef.current)
        cancelAnimationFrame(rerouteFrameRef.current);
    };
  }, [
    route,
    previousRoute,
    rerouteAnimating,
    mapReady,
    styleGeneration,
    prefersReducedMotion,
  ]);

  // Camera fitting & smooth flyTo (400–700ms ease-in-out)
  // Exclude transient viewport-filtered tribe/ghost overlays when primary markers exist
  // so toggling tribe picks does not trigger fitBounds -> moveend -> onRegionChange loops.
  const cameraMarkers = useMemo(() => {
    const primary = markers.filter(
      (m) => m.state !== 'tribe' && m.state !== 'ghost'
    );
    return primary.length > 0 ? primary : markers;
  }, [markers]);

  const cameraMarkersRef = useRef(cameraMarkers);
  cameraMarkersRef.current = cameraMarkers;

  const boundsKey = useMemo(() => {
    if (bounds) return `b:${bounds.join(',')}`;
    if (cameraMarkers.length > 0) {
      return `m:${cameraMarkers.map((m) => `${m.lat.toFixed(4)},${m.lng.toFixed(4)}`).join(';')}`;
    }
    if (center)
      return `c:${center.lat.toFixed(4)},${center.lng.toFixed(4)}:${zoom}`;
    return 'none';
  }, [bounds, cameraMarkers, center, zoom]);

  const paddingKey =
    typeof padding === 'number'
      ? String(padding)
      : `${padding.top},${padding.right},${padding.bottom},${padding.left}`;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || boundsKey === 'none') return;
    const combinedKey = `${boundsKey}|${paddingKey}`;
    if (lastCameraKeyRef.current === combinedKey) return;
    lastCameraKeyRef.current = combinedKey;

    const duration = prefersReducedMotion ? 0 : 560;
    const curBounds = boundsRef.current;
    const curPadding = paddingRef.current;
    const curMarkers = cameraMarkersRef.current;
    const curCenter = centerRef.current;
    const curZoom = zoomRef.current;

    if (curBounds) {
      map.fitBounds(curBounds as LngLatBoundsLike, {
        padding: curPadding,
        duration,
        maxZoom: 15,
        easing: easeInOutCubic,
      });
      return;
    }

    const pts = curMarkers.map((m) => [m.lng, m.lat] as [number, number]);
    if (pts.length === 1) {
      map.flyTo({
        center: pts[0],
        zoom: 14.2,
        duration,
        easing: easeInOutCubic,
      });
      return;
    }

    if (pts.length >= 2) {
      let minLng = Infinity;
      let minLat = Infinity;
      let maxLng = -Infinity;
      let maxLat = -Infinity;
      for (const [lng, lat] of pts) {
        if (lng < minLng) minLng = lng;
        if (lat < minLat) minLat = lat;
        if (lng > maxLng) maxLng = lng;
        if (lat > maxLat) maxLat = lat;
      }
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        {
          padding: curPadding,
          duration,
          maxZoom: 15,
          easing: easeInOutCubic,
        }
      );
      return;
    }

    if (curCenter) {
      map.flyTo({
        center: [curCenter.lng, curCenter.lat],
        zoom: curZoom,
        duration,
        easing: easeInOutCubic,
      });
    }
  }, [boundsKey, paddingKey, mapReady, prefersReducedMotion]);

  // Smooth flyTo when user picks a specific stop in list/carousel
  const focusKey = focusPoint
    ? `${focusPoint.lat.toFixed(5)},${focusPoint.lng.toFixed(5)}`
    : '';
  useEffect(() => {
    const map = mapRef.current;
    const pt = focusPointRef.current;
    if (!map || !mapReady || !pt || !focusKey) return;
    if (lastFocusKeyRef.current === focusKey) return;
    lastFocusKeyRef.current = focusKey;
    map.flyTo({
      center: [pt.lng, pt.lat],
      zoom: Math.max(map.getZoom(), 14.3),
      duration: prefersReducedMotion ? 0 : 520,
      easing: easeInOutCubic,
    });
  }, [focusKey, mapReady, prefersReducedMotion]);

  const skeletonBg =
    effectiveTheme === 'dark' ? 'bg-[#18161C]' : 'bg-[#F6EFE7]';

  return (
    <div
      className={`relative w-full ${heightClassName} rounded-2xl overflow-hidden border border-[#e0c0b1]/45 shadow-sm ${skeletonBg} ${className}`}
    >
      {mode === 'static' && cachedSnapshotUrl && !mapReady && (
        <img
          src={cachedSnapshotUrl}
          alt="Static route map preview"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
      )}

      <div
        ref={containerRef}
        id={id}
        className={`w-full h-full ${mode === 'static' ? 'cursor-pointer' : ''}`}
      />

      {mode === 'static' && onMapPress && (
        <button
          type="button"
          aria-label="Open interactive map"
          onClick={() =>
            onMapPress(
              center ||
                (markers[0]
                  ? { lat: markers[0].lat, lng: markers[0].lng }
                  : { lat: 15.335, lng: 76.46 })
            )
          }
          className="absolute inset-0 z-10 w-full h-full bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a]"
        />
      )}

      {!mapReady && !cachedSnapshotUrl && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 flex items-center justify-center ${skeletonBg}`}
        >
          <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-white/90 text-[13px] leading-[1.5] font-semibold text-[#584236]">
            <span className="w-2 h-2 rounded-full bg-[#ff7a1a] animate-pulse" />
            <span>Loading map...</span>
          </div>
        </div>
      )}

      {(overlayTopLeft || showThemeToggle || isOffline || mapLimited) && (
        <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 pointer-events-auto">
          {overlayTopLeft}

          {showThemeToggle && (
            <button
              type="button"
              onClick={handleCycleTheme}
              title={`Map theme: ${prefTheme}`}
              className="min-h-[44px] lg:min-h-[40px] px-3 py-2 rounded-full bg-white/95 hover:bg-white text-[#1d1b19] text-[13px] leading-[1.5] font-bold border border-[#e0c0b1]/50 cursor-pointer flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[16px] text-[#9c4500]">
                {effectiveTheme === 'dark' ? 'dark_mode' : 'light_mode'}
              </span>
              <span className="capitalize">{prefTheme}</span>
            </button>
          )}

          {isOffline && (
            <span className="px-3 py-2 rounded-full bg-[#1d1b19]/90 text-amber-300 text-[13px] leading-[1.5] font-bold">
              Offline
            </span>
          )}

          {!isOffline && mapLimited && (
            <span className="px-3 py-2 rounded-full bg-amber-100/95 text-amber-900 text-[13px] leading-[1.5] font-bold border border-amber-300/70">
              Map limited
            </span>
          )}
        </div>
      )}

      {overlayTopRight && (
        <div className="absolute top-3 right-3 z-20 pointer-events-auto">
          {overlayTopRight}
        </div>
      )}

      {overlayBottomLeft && (
        <div className="absolute bottom-7 left-3 z-20 pointer-events-auto">
          {overlayBottomLeft}
        </div>
      )}

      <div className="absolute bottom-2 right-2 z-20 px-2 py-1 rounded-md bg-white/90 backdrop-blur-xs text-[13px] leading-[1.5] text-[#584236] pointer-events-auto">
        {resolvedConfig?.providerAttribution || '© OpenStreetMap contributors'}
      </div>
    </div>
  );
};
