import React, { useMemo, useState } from 'react';
import { usePlaceResolver } from '../../hooks/usePlaceResolver';
import {
  HighlightItem,
  StampCategory,
  TravelMapMarker,
} from '../../types/karvaan';
import { buildDirectionsUrl, LatLngPoint } from '../../utils/mapsUtils';
import { TravelMap } from './TravelMap';

interface DestinationSpotsMapProps {
  destinationName: string;
  spots: HighlightItem[];
}

function inferHighlightCategory(categoryText: string): StampCategory {
  const lower = categoryText.toLowerCase();
  if (lower.includes('food') || lower.includes('cafe') || lower.includes('eat')) {
    return 'Food';
  }
  if (lower.includes('nature') || lower.includes('beach') || lower.includes('hill')) {
    return 'Nature';
  }
  if (lower.includes('adventure') || lower.includes('trek') || lower.includes('climb')) {
    return 'Adventure';
  }
  if (lower.includes('night') || lower.includes('sunset') || lower.includes('bar')) {
    return 'Nightlife';
  }
  return 'Culture';
}

export const DestinationSpotsMapCard: React.FC<DestinationSpotsMapProps> = ({
  destinationName,
  spots,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [selectedSpotId, setSelectedSpotId] = useState<string>(
    spots[0]?.id ?? ''
  );

  const queries = useMemo(
    () =>
      spots.map((sp) => ({
        id: sp.id,
        query: `${sp.title}, ${destinationName}, India`,
        destinationHint: destinationName,
        lat: sp.lat,
        lng: sp.lng,
        placeId: sp.placeId,
      })),
    [spots, destinationName]
  );

  const { locations } = usePlaceResolver(queries, spots.length > 0);

  const resolvedSpots = useMemo(() => {
    const list: {
      spot: HighlightItem;
      index: number;
      point: LatLngPoint;
      category: StampCategory;
    }[] = [];
    spots.forEach((spot, index) => {
      const loc = locations[spot.id];
      if (loc) {
        list.push({
          spot,
          index,
          point: { lat: loc.lat, lng: loc.lng },
          category: inferHighlightCategory(`${spot.category} ${spot.title}`),
        });
      }
    });
    return list;
  }, [spots, locations]);

  const activeSpot =
    spots.find((s) => s.id === selectedSpotId) || spots[0] || null;
  const activeLoc = activeSpot ? locations[activeSpot.id] : undefined;

  const staticMarkers: TravelMapMarker[] = useMemo(
    () =>
      resolvedSpots.map(({ spot, index, point, category }) => ({
        id: spot.id,
        lat: point.lat,
        lng: point.lng,
        category,
        state: 'upcoming',
        label: String(index + 1),
        title: spot.title,
      })),
    [resolvedSpots]
  );

  const interactiveMarkers: TravelMapMarker[] = useMemo(
    () =>
      resolvedSpots.map(({ spot, index, point, category }) => ({
        id: spot.id,
        lat: point.lat,
        lng: point.lng,
        category,
        state: 'upcoming',
        label: String(index + 1),
        title: spot.title,
        selected: spot.id === activeSpot?.id,
      })),
    [resolvedSpots, activeSpot?.id]
  );

  return (
    <>
      <div className="mb-4">
        <TravelMap
          id={`dest-preview-${destinationName}`}
          mode="static"
          snapshotKey={`dest_preview_${destinationName}`}
          heightClassName="h-[185px]"
          markers={staticMarkers}
          padding={38}
          onMapPress={() => setExpanded(true)}
          overlayTopRight={
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(true);
              }}
              className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/95 hover:bg-white text-[#1d1b19] text-[11px] font-semibold shadow-sm border border-[#e0c0b1]/45 spring-tap cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px] text-[#ff7a1a]">
                open_in_full
              </span>
              <span>Expand Map</span>
            </button>
          }
          overlayBottomLeft={
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(true);
              }}
              className="px-3 py-1.5 rounded-full bg-white/95 backdrop-blur-md text-[11px] font-semibold text-[#584236] shadow-sm border border-[#e0c0b1]/45 cursor-pointer"
            >
              {resolvedSpots.length || spots.length} Must-Visit Spots · Tap to explore
            </button>
          }
        />
      </div>

      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${destinationName} Must-Visit Spots Map`}
        >
          <div className="bg-white rounded-[28px] w-full max-w-4xl overflow-hidden shadow-2xl border border-[#e0c0b1]/40 flex flex-col max-h-[92vh]">
            <div className="px-5 py-3.5 flex items-center justify-between border-b border-[#e0c0b1]/30 bg-[#fef8f4]">
              <div>
                <h3 className="font-display text-[17px] font-bold text-[#1d1b19]">
                  {destinationName} · Must-Visit Spots
                </h3>
                <p className="text-[12px] text-[#584236]">
                  Tap any numbered marker to inspect spot details &amp; directions
                </p>
              </div>
              <button
                type="button"
                aria-label="Close full-screen map"
                onClick={() => setExpanded(false)}
                className="w-11 h-11 rounded-full bg-white border border-[#e0c0b1]/40 flex items-center justify-center text-[#1d1b19] hover:bg-[#f9f2ef] cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              <TravelMap
                id={`dest-fullscreen-${destinationName}`}
                mode="interactive"
                showThemeToggle
                heightClassName="h-[52vh] min-h-[300px]"
                markers={interactiveMarkers}
                focusPoint={
                  activeLoc ? { lat: activeLoc.lat, lng: activeLoc.lng } : null
                }
                padding={56}
                onMarkerPress={(id) => setSelectedSpotId(id)}
              />

              {activeSpot && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#f9f2ef] rounded-2xl p-3.5 border border-[#e0c0b1]/35">
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold text-[#9c4500]">
                      {activeSpot.category}
                      {activeLoc?.openingHours ? ` · ${activeLoc.openingHours}` : ''}
                    </span>
                    <h4 className="font-display text-[16px] font-bold text-[#1d1b19] truncate">
                      {activeSpot.title}
                    </h4>
                    <p className="text-[12px] text-[#584236] truncate">
                      {activeSpot.subtitle}
                    </p>
                  </div>

                  <a
                    href={buildDirectionsUrl({
                      title: activeSpot.title,
                      destinationName,
                      lat: activeLoc?.lat,
                      lng: activeLoc?.lng,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[13px] font-semibold shrink-0 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      directions
                    </span>
                    <span>Directions</span>
                  </a>
                </div>
              )}

              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {spots.map((sp, idx) => {
                  const selected = sp.id === activeSpot?.id;
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => setSelectedSpotId(sp.id)}
                      className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#ff7a1a] text-white'
                          : 'bg-[#f9f2ef] text-[#584236] hover:bg-[#f3ede9]'
                      }`}
                    >
                      <span className="tabular-nums">{idx + 1}.</span>
                      <span>{sp.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
