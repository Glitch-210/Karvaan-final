import type { StyleSpecification } from 'maplibre-gl';
import nocturneDarkRaw from './styles/karvaan-nocturne-dark.json';
import paperLightRaw from './styles/karvaan-paper-light.json';

export const KARVAAN_FALLBACK_LIGHT_STYLE =
  paperLightRaw as unknown as StyleSpecification;

export const KARVAAN_FALLBACK_DARK_STYLE =
  nocturneDarkRaw as unknown as StyleSpecification;

export function getBundledFallbackStyle(
  theme: 'light' | 'dark'
): StyleSpecification {
  return theme === 'dark'
    ? KARVAAN_FALLBACK_DARK_STYLE
    : KARVAAN_FALLBACK_LIGHT_STYLE;
}

function resolveRelativeMapUrl(url: string, origin: string): string {
  if (!url || !origin) return url;
  if (url.startsWith('/')) {
    return `${origin}${url}`;
  }
  return url;
}

/**
 * Ensures sprite, glyphs, and vector/raster source URLs inside a MapLibre
 * StyleSpecification are origin-qualified so MapLibre's URL normalizers and
 * Web Worker never reject relative `/api/...` proxy paths.
 */
export function absolutizeStyleUrls(
  style: StyleSpecification,
  origin = typeof window !== 'undefined' ? window.location.origin : ''
): StyleSpecification {
  if (!style || !origin) return style;

  const nextStyle: StyleSpecification = { ...style };

  if (typeof nextStyle.sprite === 'string') {
    nextStyle.sprite = resolveRelativeMapUrl(nextStyle.sprite, origin);
  } else if (Array.isArray(nextStyle.sprite)) {
    nextStyle.sprite = nextStyle.sprite.map((entry) => ({
      ...entry,
      url: resolveRelativeMapUrl(entry.url, origin),
    }));
  }

  if (typeof nextStyle.glyphs === 'string') {
    nextStyle.glyphs = resolveRelativeMapUrl(nextStyle.glyphs, origin);
  }

  if (nextStyle.sources && typeof nextStyle.sources === 'object') {
    const nextSources: StyleSpecification['sources'] = {};
    for (const [srcId, srcDef] of Object.entries(nextStyle.sources)) {
      if (srcDef && typeof srcDef === 'object') {
        const cloned = { ...srcDef } as Record<string, unknown>;
        if (typeof cloned.url === 'string') {
          cloned.url = resolveRelativeMapUrl(cloned.url, origin);
        }
        if (Array.isArray(cloned.tiles)) {
          cloned.tiles = cloned.tiles.map((t) =>
            typeof t === 'string' ? resolveRelativeMapUrl(t, origin) : t
          );
        }
        nextSources[srcId] = cloned as StyleSpecification['sources'][string];
      } else {
        nextSources[srcId] = srcDef;
      }
    }
    nextStyle.sources = nextSources;
  }

  return nextStyle;
}

/**
 * Harmonizes a remote MapTiler/OpenMapTiles style with Karvaan's custom
 * warm paper-toned light palette or slate-obsidian dark palette while
 * preserving road outlines, waterways, and full POI & place label readability.
 */
