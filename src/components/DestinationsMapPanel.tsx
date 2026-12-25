import React, { useEffect, useMemo, useState } from 'react';
import { Destination, StampCategory, TravelMapMarker } from '../types/karvaan';
import { DESTINATION_COORDS, STAMP_CATEGORY_META } from '../utils/passportUtils';
import { SafeImage } from './SafeImage';
import { TravelMap } from './maps/TravelMap';

export interface EnrichedDestinationItem {
  dest: Destination;
  match: number;
  estTotal: number;
}

interface DestinationsMapPanelProps {
  items: EnrichedDestinationItem[];
  savedDestinationIds: Set<string>;
  onSelectDestination: (dest: Destination) => void;
  onToggleSaveDestination: (destinationId: string) => void;
}

function inferDestinationCategory(dest: Destination): StampCategory {
  const text = `${dest.vibes.join(' ')} ${dest.subtitle} ${dest.region}`.toLowerCase();
  if (text.includes('food') || text.includes('culinary') || text.includes('spice')) {
    return 'Food';
  }
  if (
    text.includes('adventure') ||
    text.includes('trek') ||
    text.includes('raft') ||
    text.includes('mountain')
  ) {
    return 'Adventure';
  }
  if (
    text.includes('nature') ||
    text.includes('beach') ||
    text.includes('backwater') ||
    text.includes('valley') ||
    text.includes('island')
  ) {
    return 'Nature';
  }
  if (text.includes('night') || text.includes('festival') || text.includes('music')) {
    return 'Nightlife';
  }
  return 'Culture';
}

