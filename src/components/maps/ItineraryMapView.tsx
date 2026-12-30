import {
  Check,
  Clock,
  CloudOff,
  Compass,
  MapPin,
  Navigation,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CURATED_TRIBE_PICKS } from '../../data/indiaPlacesCoords';
import { usePlaceResolver } from '../../hooks/usePlaceResolver';
import {
  buildFallbackStraightLineRoute,
  defaultRoutingService,
  RouteResult,
} from '../../services/routingService';
import {
  ItineraryStop,
  KarvaanTravelMode,
  StopStatus,
  TravelMapMarker,
  TravelMapRoute,
  TribeMapPick,
} from '../../types/karvaan';
import { pointInBbox } from '../../utils/mapGeometry';
import {
  buildDirectionsUrl,
  formatDistance,
  formatDuration,
  LatLngPoint,
} from '../../utils/mapsUtils';
import {
  getTribeStampCount,
  haversineDistanceMeters,
  inferStopCategory,
  normalizePlaceId,
} from '../../utils/passportUtils';
import { PlacePhotoThumb } from './PlacePhotoThumb';
import { TravelMap, TravelMapUserLocation } from './TravelMap';
import { TravelModeBar } from './TravelModeBar';

interface ItineraryMapViewProps {
  dayNumber: number;
  dayTitle: string;
  destinationName: string;
  stops: ItineraryStop[];
  isOffline: boolean;
  travelMode: KarvaanTravelMode;
  placeStampCounts?: Record<string, number>;
  reducedMotion?: boolean;
  onChangeTravelMode: (mode: KarvaanTravelMode) => void;
  onDisableOffline?: () => void;
  onCheckInStop?: (stop: ItineraryStop, verified?: boolean) => void;
  onAddTribePick?: (pick: TribeMapPick) => void;
}

const MAP_PADDING = { top: 48, right: 42, bottom: 56, left: 42 };