export function applyKarvaanPaletteToStyle(
  style: StyleSpecification,
  theme: 'light' | 'dark'
): StyleSpecification {
  const normalizedStyle = absolutizeStyleUrls(style);
  if (!normalizedStyle || !Array.isArray(normalizedStyle.layers)) {
    return normalizedStyle;
  }

  const isDark = theme === 'dark';
  const palette = isDark
    ? {
        land: '#141318',
        water: '#182430',
        park: '#19221C',
        building: '#1F1D26',
        road: '#2B2933',
        roadMajor: '#3D3849',
        roadOutline: '#0D0C10',
        highway: '#4D3D35',
        label: '#EDE6DD',
        waterLabel: '#8CC4DE',
        halo: '#141318',
      }
    : {
        land: '#F6EFE7',
        water: '#CFE0E6',
        park: '#E4EBDD',
        building: '#ECE1D5',
        road: '#FFFFFF',
        roadMajor: '#FFF7EC',
        roadOutline: '#DCC9B8',
        highway: '#FFE8D2',
        label: '#4A3528',
        waterLabel: '#2C6B8A',
        halo: '#FAF5EE',
      };

  const clonedLayers = normalizedStyle.layers.map((layer) => {
    const id = (layer.id || '').toLowerCase();
    const nextLayer = {
      ...layer,
      paint: layer.paint ? { ...layer.paint } : undefined,
    } as typeof layer;

    if (nextLayer.type === 'background' && nextLayer.paint) {
      (nextLayer.paint as Record<string, unknown>)['background-color'] =
        palette.land;
    } else if (
      nextLayer.type === 'fill' &&
      nextLayer.paint &&
      (id.includes('water') || id.includes('ocean') || id.includes('river'))
    ) {
      (nextLayer.paint as Record<string, unknown>)['fill-color'] = palette.water;
    } else if (
      nextLayer.type === 'fill' &&
      nextLayer.paint &&
      (id.includes('park') ||
        id.includes('wood') ||
        id.includes('forest') ||
        id.includes('grass') ||
        id.includes('meadow') ||
        id.includes('scrub') ||
        id.includes('crop') ||
        id.includes('green'))
    ) {
      (nextLayer.paint as Record<string, unknown>)['fill-color'] = palette.park;
    } else if (
      nextLayer.type === 'fill' &&
      nextLayer.paint &&
      id.includes('building')
    ) {
      (nextLayer.paint as Record<string, unknown>)['fill-color'] =
        palette.building;
    } else if (
      nextLayer.type === 'fill' &&
      nextLayer.paint &&
      (id.includes('land') || id.includes('background') || id.includes('residential'))
    ) {
      (nextLayer.paint as Record<string, unknown>)['fill-color'] = palette.land;
    } else if (
      nextLayer.type === 'line' &&
      nextLayer.paint &&
      (id.includes('river') || id.includes('water'))
    ) {
      (nextLayer.paint as Record<string, unknown>)['line-color'] = palette.water;
    } else if (
      nextLayer.type === 'line' &&
      nextLayer.paint &&
      id.includes('outline') &&
      (id.includes('road') ||
        id.includes('highway') ||
        id.includes('path') ||
        id.includes('bridge') ||
        id.includes('tunnel'))
    ) {
      (nextLayer.paint as Record<string, unknown>)['line-color'] =
        palette.roadOutline;
    } else if (
      nextLayer.type === 'line' &&
      nextLayer.paint &&
      (id.includes('highway') ||
        id.includes('motorway') ||
        id.includes('trunk'))
    ) {
      (nextLayer.paint as Record<string, unknown>)['line-color'] =
        palette.highway;
    } else if (
      nextLayer.type === 'line' &&
      nextLayer.paint &&
      (id.includes('major') || id.includes('primary'))
    ) {
      (nextLayer.paint as Record<string, unknown>)['line-color'] =
        palette.roadMajor;
    } else if (
      nextLayer.type === 'line' &&
      nextLayer.paint &&
      (id.includes('road') || id.includes('street') || id.includes('path'))
    ) {
      (nextLayer.paint as Record<string, unknown>)['line-color'] = palette.road;
    } else if (nextLayer.type === 'symbol' && nextLayer.paint) {
      const paintObj = nextLayer.paint as Record<string, unknown>;
      const isWaterLabel =
        id.includes('water') ||
        id.includes('river') ||
        id.includes('lake') ||
        id.includes('ocean') ||
        id.includes('sea');
      const isShield = id.includes('shield') || id.includes('junction');
      if (!isShield) {
        if ('text-color' in paintObj) {
          paintObj['text-color'] = isWaterLabel
            ? palette.waterLabel
            : palette.label;
        }
        if ('text-halo-color' in paintObj) {
          paintObj['text-halo-color'] = palette.halo;
        }
      }
    }

    return nextLayer;
  });

  return {
    ...normalizedStyle,
    layers: clonedLayers,
  };
}
