import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePlaceResolver } from '../../hooks/usePlaceResolver';
import {
  buildFallbackStraightLineRoute,
  defaultRoutingService,
  RouteResult,
} from '../../services/routingService';
import {
  ItineraryStop,
  KarvaanTravelMode,
  RescueAlternative,
  StampCategory,
  TravelMapMarker,
  TravelMapRoute,
} from '../../types/karvaan';
import { formatDistance, formatDuration } from '../../utils/mapsUtils';
import { TravelMap } from './TravelMap';
import { TravelModeBar } from './TravelModeBar';

interface RescueComparisonMapProps {
  mapInstanceId: string;
  destinationName: string;
  originalStop: ItineraryStop;
  replacement: RescueAlternative;
  alternatives?: RescueAlternative[];
  onSelectAlternative?: (alt: RescueAlternative) => void;
  rerouteTrigger?: number;
  isOffline: boolean;
  travelMode: KarvaanTravelMode;
  reducedMotion?: boolean;
  onChangeTravelMode: (mode: KarvaanTravelMode) => void;
}

function mapAltCategory(rawCategory: string): StampCategory {
  const lower = rawCategory.toLowerCase();
  if (lower.includes('food') || lower.includes('cafe') || lower.includes('eat')) {
    return 'Food';
  }
  if (lower.includes('nature') || lower.includes('park') || lower.includes('lake')) {
    return 'Nature';
  }
  if (lower.includes('adventure') || lower.includes('craft') || lower.includes('trek')) {
    return 'Adventure';
  }
  if (lower.includes('night') || lower.includes('evening')) {
    return 'Nightlife';
  }
  return 'Culture';
}

