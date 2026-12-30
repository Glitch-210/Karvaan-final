import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  ChevronDown,
  CloudDownload,
  CloudOff,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  SkipForward,
  Smartphone,
  Sparkles,
  Stamp as StampIcon,
  Trash2,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveKnownIndianPlace } from '../data/indiaPlacesCoords';
import { createDefaultChecklist, DESTINATIONS } from '../data/karvaanData';
import { OSM_ATTRIBUTION_TEXT } from '../config/placeDefaults';
import {
  fetchDestinationPlacesShortlist,
  fetchSmartAiRescueOptions,
} from '../services/aiPlannerService';
import {
  captureBrowserGpsPosition,
  verifyStopCheckInWithServer,
} from '../services/checkinService';
import {
  deleteOfflineMapPack,
  downloadTripOfflineMapPack,
  estimateTripOfflineMapPack,
  getOfflineMapPack,
  setOfflinePackKeepForever,
} from '../services/offlineMapManager';
import {
  BudgetTier,
  ChecklistItem,
  DisruptionType,
  ItineraryDay,
  ItineraryStop,
  KarvaanTravelMode,
  OfflineMapPack,
  RescueAlternative,
  SavedItinerary,
  StampCategory,
  StopStatus,
  TribeMapPick,
} from '../types/karvaan';
import { computeDayCompletionStats } from '../utils/aiItineraryHelpers';
import {
  GPS_PRESENCE_DISCLAIMER,
  isStopAlreadyVisited,
} from '../utils/checkinVerification';
import {
  addDayToItinerary,
  addStopToItineraryDay,
  deleteStopFromItinerary,
  editStopInItinerary,
  findMissingPlaceRefs,
  MAX_ITINERARY_DAYS,
  moveStopBetweenDays,
  removeDayFromItinerary,
  reorderStopInDay,
  updateTripDetails,
} from '../utils/itineraryCrud';
import { exportItineraryToPdf } from '../utils/itineraryPdfExport';
import { formatMegabytes, GeoPoint } from '../utils/mapGeometry';
import { buildDirectionsUrl } from '../utils/mapsUtils';
import {
  DESTINATION_COORDS,
  getTribeStampCount,
  haversineDistanceMeters,
  normalizePlaceId,
} from '../utils/passportUtils';
import {
  normalizePlaceName,
  ShortlistPlace,
} from '../utils/placesShortlist';
import {
  IndiaPlaceAutocompleteInput,
  SelectedIndiaPlace,
} from './maps/IndiaPlaceAutocompleteInput';
import { ItineraryMapView } from './maps/ItineraryMapView';
import { PlacePhotoThumb } from './maps/PlacePhotoThumb';
import { RescueComparisonMap } from './maps/RescueComparisonMap';
import { TripSummaryShareModal } from './TripSummaryShareModal';

interface ItineraryRescueScreenProps {
  itineraries: SavedItinerary[];
  activeItinerary: SavedItinerary | null;
  currentUid: string;
  loading: boolean;
  error: string | null;
  placeStampCounts: Record<string, number>;
  rerouteFocus?: { itineraryId: string; dayNumber: number; stopId: string } | null;
  onClearRerouteFocus?: () => void;
  onSelectItinerary: (id: string) => void;
  onCreateCustomTrip?: (params: {
    destinationId: string;
    destinationName: string;
    title?: string;
    subtitle?: string;
    daysCount: number;
    budgetTier: BudgetTier;
    startDate?: string;
    endDate?: string;
  }) => void;
  onUpdateItinerary: (updated: SavedItinerary) => void;
  onDeleteItinerary: (id: string) => void;
  onCreateTripPod: (itinerary: SavedItinerary) => void;
  onBackToDestinations: () => void;
  onCheckInStop: (params: {
    itinerary: SavedItinerary;
    dayNumber: number;
    stop: ItineraryStop;
    verified: boolean;
    checkedInAt?: string;
    distanceMeters?: number;
    accuracyMeters?: number;
  }) => void;
  onSkipStop: (params: {
    itinerary: SavedItinerary;
    dayNumber: number;
    stop: ItineraryStop;
  }) => void;
  onReopenSkippedStop: (params: {
    itinerary: SavedItinerary;
    dayNumber: number;
    stop: ItineraryStop;
  }) => void;
  onRearrangeUnvisitedStops: (
    itinerary: SavedItinerary,
    dayNumber: number
  ) => void;
  onActivateTripToday?: (itinerary: SavedItinerary) => void;
  onOpenTodayWidgetStudio?: () => void;
  justBuiltItineraryId?: string | null;
  onClearJustBuiltItinerary?: () => void;
  reducedMotion?: boolean;
  isGuestMode?: boolean;
  primaryArchetype?: string;
  travelerName?: string;
  onRequestSignIn?: (reason?: string) => void;
  onChecklistComplete?: () => void;
  onRouteRescued?: (fromTitle: string, toTitle: string) => void;
}

const DISRUPTION_TYPES: DisruptionType[] = ['Rain', 'Closed', 'Late', 'Other'];

type DayStatusFilter = 'all' | 'upcoming' | 'completed' | 'skipped';

function getStopStatus(stop: ItineraryStop): StopStatus {
  if (stop.status) return stop.status;
  return stop.completed ? 'visited' : 'upcoming';
}

function getDayMetrics(day: ItineraryDay) {
  let upcoming = 0;
  let visited = 0;
  let skipped = 0;
  for (const st of day.stops) {
    const s = getStopStatus(st);
    if (s === 'visited') visited += 1;
    else if (s === 'skipped') skipped += 1;
    else upcoming += 1;
  }
  return { upcoming, visited, skipped, total: day.stops.length };
}

function matchesDayFilter(day: ItineraryDay, filter: DayStatusFilter): boolean {
  if (filter === 'all') return true;
  const { upcoming, visited, skipped, total } = getDayMetrics(day);
  if (filter === 'upcoming') return total === 0 || upcoming > 0;
  if (filter === 'completed') return total > 0 && upcoming === 0 && visited > 0;
  return skipped > 0;
}