export const ItineraryMapView: React.FC<ItineraryMapViewProps> = ({
  dayNumber,
  dayTitle,
  destinationName,
  stops,
  isOffline,
  travelMode,
  placeStampCounts,
  reducedMotion = false,
  onChangeTravelMode,
  onDisableOffline,
  onCheckInStop,
  onAddTribePick,
}) => {
  const [selectedStopId, setSelectedStopId] = useState<string>(
    stops[0]?.id ?? ''
  );
  const [openedPinStopId, setOpenedPinStopId] = useState<string | null>(null);
  const [openedTribePick, setOpenedTribePick] = useState<TribeMapPick | null>(
    null
  );
  const [showTribePicks, setShowTribePicks] = useState<boolean>(false);
  const [visibleBounds, setVisibleBounds] = useState<
    [number, number, number, number] | null
  >(null);

  const [locationConsent, setLocationConsent] = useState<
    'prompt' | 'granted' | 'denied' | 'dismissed'
  >('prompt');
  const [userLocation, setUserLocation] =
    useState<TravelMapUserLocation | null>(null);

  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  const [focusPoint, setFocusPoint] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [pinUserTravelInfo, setPinUserTravelInfo] = useState<{
    distanceMeters: number;
    durationMillis: number;
  } | null>(null);

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const programmaticScrollUntilRef = useRef<number>(0);
  const scrollRafRef = useRef<number | null>(null);
  const tribeBoundsCacheRef = useRef<Map<string, TribeMapPick[]>>(new Map());

  useEffect(() => {
    if (!stops.some((s) => s.id === selectedStopId)) {
      const nextId = stops[0]?.id ?? '';
      if (selectedStopId !== nextId) {
        setSelectedStopId(nextId);
      }
      setOpenedPinStopId((prev) => (prev !== null ? null : prev));
    }
  }, [stops, selectedStopId]);

  const requestUserLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setLocationConsent('denied');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationConsent('granted');
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading,
        });
      },
      () => {
        setLocationConsent('denied');
        setUserLocation(null);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 45000 }
    );
  }, []);

  // Silently attach GPS dot if already granted without prompting automatically
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('permissions' in navigator) ||
      !('geolocation' in navigator)
    ) {
      return;
    }
    let mounted = true;
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((res) => {
        if (!mounted) return;
        if (res.state === 'granted') {
          requestUserLocation();
        } else if (res.state === 'denied') {
          setLocationConsent('denied');
        }
      })
      .catch(() => {
        // Permissions API unavailable
      });
    return () => {
      mounted = false;
    };
  }, [requestUserLocation]);

  const placeQueries = useMemo(
    () =>
      stops.map((st) => ({
        id: st.id,
        query: `${st.title}, ${destinationName}, India`,
        destinationHint: destinationName,
        lat: st.lat,
        lng: st.lng,
        placeId: st.placeId,
      })),
    [stops, destinationName]
  );

  const { locations } = usePlaceResolver(placeQueries, true);

  const orderedPoints = useMemo(() => {
    const pts: {
      stop: ItineraryStop;
      index: number;
      point: LatLngPoint;
      placeId?: string;
    }[] = [];
    stops.forEach((stop, index) => {
      const loc = locations[stop.id];
      if (loc) {
        pts.push({
          stop,
          index,
          point: { lat: loc.lat, lng: loc.lng },
          placeId: stop.placeId || loc.placeId,
        });
      }
    });
    return pts;
  }, [stops, locations]);

  // Fetch debounced day route via RoutingService (or straight-line offline fallback)
  useEffect(() => {
    if (orderedPoints.length < 2) {
      setRouteResult(null);
      setRouteLoading(false);
      return;
    }

    const pts = orderedPoints.map((p) => p.point);
    if (isOffline) {
      setRouteResult(buildFallbackStraightLineRoute(pts, travelMode));
      setRouteLoading(false);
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
          if (cancelled) return;
          setRouteResult(res);
          setRouteLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled || (err as Error)?.name === 'AbortError') return;
          setRouteResult(buildFallbackStraightLineRoute(pts, travelMode));
          setRouteLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [orderedPoints, travelMode, isOffline]);

  // Identify next unvisited stop within 150m of user's GPS
  const arrivalPromptStop = useMemo(() => {
    if (!userLocation || locationConsent !== 'granted') return null;
    for (const item of orderedPoints) {
      const status: StopStatus =
        item.stop.status || (item.stop.completed ? 'visited' : 'upcoming');
      if (status !== 'upcoming') continue;
      const dist = haversineDistanceMeters(
        userLocation.lat,
        userLocation.lng,
        item.point.lat,
        item.point.lng
      );
      if (dist <= 150) {
        return { stop: item.stop, distanceMeters: Math.round(dist) };
      }
    }
    return null;
  }, [orderedPoints, userLocation, locationConsent]);

  // Visible tribe picks filtered by current map bounds & cached per viewport tile key
  const visibleTribePicks = useMemo(() => {
    if (!showTribePicks) return [];
    const stopsKey = `${destinationName}:${stops.map((s) => s.id).join(',')}`;
    const boundsKey = visibleBounds
      ? `${stopsKey}::${visibleBounds.map((v) => v.toFixed(2)).join(',')}`
      : `${stopsKey}::all`;
    const cached = tribeBoundsCacheRef.current.get(boundsKey);
    if (cached) return cached;

    const existingTitles = new Set(
      stops.map((s) => s.title.toLowerCase().trim())
    );
    const matching = CURATED_TRIBE_PICKS.filter((pick) => {
      if (existingTitles.has(pick.title.toLowerCase().trim())) return false;
      if (!visibleBounds) {
        return pick.city.toLowerCase().includes(destinationName.toLowerCase()) ||
          destinationName.toLowerCase().includes(pick.city.toLowerCase());
      }
      return pointInBbox(pick.lat, pick.lng, visibleBounds);
    });
    tribeBoundsCacheRef.current.set(boundsKey, matching);
    return matching;
  }, [showTribePicks, visibleBounds, stops, destinationName]);

  const mapMarkers: TravelMapMarker[] = useMemo(() => {
    const stopMarkers: TravelMapMarker[] = orderedPoints.map(
      ({ stop, index, point }) => {
        const status: StopStatus =
          stop.status || (stop.completed ? 'visited' : 'upcoming');
        const markerState =
          status === 'visited'
            ? 'visited'
            : status === 'skipped'
              ? stop.skippedReason === 'closed'
                ? 'closed'
                : 'skipped'
              : 'upcoming';

        const isNextArrival = arrivalPromptStop?.stop.id === stop.id;
        return {
          id: stop.id,
          lat: point.lat,
          lng: point.lng,
          category: inferStopCategory(stop),
          state: markerState,
          label: String(index + 1),
          title: stop.title,
          selected: stop.id === selectedStopId,
          pulsing: isNextArrival,
        };
      }
    );

    const tribeMarkers: TravelMapMarker[] = visibleTribePicks.map((pick) => ({
      id: `tribe::${pick.id}`,
      lat: pick.lat,
      lng: pick.lng,
      category: pick.category,
      state: 'tribe',
      badgeCount: pick.stampCount,
      title: pick.title,
      selected: openedTribePick?.id === pick.id,
    }));

    return [...stopMarkers, ...tribeMarkers];
  }, [
    orderedPoints,
    selectedStopId,
    arrivalPromptStop?.stop.id,
    visibleTribePicks,
    openedTribePick?.id,
  ]);

  const mapRoute: TravelMapRoute | null = useMemo(() => {
    if (!routeResult || routeResult.coordinates.length < 2) return null;
    return {
      coordinates: routeResult.coordinates,
      dashed: routeResult.isFallback,
    };
  }, [routeResult]);

  const openedPinStop = useMemo(
    () => stops.find((s) => s.id === openedPinStopId) || null,
    [stops, openedPinStopId]
  );

  // Compute live travel time from user's location to the tapped pin
  useEffect(() => {
    if (
      !openedPinStop ||
      !userLocation ||
      locationConsent !== 'granted'
    ) {
      setPinUserTravelInfo(null);
      return;
    }
    const loc = locations[openedPinStop.id];
    if (!loc) {
      setPinUserTravelInfo(null);
      return;
    }

    if (isOffline) {
      const est = buildFallbackStraightLineRoute(
        [
          { lat: userLocation.lat, lng: userLocation.lng },
          { lat: loc.lat, lng: loc.lng },
        ],
        travelMode
      );
      setPinUserTravelInfo({
        distanceMeters: est.distanceMeters,
        durationMillis: est.durationMillis,
      });
      return;
    }

    let cancelled = false;
    defaultRoutingService
      .getRoute({
        points: [
          { lat: userLocation.lat, lng: userLocation.lng },
          { lat: loc.lat, lng: loc.lng },
        ],
        travelMode,
      })
      .then((res) => {
        if (!cancelled) {
          setPinUserTravelInfo({
            distanceMeters: res.distanceMeters,
            durationMillis: res.durationMillis,
          });
        }
      })
      .catch(() => {
        // Keep null gracefully
      });

    return () => {
      cancelled = true;
    };
  }, [
    openedPinStop,
    userLocation,
    locationConsent,
    locations,
    isOffline,
    travelMode,
  ]);

  const scrollCardIntoView = useCallback((stopId: string) => {
    const cardEl = cardRefs.current[stopId];
    if (!cardEl) return;
    programmaticScrollUntilRef.current = Date.now() + 450;
    cardEl.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, []);

  const handleMarkerPress = useCallback(
    (markerId: string) => {
      if (markerId.startsWith('tribe::')) {
        const pickId = markerId.replace('tribe::', '');
        const found = CURATED_TRIBE_PICKS.find((p) => p.id === pickId) || null;
        setOpenedPinStopId(null);
        setOpenedTribePick(found);
        if (found) {
          setFocusPoint({ lat: found.lat, lng: found.lng });
        }
        return;
      }

      setOpenedTribePick(null);
      setSelectedStopId(markerId);
      setOpenedPinStopId(markerId);
      const loc = locations[markerId];
      if (loc) {
        setFocusPoint({ lat: loc.lat, lng: loc.lng });
      }
      scrollCardIntoView(markerId);
    },
    [locations, scrollCardIntoView]
  );

  const handleSelectCard = useCallback(
    (stopId: string) => {
      setOpenedTribePick(null);
      setSelectedStopId(stopId);
      setOpenedPinStopId(stopId);
      const loc = locations[stopId];
      if (loc) {
        setFocusPoint({ lat: loc.lat, lng: loc.lng });
      }
      scrollCardIntoView(stopId);
    },
    [locations, scrollCardIntoView]
  );

  const handleCarouselScroll = useCallback(() => {
    if (Date.now() < programmaticScrollUntilRef.current) return;
    if (scrollRafRef.current !== null) {
      cancelAnimationFrame(scrollRafRef.current);
    }
    scrollRafRef.current = requestAnimationFrame(() => {
      const container = carouselRef.current;
      if (!container) return;
      const containerCenter = container.scrollLeft + container.clientWidth / 2;
      let closestId: string | null = null;
      let closestDist = Infinity;

      for (const stop of stops) {
        const el = cardRefs.current[stop.id];
        if (!el) continue;
        const cardCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(cardCenter - containerCenter);
        if (dist < closestDist) {
          closestDist = dist;
          closestId = stop.id;
        }
      }

      if (closestId && closestId !== selectedStopId) {
        setSelectedStopId(closestId);
      }
    });
  }, [stops, selectedStopId]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const handleRegionChange = useCallback(
    (b: [number, number, number, number]) => {
      setVisibleBounds((prev) => {
        if (
          prev &&
          Math.abs(prev[0] - b[0]) < 0.002 &&
          Math.abs(prev[1] - b[1]) < 0.002 &&
          Math.abs(prev[2] - b[2]) < 0.002 &&
          Math.abs(prev[3] - b[3]) < 0.002
        ) {
          return prev;
        }
        return b;
      });
    },
    []
  );

  const handleMapPress = useCallback(() => {
    setOpenedPinStopId(null);
    setOpenedTribePick(null);
  }, []);

  const openedStopLoc = openedPinStop ? locations[openedPinStop.id] : undefined;
  const openedStopStatus: StopStatus = openedPinStop
    ? openedPinStop.status || (openedPinStop.completed ? 'visited' : 'upcoming')
    : 'upcoming';

  return (
    <section className="space-y-3" aria-label={`Day ${dayNumber} Map View`}>
      {/* Header Row + Travel Mode */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="font-display text-[15px] leading-[1.3] font-bold text-[#1d1b19] break-words">
            Day {dayNumber} · {dayTitle}
          </h2>
          <p className="text-[12px] leading-[1.4] text-[#584236] tabular-nums">
            {stops.length} stops
            {routeResult && routeResult.distanceMeters > 0
              ? ` · ${formatDistance(routeResult.distanceMeters)} · ${formatDuration(
                  routeResult.durationMillis
                )}${routeResult.isFallback ? ' (est.)' : ''}`
              : ''}
          </p>
        </div>

        <TravelModeBar
          mode={travelMode}
          onChange={onChangeTravelMode}
          compact
          isOffline={isOffline}
        />
      </div>

      {/* Contextual Location Permission Bar */}
      {locationConsent === 'prompt' && (
        <div className="rounded-2xl bg-[#fff3e6] p-3 min-[900px]:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <Navigation size={16} className="text-[#9c4500] shrink-0 mt-0.5" />
            <p className="text-[13px] leading-[1.45] font-medium text-[#5e2700]">
              Share location to see live travel times and arrival check-in prompts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={requestUserLocation}
              className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[13px] leading-[1.45] font-bold cursor-pointer"
            >
              Allow Location
            </button>
            <button
              type="button"
              onClick={() => setLocationConsent('dismissed')}
              className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white text-[#584236] border border-[#e0c0b1] text-[13px] leading-[1.45] font-semibold cursor-pointer"
            >
              Not now
            </button>
          </div>
        </div>
      )}

      {/* Within 150m Proximity Check-in Prompt */}
      {arrivalPromptStop && onCheckInStop && (
        <div className="rounded-2xl bg-[#FFF7ED] border border-[#FB923C]/70 p-3 min-[900px]:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Sparkles size={16} className="text-[#9c4500] shrink-0" />
            <p className="text-[13px] leading-[1.45] font-bold text-[#773300] break-words">
              You&apos;re here ({arrivalPromptStop.distanceMeters}m) — check in at{' '}
              {arrivalPromptStop.stop.title}?
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCheckInStop(arrivalPromptStop.stop, true)}
            className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white text-[13px] leading-[1.45] font-bold shrink-0 cursor-pointer"
          >
            Check in
          </button>
        </div>
      )}

      {/* Map Controls Row: Tribe Picks Toggle + Offline Restore */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setShowTribePicks((prev) => {
              const next = !prev;
              if (!next) setOpenedTribePick(null);
              return next;
            });
          }}
          aria-pressed={showTribePicks}
          className={`min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-2 px-3 rounded-full text-[13px] leading-[1.45] font-semibold border transition-colors cursor-pointer ${
            showTribePicks
              ? 'bg-[#1d1b19] text-white border-[#1d1b19]'
              : 'bg-white text-[#584236] border-[#e0c0b1] hover:bg-[#f9f2ef]'
          }`}
        >
          <Compass size={14} />
          <span>Show tribe picks</span>
        </button>

        {isOffline && onDisableOffline && (
          <button
            type="button"
            onClick={onDisableOffline}
            className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-2 px-3 rounded-full bg-amber-50 text-[#773300] border border-amber-300 text-[13px] leading-[1.45] font-semibold cursor-pointer"
          >
            <CloudOff size={14} />
            <span>Switch to Online Tiles</span>
          </button>
        )}
      </div>

      {/* Main Interactive MapLibre Map */}
      <TravelMap
        id={`itinerary-day-${dayNumber}-map`}
        mode="interactive"
        showThemeToggle
        heightClassName="h-[280px] min-[900px]:h-[300px]"
        isOffline={isOffline}
        markers={mapMarkers}
        route={mapRoute}
        focusPoint={focusPoint}
        showUserLocation={locationConsent === 'granted'}
        userLocation={userLocation}
        reducedMotion={reducedMotion}
        padding={MAP_PADDING}
        onMarkerPress={handleMarkerPress}
        onRegionChange={handleRegionChange}
        onMapPress={handleMapPress}
        overlayTopRight={
          routeLoading ? (
            <div className="px-3 py-1 rounded-full bg-white/95 backdrop-blur-md text-[12px] leading-[1.4] font-semibold text-[#584236] border border-[#e0c0b1]/40">
              Tracing route...
            </div>
          ) : null
        }
      />

      {/* Tapped Stop Bottom Sheet Details */}
      {openedPinStop && (
        <div
          className="rounded-2xl bg-white border border-[#e0c0b1]/55 p-3 min-[900px]:p-4 space-y-2"
          role="region"
          aria-label={`Stop details for ${openedPinStop.title}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1 flex-1">
              <div className="flex items-center gap-2 flex-wrap text-[12px] leading-[1.4] font-semibold">
                <span className="text-[#9c4500] font-bold">
                  {inferStopCategory(openedPinStop)}
                </span>
                <span className="text-[#584236] tabular-nums">
                  {openedPinStop.time} · {openedPinStop.duration}
                </span>
              </div>
              <h3 className="font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words">
                {openedPinStop.title}
              </h3>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-[1.4] text-[#584236]">
                <span className="inline-flex items-center gap-1">
                  <Clock size={14} className="text-[#9c4500]" />
                  {openedStopLoc?.openingHours || '08:00 AM – 06:00 PM'}
                </span>
                {locationConsent === 'granted' && pinUserTravelInfo && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#9c4500] tabular-nums">
                    <MapPin size={14} />
                    {formatDuration(pinUserTravelInfo.durationMillis)} away (
                    {formatDistance(pinUserTravelInfo.distanceMeters)})
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              aria-label="Close stop sheet"
              onClick={() => setOpenedPinStopId(null)}
              className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] shrink-0 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {onCheckInStop && openedStopStatus !== 'visited' && (
              <button
                type="button"
                onClick={() =>
                  onCheckInStop(
                    openedPinStop,
                    arrivalPromptStop?.stop.id === openedPinStop.id
                  )
                }
                className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white text-[13px] leading-[1.45] font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Check size={14} />
                <span>Check in</span>
              </button>
            )}

            <a
              href={buildDirectionsUrl({
                title: openedPinStop.title,
                destinationName,
                lat: openedStopLoc?.lat ?? openedPinStop.lat,
                lng: openedStopLoc?.lng ?? openedPinStop.lng,
                travelMode,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/70 text-[#1d1b19] text-[13px] leading-[1.45] font-semibold inline-flex items-center gap-2"
            >
              <Navigation size={14} className="text-[#9c4500]" />
              <span>Navigate</span>
            </a>
          </div>
        </div>
      )}

      {/* Tapped Tribe Pick Tip Sheet */}
      {openedTribePick && (
        <div
          className="rounded-2xl bg-[#fffaf5] border border-[#ffb68e]/70 p-3 min-[900px]:p-4 space-y-2"
          role="region"
          aria-label={`Tribe pick: ${openedTribePick.title}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[12px] leading-[1.4]">
                <span className="inline-flex items-center gap-1 text-[#773300] font-bold">
                  <Users size={14} />
                  {openedTribePick.stampCount} stamped here
                </span>
                <span className="font-semibold text-[#584236]">
                  {openedTribePick.category}
                </span>
              </div>
              <h3 className="font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words">
                {openedTribePick.title}
              </h3>
              <p className="text-[13px] leading-[1.45] text-[#584236]">
                {openedTribePick.tip}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close tribe tip"
              onClick={() => setOpenedTribePick(null)}
              className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-white border border-[#e0c0b1] flex items-center justify-center text-[#584236] shrink-0 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          {onAddTribePick && (
            <button
              type="button"
              onClick={() => {
                onAddTribePick(openedTribePick);
                setOpenedTribePick(null);
              }}
              className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[13px] leading-[1.45] font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>+ Add to itinerary</span>
            </button>
          )}
        </div>
      )}

      {/* Two-Way Synced Stops Carousel */}
      <div
        ref={carouselRef}
        onScroll={handleCarouselScroll}
        className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 pt-1"
        aria-label="Day stops carousel"
      >
        {stops.map((stop, idx) => {
          const isSelected = stop.id === selectedStopId;
          const resolvedLoc = locations[stop.id];
          const stopStatus: StopStatus =
            stop.status || (stop.completed ? 'visited' : 'upcoming');
          const safePlaceId = normalizePlaceId(stop.placeId || stop.id);
          const tribeCount = getTribeStampCount(
            safePlaceId,
            placeStampCounts?.[safePlaceId]
          );
          return (
            <div
              key={stop.id}
              ref={(el) => {
                cardRefs.current[stop.id] = el;
              }}
              onClick={() => handleSelectCard(stop.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectCard(stop.id);
                }
              }}
              className={`snap-center shrink-0 w-[280px] sm:w-[300px] rounded-2xl p-3 bg-white border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                isSelected
                  ? 'border-[#ff7a1a] ring-2 ring-[#ff7a1a]/25'
                  : 'border-[#e0c0b1]/45 hover:border-[#ffb68e]'
              } ${stopStatus === 'skipped' ? 'opacity-75' : ''}`}
            >
              {/* Top Row: index + time on left, price on right */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full text-[12px] leading-[1.4] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                      stopStatus === 'visited'
                        ? 'bg-[#15803D] text-white'
                        : stopStatus === 'skipped'
                          ? 'bg-[#57534E] text-white'
                          : isSelected
                            ? 'bg-[#ff7a1a] text-white'
                            : 'bg-[#ffdbca] text-[#9c4500]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="text-[12px] leading-[1.4] font-semibold text-[#9c4500] tabular-nums">
                    {stop.time}
                  </span>
                </div>

                <span className="text-[13px] leading-[1.45] font-bold text-[#1d1b19] tabular-nums shrink-0">
                  ₹{stop.cost.toLocaleString('en-IN')}
                </span>
              </div>

              {/* Body Row: Thumb + Title + Duration + Tribe */}
              <div className="flex gap-3 items-start">
                <PlacePhotoThumb
                  placeId={stop.placeId || resolvedLoc?.placeId}
                  localSrc={stop.image}
                  alt={stop.title}
                  attribution={stop.photoAttribution}
                  className="w-14 h-14 rounded-xl object-cover shrink-0"
                />

                <div className="flex-1 min-w-0">
                  <h3 className="font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words">
                    {stop.title}
                  </h3>

                  <p className="text-[12px] leading-[1.4] text-[#584236] mt-1 flex items-center gap-1 tabular-nums">
                    <span className="material-symbols-outlined text-[14px]">
                      schedule
                    </span>
                    <span>{stop.duration}</span>
                  </p>

                  <p className="text-[12px] leading-[1.4] text-[#773300] mt-1">
                    {tribeCount} people from your tribe stamped here
                  </p>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onCheckInStop && stopStatus !== 'visited' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCheckInStop(
                        stop,
                        arrivalPromptStop?.stop.id === stop.id
                      );
                    }}
                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white text-[13px] leading-[1.45] font-bold cursor-pointer"
                  >
                    Check in
                  </button>
                )}
                {stopStatus === 'visited' && (
                  <span className="px-3 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-[12px] leading-[1.4] font-bold">
                    Visited
                  </span>
                )}
                <a
                  href={buildDirectionsUrl({
                    title: stop.title,
                    destinationName,
                    lat: resolvedLoc?.lat ?? stop.lat,
                    lng: resolvedLoc?.lng ?? stop.lng,
                    travelMode,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-1 px-3 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca] text-[#773300] text-[13px] leading-[1.45] font-semibold transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-[14px]">
                    directions
                  </span>
                  <span>Go</span>
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