export const DestinationsMapPanel: React.FC<DestinationsMapPanelProps> = ({
  items,
  savedDestinationIds,
  onSelectDestination,
  onToggleSaveDestination,
}) => {
  const [selectedId, setSelectedId] = useState<string>(() => items[0]?.dest.id ?? '');

  useEffect(() => {
    if (items.length === 0) {
      setSelectedId('');
      return;
    }
    if (!items.some((item) => item.dest.id === selectedId)) {
      setSelectedId(items[0].dest.id);
    }
  }, [items, selectedId]);

  const mappedItems = useMemo(() => {
    return items
      .map((item) => {
        const coords = DESTINATION_COORDS[item.dest.id];
        if (!coords) return null;
        return {
          ...item,
          coords,
          category: inferDestinationCategory(item.dest),
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [items]);

  const activeEntry = useMemo(() => {
    return (
      mappedItems.find((entry) => entry.dest.id === selectedId) ||
      mappedItems[0] ||
      null
    );
  }, [mappedItems, selectedId]);

  const markers: TravelMapMarker[] = useMemo(() => {
    return mappedItems.map(({ dest, match, coords, category }) => ({
      id: dest.id,
      lat: coords.lat,
      lng: coords.lng,
      category,
      state: 'upcoming',
      label: `${match}%`,
      title: dest.name,
      subtitle: `${dest.state} · ${dest.region}`,
      selected: dest.id === activeEntry?.dest.id,
    }));
  }, [mappedItems, activeEntry?.dest.id]);

  if (mappedItems.length === 0) {
    return (
      <section className="rounded-3xl bg-[#f9f2ef] border border-[#e0c0b1]/45 p-8 text-center">
        <p className="text-sm font-semibold text-[#1d1b19]">
          Map coordinates are unavailable for the current selection.
        </p>
      </section>
    );
  }

  const activeIsSaved = activeEntry
    ? savedDestinationIds.has(activeEntry.dest.id)
    : false;

  return (
    <section
      aria-label="Interactive destinations map"
      className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
    >
      {/* Map Viewport */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-3">
        <div className="rounded-3xl overflow-hidden border border-[#e0c0b1]/45 shadow-[0_12px_32px_rgba(31,29,27,0.08)] bg-[#f3ede9]">
          <TravelMap
            id="destinations-discover-map"
            mode="interactive"
            showThemeToggle
            markers={markers}
            center={{ lat: 21.1458, lng: 79.0882 }}
            zoom={4.4}
            focusPoint={null}
            padding={{ top: 56, right: 44, bottom: 56, left: 44 }}
            heightClassName="h-[360px] sm:h-[440px] lg:h-[540px]"
            onMarkerPress={(markerId) => setSelectedId(markerId)}
            overlayTopLeft={
              <div className="px-3 py-1.5 rounded-full bg-white/92 backdrop-blur-md text-[11px] font-bold text-[#1d1b19] shadow-sm border border-[#e0c0b1]/45 tabular-nums">
                {mappedItems.length}{' '}
                {mappedItems.length === 1 ? 'destination' : 'destinations'} on map
              </div>
            }
            overlayBottomLeft={
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/92 backdrop-blur-md text-[11px] font-medium text-[#584236] shadow-sm border border-[#e0c0b1]/45">
                <span className="material-symbols-outlined text-[14px] text-[#ff7a1a]">
                  touch_app
                </span>
                <span>Tap any pin to preview match &amp; budget</span>
              </div>
            }
          />
        </div>

        {/* Mobile Quick Pin Strip */}
        <div className="flex lg:hidden items-center gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 py-0.5">
          {mappedItems.map(({ dest, match }) => {
            const isActive = dest.id === activeEntry?.dest.id;
            return (
              <button
                key={dest.id}
                type="button"
                onClick={() => setSelectedId(dest.id)}
                className={`shrink-0 min-h-[44px] px-4 rounded-full text-[13px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 spring-tap cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#1d1b19] text-white shadow-sm'
                    : 'bg-[#f9f2ef] text-[#584236] border border-[#e0c0b1]/55'
                }`}
              >
                <span>{dest.name}</span>
                <span
                  className={`text-[11px] tabular-nums font-bold ${
                    isActive ? 'text-[#ff7a1a]' : 'text-[#9c4500]'
                  }`}
                >
                  {match}%
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Companion Preview Card + Desktop Selector List */}
      <div className="lg:col-span-5 xl:col-span-4 space-y-4">
        {activeEntry && (
          <article className="rounded-3xl bg-white border border-[#e0c0b1]/45 shadow-[0_12px_32px_rgba(31,29,27,0.08)] overflow-hidden">
            <div className="relative aspect-[16/10] w-full overflow-hidden">
              <SafeImage
                src={activeEntry.dest.heroImage}
                alt={`${activeEntry.dest.name}, ${activeEntry.dest.state}`}
                fallbackLabel={activeEntry.dest.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1d1b19]/65 via-transparent to-transparent" />

              <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-white/90 backdrop-blur-md px-3 py-1.5 shadow-sm">
                <span className="material-symbols-outlined material-symbols-filled text-[15px] text-[#ff7a1a]">
                  auto_awesome
                </span>
                <span className="text-[11px] font-bold text-[#1d1b19] tabular-nums">
                  {activeEntry.match}% Match
                </span>
              </div>

              <button
                type="button"
                aria-label={
                  activeIsSaved
                    ? `Remove ${activeEntry.dest.name} from saved`
                    : `Save ${activeEntry.dest.name}`
                }
                aria-pressed={activeIsSaved}
                onClick={() => onToggleSaveDestination(activeEntry.dest.id)}
                className={`absolute top-3 right-3 w-11 h-11 rounded-full flex items-center justify-center shadow-sm backdrop-blur-md spring-tap cursor-pointer ${
                  activeIsSaved
                    ? 'bg-[#ff7a1a] text-white'
                    : 'bg-white/90 text-[#1d1b19] hover:bg-white'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[19px] ${
                    activeIsSaved ? 'material-symbols-filled' : ''
                  }`}
                >
                  bookmark
                </span>
              </button>

              <div className="absolute bottom-3 left-4 right-4 text-white">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/85">
                  {activeEntry.dest.state} · {activeEntry.dest.region}
                </p>
                <h2 className="font-display text-2xl font-bold leading-tight">
                  {activeEntry.dest.name}
                </h2>
              </div>
            </div>

            <div className="p-4 space-y-3.5">
              <p className="text-[13px] leading-relaxed text-[#584236] line-clamp-2">
                {activeEntry.dest.subtitle}
              </p>

              <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#f3ede9]">
                <div className="flex items-center gap-3 text-[12px] text-[#584236] tabular-nums">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#1d1b19]">
                    <span
                      className={`material-symbols-outlined text-[16px] ${
                        activeEntry.dest.weatherIcon === 'ac_unit'
                          ? 'text-[#006491]'
                          : 'text-[#9c4500]'
                      }`}
                    >
                      {activeEntry.dest.weatherIcon}
                    </span>
                    {activeEntry.dest.weather}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Est. {activeEntry.dest.defaultDays}d</span>
                </div>

                <span className="text-[15px] font-bold text-[#1d1b19] tabular-nums">
                  ₹{activeEntry.estTotal.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectDestination(activeEntry.dest)}
                  className="flex-1 min-h-[44px] px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 spring-tap cursor-pointer transition-colors"
                >
                  <span>Explore {activeEntry.dest.name}</span>
                  <span className="material-symbols-outlined text-[17px]">
                    arrow_forward
                  </span>
                </button>
              </div>
            </div>
          </article>
        )}

        {/* Desktop Compact Match Directory */}
        <div className="hidden lg:block rounded-3xl bg-[#f9f2ef] border border-[#e0c0b1]/40 p-3 max-h-[248px] overflow-y-auto space-y-1.5">
          {mappedItems.map(({ dest, match, estTotal, category }) => {
            const isActive = dest.id === activeEntry?.dest.id;
            const catMeta = STAMP_CATEGORY_META[category];
            return (
              <button
                key={dest.id}
                type="button"
                onClick={() => setSelectedId(dest.id)}
                className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white shadow-sm ring-1 ring-[#ff7a1a]/50'
                    : 'hover:bg-white/70'
                }`}
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: catMeta.hex }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-[#1d1b19] truncate">
                      {dest.name}
                    </p>
                    <p className="text-[11px] text-[#584236] truncate">
                      {dest.region} · {dest.weather}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-[12px] font-bold text-[#9c4500]">
                    {match}%
                  </p>
                  <p className="text-[11px] text-[#584236]">
                    ₹{estTotal.toLocaleString('en-IN')}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