export const ItineraryRescueScreen: React.FC<ItineraryRescueScreenProps> = ({
  itineraries,
  activeItinerary,
  currentUid,
  loading,
  error,
  placeStampCounts,
  rerouteFocus,
  onClearRerouteFocus,
  onSelectItinerary,
  onCreateCustomTrip,
  onUpdateItinerary,
  onDeleteItinerary,
  onCreateTripPod,
  onBackToDestinations,
  onCheckInStop,
  onSkipStop,
  onReopenSkippedStop,
  onRearrangeUnvisitedStops,
  onActivateTripToday,
  onOpenTodayWidgetStudio,
  justBuiltItineraryId,
  onClearJustBuiltItinerary,
  reducedMotion = false,
  isGuestMode = false,
  primaryArchetype,
  travelerName,
  onRequestSignIn,
  onChecklistComplete,
  onRouteRescued,
}) => {
  const [selectedDayNum, setSelectedDayNum] = useState<number>(1);
  const [dayFilter, setDayFilter] = useState<DayStatusFilter>('all');
  const [viewMode, setViewMode] = useState<'timeline' | 'map'>('timeline');
  const [travelMode, setTravelMode] = useState<KarvaanTravelMode>('DRIVING');
  const [syncRetrying, setSyncRetrying] = useState(false);
  const [disruption, setDisruption] = useState<DisruptionType>('Rain');
  const [pickedStopId, setPickedStopId] = useState<string>('');
  const [selectedRescueAltId, setSelectedRescueAltId] = useState<string>('');
  const [rerouteAnimTick, setRerouteAnimTick] = useState(0);
  const [rescueSheetOpen, setRescueSheetOpen] = useState(false);
  const [rescueSuccessMsg, setRescueSuccessMsg] = useState<string | null>(null);
  const [aiRescueByKey, setAiRescueByKey] = useState<
    Record<string, { alternatives: RescueAlternative[]; note?: string }>
  >({});
  const [aiRescueNoticeByKey, setAiRescueNoticeByKey] = useState<
    Record<string, string>
  >({});
  const [aiRescueLoading, setAiRescueLoading] = useState(false);
  const [aiRescueTick, setAiRescueTick] = useState(0);
  const aiRescueCacheRef = useRef<
    Record<string, { alternatives: RescueAlternative[]; note?: string }>
  >({});
  const [offlinePack, setOfflinePack] = useState<OfflineMapPack | null>(null);
  const [offlineDownloading, setOfflineDownloading] = useState(false);
  const [offlineDownloadPct, setOfflineDownloadPct] = useState(0);
  const [offlineKeepForever, setOfflineKeepForever] = useState(false);
  const offlineAbortRef = useRef<AbortController | null>(null);
  const [showAddStopModal, setShowAddStopModal] = useState(false);
  const [addStopError, setAddStopError] = useState<string | null>(null);
  const [newStopTitle, setNewStopTitle] = useState('');
  const [selectedIndiaPlace, setSelectedIndiaPlace] =
    useState<SelectedIndiaPlace | null>(null);
  const [selectedShortlistPlace, setSelectedShortlistPlace] =
    useState<ShortlistPlace | null>(null);
  const [shortlistPlaces, setShortlistPlaces] = useState<ShortlistPlace[]>([]);
  const [shortlistLoading, setShortlistLoading] = useState(false);
  const [newStopTime, setNewStopTime] = useState('06:00 PM');
  const [newStopCost, setNewStopCost] = useState('500');
  const [editingStopCtx, setEditingStopCtx] = useState<{
    dayNumber: number;
    stop: ItineraryStop;
  } | null>(null);
  const [editStopTime, setEditStopTime] = useState('');
  const [editStopTitle, setEditStopTitle] = useState('');
  const [editStopDuration, setEditStopDuration] = useState('');
  const [editStopCost, setEditStopCost] = useState('0');
  const [editStopCategory, setEditStopCategory] =
    useState<StampCategory>('Culture');
  const [editStopSwapPlace, setEditStopSwapPlace] =
    useState<ShortlistPlace | null>(null);
  const [editStopError, setEditStopError] = useState<string | null>(null);
  const [confirmDeleteStopId, setConfirmDeleteStopId] = useState<string | null>(
    null
  );
  const [confirmRemoveDayNum, setConfirmRemoveDayNum] = useState<number | null>(
    null
  );
  const [showEditTripModal, setShowEditTripModal] = useState(false);
  const [editTripTitle, setEditTripTitle] = useState('');
  const [editTripSubtitle, setEditTripSubtitle] = useState('');
  const [editTripBudgetTier, setEditTripBudgetTier] =
    useState<BudgetTier>('Balanced');
  const [editTripBudgetCap, setEditTripBudgetCap] = useState('15000');
  const [editTripStartDate, setEditTripStartDate] = useState('');
  const [editTripEndDate, setEditTripEndDate] = useState('');
  const [editTripError, setEditTripError] = useState<string | null>(null);
  const [showNewTripModal, setShowNewTripModal] = useState(false);
  const [newTripDestId, setNewTripDestId] = useState<string>(
    DESTINATIONS[0]?.id || 'gokarna'
  );
  const [newTripTitle, setNewTripTitle] = useState('');
  const [newTripDays, setNewTripDays] = useState(3);
  const [newTripBudgetTier, setNewTripBudgetTier] =
    useState<BudgetTier>('Balanced');
  const [newTripStartDate, setNewTripStartDate] = useState('');
  const [newTripEndDate, setNewTripEndDate] = useState('');
  const [newTripError, setNewTripError] = useState<string | null>(null);
  const [checklistExpanded, setChecklistExpanded] = useState(false);
  const [rescueExpanded, setRescueExpanded] = useState(false);
  const [offlineExpanded, setOfflineExpanded] = useState(false);
  const [expandedStopId, setExpandedStopId] = useState<string | null>(null);
  const rescueSectionRef = useRef<HTMLElement | null>(null);
  const [newChecklistLabel, setNewChecklistLabel] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shareSummaryOpen, setShareSummaryOpen] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [gpsStatus, setGpsStatus] = useState<
    'idle' | 'checking' | 'granted' | 'denied' | 'unavailable'
  >('idle');
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null);
  const [verifyingStopId, setVerifyingStopId] = useState<string | null>(null);
  const [stopCheckInFeedback, setStopCheckInFeedback] = useState<
    Record<
      string,
      {
        type: 'error' | 'info';
        message: string;
        canManualFallback?: boolean;
      }
    >
  >({});

  const itinerary = activeItinerary;
  const isReadOnly = Boolean(
    itinerary?.ownerId &&
      itinerary.ownerId !== 'guest' &&
      itinerary.ownerId !== currentUid
  );

  const destination = useMemo(
    () =>
      DESTINATIONS.find((d) => d.id === itinerary?.destinationId) ||
      DESTINATIONS[0],
    [itinerary?.destinationId]
  );

  const dayCounts = useMemo(() => {
    const days = itinerary?.days || [];
    return {
      all: days.length,
      upcoming: days.filter((d) => matchesDayFilter(d, 'upcoming')).length,
      completed: days.filter((d) => matchesDayFilter(d, 'completed')).length,
      skipped: days.filter((d) => matchesDayFilter(d, 'skipped')).length,
    };
  }, [itinerary?.days]);

  const filteredDays = useMemo(() => {
    const days = itinerary?.days || [];
    if (dayFilter === 'all') return days;
    return days.filter((d) => matchesDayFilter(d, dayFilter));
  }, [itinerary?.days, dayFilter]);

  const activeDay = useMemo(
    () =>
      filteredDays.find((d) => d.dayNumber === selectedDayNum) ||
      filteredDays[0] ||
      null,
    [filteredDays, selectedDayNum]
  );

  const rescueDay = activeDay || itinerary?.days[0];

  const fetchCurrentPosition = useCallback(async () => {
    setGpsStatus('checking');
    setGpsErrorMsg(null);
    const res = await captureBrowserGpsPosition({ maximumAge: 30_000 });
    if (res.ok) {
      setUserCoords({
        lat: res.location.lat,
        lng: res.location.lng,
      });
      setGpsStatus('granted');
      setGpsErrorMsg(null);
      return;
    }
    setGpsStatus(res.status === 'denied' ? 'denied' : 'unavailable');
    setGpsErrorMsg(res.error);
  }, []);

  // Silently detect already-granted GPS permissions without forcing a popup
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('permissions' in navigator)) {
      return;
    }
    let mounted = true;
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((res) => {
        if (!mounted) return;
        if (res.state === 'granted') {
          fetchCurrentPosition();
        }
      })
      .catch(() => {
        // Permissions API unavailable in some webviews
      });
    return () => {
      mounted = false;
    };
  }, [fetchCurrentPosition]);

  // Handle reroute focus triggered from Passport skipped stamp
  useEffect(() => {
    if (!rerouteFocus || !itinerary) return;
    if (rerouteFocus.itineraryId !== itinerary.id) return;
    setSelectedDayNum(rerouteFocus.dayNumber);
    setPickedStopId(rerouteFocus.stopId);
    setDisruption('Closed');
    if (typeof window !== 'undefined' && window.innerWidth < 900) {
      setRescueSheetOpen(true);
    } else {
      setRescueExpanded(true);
    }
    onClearRerouteFocus?.();
  }, [rerouteFocus, itinerary, onClearRerouteFocus]);

  // Collapse side panels and reset day filter whenever switching between itineraries
  useEffect(() => {
    setChecklistExpanded(false);
    setRescueExpanded(false);
    setOfflineExpanded(false);
    setExpandedStopId(null);
    setNewChecklistLabel('');
    setDayFilter('all');
    setSelectedShortlistPlace(null);
    setAddStopError(null);
    setConfirmDeleteStopId(null);
    setConfirmRemoveDayNum(null);
    setEditingStopCtx(null);
    setShowEditTripModal(false);
    setStopCheckInFeedback({});
    setGpsErrorMsg(null);
  }, [itinerary?.id]);

  // Load real destination shortlist for curated place editing & missing-reference detection
  useEffect(() => {
    if (!itinerary?.destinationId) {
      setShortlistPlaces([]);
      return;
    }
    let mounted = true;
    setShortlistLoading(true);
    void fetchDestinationPlacesShortlist(itinerary.destinationId)
      .then((places) => {
        if (mounted) setShortlistPlaces(places);
      })
      .finally(() => {
        if (mounted) setShortlistLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [itinerary?.destinationId]);

  // Load saved IndexedDB offline pack status for current itinerary
  useEffect(() => {
    if (!itinerary?.id) {
      setOfflinePack(null);
      return;
    }
    let mounted = true;
    void getOfflineMapPack(itinerary.id).then((pack) => {
      if (!mounted) return;
      setOfflinePack(pack);
      setOfflineKeepForever(Boolean(pack?.keepForever));
    });
    return () => {
      mounted = false;
    };
  }, [itinerary?.id]);

  const stopDistanceMeters = useCallback(
    (stop: ItineraryStop): number | null => {
      if (!userCoords || !itinerary) return null;
      const fallbackCoords = DESTINATION_COORDS[itinerary.destinationId];
      const lat = stop.lat ?? fallbackCoords?.lat;
      const lng = stop.lng ?? fallbackCoords?.lng;
      if (lat === undefined || lng === undefined) return null;
      return Math.round(
        haversineDistanceMeters(userCoords.lat, userCoords.lng, lat, lng)
      );
    },
    [userCoords, itinerary]
  );

  // Compute total spent across all days
  const totalPlannedSpend = useMemo(() => {
    if (!itinerary) return 0;
    const activitySum = itinerary.days.reduce(
      (sum, d) => sum + d.stops.reduce((s, st) => s + st.cost, 0),
      0
    );
    const stayBaseline = Math.round(itinerary.budgetCap * 0.55);
    return Math.min(itinerary.budgetCap + 2000, stayBaseline + activitySum);
  }, [itinerary]);

  const percentUsed = itinerary
    ? Math.min(
        100,
        Math.round((totalPlannedSpend / Math.max(1, itinerary.budgetCap)) * 100)
      )
    : 0;
  const bufferLeft = itinerary ? itinerary.budgetCap - totalPlannedSpend : 0;

  // Rerouting only targets unvisited stops (upcoming or skipped)
  const unvisitedDayStops = useMemo(() => {
    if (!rescueDay) return [];
    return rescueDay.stops.filter((s) => getStopStatus(s) !== 'visited');
  }, [rescueDay]);

  const targetStop: ItineraryStop | undefined = useMemo(() => {
    if (unvisitedDayStops.length === 0) return undefined;
    return (
      unvisitedDayStops.find((s) => s.id === pickedStopId) ||
      unvisitedDayStops.find((s) => getStopStatus(s) === 'skipped') ||
      unvisitedDayStops[0]
    );
  }, [unvisitedDayStops, pickedStopId]);

  const usedTripPlaceIds = useMemo(() => {
    if (!itinerary) return [] as string[];
    const ids = new Set<string>();
    for (const d of itinerary.days) {
      for (const s of d.stops) {
        if (s.placeId) ids.add(s.placeId);
      }
    }
    return Array.from(ids);
  }, [itinerary]);

  const usedTripTitles = useMemo(() => {
    if (!itinerary) return [] as string[];
    const titles = new Set<string>();
    for (const d of itinerary.days) {
      for (const s of d.stops) {
        if (s.title) titles.add(s.title);
      }
    }
    return Array.from(titles);
  }, [itinerary]);

  const usedTripPlaceIdSet = useMemo(
    () => new Set(usedTripPlaceIds),
    [usedTripPlaceIds]
  );

  const usedTripTitleNormSet = useMemo(
    () => new Set(usedTripTitles.map((t) => normalizePlaceName(t)).filter(Boolean)),
    [usedTripTitles]
  );

  const hasOsmStopsInDay = useMemo(
    () =>
      Boolean(
        activeDay?.stops.some((s) => s.source === 'osm' || Boolean(s.placeId))
      ),
    [activeDay]
  );

  const missingPlaceIdStops = useMemo(
    () =>
      itinerary && shortlistPlaces.length > 0
        ? findMissingPlaceRefs(itinerary, shortlistPlaces)
        : new Set<string>(),
    [itinerary, shortlistPlaces]
  );

  const filteredShortlistPlaces = useMemo(() => {
    const q = newStopTitle.trim().toLowerCase();
    if (!q) return shortlistPlaces.slice(0, 20);
    return shortlistPlaces
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [shortlistPlaces, newStopTitle]);

  const rescueOptions: RescueAlternative[] = useMemo(() => {
    const pool = destination.rescuePool;
    const filtered = pool.filter((r) => r.disruptions.includes(disruption));
    return filtered.length > 0 ? filtered : pool;
  }, [destination.rescuePool, disruption]);

  const aiRescueKey =
    itinerary && targetStop
      ? `${itinerary.id}:${disruption}:${targetStop.id}`
      : '';

  useEffect(() => {
    if (!aiRescueKey || !itinerary || !targetStop) return;
    if (aiRescueTick === 0 && aiRescueCacheRef.current[aiRescueKey]) {
      return;
    }

    let cancelled = false;
    const delayMs = aiRescueTick > 0 ? 0 : 380;
    const timer = window.setTimeout(() => {
      setAiRescueLoading(true);
      void fetchSmartAiRescueOptions({
        destination,
        disruption,
        targetStop,
        usedPlaceIds: usedTripPlaceIds,
        plannedStopTitles: usedTripTitles,
        budgetTier: itinerary.budgetTier,
        archetype: primaryArchetype,
      })
        .then((res) => {
          if (cancelled) return;
          const entry = {
            alternatives: res.alternatives,
            note: res.resequenceNote,
          };
          aiRescueCacheRef.current[aiRescueKey] = entry;
          setAiRescueByKey((prev) => ({
            ...prev,
            [aiRescueKey]: entry,
          }));
          if (res.errorNotice) {
            setAiRescueNoticeByKey((prev) => ({
              ...prev,
              [aiRescueKey]: res.errorNotice!,
            }));
          } else {
            setAiRescueNoticeByKey((prev) => {
              if (!prev[aiRescueKey]) return prev;
              const next = { ...prev };
              delete next[aiRescueKey];
              return next;
            });
          }
        })
        .finally(() => {
          if (!cancelled) {
            setAiRescueLoading(false);
          }
        });
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    aiRescueKey,
    aiRescueTick,
    destination,
    disruption,
    itinerary,
    primaryArchetype,
    targetStop,
    usedTripPlaceIds,
    usedTripTitles,
  ]);

  const aiRescueEntry = aiRescueKey ? aiRescueByKey[aiRescueKey] : undefined;
  const aiRescueNotice = aiRescueKey
    ? aiRescueNoticeByKey[aiRescueKey]
    : undefined;

  const topRescueAlternatives = useMemo(
    () =>
      (aiRescueEntry ? aiRescueEntry.alternatives : rescueOptions).slice(0, 3),
    [aiRescueEntry, rescueOptions]
  );

  const activeRescueSuggestion = useMemo(
    () =>
      topRescueAlternatives.find((a) => a.id === selectedRescueAltId) ||
      topRescueAlternatives[0],
    [topRescueAlternatives, selectedRescueAltId]
  );

  const activeDayCompletion = useMemo(
    () =>
      itinerary && activeDay
        ? computeDayCompletionStats(itinerary.days, activeDay.dayNumber)
        : null,
    [itinerary, activeDay]
  );

  const tripGeoPoints: GeoPoint[] = useMemo(() => {
    if (!itinerary) return [];
    const pts: GeoPoint[] = [];
    for (const day of itinerary.days) {
      for (const st of day.stops) {
        if (typeof st.lat === 'number' && typeof st.lng === 'number') {
          pts.push({ lat: st.lat, lng: st.lng });
        } else {
          const known = resolveKnownIndianPlace(
            st.title,
            itinerary.destinationName
          );
          pts.push({ lat: known.lat, lng: known.lng });
        }
      }
    }
    return pts;
  }, [itinerary]);

  const offlineEstimate = useMemo(
    () => estimateTripOfflineMapPack(tripGeoPoints, 3, 10, 16),
    [tripGeoPoints]
  );

  const checklistItems: ChecklistItem[] = useMemo(
    () =>
      itinerary
        ? Array.isArray(itinerary.preTripChecklist)
          ? itinerary.preTripChecklist
          : createDefaultChecklist(itinerary.destinationId)
        : [],
    [itinerary]
  );

  const checklistCompletedCount = checklistItems.filter(
    (item) => item.checked
  ).length;
  const checklistProgressPct =
    checklistItems.length > 0
      ? Math.round((checklistCompletedCount / checklistItems.length) * 100)
      : 0;

  if (loading && !itinerary) {
    return (
      <div className="min-h-screen bg-[#fef8f4] pb-[76px]">
        <main className="max-w-3xl mx-auto px-4 pt-4">
          <div className="rounded-2xl bg-white p-4 border border-[#e0c0b1]/35 flex flex-col items-center text-center gap-3">
            <span className="material-symbols-outlined text-2xl text-[#ff7a1a] animate-spin">
              progress_activity
            </span>
            <h1 className="font-display text-[20px] leading-[1.25] font-bold text-[#1d1b19]">
              Loading your itineraries...
            </h1>
            <p className="text-[13px] leading-[1.45] text-[#584236]">
              Syncing routes, checklists, and saved stops from the cloud.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const handleCreateTripSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateCustomTrip) return;
    const dest = DESTINATIONS.find((d) => d.id === newTripDestId) || DESTINATIONS[0];
    if (!dest) {
      setNewTripError('Please select a destination.');
      return;
    }
    if (
      newTripStartDate &&
      newTripEndDate &&
      newTripEndDate < newTripStartDate
    ) {
      setNewTripError('End date cannot be earlier than start date.');
      return;
    }
    setNewTripError(null);
    onCreateCustomTrip({
      destinationId: dest.id,
      destinationName: dest.name,
      title: newTripTitle.trim() || undefined,
      daysCount: Math.max(1, Math.min(MAX_ITINERARY_DAYS, newTripDays)),
      budgetTier: newTripBudgetTier,
      startDate: newTripStartDate || undefined,
      endDate: newTripEndDate || undefined,
    });
    setNewTripTitle('');
    setNewTripStartDate('');
    setNewTripEndDate('');
    setShowNewTripModal(false);
  };

  const renderNewTripModal = () =>
    showNewTripModal && onCreateCustomTrip ? (
      <div
        className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Create custom trip"
      >
        <form
          onSubmit={handleCreateTripSubmit}
          className="bg-white rounded-2xl max-w-md w-full p-4 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-display text-[15px] leading-[1.3] font-bold text-[#1d1b19]">
                Create Custom Trip
              </h3>
              <p className="text-[12px] leading-[1.4] text-[#584236]">
                Build a fresh trip from scratch and add curated local stops
              </p>
            </div>
            <button
              type="button"
              aria-label="Close modal"
              onClick={() => {
                setShowNewTripModal(false);
                setNewTripError(null);
              }}
              className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>

          {newTripError && (
            <p className="rounded-xl bg-[#ffdad6] text-[#93000a] p-2 text-[12px] leading-[1.4] font-semibold">
              {newTripError}
            </p>
          )}

          <div className="space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="new-trip-dest"
                className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
              >
                Destination
              </label>
              <select
                id="new-trip-dest"
                value={newTripDestId}
                onChange={(e) => setNewTripDestId(e.target.value)}
                className="w-full min-h-[44px] min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] font-semibold text-[#1d1b19] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              >
                {DESTINATIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.state})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="new-trip-title"
                className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
              >
                Trip Title (optional)
              </label>
              <input
                id="new-trip-title"
                type="text"
                maxLength={120}
                value={newTripTitle}
                onChange={(e) => setNewTripTitle(e.target.value)}
                placeholder="e.g. Monsoon Escape"
                className="w-full min-h-[44px] min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="new-trip-days"
                  className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                >
                  Days (1–14)
                </label>
                <input
                  id="new-trip-days"
                  type="number"
                  min={1}
                  max={MAX_ITINERARY_DAYS}
                  value={newTripDays}
                  onChange={(e) =>
                    setNewTripDays(
                      Math.max(
                        1,
                        Math.min(MAX_ITINERARY_DAYS, Number(e.target.value) || 1)
                      )
                    )
                  }
                  className="w-full min-h-[44px] min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/45 tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="new-trip-budget"
                  className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                >
                  Budget Tier
                </label>
                <select
                  id="new-trip-budget"
                  value={newTripBudgetTier}
                  onChange={(e) =>
                    setNewTripBudgetTier(e.target.value as BudgetTier)
                  }
                  className="w-full min-h-[44px] min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] font-semibold text-[#1d1b19] border border-[#e0c0b1]/45"
                >
                  <option value="Save">Save</option>
                  <option value="Balanced">Balanced</option>
                  <option value="Splurge">Splurge</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="new-trip-start"
                  className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                >
                  Start Date (optional)
                </label>
                <input
                  id="new-trip-start"
                  type="date"
                  value={newTripStartDate}
                  onChange={(e) => setNewTripStartDate(e.target.value)}
                  className="w-full min-h-[44px] min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/45"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="new-trip-end"
                  className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                >
                  End Date (optional)
                </label>
                <input
                  id="new-trip-end"
                  type="date"
                  value={newTripEndDate}
                  onChange={(e) => setNewTripEndDate(e.target.value)}
                  className="w-full min-h-[44px] min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/45"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[44px] min-[900px]:h-[30px] px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-[13px] transition-colors cursor-pointer"
          >
            Create Trip
          </button>
        </form>
      </div>
    ) : null;

  if (!itinerary) {
    return (
      <div className="min-h-screen bg-[#fef8f4] pb-[76px]">
        <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-[#ffdad6] text-[#93000a] p-3 text-[13px] leading-[1.45] font-medium"
            >
              {error}
            </div>
          )}
          <div className="rounded-2xl bg-white p-4 border border-[#e0c0b1]/35 flex flex-col items-center text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-[#ffdbca] flex items-center justify-center text-[#9c4500]">
              <span className="material-symbols-outlined text-2xl">route</span>
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-[20px] leading-[1.25] font-bold text-[#1d1b19]">
                No itineraries yet
              </h1>
              <p className="text-[13px] leading-[1.45] text-[#584236] max-w-md mx-auto">
                {isGuestMode
                  ? 'Pick any destination in India and tap Build AI Itinerary to craft one free route locally before signing in.'
                  : 'Pick a destination in India and tap Build Itinerary to create a day-by-day route synced to your Karvaan account.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onBackToDestinations}
                className="spring-tap min-h-[44px] min-[900px]:h-[30px] px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">explore</span>
                <span>Explore Destinations</span>
              </button>
              {onCreateCustomTrip && (
                <button
                  type="button"
                  onClick={() => setShowNewTripModal(true)}
                  className="spring-tap min-h-[44px] min-[900px]:h-[30px] px-4 rounded-full bg-[#1d1b19] hover:bg-[#383330] text-white text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Create Custom Trip</span>
                </button>
              )}
              {isGuestMode && onRequestSignIn && (
                <button
                  type="button"
                  onClick={() =>
                    onRequestSignIn(
                      'Sign in to view your previously saved cloud trips.'
                    )
                  }
                  className="spring-tap min-h-[44px] min-[900px]:h-[30px] px-4 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/60 text-[#773300] text-[13px] font-semibold cursor-pointer"
                >
                  Sign In for Cloud Trips
                </button>
              )}
            </div>
          </div>
        </main>
        {renderNewTripModal()}
      </div>
    );
  }

  const displayTitle =
    itinerary.title || `${itinerary.destinationName} · ${itinerary.daysCount} Days`;

  const handleToggleOffline = () => {
    if (isReadOnly) return;
    onUpdateItinerary({
      ...itinerary,
      isOfflineSaved: !itinerary.isOfflineSaved,
      syncError: false,
      lastSyncedAt: 'Saved locally',
    });
  };

  const handleTogglePublic = () => {
    if (isReadOnly) return;
    if (isGuestMode) {
      onRequestSignIn?.(
        'Sign in with Google or Email to publish your route for other Karvaan explorers.'
      );
      return;
    }
    onUpdateItinerary({
      ...itinerary,
      isPublic: !itinerary.isPublic,
    });
  };

  const handleSaveTitle = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    const trimmed = titleDraft.trim();
    if (trimmed) {
      onUpdateItinerary({
        ...itinerary,
        title: trimmed,
      });
    }
    setEditingTitle(false);
  };

  const handleRetrySync = () => {
    if (isReadOnly || syncRetrying) return;
    setSyncRetrying(true);
    onUpdateItinerary({
      ...itinerary,
      syncError: false,
      lastSyncedAt: 'Just now',
    });
    window.setTimeout(() => {
      setSyncRetrying(false);
    }, 350);
  };

  const clearStopCheckInFeedback = (stopId: string) => {
    setStopCheckInFeedback((prev) => {
      if (!(stopId in prev)) return prev;
      const next = { ...prev };
      delete next[stopId];
      return next;
    });
  };

  const handleManualCheckIn = (stop: ItineraryStop) => {
    if (isReadOnly || !itinerary || !activeDay) return;
    if (isStopAlreadyVisited(stop)) return;
    clearStopCheckInFeedback(stop.id);
    onCheckInStop({
      itinerary,
      dayNumber: activeDay.dayNumber,
      stop,
      verified: false,
    });
  };

  const handleGpsVerifyCheckIn = async (stop: ItineraryStop) => {
    if (isReadOnly || !itinerary || !activeDay) return;
    if (isStopAlreadyVisited(stop) || verifyingStopId === stop.id) return;

    if (isGuestMode) {
      handleManualCheckIn(stop);
      return;
    }

    if (!stop.placeId) {
      setStopCheckInFeedback((prev) => ({
        ...prev,
        [stop.id]: {
          type: 'info',
          message:
            'Custom stops do not have a curated place ID for GPS proximity verification. Record a manual check-in instead.',
          canManualFallback: true,
        },
      }));
      return;
    }

    setVerifyingStopId(stop.id);
    setGpsStatus('checking');
    setGpsErrorMsg(null);

    try {
      const gps = await captureBrowserGpsPosition({ maximumAge: 15_000 });
      if (!gps.ok) {
        setGpsStatus(gps.status === 'denied' ? 'denied' : 'unavailable');
        setGpsErrorMsg(gps.error);
        setStopCheckInFeedback((prev) => ({
          ...prev,
          [stop.id]: {
            type: 'error',
            message: gps.error,
            canManualFallback: true,
          },
        }));
        return;
      }

      setUserCoords({ lat: gps.location.lat, lng: gps.location.lng });
      setGpsStatus('granted');

      const serverResp = await verifyStopCheckInWithServer({
        itineraryId: itinerary.id,
        dayNumber: activeDay.dayNumber,
        stopId: stop.id,
        location: gps.location,
      });

      if (serverResp.executed && serverResp.result.verified) {
        clearStopCheckInFeedback(stop.id);
        onCheckInStop({
          itinerary,
          dayNumber: activeDay.dayNumber,
          stop,
          verified: true,
          checkedInAt: serverResp.result.checkedInAt,
          distanceMeters: serverResp.result.distanceMeters,
          accuracyMeters: serverResp.result.accuracyMeters,
        });
        return;
      }

      const code = serverResp.result.code;
      const canManual =
        code !== 'DUPLICATE_CHECKIN' && code !== 'FORBIDDEN';
      setStopCheckInFeedback((prev) => ({
        ...prev,
        [stop.id]: {
          type: 'error',
          message: serverResp.result.reason,
          canManualFallback: canManual,
        },
      }));
    } finally {
      setVerifyingStopId(null);
    }
  };

  const handleToggleStopComplete = (stopId: string) => {
    if (isReadOnly || !itinerary || !activeDay) return;
    const target = activeDay.stops.find((st) => st.id === stopId);
    if (!target) return;
    // Prevent duplicate check-ins or clearing an already recorded check-in
    if (isStopAlreadyVisited(target)) return;
    handleManualCheckIn(target);
  };

  const handleApplyRescue = (replacement: RescueAlternative) => {
    if (isReadOnly || !targetStop || !rescueDay) return;
    const nextDays = itinerary.days.map((d) => {
      if (d.dayNumber !== rescueDay.dayNumber) return d;
      return {
        ...d,
        stops: d.stops.map((st) =>
          st.id === targetStop.id
            ? {
                ...st,
                title: replacement.title,
                duration: replacement.duration,
                durationEstimated: replacement.durationEstimated,
                cost: replacement.newCost,
                costEstimated: replacement.costEstimated,
                indoor: replacement.indoor,
                lat: replacement.lat,
                lng: replacement.lng,
                placeId: replacement.placeId ?? st.placeId,
                source: replacement.source ?? st.source,
                image: replacement.image,
                imageCredit: replacement.imageCredit,
                imageLicense: replacement.imageLicense,
                imagePage: replacement.imagePage,
                photoAttribution: replacement.photoAttribution,
                status: 'upcoming' as StopStatus,
                completed: false,
                skippedReason: undefined,
                tags: [
                  replacement.category,
                  replacement.indoor ? 'Indoor Rescue' : 'Rescued',
                ],
                rescuedFrom: targetStop.title,
              }
            : st
        ),
      };
    });
    onUpdateItinerary({ ...itinerary, days: nextDays });
    setRerouteAnimTick((t) => t + 1);
    onRouteRescued?.(targetStop.title, replacement.title);
    setRescueSuccessMsg(
      `Swapped "${targetStop.title}" → "${replacement.title}"`
    );
    setRescueSheetOpen(false);
    window.setTimeout(() => setRescueSuccessMsg(null), 4000);
  };

  const handleAddTribePickToDay = (pick: TribeMapPick) => {
    if (isReadOnly || !activeDay) return;
    const newStop: ItineraryStop = {
      id: `tribe-${pick.id}-${Date.now()}`,
      time: '05:15 PM',
      title: pick.title,
      duration: pick.duration || '1h',
      cost: pick.estimatedCost ?? 0,
      tags: [pick.category, 'Tribe Pick'],
      indoor: pick.indoor ?? false,
      lat: pick.lat,
      lng: pick.lng,
      placeId: pick.id,
    };
    const res = addStopToItineraryDay(
      itinerary,
      activeDay.dayNumber,
      { stop: newStop, time: newStop.time },
      shortlistPlaces
    );
    if (!res.ok) {
      setRescueSuccessMsg(res.error);
      window.setTimeout(() => setRescueSuccessMsg(null), 4000);
      return;
    }
    onUpdateItinerary(res.itinerary);
    setRescueSuccessMsg(
      `Added tribe pick "${pick.title}" to Day ${activeDay.dayNumber}`
    );
    window.setTimeout(() => setRescueSuccessMsg(null), 4000);
  };

  const handleDownloadOfflinePack = async () => {
    if (offlineDownloading) return;
    const controller = new AbortController();
    offlineAbortRef.current = controller;
    setOfflineDownloading(true);
    setOfflineDownloadPct(0);
    try {
      const pack = await downloadTripOfflineMapPack({
        itineraryId: itinerary.id,
        destinationName: itinerary.destinationName,
        points: tripGeoPoints,
        tripEndDate: itinerary.endDate,
        keepForever: offlineKeepForever,
        signal: controller.signal,
        onProgress: (pct) => setOfflineDownloadPct(pct),
      });
      setOfflinePack(pack);
      onClearJustBuiltItinerary?.();
      setRescueSuccessMsg(
        `Offline map saved (${formatMegabytes(pack.downloadedBytes)} · zooms 10–16)`
      );
      window.setTimeout(() => setRescueSuccessMsg(null), 4000);
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        setRescueSuccessMsg('Offline pack download interrupted. Try again.');
      }
    } finally {
      setOfflineDownloading(false);
      offlineAbortRef.current = null;
    }
  };

  const handleToggleKeepOfflineForever = async () => {
    const next = !offlineKeepForever;
    setOfflineKeepForever(next);
    if (offlinePack) {
      const updated = await setOfflinePackKeepForever(itinerary.id, next);
      if (updated) setOfflinePack(updated);
    }
  };

  const handleDeleteOfflinePack = async () => {
    await deleteOfflineMapPack(itinerary.id);
    setOfflinePack(null);
    setOfflineDownloadPct(0);
  };

  const handleAddCustomStop = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !rescueDay) return;
    setAddStopError(null);

    const stopTime = newStopTime.trim() || '06:00 PM';
    let res;
    if (selectedShortlistPlace) {
      const parsedCost = Number(newStopCost);
      res = addStopToItineraryDay(
        itinerary,
        rescueDay.dayNumber,
        {
          shortlistPlace: selectedShortlistPlace,
          time: stopTime,
          costOverride:
            newStopCost.trim() !== '' && Number.isFinite(parsedCost)
              ? Math.max(0, parsedCost)
              : undefined,
        },
        shortlistPlaces
      );
    } else {
      const resolvedTitle = selectedIndiaPlace?.title || newStopTitle.trim();
      if (!resolvedTitle) {
        setAddStopError('Enter or select a stop name.');
        return;
      }
      const newStop: ItineraryStop = {
        id: `custom-${Date.now()}`,
        time: stopTime,
        title: resolvedTitle,
        duration: '1.5h',
        durationEstimated: true,
        cost: Math.max(0, Number(newStopCost) || 0),
        costEstimated: false,
        tags: [selectedIndiaPlace ? 'Places Search' : 'Custom'],
        lat: selectedIndiaPlace?.lat,
        lng: selectedIndiaPlace?.lng,
        placeId: selectedIndiaPlace?.placeId,
        photoAttribution: selectedIndiaPlace?.photoAttribution,
      };
      res = addStopToItineraryDay(
        itinerary,
        rescueDay.dayNumber,
        { stop: newStop, time: stopTime },
        shortlistPlaces
      );
    }

    if (!res.ok) {
      setAddStopError(res.error);
      return;
    }

    onUpdateItinerary(res.itinerary);
    setAddStopError(null);
    setNewStopTitle('');
    setSelectedIndiaPlace(null);
    setSelectedShortlistPlace(null);
    setShowAddStopModal(false);
  };

  const handleOpenEditStop = (dayNumber: number, stop: ItineraryStop) => {
    setEditingStopCtx({ dayNumber, stop });
    setEditStopTime(stop.time);
    setEditStopTitle(stop.title);
    setEditStopDuration(stop.duration || '1.5h');
    setEditStopCost(String(stop.cost ?? 0));
    const firstTag = stop.tags?.[0];
    const validCat: StampCategory =
      firstTag === 'Food' ||
      firstTag === 'Nature' ||
      firstTag === 'Culture' ||
      firstTag === 'Adventure' ||
      firstTag === 'Nightlife'
        ? firstTag
        : 'Culture';
    setEditStopCategory(validCat);
    setEditStopSwapPlace(null);
    setEditStopError(null);
  };

  const handleSaveEditedStop = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !editingStopCtx) return;
    const parsedCost = Number(editStopCost);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setEditStopError('Enter a valid non-negative cost.');
      return;
    }

    const res = editStopInItinerary(
      itinerary,
      editingStopCtx.dayNumber,
      editingStopCtx.stop.id,
      {
        time: editStopTime,
        title:
          editingStopCtx.stop.source === 'osm' ? undefined : editStopTitle,
        duration: editStopDuration,
        cost: parsedCost,
        category: editStopCategory,
        shortlistSwap: editStopSwapPlace || undefined,
      }
    );

    if (!res.ok) {
      setEditStopError(res.error);
      return;
    }

    onUpdateItinerary(res.itinerary);
    setEditingStopCtx(null);
    setEditStopSwapPlace(null);
    setEditStopError(null);
    setRescueSuccessMsg('Updated stop details');
    window.setTimeout(() => setRescueSuccessMsg(null), 3000);
  };

  const handleDeleteStop = (dayNumber: number, stopId: string, title: string) => {
    if (isReadOnly) return;
    const res = deleteStopFromItinerary(itinerary, dayNumber, stopId);
    if (!res.ok) return;
    onUpdateItinerary(res.itinerary);
    setConfirmDeleteStopId(null);
    setRescueSuccessMsg(`Removed "${title}" from Day ${dayNumber}`);
    window.setTimeout(() => setRescueSuccessMsg(null), 3500);
  };

  const handleMoveStopOrder = (
    dayNumber: number,
    stopId: string,
    direction: 'up' | 'down'
  ) => {
    if (isReadOnly) return;
    const res = reorderStopInDay(itinerary, dayNumber, stopId, direction);
    if (!res.ok) return;
    onUpdateItinerary(res.itinerary);
  };

  const handleMoveStopDay = (
    fromDayNumber: number,
    stopId: string,
    stopTitle: string,
    toDayNumber: number
  ) => {
    if (isReadOnly || fromDayNumber === toDayNumber) return;
    const res = moveStopBetweenDays(itinerary, fromDayNumber, stopId, toDayNumber);
    if (!res.ok) {
      setRescueSuccessMsg(res.error);
      window.setTimeout(() => setRescueSuccessMsg(null), 3500);
      return;
    }
    onUpdateItinerary(res.itinerary);
    setRescueSuccessMsg(`Moved "${stopTitle}" to Day ${toDayNumber}`);
    window.setTimeout(() => setRescueSuccessMsg(null), 3500);
  };

  const handleAddDay = () => {
    if (isReadOnly) return;
    const res = addDayToItinerary(itinerary);
    if (!res.ok) {
      setRescueSuccessMsg(res.error);
      window.setTimeout(() => setRescueSuccessMsg(null), 3500);
      return;
    }
    onUpdateItinerary(res.itinerary);
    setDayFilter('all');
    setSelectedDayNum(res.itinerary.days.length);
  };

  const handleRemoveDay = (dayNumber: number) => {
    if (isReadOnly) return;
    const res = removeDayFromItinerary(itinerary, dayNumber);
    if (!res.ok) {
      setRescueSuccessMsg(res.error);
      window.setTimeout(() => setRescueSuccessMsg(null), 3500);
      return;
    }
    setConfirmRemoveDayNum(null);
    onUpdateItinerary(res.itinerary);
    const nextDay = Math.min(dayNumber, res.itinerary.days.length);
    setSelectedDayNum(Math.max(1, nextDay));
    setRescueSuccessMsg(`Removed Day ${dayNumber}`);
    window.setTimeout(() => setRescueSuccessMsg(null), 3500);
  };

  const handleOpenEditTrip = () => {
    if (isReadOnly) return;
    setEditTripTitle(displayTitle);
    setEditTripSubtitle(itinerary.subtitle || '');
    setEditTripBudgetTier(itinerary.budgetTier);
    setEditTripBudgetCap(String(itinerary.budgetCap));
    setEditTripStartDate(itinerary.startDate || '');
    setEditTripEndDate(itinerary.endDate || '');
    setEditTripError(null);
    setShowEditTripModal(true);
  };

  const handleSaveTripDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    const cap = Number(editTripBudgetCap);
    const res = updateTripDetails(itinerary, {
      title: editTripTitle,
      subtitle: editTripSubtitle,
      budgetTier: editTripBudgetTier,
      budgetCap: Number.isFinite(cap) ? cap : itinerary.budgetCap,
      startDate: editTripStartDate,
      endDate: editTripEndDate,
    });
    if (!res.ok) {
      setEditTripError(res.error);
      return;
    }
    onUpdateItinerary(res.itinerary);
    setShowEditTripModal(false);
    setEditTripError(null);
  };

  const handleExportPdf = () => {
    const fileName = exportItineraryToPdf(itinerary);
    setRescueSuccessMsg(`Exported daily stops summary (${fileName})`);
    window.setTimeout(() => setRescueSuccessMsg(null), 4000);
  };

  const handleToggleChecklistItem = (itemId: string) => {
    if (isReadOnly) return;
    const wasAllChecked =
      checklistItems.length > 0 && checklistItems.every((item) => item.checked);
    const nextChecklist = checklistItems.map((item) =>
      item.id === itemId ? { ...item, checked: !item.checked } : item
    );
    onUpdateItinerary({ ...itinerary, preTripChecklist: nextChecklist });
    const nowAllChecked =
      nextChecklist.length > 0 && nextChecklist.every((item) => item.checked);
    if (!wasAllChecked && nowAllChecked) {
      onChecklistComplete?.();
    }
  };

  const handleRemoveChecklistItem = (itemId: string) => {
    if (isReadOnly) return;
    const nextChecklist = checklistItems.filter((item) => item.id !== itemId);
    onUpdateItinerary({ ...itinerary, preTripChecklist: nextChecklist });
  };

  const handleAddChecklistItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    const trimmed = newChecklistLabel.trim();
    if (!trimmed) return;
    const newItem: ChecklistItem = {
      id: `chk-custom-${Date.now()}`,
      label: trimmed,
      category: 'Custom',
      checked: false,
    };
    onUpdateItinerary({
      ...itinerary,
      preTripChecklist: [...checklistItems, newItem],
    });
    setNewChecklistLabel('');
  };

  const handleRestoreChecklist = () => {
    if (isReadOnly) return;
    onUpdateItinerary({
      ...itinerary,
      preTripChecklist: createDefaultChecklist(itinerary.destinationId),
    });
  };

  const totalHours = (activeDay?.stops || []).reduce((acc, st) => {
    const hrs = parseFloat(st.duration) || 1.5;
    return acc + hrs;
  }, 0);

  return (
    <div className="min-h-screen bg-[#fef8f4] pb-[76px] overflow-x-clip">
      <main className="w-full px-4 pt-3 max-w-full">
        {/* Main layout: 1-column (<900px), Main + 264px Side column (>=900px) */}
        <div className="space-y-3">
          {/* Row 2: Trip Row */}
          <section className="space-y-2 no-print" aria-label="Trip controls">
            <div className="flex flex-wrap items-start justify-between gap-3">
              {/* Left: Trip dropdown (or inline rename form) + Edit icon, subtitle + Edit trip below */}
              <div className="min-w-0 flex-1 space-y-1">
                {editingTitle && !isReadOnly ? (
                  <form
                    onSubmit={handleSaveTitle}
                    className="flex flex-wrap items-center gap-2 min-w-0"
                  >
                    <input
                      type="text"
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      maxLength={120}
                      autoFocus
                      className="flex-1 min-w-[180px] min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-lg bg-white text-[14px] leading-[1.35] font-bold text-[#1d1b19] border border-[#ff7a1a] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#ff7a1a] text-white text-[13px] font-semibold cursor-pointer shrink-0"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTitle(false)}
                      className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#f9f2ef] text-[#584236] text-[13px] font-semibold cursor-pointer shrink-0"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="relative min-w-0 max-w-full flex items-center">
                      <select
                        aria-label="Select itinerary"
                        value={itinerary.id}
                        onChange={(e) => {
                          if (e.target.value === '__new_trip__') {
                            setShowNewTripModal(true);
                            return;
                          }
                          setConfirmDelete(false);
                          setEditingTitle(false);
                          setSelectedDayNum(1);
                          onSelectItinerary(e.target.value);
                        }}
                        className="appearance-none bg-transparent pr-6 py-0.5 font-display text-[20px] leading-[1.25] font-extrabold text-[#1d1b19] max-w-full truncate cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a] rounded-lg"
                      >
                        {itineraries.map((item) => {
                          const owned =
                            !item.ownerId ||
                            item.ownerId === 'guest' ||
                            item.ownerId === currentUid;
                          return (
                            <option key={item.id} value={item.id}>
                              {!owned ? '🌐 ' : ''}
                              {item.title ||
                                `${item.destinationName} (${item.daysCount}d)`}
                            </option>
                          );
                        })}
                        {onCreateCustomTrip && (
                          <option value="__new_trip__">+ New Trip...</option>
                        )}
                      </select>
                      <ChevronDown
                        size={16}
                        className="pointer-events-none absolute right-1 text-[#584236]"
                      />
                    </div>
                    {!isReadOnly && (
                      <button
                        type="button"
                        aria-label="Rename itinerary"
                        title="Rename itinerary"
                        onClick={() => {
                          setTitleDraft(displayTitle);
                          setEditingTitle(true);
                        }}
                        className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full hover:bg-[#f9f2ef] flex items-center justify-center text-[#584236] hover:text-[#9c4500] shrink-0 cursor-pointer"
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-[13px] leading-[1.45] text-[#584236] break-words">
                    {isReadOnly
                      ? `Shared Public Route · ${itinerary.budgetTier}`
                      : `${itinerary.subtitle} · ${itinerary.budgetTier}`}
                  </span>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={handleOpenEditTrip}
                      className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-2 rounded-full text-[13px] font-semibold text-[#9c4500] hover:bg-[#f9f2ef] hover:underline cursor-pointer shrink-0"
                    >
                      Edit trip
                    </button>
                  )}
                  {onCreateCustomTrip && (
                    <button
                      type="button"
                      onClick={() => setShowNewTripModal(true)}
                      className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-2 rounded-full text-[13px] font-semibold text-[#584236] hover:bg-[#f9f2ef] hover:text-[#1d1b19] inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus size={13} />
                      <span>New trip</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Right: Turn into Trip Pod, Share Card, then Private, Offline, PDF, Delete icon buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isGuestMode) {
                        onRequestSignIn?.(
                          'Sign in to turn your route into a private Trip Pod with fellow travelers.'
                        );
                        return;
                      }
                      onCreateTripPod(itinerary);
                    }}
                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] flex items-center gap-1.5 bg-[#ffdbca] hover:bg-[#ffb68e]/60 text-[#773300] px-3 rounded-full text-[13px] font-semibold spring-tap shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      groups
                    </span>
                    <span>Turn into Trip Pod</span>
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Share trip summary card"
                  onClick={() => setShareSummaryOpen(true)}
                  title="Share trip summary poster"
                  className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#1d1b19] hover:bg-[#383330] text-white flex items-center gap-1.5 text-[13px] font-semibold spring-tap cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Share2 size={14} />
                  <span>Share Card</span>
                </button>

                {!isReadOnly && (
                  <button
                    type="button"
                    aria-label={
                      itinerary.isPublic
                        ? 'Make itinerary private'
                        : 'Make itinerary public'
                    }
                    title={itinerary.isPublic ? 'Public route (click to make Private)' : 'Private route (click to make Public)'}
                    onClick={handleTogglePublic}
                    className={`w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] flex items-center justify-center rounded-full border border-[#e0c0b1]/60 spring-tap cursor-pointer transition-colors shrink-0 ${
                      itinerary.isPublic
                        ? 'bg-[#c9e6ff] text-[#004c6e]'
                        : 'bg-white text-[#584236] hover:bg-[#f9f2ef]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {itinerary.isPublic ? 'public' : 'lock'}
                    </span>
                  </button>
                )}

                {!isReadOnly && (
                  <button
                    type="button"
                    aria-label="Toggle Offline Mode"
                    title={itinerary.isOfflineSaved ? 'Offline Ready' : 'Offline Mode'}
                    onClick={handleToggleOffline}
                    className={`w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] flex items-center justify-center rounded-full border border-[#e0c0b1]/60 spring-tap cursor-pointer transition-colors shrink-0 ${
                      itinerary.isOfflineSaved
                        ? 'bg-[#ffdbca] text-[#773300]'
                        : 'bg-white text-[#584236] hover:bg-[#f9f2ef]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {itinerary.isOfflineSaved ? 'cloud_done' : 'cloud_off'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Export PDF"
                  onClick={handleExportPdf}
                  title="Download PDF summary of daily stops"
                  className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-white hover:bg-[#f9f2ef] text-[#584236] border border-[#e0c0b1]/60 flex items-center justify-center spring-tap cursor-pointer shrink-0"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    picture_as_pdf
                  </span>
                </button>

                {!isReadOnly && !confirmDelete && (
                  <button
                    type="button"
                    aria-label="Delete itinerary"
                    onClick={() => setConfirmDelete(true)}
                    title="Delete itinerary"
                    className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-white hover:bg-[#ffdad6] text-[#584236] hover:text-[#ba1a1a] border border-[#e0c0b1]/60 flex items-center justify-center spring-tap cursor-pointer shrink-0"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>

            {/* Delete confirmation bar */}
            {confirmDelete && !isReadOnly && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#ffdad6]/70 text-[#93000a] p-2 rounded-xl text-[13px] font-semibold">
                <span className="px-1">Delete &ldquo;{displayTitle}&rdquo;?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white text-[#584236] text-[13px] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      onDeleteItinerary(itinerary.id);
                    }}
                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#ba1a1a] text-white text-[13px] cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}

            {/* Guest / Error / Sync / Rescue Status Notices */}
            {isGuestMode && (
              <div className="rounded-xl bg-[#fff3e6] border border-[#ff7a1a]/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Sparkles size={14} className="text-[#ff7a1a] shrink-0" />
                  <p className="text-[12px] leading-[1.4] text-[#584236] min-w-0">
                    <strong className="text-[#1d1b19]">Guest Trip Preview</strong> · Saved on this device. Edit stops, try AI Rescue, or sign in to sync.
                  </p>
                </div>
                {onRequestSignIn && (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestSignIn(
                        'Sign in to save your guest trip permanently, build unlimited itineraries, and unlock Tribes.'
                      )
                    }
                    className="spring-tap min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#1d1b19] hover:bg-[#383330] text-white text-[12px] font-bold shrink-0 cursor-pointer"
                  >
                    Save &amp; Sync
                  </button>
                )}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-[#ffdad6] text-[#93000a] px-3 py-2 text-[13px] font-medium"
              >
                {error}
              </div>
            )}

            {itinerary.syncError && !itinerary.isOfflineSaved && (
              <button
                type="button"
                onClick={handleRetrySync}
                role="alert"
                className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] flex items-center justify-between bg-[#ffdad6] text-[#93000a] px-3 py-1 rounded-xl spring-tap cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px]">
                    sync_problem
                  </span>
                  <span className="text-[13px] font-semibold">
                    {syncRetrying
                      ? 'Retrying sync...'
                      : 'Sync paused — tap to retry'}
                  </span>
                </div>
                <span
                  className={`material-symbols-outlined text-[16px] ${
                    syncRetrying ? 'animate-spin' : ''
                  }`}
                >
                  refresh
                </span>
              </button>
            )}

            {rescueSuccessMsg && (
              <div
                className="flex items-center justify-between gap-2 bg-[#c9e6ff] text-[#004c6e] px-3 py-1.5 rounded-xl"
                role="status"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="material-symbols-outlined material-symbols-filled text-[#006491] text-[16px] shrink-0">
                    check_circle
                  </span>
                  <span className="text-[13px] font-semibold break-words">
                    {rescueSuccessMsg}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRescueSuccessMsg(null)}
                  className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white text-[#004c6e] text-[12px] font-bold cursor-pointer shrink-0"
                >
                  OK
                </button>
              </div>
            )}
          </section>

          {/* Row 3: Day tabs and + Day on left, List / Map on right */}
          <section className="no-print" aria-label="Day navigation">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#f9f2ef] overflow-x-auto no-scrollbar min-w-0">
                {filteredDays.map((day) => {
                  const isSelected = activeDay?.dayNumber === day.dayNumber;
                  const metrics = getDayMetrics(day);
                  const dayDone =
                    metrics.total > 0 &&
                    metrics.upcoming === 0 &&
                    metrics.visited > 0;
                  const dayAllSkipped =
                    metrics.total > 0 && metrics.skipped === metrics.total;
                  return (
                    <button
                      key={day.dayNumber}
                      type="button"
                      onClick={() => {
                        setSelectedDayNum(day.dayNumber);
                        setPickedStopId('');
                      }}
                      className={`min-w-fit shrink-0 min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full text-[13px] font-semibold spring-tap cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#ff7a1a] text-white'
                          : 'bg-transparent text-[#584236] hover:bg-white/80'
                      }`}
                    >
                      <span>Day {day.dayNumber}</span>
                      {dayDone && (
                        <Check
                          size={13}
                          strokeWidth={2.5}
                          className={isSelected ? 'text-white' : 'text-[#15803D]'}
                        />
                      )}
                      {dayAllSkipped && (
                        <SkipForward
                          size={12}
                          className={isSelected ? 'text-white' : 'text-[#57534E]'}
                        />
                      )}
                    </button>
                  );
                })}
                {!isReadOnly && itinerary.days.length < MAX_ITINERARY_DAYS && (
                  <button
                    type="button"
                    aria-label="Add day"
                    title="Add itinerary day"
                    onClick={handleAddDay}
                    className="shrink-0 min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full text-[13px] font-semibold text-[#9c4500] hover:bg-white transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Plus size={13} />
                    <span>Day</span>
                  </button>
                )}
              </div>

              <div
                className="flex items-center gap-1 p-1 rounded-xl bg-[#f9f2ef] shrink-0"
                role="group"
                aria-label="Itinerary view mode"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('timeline')}
                  className={`min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] flex items-center gap-1.5 px-3 rounded-full text-[13px] font-semibold spring-tap cursor-pointer ${
                    viewMode === 'timeline'
                      ? 'bg-[#1d1b19] text-white'
                      : 'text-[#584236] hover:bg-white/80'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    view_agenda
                  </span>
                  <span>List</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] flex items-center gap-1.5 px-3 rounded-full text-[13px] font-semibold spring-tap cursor-pointer ${
                    viewMode === 'map'
                      ? 'bg-[#1d1b19] text-white'
                      : 'text-[#584236] hover:bg-white/80'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    map
                  </span>
                  <span>Map</span>
                </button>
              </div>
            </div>
          </section>

          {/* Row 4: Main column + 264px Side column */}
          <div className="grid grid-cols-1 min-[900px]:grid-cols-[minmax(0,1fr)_264px] gap-4 items-start">
            {/* MAIN COLUMN */}
            <div className="min-w-0 space-y-2">
              {/* Status Filters */}
              <div
                className="flex items-center gap-1 p-1 rounded-xl bg-[#f9f2ef] overflow-x-auto no-scrollbar no-print"
                role="tablist"
                aria-label="Filter itinerary days by status"
              >
                {(
                  [
                    { id: 'all', label: 'All', count: dayCounts.all },
                    { id: 'upcoming', label: 'Upcoming', count: dayCounts.upcoming },
                    {
                      id: 'completed',
                      label: 'Done',
                      count: dayCounts.completed,
                    },
                    { id: 'skipped', label: 'Skipped', count: dayCounts.skipped },
                  ] as const
                ).map((tab) => {
                  const isActive = dayFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setDayFilter(tab.id);
                        const nextMatches = itinerary.days.filter((d) =>
                          matchesDayFilter(d, tab.id)
                        );
                        if (
                          nextMatches.length > 0 &&
                          !nextMatches.some((d) => d.dayNumber === selectedDayNum)
                        ) {
                          setSelectedDayNum(nextMatches[0].dayNumber);
                          setPickedStopId('');
                        }
                      }}
                      className={`flex-1 min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 spring-tap cursor-pointer ${
                        isActive
                          ? 'bg-white text-[#9c4500]'
                          : 'text-[#584236] hover:text-[#1d1b19]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`tabular-nums text-[12px] ${
                          isActive ? 'text-[#9c4500] font-bold' : 'text-[#584236]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Day Timeline or Map View */}
              {!activeDay ? (
                <section className="rounded-2xl bg-[#f9f2ef] p-4 text-center space-y-3">
                  <div className="w-10 h-10 rounded-full bg-white text-[#9c4500] mx-auto flex items-center justify-center">
                    {dayFilter === 'completed' ? (
                      <Check size={18} />
                    ) : dayFilter === 'skipped' ? (
                      <SkipForward size={18} />
                    ) : (
                      <Calendar size={18} />
                    )}
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-display text-[15px] leading-[1.3] font-bold text-[#1d1b19]">
                      {dayFilter === 'completed'
                        ? 'No completed days yet'
                        : dayFilter === 'skipped'
                          ? 'No skipped days yet'
                          : 'No upcoming days left'}
                    </h2>
                    <p className="text-[13px] leading-[1.45] text-[#584236] max-w-sm mx-auto">
                      {dayFilter === 'completed'
                        ? 'Check in at stops or mark them complete to see finished days here.'
                        : dayFilter === 'skipped'
                          ? 'Days appear here when you skip a stop or mark a venue closed.'
                          : 'Every day in this itinerary has been wrapped up.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDayFilter('all')}
                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[13px] font-bold cursor-pointer spring-tap"
                  >
                    Show All Days
                  </button>
                </section>
            ) : viewMode === 'map' ? (
              <ItineraryMapView
                dayNumber={activeDay.dayNumber}
                dayTitle={activeDay.title}
                destinationName={itinerary.destinationName}
                stops={activeDay.stops}
                isOffline={itinerary.isOfflineSaved}
                travelMode={travelMode}
                placeStampCounts={placeStampCounts}
                reducedMotion={reducedMotion}
                onChangeTravelMode={setTravelMode}
                onDisableOffline={handleToggleOffline}
                onAddTribePick={!isReadOnly ? handleAddTribePickToDay : undefined}
                onCheckInStop={
                  !isReadOnly
                    ? (stop, verifiedOverride) => {
                        const dist = stopDistanceMeters(stop);
                        onCheckInStop({
                          itinerary,
                          dayNumber: activeDay.dayNumber,
                          stop,
                          verified:
                            verifiedOverride ?? (dist !== null && dist <= 150),
                        });
                      }
                    : undefined
                }
              />
              ) : (
                <motion.section
                  key={activeDay.dayNumber}
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-2"
                >
                  {/* Day title & stats (left), SOS Rescue + Verify GPS + Remove Day (right), thin progress bar */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h2 className="font-display text-[15px] leading-[1.3] font-bold text-[#1d1b19] break-words">
                          Day {activeDay.dayNumber} · {activeDay.title}
                        </h2>
                        <span className="block text-[12px] leading-[1.4] font-medium text-[#584236] tabular-nums">
                          {activeDay.stops.length} stops · {totalHours}h ·{' '}
                          {activeDayCompletion?.visitedCount ?? 0} visited
                          {activeDayCompletion?.isDayComplete
                            ? ' · Day Complete!'
                            : ''}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              typeof window !== 'undefined' &&
                              window.innerWidth < 900
                            ) {
                              setRescueSheetOpen(true);
                            } else {
                              setRescueExpanded(true);
                              window.requestAnimationFrame(() => {
                                rescueSectionRef.current?.scrollIntoView({
                                  behavior: reducedMotion ? 'auto' : 'smooth',
                                  block: 'nearest',
                                });
                              });
                            }
                          }}
                          className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#ffdbca]/65 hover:bg-[#ffdbca] text-[#773300] text-[13px] font-semibold inline-flex items-center gap-1.5 spring-tap cursor-pointer shrink-0"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            sos
                          </span>
                          <span>SOS Rescue</span>
                        </button>

                        {!isReadOnly && (
                          <>
                            <button
                              type="button"
                              onClick={fetchCurrentPosition}
                              className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white hover:bg-[#f9f2ef] border border-[#e0c0b1]/60 text-[13px] font-semibold text-[#773300] inline-flex items-center gap-1.5 spring-tap cursor-pointer shrink-0"
                            >
                              <Navigation
                                size={13}
                                className={
                                  gpsStatus === 'checking'
                                    ? 'animate-pulse text-[#EA580C]'
                                    : 'text-[#9c4500]'
                                }
                              />
                              <span>
                                {gpsStatus === 'checking'
                                  ? 'Checking GPS...'
                                  : gpsStatus === 'granted'
                                    ? 'GPS Active'
                                    : gpsStatus === 'denied'
                                      ? 'Location Off'
                                      : 'Verify GPS'}
                              </span>
                            </button>

                            {itinerary.days.length > 1 &&
                              (confirmRemoveDayNum === activeDay.dayNumber ? (
                                <div className="flex flex-wrap items-center gap-1 bg-[#ffdad6] px-2 py-1 rounded-full text-[12px] font-semibold text-[#93000a]">
                                  <span className="px-1">
                                    Remove Day {activeDay.dayNumber}?
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveDay(activeDay.dayNumber)}
                                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[24px] px-2 rounded-full bg-[#ba1a1a] text-white text-[12px] font-bold cursor-pointer"
                                  >
                                    Yes
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemoveDayNum(null)}
                                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[24px] px-2 rounded-full bg-white text-[#584236] text-[12px] cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`Remove Day ${activeDay.dayNumber}`}
                                  onClick={() => {
                                    if (activeDay.stops.length === 0) {
                                      handleRemoveDay(activeDay.dayNumber);
                                    } else {
                                      setConfirmRemoveDayNum(activeDay.dayNumber);
                                    }
                                  }}
                                  className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white hover:bg-[#ffdad6]/70 border border-[#e0c0b1]/60 text-[13px] font-semibold text-[#584236] hover:text-[#ba1a1a] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                                >
                                  <Trash2 size={13} />
                                  <span>Remove Day</span>
                                </button>
                              ))}
                          </>
                        )}
                      </div>
                    </div>

                    {gpsErrorMsg && (
                      <p
                        role="status"
                        className="text-[12px] leading-[1.4] font-medium text-[#93000a] bg-[#ffdad6]/65 rounded-xl px-3 py-2"
                      >
                        {gpsErrorMsg}
                      </p>
                    )}

                    {activeDayCompletion && activeDayCompletion.totalCount > 0 && (
                      <div className="w-full h-1 rounded-full bg-[#f3ede9] overflow-hidden no-print">
                        <motion.div
                          initial={false}
                          animate={{ width: `${activeDayCompletion.pct}%` }}
                          transition={
                            reducedMotion
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 260, damping: 28 }
                          }
                          className={`h-full rounded-full ${
                            activeDayCompletion.isDayComplete
                              ? 'bg-[#16A34A]'
                              : 'bg-[#ff7a1a]'
                          }`}
                        />
                      </div>
                    )}
                  </div>

                  {/* Compact Stop Rows Stack */}
                  <div className="space-y-2">
                    {activeDay.stops.length === 0 && (
                      <div className="rounded-xl bg-[#f9f2ef] border border-dashed border-[#e0c0b1] p-3 text-center space-y-1">
                        <p className="text-[13px] leading-[1.45] font-semibold text-[#584236]">
                          Free time — no stops scheduled for Day {activeDay.dayNumber}
                        </p>
                        <p className="text-[12px] leading-[1.4] text-[#584236]">
                          Unique local places are already planned on earlier days. Add a custom stop below if you&apos;d like.
                        </p>
                      </div>
                    )}
                    {activeDay.stops.map((stop, stopIdx) => {
                      const status = getStopStatus(stop);
                      const firstUpcomingIdx = activeDay.stops.findIndex(
                        (s) => getStopStatus(s) === 'upcoming'
                      );
                      const isNextStop =
                        status === 'upcoming' && stopIdx === firstUpcomingIdx;
                      const isExpanded = expandedStopId === stop.id;
                      const distMeters = stopDistanceMeters(stop);
                      const hasMissingPlaceRef = missingPlaceIdStops.has(stop.id);
                      const isWithin150m =
                        status === 'upcoming' &&
                        distMeters !== null &&
                        distMeters <= 150;
                      const safePlaceId = normalizePlaceId(
                        stop.placeId || stop.id
                      );
                      const tribeCount = getTribeStampCount(
                        safePlaceId,
                        placeStampCounts[safePlaceId]
                      );

                      const shortStatusLabel =
                        status === 'visited'
                          ? stop.verifiedCheckIn === true
                            ? 'GPS Verified'
                            : 'Visited'
                          : status === 'skipped'
                            ? 'Skipped'
                            : 'Upcoming';

                      const statusLabel =
                        status === 'visited'
                          ? stop.verifiedCheckIn === true
                            ? `Visited · GPS Verified${typeof stop.checkInDistanceMeters === 'number' ? ` (${stop.checkInDistanceMeters}m)` : ''}`
                            : 'Visited · Manual Check-in'
                          : status === 'skipped'
                            ? 'Skipped'
                            : 'Upcoming';

                      return (
                        <article
                          key={stop.id}
                          className={`bg-white rounded-xl px-3 py-2 transition-opacity ${
                            isNextStop
                              ? 'border-[1.5px] border-[#ff7a1a]'
                              : status === 'skipped'
                                ? 'border border-[#d6d3d1] bg-[#fafaf9] opacity-80'
                                : status === 'visited'
                                  ? 'border border-[#86efac]/80'
                                  : 'border border-[#e0c0b1]/45'
                          }`}
                        >
                          {/* 150m Proximity Check-in Banner */}
                          {isWithin150m && !isReadOnly && (
                            <div className="mb-2 rounded-lg bg-[#FFF7ED] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                <Sparkles
                                  size={14}
                                  className="text-[#9c4500] shrink-0"
                                />
                                <span className="text-[12px] leading-[1.4] font-semibold text-[#773300] break-words">
                                  Near stop (~{distMeters}m) · Check in?
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={verifyingStopId === stop.id}
                                onClick={() => void handleGpsVerifyCheckIn(stop)}
                                className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white hover:bg-[#ffdbca] disabled:opacity-60 border border-[#e0c0b1] text-[#9c4500] text-[12px] font-bold shrink-0 cursor-pointer"
                              >
                                {verifyingStopId === stop.id
                                  ? 'Verifying...'
                                  : isGuestMode
                                    ? 'Check in'
                                    : 'Verify GPS'}
                              </button>
                            </div>
                          )}

                          {stopCheckInFeedback[stop.id] &&
                            !isReadOnly &&
                            status !== 'visited' && (
                              <div className="mb-2 rounded-lg bg-[#ffdad6]/50 p-2.5 space-y-2">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <p className="text-[13px] leading-[1.45] font-semibold text-[#93000a] flex-1">
                                    {stopCheckInFeedback[stop.id].message}
                                  </p>
                                  <button
                                    type="button"
                                    aria-label="Dismiss message"
                                    onClick={() => clearStopCheckInFeedback(stop.id)}
                                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white text-[#584236] hover:text-[#1d1b19] text-[12px] font-semibold shrink-0 cursor-pointer"
                                  >
                                    Dismiss
                                  </button>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[12px] leading-[1.4] text-[#584236]">
                                    {GPS_PRESENCE_DISCLAIMER}
                                  </span>
                                  {stopCheckInFeedback[stop.id].canManualFallback && (
                                    <button
                                      type="button"
                                      onClick={() => handleManualCheckIn(stop)}
                                      className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#1d1b19] text-white text-[12px] font-semibold cursor-pointer shrink-0"
                                    >
                                      Manual Check-in
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}

                          {/* Compact Primary Row (~60px): Time & Status | Title, Duration & Tags | Cost, Directions, Stamp, Check, Expand */}
                          <div className="min-h-[44px] flex flex-wrap min-[900px]:flex-nowrap items-center justify-between gap-2">
                            {/* Time & Status */}
                            <div className="w-[82px] shrink-0">
                              <span className="block text-[12px] leading-[1.35] font-semibold text-[#9c4500] tabular-nums">
                                {stop.time}
                              </span>
                              <span
                                title={
                                  status === 'visited' && stop.verifiedCheckIn
                                    ? `${statusLabel} — ${GPS_PRESENCE_DISCLAIMER}`
                                    : statusLabel
                                }
                                className={`block text-[12px] leading-[1.35] font-semibold truncate ${
                                  status === 'visited'
                                    ? 'text-[#15803D]'
                                    : status === 'skipped'
                                      ? 'text-[#57534E]'
                                      : 'text-[#773300]'
                                }`}
                              >
                                {shortStatusLabel}
                              </span>
                            </div>

                            {/* Tap-to-expand Title, Duration & Tags */}
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() =>
                                setExpandedStopId((prev) =>
                                  prev === stop.id ? null : stop.id
                                )
                              }
                              className="flex-1 min-w-[140px] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a] rounded-lg px-1 py-0.5"
                            >
                              <h3
                                className={`font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] truncate ${
                                  status === 'skipped'
                                    ? 'line-through text-[#57534E]'
                                    : ''
                                }`}
                              >
                                {stop.title}
                              </h3>
                              <p className="text-[12px] leading-[1.4] text-[#584236] truncate tabular-nums">
                                {stop.durationEstimated ? '~' : ''}
                                {stop.duration} · {stop.tags.join(' · ')}
                              </p>
                            </button>

                            {/* Cost, Directions icon, Stamp, Check, Expand */}
                            <div className="flex flex-wrap min-[900px]:flex-nowrap items-center gap-2 shrink-0">
                              <span className="text-[13px] font-bold text-[#1d1b19] tabular-nums shrink-0">
                                {stop.costEstimated ? '~' : ''}₹
                                {stop.cost.toLocaleString('en-IN')}
                              </span>

                              <a
                                href={buildDirectionsUrl({
                                  title: stop.title,
                                  destinationName: itinerary.destinationName,
                                  lat: stop.lat,
                                  lng: stop.lng,
                                  travelMode,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Directions to ${stop.title}`}
                                title="Directions"
                                className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-white hover:bg-[#ffdbca]/50 border border-[#e0c0b1]/70 text-[#773300] inline-flex items-center justify-center spring-tap shrink-0"
                              >
                                <span className="material-symbols-outlined text-[16px]">
                                  directions
                                </span>
                              </a>

                              {!isReadOnly &&
                                (status === 'visited' ? (
                                  <span
                                    title={
                                      stop.checkedInAt
                                        ? `Stamped in Passport · Checked in at ${new Date(stop.checkedInAt).toLocaleString('en-IN')}`
                                        : 'Stamped in Passport'
                                    }
                                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-1 px-2.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[12px] font-bold whitespace-nowrap shrink-0"
                                  >
                                    <Check size={13} strokeWidth={2.5} />
                                    <span>Stamped</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={verifyingStopId === stop.id}
                                    onClick={() => {
                                      if (
                                        !isGuestMode &&
                                        stop.placeId &&
                                        gpsStatus !== 'denied'
                                      ) {
                                        void handleGpsVerifyCheckIn(stop);
                                      } else {
                                        handleManualCheckIn(stop);
                                      }
                                    }}
                                    title={
                                      !isGuestMode &&
                                      stop.placeId &&
                                      gpsStatus !== 'denied'
                                        ? 'GPS Check in & Stamp Passport'
                                        : 'Manual Check-in & Stamp Passport'
                                    }
                                    className={`min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-1 px-2.5 rounded-full text-[12px] font-bold spring-tap cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
                                      isNextStop
                                        ? 'bg-[#EA580C] hover:bg-[#C2410C] text-white'
                                        : 'bg-[#ffdbca]/65 hover:bg-[#ffdbca] text-[#773300]'
                                    }`}
                                  >
                                    <StampIcon size={13} />
                                    <span>
                                      {verifyingStopId === stop.id
                                        ? 'GPS...'
                                        : 'Stamp'}
                                    </span>
                                  </button>
                                ))}

                              <button
                                type="button"
                                disabled={isStopAlreadyVisited(stop)}
                                aria-label={
                                  stop.completed
                                    ? 'Already visited'
                                    : 'Manual check-in'
                                }
                                title={
                                  stop.completed
                                    ? 'Visited'
                                    : 'Mark visited (manual check-in)'
                                }
                                onClick={() => handleToggleStopComplete(stop.id)}
                                className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full flex items-center justify-center text-[#9c4500] hover:text-[#ff7a1a] disabled:opacity-80 disabled:cursor-default cursor-pointer shrink-0"
                              >
                                <span
                                  className={`material-symbols-outlined text-[20px] ${
                                    stop.completed ? 'material-symbols-filled' : ''
                                  }`}
                                >
                                  {stop.completed
                                    ? 'check_circle'
                                    : 'radio_button_unchecked'}
                                </span>
                              </button>

                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                aria-label={
                                  isExpanded
                                    ? `Collapse details for ${stop.title}`
                                    : `Expand details for ${stop.title}`
                                }
                                title={
                                  isExpanded
                                    ? 'Hide details'
                                    : 'Show stop details & actions'
                                }
                                onClick={() =>
                                  setExpandedStopId((prev) =>
                                    prev === stop.id ? null : stop.id
                                  )
                                }
                                className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full hover:bg-[#f9f2ef] flex items-center justify-center text-[#584236] cursor-pointer shrink-0"
                              >
                                <ChevronDown
                                  size={16}
                                  className={`transition-transform duration-150 ${
                                    isExpanded ? 'rotate-180' : 'rotate-0'
                                  }`}
                                />
                              </button>
                            </div>
                          </div>

                          {/* Expandable Details & Secondary Actions Row */}
                          {isExpanded && (
                            <div className="mt-2 pt-2 border-t border-[#e0c0b1]/35 space-y-2">
                              <div className="flex items-start gap-3">
                                {stop.image || stop.placeId ? (
                                  <PlacePhotoThumb
                                    placeId={stop.placeId}
                                    localSrc={stop.image}
                                    alt={stop.title}
                                    attribution={stop.photoAttribution}
                                    className="w-14 h-14 rounded-lg object-cover shrink-0"
                                  />
                                ) : (
                                  <div
                                    aria-hidden="true"
                                    className="w-14 h-14 rounded-lg bg-[#f3ede9] shrink-0 flex items-center justify-center text-[#584236]"
                                  >
                                    <span className="material-symbols-outlined text-[20px]">
                                      location_on
                                    </span>
                                  </div>
                                )}

                                <div className="flex-1 min-w-0 space-y-1">
                                  <p
                                    className={`font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words ${
                                      status === 'skipped'
                                        ? 'line-through text-[#57534E]'
                                        : ''
                                    }`}
                                  >
                                    {stop.title}
                                  </p>
                                  <p className="text-[12px] leading-[1.4] text-[#584236]">
                                    <span
                                      title={
                                        status === 'visited' && stop.verifiedCheckIn
                                          ? GPS_PRESENCE_DISCLAIMER
                                          : undefined
                                      }
                                      className={`font-semibold ${
                                        status === 'visited'
                                          ? 'text-[#15803D]'
                                          : status === 'skipped'
                                            ? 'text-[#57534E]'
                                            : 'text-[#773300]'
                                      }`}
                                    >
                                      {statusLabel}
                                    </span>
                                    {hasMissingPlaceRef && (
                                      <span> · Saved snapshot</span>
                                    )}
                                  </p>
                                  {stop.rescuedFrom && (
                                    <p className="text-[12px] leading-[1.4] font-medium text-[#004c6e]">
                                      Rescued from {stop.rescuedFrom}
                                    </p>
                                  )}
                                  <p className="text-[12px] leading-[1.4] text-[#773300] font-medium">
                                    {tribeCount} people from your tribe stamped here
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 no-print">
                                <div className="flex flex-wrap items-center gap-2">
                                  {!isReadOnly && (
                                    <>
                                      {status === 'upcoming' && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onSkipStop({
                                              itinerary,
                                              dayNumber: activeDay.dayNumber,
                                              stop,
                                            })
                                          }
                                          className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-1.5 px-3 rounded-full bg-[#f9f2ef] hover:bg-[#e7e1de] text-[#584236] text-[12px] font-semibold spring-tap cursor-pointer whitespace-nowrap"
                                        >
                                          <SkipForward size={13} />
                                          <span>Skip</span>
                                        </button>
                                      )}

                                      {status === 'skipped' && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onReopenSkippedStop({
                                              itinerary,
                                              dayNumber: activeDay.dayNumber,
                                              stop,
                                            })
                                          }
                                          className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-1.5 px-3 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca] text-[#773300] text-[12px] font-semibold spring-tap cursor-pointer whitespace-nowrap"
                                        >
                                          <span>Mark Upcoming</span>
                                        </button>
                                      )}

                                      {status !== 'visited' && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPickedStopId(stop.id);
                                            if (status === 'skipped') {
                                              setDisruption('Closed');
                                            }
                                            if (
                                              typeof window !== 'undefined' &&
                                              window.innerWidth < 900
                                            ) {
                                              setRescueSheetOpen(true);
                                            } else {
                                              setRescueExpanded(true);
                                              window.requestAnimationFrame(() => {
                                                rescueSectionRef.current?.scrollIntoView(
                                                  {
                                                    behavior: reducedMotion
                                                      ? 'auto'
                                                      : 'smooth',
                                                    block: 'nearest',
                                                  }
                                                );
                                              });
                                            }
                                          }}
                                          className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-1.5 px-3 rounded-full bg-[#c9e6ff]/65 hover:bg-[#c9e6ff] text-[#004c6e] text-[12px] font-semibold spring-tap cursor-pointer whitespace-nowrap"
                                        >
                                          <span>Reroute</span>
                                        </button>
                                      )}

                                      {status !== 'visited' && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleManualCheckIn(stop)
                                          }
                                          className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-1.5 px-3 rounded-full bg-white hover:bg-[#f9f2ef] border border-[#e0c0b1]/60 text-[#584236] text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                                        >
                                          <span>Manual Check-in</span>
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>

                                {!isReadOnly && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      aria-label={`Move ${stop.title} up`}
                                      disabled={stopIdx === 0}
                                      onClick={() =>
                                        handleMoveStopOrder(
                                          activeDay.dayNumber,
                                          stop.id,
                                          'up'
                                        )
                                      }
                                      className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/60 disabled:opacity-35 text-[#584236] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                                      title="Move up"
                                    >
                                      <ArrowUp size={14} />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Move ${stop.title} down`}
                                      disabled={
                                        stopIdx === activeDay.stops.length - 1
                                      }
                                      onClick={() =>
                                        handleMoveStopOrder(
                                          activeDay.dayNumber,
                                          stop.id,
                                          'down'
                                        )
                                      }
                                      className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/60 disabled:opacity-35 text-[#584236] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                                      title="Move down"
                                    >
                                      <ArrowDown size={14} />
                                    </button>
                                    {itinerary.days.length > 1 && (
                                      <select
                                        aria-label={`Move ${stop.title} to another day`}
                                        value={activeDay.dayNumber}
                                        onChange={(e) =>
                                          handleMoveStopDay(
                                            activeDay.dayNumber,
                                            stop.id,
                                            stop.title,
                                            Number(e.target.value)
                                          )
                                        }
                                        className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-2.5 rounded-full bg-[#f9f2ef] text-[12px] font-semibold text-[#584236] cursor-pointer"
                                      >
                                        {itinerary.days.map((d) => (
                                          <option
                                            key={d.dayNumber}
                                            value={d.dayNumber}
                                          >
                                            Day {d.dayNumber}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                    <button
                                      type="button"
                                      aria-label={`Edit ${stop.title}`}
                                      onClick={() =>
                                        handleOpenEditStop(
                                          activeDay.dayNumber,
                                          stop
                                        )
                                      }
                                      className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/60 text-[#584236] hover:text-[#9c4500] inline-flex items-center gap-1.5 text-[12px] font-semibold cursor-pointer"
                                      title="Edit stop"
                                    >
                                      <Pencil size={13} />
                                      <span>Edit</span>
                                    </button>
                                    {confirmDeleteStopId === stop.id ? (
                                      <div className="inline-flex items-center gap-1 bg-[#ffdad6] px-2 py-0.5 rounded-full text-[12px] font-semibold text-[#93000a]">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleDeleteStop(
                                              activeDay.dayNumber,
                                              stop.id,
                                              stop.title
                                            )
                                          }
                                          className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[26px] px-2.5 rounded-full bg-[#ba1a1a] text-white font-bold cursor-pointer"
                                        >
                                          Delete
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setConfirmDeleteStopId(null)
                                          }
                                          className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[26px] px-2.5 rounded-full bg-white text-[#584236] cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        aria-label={`Delete ${stop.title}`}
                                        onClick={() =>
                                          setConfirmDeleteStopId(stop.id)
                                        }
                                        className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-[#f9f2ef] hover:bg-[#ffdad6] text-[#584236] hover:text-[#ba1a1a] flex items-center justify-center cursor-pointer"
                                        title="Delete stop"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>

                  {hasOsmStopsInDay && (
                    <p className="text-[12px] leading-[1.4] text-[#584236]">
                      Place data: {OSM_ATTRIBUTION_TEXT}
                    </p>
                  )}

                  {/* Add Stop to Day N */}
                  {!isReadOnly && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowAddStopModal(true)}
                        className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-xl border border-dashed border-[#e0c0b1] text-[13px] font-semibold text-[#584236] hover:text-[#9c4500] hover:border-[#ff7a1a] flex items-center justify-center gap-1.5 spring-tap cursor-pointer no-print"
                      >
                        <Plus size={14} />
                        <span>Add Stop to Day {activeDay.dayNumber}</span>
                      </button>
                    </div>
                  )}
                </motion.section>
              )}
            </div>

            {/* SIDE COLUMN (264px >= 900px, stacked below < 900px) */}
            <aside className="space-y-2 no-print">
              {/* 1. Budget Summary with Share Summary */}
              <section className="bg-[#ffdbca]/45 border border-[#e0c0b1]/40 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="material-symbols-outlined text-[18px] text-[#9c4500] shrink-0">
                      account_balance_wallet
                    </span>
                    <h2 className="font-display text-[15px] leading-[1.3] font-bold text-[#1d1b19] break-words">
                      Budget Summary
                    </h2>
                  </div>
                  <span className="text-[12px] leading-[1.4] font-semibold text-[#9c4500] tabular-nums shrink-0">
                    {percentUsed}% used
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-[20px] leading-[1.25] font-bold text-[#1d1b19] tabular-nums">
                    ₹{totalPlannedSpend.toLocaleString('en-IN')}{' '}
                    <span className="text-[13px] leading-[1.45] font-normal text-[#584236]">
                      / ₹{itinerary.budgetCap.toLocaleString('en-IN')}
                    </span>
                  </span>
                </div>

                <div className="w-full h-1 bg-white rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#ff7a1a] rounded-full transition-all duration-300"
                    style={{ width: `${percentUsed}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span className="text-[12px] leading-[1.4] font-semibold text-[#773300] tabular-nums">
                    {bufferLeft >= 0
                      ? `₹${bufferLeft.toLocaleString('en-IN')} left`
                      : `₹${Math.abs(bufferLeft).toLocaleString('en-IN')} over`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShareSummaryOpen(true)}
                    className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] inline-flex items-center gap-1.5 px-3 rounded-full bg-white hover:bg-[#fef8f4] text-[#9c4500] border border-[#e0c0b1] text-[12px] font-semibold spring-tap cursor-pointer"
                  >
                    <Share2 size={13} />
                    <span>Share Summary</span>
                  </button>
                </div>
              </section>

              {/* 2. Trip dates, Dynamic Island note, Set Active Today, Today Widget */}
              {(onActivateTripToday || onOpenTodayWidgetStudio) && (
                <section className="rounded-xl bg-[#f9f2ef] border border-[#e0c0b1]/45 p-3 space-y-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <Calendar
                      size={16}
                      className="text-[#9c4500] shrink-0 mt-0.5"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <h2 className="font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words tabular-nums">
                        {itinerary.startDate && itinerary.endDate
                          ? `${itinerary.startDate} → ${itinerary.endDate}`
                          : 'No trip dates set yet'}
                      </h2>
                      <p className="text-[12px] leading-[1.4] text-[#584236]">
                        {itinerary.startDate
                          ? `Dynamic Island (${itinerary.timezone || 'Asia/Kolkata'})`
                          : 'Set dates for Dynamic Island & Today Card'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onActivateTripToday && !isReadOnly && (
                      <button
                        type="button"
                        onClick={() => onActivateTripToday(itinerary)}
                        className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[12px] font-semibold cursor-pointer spring-tap"
                      >
                        Set Active Today
                      </button>
                    )}
                    {onOpenTodayWidgetStudio && (
                      <button
                        type="button"
                        onClick={onOpenTodayWidgetStudio}
                        className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white hover:bg-[#fef8f4] text-[#584236] border border-[#e0c0b1] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Smartphone size={13} />
                        <span>Today Widget</span>
                      </button>
                    )}
                  </div>
                </section>
              )}

              {/* 3. Instant Trip Rescue (collapsed by default; opened by SOS Rescue or header click) */}
              <section
                ref={rescueSectionRef}
                aria-label="Instant Trip Rescue"
                className="bg-[#f9f2ef] rounded-xl border border-[#e0c0b1]/40 overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={rescueExpanded}
                  onClick={() => setRescueExpanded((prev) => !prev)}
                  className="w-full min-h-[44px] p-3 flex items-center justify-between gap-2 text-left hover:bg-[#f3ede9]/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="material-symbols-outlined text-[18px] text-[#ff7a1a] shrink-0">
                      emergency_home
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words">
                        Instant Trip Rescue
                      </h2>
                      <p className="text-[12px] leading-[1.4] text-[#773300] font-medium truncate">
                        {aiRescueEntry
                          ? 'AI Smart Rescue · Ready'
                          : '4-Step Smart Rerouting'}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    size={16}
                    className={`text-[#584236] shrink-0 transition-transform duration-150 ${
                      rescueExpanded ? 'rotate-180' : 'rotate-0'
                    }`}
                  />
                </button>

                {rescueExpanded && (
                  <div className="px-3 pb-3 pt-1 space-y-3 border-t border-[#e0c0b1]/30">
                    {targetStop && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] leading-[1.4] text-[#773300] font-medium">
                          {aiRescueEntry ? 'Live nearby swaps' : 'Curated & AI swaps'}
                        </span>
                        <button
                          type="button"
                          disabled={aiRescueLoading}
                          onClick={() => setAiRescueTick((t) => t + 1)}
                          className={`spring-tap min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                            aiRescueLoading
                              ? 'bg-[#ffdbca] text-[#773300] karvaan-ai-shimmer'
                              : 'bg-white hover:bg-[#ffdbca]/60 text-[#9c4500] border border-[#e0c0b1]'
                          }`}
                        >
                          <Sparkles size={13} />
                          <span>{aiRescueLoading ? 'Finding...' : 'Ask AI'}</span>
                        </button>
                      </div>
                    )}

                    {/* Step 1: Disruption */}
                    <div className="space-y-1.5">
                      <p className="text-[12px] leading-[1.4] font-semibold text-[#584236]">
                        1. Disruption
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {DISRUPTION_TYPES.map((dType) => {
                          const active = disruption === dType;
                          return (
                            <button
                              key={dType}
                              type="button"
                              onClick={() => setDisruption(dType)}
                              className={`min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-2 rounded-full text-[13px] font-semibold spring-tap cursor-pointer ${
                                active
                                  ? 'bg-[#ffdbca] text-[#773300]'
                                  : 'bg-white text-[#584236] hover:bg-[#f3ede9]'
                              }`}
                            >
                              {dType}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Step 2: Pick Affected Unvisited Activity */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <label
                          htmlFor="rescue-stop-select"
                          className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                        >
                          2. Pick Unvisited Activity
                        </label>
                        <span className="text-[12px] leading-[1.4] text-[#584236]">
                          Visited locked
                        </span>
                      </div>
                      {unvisitedDayStops.length === 0 ? (
                        <div className="rounded-xl bg-[#DCFCE7] px-3 py-2 text-[13px] font-semibold text-[#15803D] border border-[#86efac]/70 text-center">
                          {rescueDay
                            ? `All stops on Day ${rescueDay.dayNumber} are visited!`
                            : 'No scheduled days yet in this itinerary.'}
                        </div>
                      ) : (
                        <select
                          id="rescue-stop-select"
                          value={targetStop?.id || ''}
                          onChange={(e) => setPickedStopId(e.target.value)}
                          className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-2.5 rounded-xl bg-white text-[13px] font-semibold text-[#1d1b19] border border-[#e0c0b1] focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                        >
                          {unvisitedDayStops.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.time} — {st.title}
                              {getStopStatus(st) === 'skipped' ? ' (Skipped)' : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {/* Step 3: Replacement Preview */}
                    {!activeRescueSuggestion &&
                      targetStop &&
                      (aiRescueEntry?.note || aiRescueNotice) && (
                        <div className="bg-white rounded-xl p-3 space-y-2">
                          <span className="block text-[12px] leading-[1.4] font-semibold text-[#584236]">
                            3. Compare Nearby Alternatives
                          </span>
                          <p className="text-[13px] leading-[1.45] font-medium text-[#773300] bg-[#fff3e6] px-2.5 py-2 rounded-lg">
                            {aiRescueEntry?.note || aiRescueNotice}
                          </p>
                          <p className="text-[12px] leading-[1.4] text-[#584236]">
                            {OSM_ATTRIBUTION_TEXT}
                          </p>
                        </div>
                      )}

                    {activeRescueSuggestion && targetStop && (
                      <div className="bg-white rounded-xl p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12px] leading-[1.4] font-semibold text-[#584236]">
                            3. Nearby Alternatives
                          </span>
                          <span className="text-[12px] leading-[1.4] font-bold text-[#004c6e] tabular-nums">
                            {activeRescueSuggestion.matchPercent}% Match
                          </span>
                        </div>

                        {aiRescueEntry?.note && (
                          <p className="text-[13px] leading-[1.45] font-medium text-[#773300] bg-[#fff3e6] px-2.5 py-1.5 rounded-lg">
                            {aiRescueEntry.note}
                          </p>
                        )}

                        {!aiRescueEntry?.note && aiRescueNotice && (
                          <p className="text-[13px] leading-[1.45] font-medium text-[#773300] bg-[#fff3e6] px-2.5 py-1.5 rounded-lg">
                            {aiRescueNotice}
                          </p>
                        )}

                        {topRescueAlternatives.length > 1 && (
                          <div className="flex flex-wrap gap-1.5">
                            {topRescueAlternatives.map((alt, idx) => {
                              const letter = ['A', 'B', 'C'][idx] || String(idx + 1);
                              const isSelected = alt.id === activeRescueSuggestion.id;
                              return (
                                <button
                                  key={alt.id}
                                  type="button"
                                  onClick={() => setSelectedRescueAltId(alt.id)}
                                  className={`min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-2.5 rounded-full text-[12px] font-semibold spring-tap cursor-pointer text-left truncate max-w-full ${
                                    isSelected
                                      ? 'bg-[#1d1b19] text-white'
                                      : 'bg-[#f9f2ef] text-[#584236] hover:bg-[#ffdbca]/60'
                                  }`}
                                >
                                  {letter}. {alt.title}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex items-start gap-2">
                          {activeRescueSuggestion.image && (
                            <PlacePhotoThumb
                              placeId={activeRescueSuggestion.placeId}
                              localSrc={activeRescueSuggestion.image}
                              alt={activeRescueSuggestion.title}
                              attribution={activeRescueSuggestion.photoAttribution}
                              className="w-12 h-12 rounded-lg object-cover shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="font-display text-[14px] leading-[1.35] font-semibold text-[#1d1b19] break-words">
                              {activeRescueSuggestion.title}
                            </p>
                            <p className="text-[12px] leading-[1.4] text-[#584236]">
                              {activeRescueSuggestion.indoor ? 'Indoor' : 'Outdoor'} ·{' '}
                              {activeRescueSuggestion.durationEstimated ? '~' : ''}
                              {activeRescueSuggestion.duration} ·{' '}
                              <span className="text-[#004c6e] font-semibold tabular-nums">
                                {activeRescueSuggestion.costEstimated ? '~' : ''}
                                {activeRescueSuggestion.costDelta <= 0
                                  ? `-₹${Math.abs(activeRescueSuggestion.costDelta)}`
                                  : `+₹${activeRescueSuggestion.costDelta}`}
                              </span>
                            </p>
                            <p className="text-[13px] leading-[1.45] text-[#584236]">
                              {activeRescueSuggestion.reason}
                            </p>
                          </div>
                        </div>

                        <RescueComparisonMap
                          mapInstanceId="rescue-compare-desktop"
                          destinationName={itinerary.destinationName}
                          originalStop={targetStop}
                          replacement={activeRescueSuggestion}
                          alternatives={topRescueAlternatives}
                          onSelectAlternative={(alt) => setSelectedRescueAltId(alt.id)}
                          rerouteTrigger={rerouteAnimTick}
                          isOffline={itinerary.isOfflineSaved}
                          travelMode={travelMode}
                          reducedMotion={reducedMotion}
                          onChangeTravelMode={setTravelMode}
                        />
                        {activeRescueSuggestion.source === 'osm' && (
                          <p className="text-[12px] leading-[1.4] text-[#584236]">
                            {OSM_ATTRIBUTION_TEXT}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Step 4: Apply Confirmation + Rearrange Unvisited Stops */}
                    {rescueDay && activeRescueSuggestion && targetStop && !isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleApplyRescue(activeRescueSuggestion)}
                        className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] flex items-center justify-between gap-2 bg-[#ff7a1a] hover:bg-[#9c4500] text-white px-3 rounded-full spring-tap cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="material-symbols-outlined material-symbols-filled text-[16px] shrink-0">
                            check_circle
                          </span>
                          <span className="text-[13px] font-semibold truncate">
                            4. Rescue Day {rescueDay.dayNumber}
                          </span>
                        </div>
                        <span className="text-[12px] font-semibold shrink-0">
                          Apply
                        </span>
                      </button>
                    )}

                    {rescueDay && !isReadOnly && unvisitedDayStops.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          onRearrangeUnvisitedStops(itinerary, rescueDay.dayNumber);
                          setRescueSuccessMsg(
                            `Rearranged unvisited stops for Day ${rescueDay.dayNumber} (checked-in stops kept fixed)`
                          );
                          window.setTimeout(() => setRescueSuccessMsg(null), 4000);
                        }}
                        className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white hover:bg-[#ffdbca]/40 border border-[#e0c0b1] text-[#773300] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw size={13} />
                        <span>Rearrange Unvisited Stops Only</span>
                      </button>
                    )}

                    {isReadOnly && (
                      <p className="text-[13px] leading-[1.45] text-[#584236] bg-white px-3 py-2 rounded-xl">
                        This is a public itinerary shared by another traveler. Build your own trip from Discover to edit or apply rescues.
                      </p>
                    )}
                  </div>
                )}
              </section>

              {/* 4. Offline Map Pack (collapsed row by default) */}
              <section
                aria-label="Offline map download"
                className={`rounded-xl border overflow-hidden ${
                  justBuiltItineraryId === itinerary.id && !offlinePack
                    ? 'bg-[#fff3e6] border-[#ff7a1a]/60'
                    : 'bg-[#f9f2ef] border-[#e0c0b1]/45'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={offlineExpanded || offlineDownloading}
                  onClick={() => setOfflineExpanded((prev) => !prev)}
                  className="w-full min-h-[44px] p-3 flex items-center justify-between gap-2 text-left hover:bg-[#f3ede9]/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a]"
                >
                  <div className="min-w-0">
                    <h2 className="font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words">
                      {offlinePack
                        ? `Offline map · ${offlinePack.destinationName}`
                        : justBuiltItineraryId === itinerary.id
                          ? 'Trip ready! Download offline map'
                          : 'Offline Map Pack'}
                    </h2>
                    <p className="text-[12px] leading-[1.4] text-[#584236] tabular-nums">
                      {offlineDownloading
                        ? `Downloading (${offlineDownloadPct}%)`
                        : offlinePack
                          ? `${formatMegabytes(offlinePack.downloadedBytes)} · ${offlinePack.tileCount} tiles`
                          : `Est. ${formatMegabytes(offlineEstimate.estimatedBytes)} (${offlineEstimate.tileCount} tiles)`}
                    </p>
                  </div>
                  <ChevronDown
                    size={16}
                    className={`text-[#584236] shrink-0 transition-transform duration-150 ${
                      offlineExpanded || offlineDownloading ? 'rotate-180' : 'rotate-0'
                    }`}
                  />
                </button>

                {(offlineExpanded || offlineDownloading) && (
                  <div className="px-3 pb-3 pt-1 space-y-2 border-t border-[#e0c0b1]/30">
                    <div className="flex flex-wrap items-center gap-2">
                      {offlineDownloading ? (
                        <button
                          type="button"
                          onClick={() => offlineAbortRef.current?.abort()}
                          className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-white text-[#93000a] text-[12px] font-semibold border border-[#e0c0b1] cursor-pointer"
                        >
                          Cancel ({offlineDownloadPct}%)
                        </button>
                      ) : offlinePack ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              void handleToggleKeepOfflineForever();
                            }}
                            className={`min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full text-[12px] font-semibold border cursor-pointer ${
                              offlineKeepForever
                                ? 'bg-[#DCFCE7] text-[#15803D] border-[#86efac]'
                                : 'bg-white text-[#584236] border-[#e0c0b1]'
                            }`}
                          >
                            {offlineKeepForever
                              ? 'Keeping after trip'
                              : 'Keep offline map'}
                          </button>
                          <button
                            type="button"
                            aria-label="Delete offline map pack"
                            onClick={() => {
                              void handleDeleteOfflinePack();
                            }}
                            className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-white text-[#584236] hover:text-[#ba1a1a] flex items-center justify-center border border-[#e0c0b1] cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            void handleDownloadOfflinePack();
                          }}
                          className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer spring-tap"
                        >
                          <CloudDownload size={14} />
                          <span>Download map for offline use</span>
                        </button>
                      )}
                    </div>

                    {offlineDownloading && (
                      <div className="w-full h-1 bg-white rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#ff7a1a] rounded-full transition-all duration-200"
                          style={{ width: `${offlineDownloadPct}%` }}
                        />
                      </div>
                    )}

                    {offlinePack && !offlineKeepForever && (
                      <p className="text-[12px] leading-[1.4] text-[#584236] flex items-start gap-1.5">
                        <CloudOff size={13} className="shrink-0 mt-0.5" />
                        <span>
                          Auto-cleans 3 days after trip ends unless kept.
                        </span>
                      </p>
                    )}
                  </div>
                )}
              </section>

              {/* 5. Pre-Trip Checklist (collapsed row by default) */}
              <section
                aria-label="Pre-Trip Checklist"
                className="rounded-xl bg-[#f9f2ef] border border-[#e0c0b1]/45 overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={checklistExpanded}
                  onClick={() => setChecklistExpanded((prev) => !prev)}
                  className="w-full min-h-[44px] p-3 flex items-center justify-between gap-2 text-left hover:bg-[#f3ede9]/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a]"
                >
                  <div className="min-w-0">
                    <h2 className="font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words">
                      Pre-Trip Checklist
                    </h2>
                    <p className="text-[12px] leading-[1.4] text-[#584236] tabular-nums">
                      {checklistCompletedCount} of {checklistItems.length} ready
                      {checklistItems.length > 0 &&
                      checklistCompletedCount === checklistItems.length
                        ? ' · All set!'
                        : ''}
                    </p>
                  </div>

                  <ChevronDown
                    size={16}
                    className={`text-[#584236] shrink-0 transition-transform duration-150 ${
                      checklistExpanded ? 'rotate-180' : 'rotate-0'
                    }`}
                  />
                </button>

                <div className="px-3 pb-2">
                  <div className="w-full h-1 bg-[#e0c0b1]/40 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#ff7a1a] rounded-full transition-all duration-200"
                      style={{ width: `${checklistProgressPct}%` }}
                    />
                  </div>
                </div>

                <div
                  aria-hidden={!checklistExpanded}
                  className={`grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-out ${
                    checklistExpanded
                      ? 'grid-rows-[1fr] opacity-100 visible'
                      : 'grid-rows-[0fr] opacity-0 invisible'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="px-3 pb-3 pt-2 space-y-2">
                      {checklistItems.length === 0 ? (
                        <div className="bg-white rounded-xl p-3 text-center space-y-2">
                          <p className="text-[13px] leading-[1.45] text-[#584236]">
                            Your pre-trip checklist is empty.
                          </p>
                          <button
                            type="button"
                            onClick={handleRestoreChecklist}
                            className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-full bg-[#ffdbca] text-[#773300] text-[12px] font-semibold hover:bg-[#ffb68e]/60 spring-tap cursor-pointer"
                          >
                            Restore default checklist
                          </button>
                        </div>
                      ) : (
                        <ul className="space-y-2">
                          {checklistItems.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-2 bg-white rounded-lg px-2.5 py-1.5"
                            >
                              <button
                                type="button"
                                onClick={() => handleToggleChecklistItem(item.id)}
                                aria-pressed={item.checked}
                                className="flex-1 min-h-[44px] min-[900px]:min-h-[30px] flex items-center gap-2 text-left py-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a] rounded-lg"
                              >
                                <span
                                  className={`material-symbols-outlined text-[18px] shrink-0 transition-colors ${
                                    item.checked
                                      ? 'text-[#ff7a1a] material-symbols-filled'
                                      : 'text-[#584236]'
                                  }`}
                                >
                                  {item.checked
                                    ? 'check_box'
                                    : 'check_box_outline_blank'}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <span
                                    className={`block text-[13px] leading-[1.4] transition-colors break-words ${
                                      item.checked
                                        ? 'line-through text-[#584236]'
                                        : 'text-[#1d1b19] font-medium'
                                    }`}
                                  >
                                    {item.label}
                                  </span>
                                  <span className="block text-[12px] leading-[1.35] text-[#584236]">
                                    {item.category === 'Destination'
                                      ? `${itinerary.destinationName} prep`
                                      : item.category}
                                  </span>
                                </div>
                              </button>

                              {!isReadOnly && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${item.label}`}
                                  onClick={() =>
                                    handleRemoveChecklistItem(item.id)
                                  }
                                  className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full flex items-center justify-center text-[#584236] hover:text-[#ba1a1a] hover:bg-[#ffdad6]/50 transition-colors shrink-0 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-[16px]">
                                    close
                                  </span>
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}

                      {!isReadOnly && (
                        <form
                          onSubmit={handleAddChecklistItem}
                          className="flex items-center gap-2 pt-1"
                        >
                          <input
                            type="text"
                            value={newChecklistLabel}
                            onChange={(e) => setNewChecklistLabel(e.target.value)}
                            placeholder="Add prep item..."
                            aria-label="New pre-trip checklist item"
                            className="flex-1 min-w-0 min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-2.5 rounded-lg bg-white text-[13px] text-[#1d1b19] placeholder:text-[#584236] border border-[#e0c0b1] focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                          />
                          <button
                            type="submit"
                            disabled={!newChecklistLabel.trim()}
                            className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-3 rounded-lg bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-45 disabled:hover:bg-[#ff7a1a] text-white text-[13px] font-semibold spring-tap shrink-0 cursor-pointer"
                          >
                            Add
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </aside>
          </div>
        </div>
      </main>

      {/* Mobile Rescue Bottom Sheet Drawer (<900px) */}
      {rescueSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end justify-center min-[900px]:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[430px] max-h-[88vh] overflow-y-auto bg-[#fef8f4] rounded-t-3xl p-4 pb-8 shadow-2xl space-y-3">
            <div className="w-10 h-1 bg-[#e0c0b1] rounded-full mx-auto" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="font-display text-[15px] leading-[1.3] font-bold text-[#1d1b19] break-words">
                  {rescueDay ? `Rescue Day ${rescueDay.dayNumber}` : 'Rescue Day'}
                </h3>
                <p className="text-[12px] leading-[1.4] text-[#773300] font-medium">
                  {aiRescueEntry ? 'AI Smart Rescue active' : 'Instant nearby swaps'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {targetStop && (
                  <button
                    type="button"
                    disabled={aiRescueLoading}
                    onClick={() => setAiRescueTick((t) => t + 1)}
                    className={`spring-tap min-h-[44px] px-3 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      aiRescueLoading
                        ? 'bg-[#ffdbca] text-[#773300] karvaan-ai-shimmer'
                        : 'bg-white text-[#9c4500] border border-[#e0c0b1]'
                    }`}
                  >
                    <Sparkles size={14} />
                    <span>{aiRescueLoading ? 'Finding...' : 'Ask AI'}</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close rescue sheet"
                  onClick={() => setRescueSheetOpen(false)}
                  className="w-11 h-11 rounded-full bg-white flex items-center justify-center text-[#584236] spring-tap cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {DISRUPTION_TYPES.map((dType) => (
                <button
                  key={dType}
                  type="button"
                  onClick={() => setDisruption(dType)}
                  className={`min-h-[44px] px-3 rounded-full text-[13px] font-semibold spring-tap cursor-pointer ${
                    disruption === dType
                      ? 'bg-[#ffdbca] text-[#773300]'
                      : 'bg-white text-[#584236]'
                  }`}
                >
                  {dType}
                </button>
              ))}
            </div>

            {unvisitedDayStops.length === 0 ? (
              <div className="rounded-xl bg-white px-3 py-2 text-[13px] font-semibold text-[#15803D] border border-[#86efac]/70">
                {rescueDay
                  ? `All stops on Day ${rescueDay.dayNumber} are already visited!`
                  : 'No scheduled days yet in this itinerary.'}
              </div>
            ) : (
              <select
                value={targetStop?.id || ''}
                onChange={(e) => setPickedStopId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-white text-[13px] font-semibold text-[#1d1b19] border border-[#e0c0b1]"
              >
                {unvisitedDayStops.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.time} — {st.title}
                    {getStopStatus(st) === 'skipped' ? ' (Skipped)' : ''}
                  </option>
                ))}
              </select>
            )}

            {!activeRescueSuggestion && targetStop && (aiRescueEntry?.note || aiRescueNotice) && (
              <div className="bg-white rounded-xl p-3 space-y-2">
                <p className="text-[13px] leading-[1.45] font-medium text-[#773300] bg-[#fff3e6] px-3 py-2 rounded-lg">
                  {aiRescueEntry?.note || aiRescueNotice}
                </p>
                <p className="text-[12px] leading-[1.4] text-[#584236]">
                  {OSM_ATTRIBUTION_TEXT}
                </p>
              </div>
            )}

            {activeRescueSuggestion && targetStop && (
              <div className="bg-white rounded-xl p-3 space-y-2">
                <div className="flex justify-between gap-2 text-[12px] font-semibold">
                  <span className="text-[#9c4500]">Recommended Swap</span>
                  <span className="text-[#004c6e] tabular-nums">
                    {activeRescueSuggestion.matchPercent}% Match
                  </span>
                </div>
                {aiRescueEntry?.note && (
                  <p className="text-[13px] leading-[1.45] font-medium text-[#773300] bg-[#fff3e6] px-3 py-2 rounded-lg">
                    {aiRescueEntry.note}
                  </p>
                )}
                {!aiRescueEntry?.note && aiRescueNotice && (
                  <p className="text-[13px] leading-[1.45] font-medium text-[#773300] bg-[#fff3e6] px-3 py-2 rounded-lg">
                    {aiRescueNotice}
                  </p>
                )}
                <div className="flex items-start gap-3">
                  {activeRescueSuggestion.image && (
                    <PlacePhotoThumb
                      placeId={activeRescueSuggestion.placeId}
                      localSrc={activeRescueSuggestion.image}
                      alt={activeRescueSuggestion.title}
                      attribution={activeRescueSuggestion.photoAttribution}
                      className="w-14 h-14 rounded-lg object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-display text-[14px] leading-[1.35] font-bold text-[#1d1b19] break-words">
                      {activeRescueSuggestion.title}
                    </p>
                    <p className="text-[12px] leading-[1.4] text-[#584236]">
                      {activeRescueSuggestion.indoor ? 'Indoor' : 'Outdoor'} ·{' '}
                      {activeRescueSuggestion.durationEstimated ? '~' : ''}
                      {activeRescueSuggestion.duration} · Cost delta:{' '}
                      {activeRescueSuggestion.costEstimated ? '~' : ''}
                      {activeRescueSuggestion.costDelta <= 0
                        ? `-₹${Math.abs(activeRescueSuggestion.costDelta)}`
                        : `+₹${activeRescueSuggestion.costDelta}`}
                    </p>
                    <p className="text-[13px] leading-[1.45] text-[#584236]">
                      {activeRescueSuggestion.reason}
                    </p>
                  </div>
                </div>
                <RescueComparisonMap
                  mapInstanceId="rescue-compare-mobile"
                  destinationName={itinerary.destinationName}
                  originalStop={targetStop}
                  replacement={activeRescueSuggestion}
                  alternatives={topRescueAlternatives}
                  onSelectAlternative={(alt) => setSelectedRescueAltId(alt.id)}
                  rerouteTrigger={rerouteAnimTick}
                  isOffline={itinerary.isOfflineSaved}
                  travelMode={travelMode}
                  reducedMotion={reducedMotion}
                  onChangeTravelMode={setTravelMode}
                />
                {activeRescueSuggestion.source === 'osm' && (
                  <p className="text-[12px] leading-[1.4] text-[#584236]">
                    {OSM_ATTRIBUTION_TEXT}
                  </p>
                )}
              </div>
            )}

            {rescueDay && activeRescueSuggestion && targetStop && !isReadOnly && (
              <button
                type="button"
                onClick={() => handleApplyRescue(activeRescueSuggestion)}
                className="w-full min-h-[44px] rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-[13px] flex items-center justify-center gap-2 spring-tap cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">check_circle</span>
                Apply Rescue Swap
              </button>
            )}

            {rescueDay && !isReadOnly && unvisitedDayStops.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  onRearrangeUnvisitedStops(itinerary, rescueDay.dayNumber);
                  setRescueSheetOpen(false);
                  setRescueSuccessMsg(
                    `Rearranged unvisited stops for Day ${rescueDay.dayNumber}`
                  );
                  window.setTimeout(() => setRescueSuccessMsg(null), 4000);
                }}
                className="w-full min-h-[44px] rounded-full bg-white border border-[#e0c0b1] text-[#773300] font-semibold text-[13px] flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw size={14} />
                <span>Rearrange Unvisited Stops Only</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Add Custom Stop Modal (India Places Search) */}
      {showAddStopModal && rescueDay && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAddCustomStop}
            className="bg-white rounded-2xl max-w-md w-full p-4 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="font-display text-[15px] leading-[1.3] font-bold text-[#1d1b19] break-words">
                  Add Stop to Day {rescueDay.dayNumber}
                </h3>
                <p className="text-[12px] leading-[1.4] text-[#584236]">
                  Search places across India to attach location &amp; photo
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => {
                  setShowAddStopModal(false);
                  setAddStopError(null);
                  setSelectedIndiaPlace(null);
                  setSelectedShortlistPlace(null);
                }}
                className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>

            {addStopError && (
              <p
                role="alert"
                className="rounded-xl bg-[#ffdad6] text-[#93000a] px-3 py-2 text-[13px] font-semibold"
              >
                {addStopError}
              </p>
            )}

            <IndiaPlaceAutocompleteInput
              value={newStopTitle}
              onChangeText={(txt) => {
                setNewStopTitle(txt);
                setAddStopError(null);
                if (selectedIndiaPlace && txt !== selectedIndiaPlace.title) {
                  setSelectedIndiaPlace(null);
                }
                if (
                  selectedShortlistPlace &&
                  txt !== selectedShortlistPlace.name
                ) {
                  setSelectedShortlistPlace(null);
                }
              }}
              onSelectPlace={(pl) => {
                setSelectedShortlistPlace(null);
                setAddStopError(null);
                setSelectedIndiaPlace(pl);
              }}
              selectedPlace={selectedIndiaPlace}
              destinationHint={itinerary.destinationName}
              isOffline={itinerary.isOfflineSaved}
            />

            {(shortlistLoading || filteredShortlistPlaces.length > 0) && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] leading-[1.4] font-semibold text-[#584236]">
                    Local Shortlist ({itinerary.destinationName})
                  </span>
                  <span className="text-[12px] leading-[1.4] text-[#584236]">
                    {OSM_ATTRIBUTION_TEXT}
                  </span>
                </div>
                {shortlistLoading ? (
                  <p className="text-[12px] leading-[1.4] text-[#584236] py-1">
                    Loading local places...
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                    {filteredShortlistPlaces.map((pl) => {
                      const alreadyUsed =
                        usedTripPlaceIdSet.has(pl.id) ||
                        usedTripTitleNormSet.has(normalizePlaceName(pl.name));
                      const isSelected = selectedShortlistPlace?.id === pl.id;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          disabled={alreadyUsed}
                          onClick={() => {
                            setSelectedIndiaPlace(null);
                            setAddStopError(null);
                            setSelectedShortlistPlace(pl);
                            setNewStopTitle(pl.name);
                            setNewStopCost(String(pl.cost));
                          }}
                          className={`w-full min-h-[44px] text-left px-3 py-2 rounded-xl border transition-colors ${
                            alreadyUsed
                              ? 'bg-[#f5f0ec] border-[#e0c0b1]/30 text-[#584236] opacity-65 cursor-not-allowed'
                              : isSelected
                                ? 'bg-[#FFF7ED] border-[#ff7a1a] text-[#1d1b19] cursor-pointer'
                                : 'bg-[#fefaf7] border-[#e0c0b1]/45 hover:border-[#ff7a1a] text-[#1d1b19] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[14px] leading-[1.35] font-semibold break-words">
                              {pl.name}
                            </span>
                            <span className="text-[12px] font-bold shrink-0 text-[#9c4500] tabular-nums">
                              {alreadyUsed
                                ? 'Added'
                                : `${pl.costEstimated ? '~' : ''}₹${pl.cost}`}
                            </span>
                          </div>
                          <p className="text-[12px] leading-[1.4] text-[#584236] mt-0.5">
                            {pl.category} · {pl.durationEstimated ? '~' : ''}
                            {pl.duration}
                            {pl.indoor === true ? ' · Indoor' : ''}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={newStopTime}
                onChange={(e) => setNewStopTime(e.target.value)}
                placeholder="06:00 PM"
                aria-label="Stop time"
                className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
              <input
                type="number"
                min={0}
                value={newStopCost}
                onChange={(e) => setNewStopCost(e.target.value)}
                placeholder="Cost ₹"
                aria-label="Estimated cost in Rupees"
                className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a] tabular-nums"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-[13px] transition-colors cursor-pointer"
            >
              Add to Timeline
            </button>
          </form>
        </div>
      )}

      {/* Edit Stop Modal */}
      {editingStopCtx && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit stop"
        >
          <form
            onSubmit={handleSaveEditedStop}
            className="bg-white rounded-2xl max-w-md w-full p-4 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="font-display text-[15px] leading-[1.3] font-bold text-[#1d1b19] break-words">
                  Edit Stop · Day {editingStopCtx.dayNumber}
                </h3>
                <p className="text-[12px] leading-[1.4] text-[#584236]">
                  {editingStopCtx.stop.source === 'osm'
                    ? 'Curated OSM coordinates preserved automatically'
                    : 'Update schedule, duration, category, or cost'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => {
                  setEditingStopCtx(null);
                  setEditStopSwapPlace(null);
                  setEditStopError(null);
                }}
                className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>

            {editStopError && (
              <p
                role="alert"
                className="rounded-xl bg-[#ffdad6] text-[#93000a] px-3 py-2 text-[13px] font-semibold"
              >
                {editStopError}
              </p>
            )}

            <div className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="edit-stop-title"
                  className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                >
                  Place Name
                </label>
                <input
                  id="edit-stop-title"
                  type="text"
                  maxLength={120}
                  disabled={
                    editingStopCtx.stop.source === 'osm' && !editStopSwapPlace
                  }
                  value={editStopSwapPlace ? editStopSwapPlace.name : editStopTitle}
                  onChange={(e) => setEditStopTitle(e.target.value)}
                  className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] disabled:opacity-70 text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor="edit-stop-time"
                    className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                  >
                    Time
                  </label>
                  <input
                    id="edit-stop-time"
                    type="text"
                    value={editStopTime}
                    onChange={(e) => setEditStopTime(e.target.value)}
                    className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="edit-stop-duration"
                    className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                  >
                    Duration
                  </label>
                  <input
                    id="edit-stop-duration"
                    type="text"
                    value={editStopDuration}
                    onChange={(e) => setEditStopDuration(e.target.value)}
                    className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="edit-stop-cost"
                    className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                  >
                    Cost (₹)
                  </label>
                  <input
                    id="edit-stop-cost"
                    type="number"
                    min={0}
                    value={editStopCost}
                    onChange={(e) => setEditStopCost(e.target.value)}
                    className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40 tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-stop-category"
                  className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                >
                  Category
                </label>
                <select
                  id="edit-stop-category"
                  value={editStopCategory}
                  onChange={(e) =>
                    setEditStopCategory(e.target.value as StampCategory)
                  }
                  className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] font-semibold text-[#1d1b19] border border-[#e0c0b1]/40"
                >
                  <option value="Culture">Culture</option>
                  <option value="Nature">Nature</option>
                  <option value="Food">Food</option>
                  <option value="Adventure">Adventure</option>
                  <option value="Nightlife">Nightlife</option>
                </select>
              </div>

              {shortlistPlaces.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] leading-[1.4] font-semibold text-[#584236]">
                      Swap with Curated Place (optional)
                    </span>
                    <span className="text-[12px] leading-[1.4] text-[#584236]">
                      {OSM_ATTRIBUTION_TEXT}
                    </span>
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {shortlistPlaces.slice(0, 20).map((pl) => {
                      const usedElsewhere =
                        pl.id !== editingStopCtx.stop.placeId &&
                        (usedTripPlaceIdSet.has(pl.id) ||
                          usedTripTitleNormSet.has(normalizePlaceName(pl.name)));
                      const picked = editStopSwapPlace?.id === pl.id;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          disabled={usedElsewhere}
                          onClick={() => {
                            setEditStopSwapPlace(picked ? null : pl);
                            if (!picked) {
                              setEditStopCost(String(pl.cost));
                              setEditStopDuration(pl.duration);
                              setEditStopCategory(pl.category);
                            }
                          }}
                          className={`w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[32px] text-left px-3 py-1 rounded-xl border text-[13px] flex items-center justify-between gap-2 ${
                            usedElsewhere
                              ? 'bg-[#f5f0ec] border-[#e0c0b1]/30 text-[#584236] opacity-60 cursor-not-allowed'
                              : picked
                                ? 'bg-[#FFF7ED] border-[#ff7a1a] text-[#1d1b19] font-semibold cursor-pointer'
                                : 'bg-[#fefaf7] border-[#e0c0b1]/45 hover:border-[#ff7a1a] text-[#1d1b19] cursor-pointer'
                          }`}
                        >
                          <span className="truncate">{pl.name}</span>
                          <span className="text-[12px] text-[#9c4500] shrink-0">
                            {usedElsewhere ? 'In trip' : pl.category}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-[13px] cursor-pointer"
              >
                Save Stop
              </button>
              <button
                type="button"
                onClick={() => {
                  const ctx = editingStopCtx;
                  setEditingStopCtx(null);
                  handleDeleteStop(ctx.dayNumber, ctx.stop.id, ctx.stop.title);
                }}
                className="min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-4 rounded-full bg-[#ffdad6] text-[#93000a] font-semibold text-[13px] cursor-pointer"
              >
                Delete
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Trip Details Modal */}
      {showEditTripModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit trip details"
        >
          <form
            onSubmit={handleSaveTripDetails}
            className="bg-white rounded-2xl max-w-md w-full p-4 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="font-display text-[15px] leading-[1.3] font-bold text-[#1d1b19] break-words">
                  Edit Trip Details
                </h3>
                <p className="text-[12px] leading-[1.4] text-[#584236]">
                  Update title, subtitle, budget, and travel dates
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowEditTripModal(false)}
                className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>

            {editTripError && (
              <p className="rounded-xl bg-[#ffdad6] text-[#93000a] px-3 py-2 text-[13px] font-semibold">
                {editTripError}
              </p>
            )}

            <div className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="edit-trip-title"
                  className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                >
                  Title
                </label>
                <input
                  id="edit-trip-title"
                  type="text"
                  maxLength={120}
                  value={editTripTitle}
                  onChange={(e) => setEditTripTitle(e.target.value)}
                  className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-trip-subtitle"
                  className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                >
                  Subtitle
                </label>
                <input
                  id="edit-trip-subtitle"
                  type="text"
                  maxLength={140}
                  value={editTripSubtitle}
                  onChange={(e) => setEditTripSubtitle(e.target.value)}
                  className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="edit-trip-tier"
                    className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                  >
                    Budget Tier
                  </label>
                  <select
                    id="edit-trip-tier"
                    value={editTripBudgetTier}
                    onChange={(e) =>
                      setEditTripBudgetTier(e.target.value as BudgetTier)
                    }
                    className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] font-semibold text-[#1d1b19] border border-[#e0c0b1]/40"
                  >
                    <option value="Save">Save</option>
                    <option value="Balanced">Balanced</option>
                    <option value="Splurge">Splurge</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="edit-trip-cap"
                    className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                  >
                    Budget Cap (₹)
                  </label>
                  <input
                    id="edit-trip-cap"
                    type="number"
                    min={0}
                    value={editTripBudgetCap}
                    onChange={(e) => setEditTripBudgetCap(e.target.value)}
                    className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="edit-trip-start"
                    className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                  >
                    Start Date
                  </label>
                  <input
                    id="edit-trip-start"
                    type="date"
                    value={editTripStartDate}
                    onChange={(e) => setEditTripStartDate(e.target.value)}
                    className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="edit-trip-end"
                    className="block text-[12px] leading-[1.4] font-semibold text-[#584236]"
                  >
                    End Date
                  </label>
                  <input
                    id="edit-trip-end"
                    type="date"
                    value={editTripEndDate}
                    onChange={(e) => setEditTripEndDate(e.target.value)}
                    className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] px-3 rounded-xl bg-[#f9f2ef] text-[13px] text-[#1d1b19] border border-[#e0c0b1]/40"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[34px] rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-[13px] transition-colors cursor-pointer"
            >
              Save Trip Details
            </button>
          </form>
        </div>
      )}

      {renderNewTripModal()}

      <TripSummaryShareModal
        itinerary={shareSummaryOpen ? itinerary : null}
        travelerName={travelerName}
        archetypeLabel={primaryArchetype}
        onClose={() => setShareSummaryOpen(false)}
      />
    </div>
  );
};