export const RescueComparisonMap: React.FC<RescueComparisonMapProps> = ({
  mapInstanceId,
  destinationName,
  originalStop,
  replacement,
  alternatives,
  onSelectAlternative,
  rerouteTrigger = 0,
  isOffline,
  travelMode,
  reducedMotion = false,
  onChangeTravelMode,
}) => {
  const candidateList = useMemo(() => {
    const base =
      alternatives && alternatives.length > 0 ? alternatives.slice(0, 3) : [replacement];
    if (!base.some((item) => item.id === replacement.id)) {
      return [replacement, ...base.slice(0, 2)];
    }
    return base;
  }, [alternatives, replacement]);

  const queries = useMemo(
    () => [
      {
        id: 'original',
        query: `${originalStop.title}, ${destinationName}, India`,
        destinationHint: destinationName,
        lat: originalStop.lat,
        lng: originalStop.lng,
        placeId: originalStop.placeId,
      },
      ...candidateList.map((alt) => ({
        id: `alt::${alt.id}`,
        query: `${alt.title}, ${destinationName}, India`,
        destinationHint: destinationName,
        lat: alt.lat,
        lng: alt.lng,
        placeId: alt.placeId,
      })),
    ],
    [originalStop, candidateList, destinationName]
  );

  const { locations } = usePlaceResolver(queries, true);

  const origPt = locations.original
    ? { lat: locations.original.lat, lng: locations.original.lng }
    : null;
  const activeReplLoc = locations[`alt::${replacement.id}`];
  const replPt = activeReplLoc
    ? { lat: activeReplLoc.lat, lng: activeReplLoc.lng }
    : null;

  const [candidateRouteResult, setCandidateRouteResult] =
    useState<RouteResult | null>(null);
  const [previousRouteObj, setPreviousRouteObj] = useState<TravelMapRoute | null>(
    null
  );
  const [rerouteAnimating, setRerouteAnimating] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);

  const lastRouteRef = useRef<TravelMapRoute | null>(null);

  useEffect(() => {
    if (!origPt || !replPt) {
      setCandidateRouteResult(null);
      return;
    }

    const pts = [origPt, replPt];
    const applyNewRoute = (res: RouteResult) => {
      const nextRoute: TravelMapRoute = {
        coordinates: res.coordinates,
        dashed: res.isFallback,
      };
      if (lastRouteRef.current) {
        setPreviousRouteObj(lastRouteRef.current);
      } else {
        setPreviousRouteObj({
          coordinates: [
            [origPt.lng, origPt.lat],
            [replPt.lng, replPt.lat],
          ],
          casingColor: '#D97706',
          color: '#F59E0B',
          dashed: true,
        });
      }
      lastRouteRef.current = nextRoute;
      setCandidateRouteResult(res);
      setRerouteAnimating(true);
      setRouteLoading(false);
    };

    if (isOffline) {
      applyNewRoute(buildFallbackStraightLineRoute(pts, travelMode));
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setRouteLoading(true);

    const timer = window.setTimeout(() => {
      defaultRoutingService
        .getRoute({
          points: pts,
          travelMode,
          signal: controller.signal,
        })
        .then((res) => {
          if (!cancelled) applyNewRoute(res);
        })
        .catch((err: unknown) => {
          if (cancelled || (err as Error)?.name === 'AbortError') return;
          applyNewRoute(buildFallbackStraightLineRoute(pts, travelMode));
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    origPt?.lat,
    origPt?.lng,
    replPt?.lat,
    replPt?.lng,
    travelMode,
    isOffline,
    replacement.id,
    rerouteTrigger,
  ]);

  useEffect(() => {
    if (!rerouteAnimating) return;
    const timer = window.setTimeout(() => {
      setRerouteAnimating(false);
    }, 640);
    return () => window.clearTimeout(timer);
  }, [rerouteAnimating]);

  const markers: TravelMapMarker[] = useMemo(() => {
    const out: TravelMapMarker[] = [];
    if (origPt) {
      out.push({
        id: 'closed-stop',
        lat: origPt.lat,
        lng: origPt.lng,
        category: 'Culture',
        state: 'closed',
        label: '!',
        title: `Closed: ${originalStop.title}`,
      });
    }

    const letters = ['A', 'B', 'C'];
    candidateList.forEach((alt, index) => {
      const loc = locations[`alt::${alt.id}`];
      if (!loc) return;
      const isActive = alt.id === replacement.id;
      out.push({
        id: `alt::${alt.id}`,
        lat: loc.lat,
        lng: loc.lng,
        category: mapAltCategory(alt.category),
        state: isActive ? 'upcoming' : 'ghost',
        label: letters[index] || String(index + 1),
        title: alt.title,
        selected: isActive,
        opacity: isActive ? 1 : 0.56,
      });
    });

    return out;
  }, [origPt, originalStop.title, candidateList, locations, replacement.id]);

  const candidateRoute: TravelMapRoute | null = useMemo(() => {
    if (!candidateRouteResult || candidateRouteResult.coordinates.length < 2) {
      return null;
    }
    return {
      coordinates: candidateRouteResult.coordinates,
      dashed: candidateRouteResult.isFallback,
    };
  }, [candidateRouteResult]);

  return (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[12px] leading-[1.4] font-semibold text-[#584236]">
          <span className="inline-flex items-center gap-2 text-[#773300]">
            <span className="w-6 h-6 rounded-full bg-amber-600 text-white text-[12px] leading-[1.4] font-bold inline-flex items-center justify-center shrink-0">
              !
            </span>
            Closed/Missed
          </span>
          <span aria-hidden="true">→</span>
          <span className="inline-flex items-center gap-2 text-[#9c4500]">
            <span className="w-6 h-6 rounded-full bg-[#EA580C] text-white text-[12px] leading-[1.4] font-bold inline-flex items-center justify-center shrink-0">
              A
            </span>
            Preview ({candidateList.length} options)
          </span>
        </div>

        {candidateRouteResult && candidateRouteResult.distanceMeters > 0 && (
          <span className="text-[12px] leading-[1.4] font-bold text-[#9c4500] tabular-nums">
            {formatDistance(candidateRouteResult.distanceMeters)} ·{' '}
            {formatDuration(candidateRouteResult.durationMillis)}
          </span>
        )}
      </div>

      <TravelModeBar
        mode={travelMode}
        onChange={onChangeTravelMode}
        compact
        isOffline={isOffline}
      />

      <TravelMap
        id={mapInstanceId}
        mode="interactive"
        heightClassName="h-[180px]"
        isOffline={isOffline}
        markers={markers}
        route={candidateRoute}
        previousRoute={previousRouteObj}
        rerouteAnimating={rerouteAnimating}
        reducedMotion={reducedMotion}
        padding={38}
        onMarkerPress={(markerId) => {
          if (!markerId.startsWith('alt::') || !onSelectAlternative) return;
          const altId = markerId.replace('alt::', '');
          const chosen = candidateList.find((a) => a.id === altId);
          if (chosen) onSelectAlternative(chosen);
        }}
        overlayTopRight={
          routeLoading ? (
            <div className="px-3 py-1 rounded-full bg-white/95 text-[12px] leading-[1.4] font-semibold text-[#584236]">
              Measuring detour...
            </div>
          ) : null
        }
      />
    </div>
  );
};
