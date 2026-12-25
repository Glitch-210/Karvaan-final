import { MapThemePreference } from '../types/karvaan';

export interface ResolvedMapConfig {
  hasExternalTiles: boolean;
  providerName: string;
  providerAttribution: string;
  lightStyleUrl: string | null;
  darkStyleUrl: string | null;
  routingConfigured: boolean;
  geocodingProvider: string;
}

const MAP_THEME_STORAGE_KEY = 'karvaan_map_theme_pref_v1';
const MAP_THEME_EVENT = 'karvaan-map-theme-change';

export const MAP_LEGAL_ATTRIBUTIONS = [
  {
    name: 'OpenStreetMap contributors',
    license: 'ODbL 1.0',
    role: 'Base map road, landmark & terrain data',
    url: 'https://www.openstreetmap.org/copyright',
  },
  {
    name: 'MapLibre GL JS',
    license: 'BSD-3-Clause',
    role: 'Open-source WebGL vector map rendering engine',
    url: 'https://maplibre.org/',
  },
  {
    name: 'MapTiler / Protomaps / OpenMapTiles',
    license: 'Config-driven via MAP_STYLE_URL',
    role: 'Vector & raster tile source (commercial tier required at scale)',
    url: 'https://www.maptiler.com/cloud/plans/',
  },
  {
    name: 'OpenRouteService',
    license: 'Apache-2.0 / ORS API Terms',
    role: 'Walking, cycling & driving multi-stop directions',
    url: 'https://openrouteservice.org/',
  },
  {
    name: 'Photon (Komoot)',
    license: 'Apache-2.0 / OSM Data',
    role: 'Place search & India-biased geocoding autocomplete',
    url: 'https://photon.komoot.io/',
  },
] as const;

let cachedMapConfig: ResolvedMapConfig | null = null;
let inFlightConfigPromise: Promise<ResolvedMapConfig> | null = null;

function buildFallbackEnvConfig(): ResolvedMapConfig {
  const clientEnvStyle = import.meta.env.VITE_MAP_STYLE_URL?.trim() || '';
  if (clientEnvStyle) {
    const isMapTiler = clientEnvStyle.includes('maptiler');
    return {
      hasExternalTiles: true,
      providerName: isMapTiler ? 'MapTiler' : 'Custom Vector Tiles',
      providerAttribution: isMapTiler
        ? '© MapTiler © OpenStreetMap contributors'
        : '© OpenStreetMap contributors',
      lightStyleUrl: clientEnvStyle,
      darkStyleUrl: clientEnvStyle,
      routingConfigured: false,
      geocodingProvider: 'Photon',
    };
  }
  return {
    hasExternalTiles: false,
    providerName: 'Karvaan Bundled Fallback',
    providerAttribution: '© OpenStreetMap contributors',
    lightStyleUrl: null,
    darkStyleUrl: null,
    routingConfigured: false,
    geocodingProvider: 'Photon',
  };
}

export async function getResolvedMapConfig(): Promise<ResolvedMapConfig> {
  if (cachedMapConfig) return cachedMapConfig;
  if (inFlightConfigPromise) return inFlightConfigPromise;

  inFlightConfigPromise = fetch('/api/map/config', {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(3500),
  })
    .then(async (res) => {
      if (!res.ok) throw new Error('Map config endpoint unavailable');
      const data = (await res.json()) as Partial<ResolvedMapConfig>;
      const envFallback = buildFallbackEnvConfig();
      const resolved: ResolvedMapConfig = {
        hasExternalTiles:
          typeof data.hasExternalTiles === 'boolean'
            ? data.hasExternalTiles
            : envFallback.hasExternalTiles,
        providerName: data.providerName || envFallback.providerName,
        providerAttribution:
          data.providerAttribution || envFallback.providerAttribution,
        lightStyleUrl: data.lightStyleUrl ?? envFallback.lightStyleUrl,
        darkStyleUrl: data.darkStyleUrl ?? envFallback.darkStyleUrl,
        routingConfigured: Boolean(data.routingConfigured),
        geocodingProvider: data.geocodingProvider || 'Photon',
      };
      cachedMapConfig = resolved;
      return resolved;
    })
    .catch(() => {
      const fallback = buildFallbackEnvConfig();
      cachedMapConfig = fallback;
      return fallback;
    })
    .finally(() => {
      inFlightConfigPromise = null;
    });

  return inFlightConfigPromise;
}

export function getMapThemePreference(): MapThemePreference {
  try {
    const val = localStorage.getItem(MAP_THEME_STORAGE_KEY);
    if (val === 'light' || val === 'dark' || val === 'auto') {
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return 'auto';
}

export function setMapThemePreference(pref: MapThemePreference): void {
  try {
    localStorage.setItem(MAP_THEME_STORAGE_KEY, pref);
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MAP_THEME_EVENT, { detail: pref }));
  }
}

export function resolveEffectiveMapTheme(
  pref: MapThemePreference
): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

export function subscribeMapThemePreference(
  callback: (pref: MapThemePreference, effective: 'light' | 'dark') => void
): () => void {
  const notify = () => {
    const pref = getMapThemePreference();
    callback(pref, resolveEffectiveMapTheme(pref));
  };

  const mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  if (typeof window !== 'undefined') {
    window.addEventListener(MAP_THEME_EVENT, notify);
  }
  if (mediaQuery?.addEventListener) {
    mediaQuery.addEventListener('change', notify);
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener(MAP_THEME_EVENT, notify);
    }
    if (mediaQuery?.removeEventListener) {
      mediaQuery.removeEventListener('change', notify);
    }
  };
}
