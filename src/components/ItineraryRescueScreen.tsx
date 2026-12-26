import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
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
    }
    onClearRerouteFocus?.();
  }, [rerouteFocus, itinerary, onClearRerouteFocus]);

  // Collapse checklist and reset day filter whenever switching between itineraries
  useEffect(() => {
    setChecklistExpanded(false);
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
      <div className="min-h-screen bg-[#fef8f4] pb-[96px]">
        <main className="max-w-[430px] md:max-w-4xl mx-auto px-5 md:px-6 pt-12">
          <div className="rounded-3xl bg-white p-8 border border-[#e0c0b1]/30 ambient-shadow flex flex-col items-center text-center gap-3">
            <span className="material-symbols-outlined text-3xl text-[#ff7a1a] animate-spin">
              progress_activity
            </span>
            <h1 className="font-display text-lg font-bold text-[#1d1b19]">
              Loading your itineraries...
            </h1>
            <p className="text-sm text-[#584236]">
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
        className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-5"
        role="dialog"
        aria-modal="true"
        aria-label="Create custom trip"
      >
        <form
          onSubmit={handleCreateTripSubmit}
          className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-bold text-[#1d1b19]">
                Create Custom Trip
              </h3>
              <p className="text-[11px] text-[#584236]">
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
              className="w-11 h-11 rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] cursor-pointer"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>

          {newTripError && (
            <p className="rounded-xl bg-[#ffdad6] text-[#93000a] px-3 py-2 text-xs font-semibold">
              {newTripError}
            </p>
          )}

          <div className="space-y-3">
            <div>
              <label
                htmlFor="new-trip-dest"
                className="block text-[11px] font-semibold text-[#584236] mb-1"
              >
                Destination
              </label>
              <select
                id="new-trip-dest"
                value={newTripDestId}
                onChange={(e) => setNewTripDestId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm font-semibold text-[#1d1b19] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              >
                {DESTINATIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.state})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-trip-title"
                className="block text-[11px] font-semibold text-[#584236] mb-1"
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
                className="w-full h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="new-trip-days"
                  className="block text-[11px] font-semibold text-[#584236] mb-1"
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
                  className="w-full h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="new-trip-budget"
                  className="block text-[11px] font-semibold text-[#584236] mb-1"
                >
                  Budget Tier
                </label>
                <select
                  id="new-trip-budget"
                  value={newTripBudgetTier}
                  onChange={(e) =>
                    setNewTripBudgetTier(e.target.value as BudgetTier)
                  }
                  className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm font-semibold text-[#1d1b19] border border-[#e0c0b1]/40"
                >
                  <option value="Save">Save</option>
                  <option value="Balanced">Balanced</option>
                  <option value="Splurge">Splurge</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="new-trip-start"
                  className="block text-[11px] font-semibold text-[#584236] mb-1"
                >
                  Start Date (optional)
                </label>
                <input
                  id="new-trip-start"
                  type="date"
                  value={newTripStartDate}
                  onChange={(e) => setNewTripStartDate(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40"
                />
              </div>
              <div>
                <label
                  htmlFor="new-trip-end"
                  className="block text-[11px] font-semibold text-[#584236] mb-1"
                >
                  End Date (optional)
                </label>
                <input
                  id="new-trip-end"
                  type="date"
                  value={newTripEndDate}
                  onChange={(e) => setNewTripEndDate(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-sm transition-colors cursor-pointer"
          >
            Create Trip
          </button>
        </form>
      </div>
    ) : null;

  if (!itinerary) {
    return (
      <div className="min-h-screen bg-[#fef8f4] pb-[96px]">
        <main className="max-w-[430px] md:max-w-4xl mx-auto px-5 md:px-6 pt-10 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-[#ffdad6] text-[#93000a] px-4 py-3 text-sm font-medium"
            >
              {error}
            </div>
          )}
          <div className="rounded-3xl bg-white p-8 md:p-10 border border-[#e0c0b1]/30 ambient-shadow flex flex-col items-center text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-[#ffdbca] flex items-center justify-center text-[#9c4500]">
              <span className="material-symbols-outlined text-3xl">route</span>
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-[#1d1b19]">
                No itineraries yet
              </h1>
              <p className="text-sm text-[#584236] mt-1.5 max-w-md">
                {isGuestMode
                  ? 'Pick any destination in India and tap Build AI Itinerary to craft one free route locally before signing in.'
                  : 'Pick a destination in India and tap Build Itinerary to create a day-by-day route synced to your Karvaan account.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onBackToDestinations}
                className="spring-tap px-6 h-11 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">explore</span>
                <span>Explore Destinations</span>
              </button>
              {onCreateCustomTrip && (
                <button
                  type="button"
                  onClick={() => setShowNewTripModal(true)}
                  className="spring-tap px-5 h-11 rounded-full bg-[#1d1b19] hover:bg-[#383330] text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={16} />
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
                  className="spring-tap px-5 h-11 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/60 text-[#773300] text-sm font-semibold cursor-pointer"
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
    <div className="min-h-screen bg-[#fef8f4] pb-[148px] min-[900px]:pb-[88px] min-[1200px]:pb-[80px] overflow-x-clip">
      <main className="w-full px-4 pt-[14px] min-[1200px]:px-6 min-[1200px]:pt-[14px] max-w-full">
        {/* Below 1200px: horizontal trip pills sit on top */}
        {(itineraries.length > 1 || Boolean(onCreateCustomTrip)) && (
          <nav
            aria-label="Your itineraries"
            className="min-[1200px]:hidden flex items-center gap-2 overflow-x-auto no-scrollbar pb-3 no-print"
          >
            {itineraries.map((item) => {
              const selected = item.id === itinerary.id;
              const owned =
                !item.ownerId ||
                item.ownerId === 'guest' ||
                item.ownerId === currentUid;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    setEditingTitle(false);
                    setSelectedDayNum(1);
                    onSelectItinerary(item.id);
                  }}
                  className={`shrink-0 min-h-[44px] min-[900px]:min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-semibold spring-tap cursor-pointer ${
                    selected
                      ? 'bg-[#1d1b19] text-white'
                      : 'bg-white text-[#584236] border border-[#e0c0b1]/50 hover:border-[#ff7a1a]/50'
                  }`}
                >
                  {!owned && (
                    <span className="material-symbols-outlined text-[13px]">
                      public
                    </span>
                  )}
                  <span className="max-w-[180px] truncate">
                    {item.title || `${item.destinationName} (${item.daysCount}d)`}
                  </span>
                </button>
              );
            })}
            {onCreateCustomTrip && (
              <button
                type="button"
                onClick={() => setShowNewTripModal(true)}
                className="shrink-0 min-h-[44px] min-[900px]:min-h-[34px] inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[12px] font-semibold border border-dashed border-[#e0c0b1] text-[#9c4500] hover:border-[#ff7a1a] bg-white/70 cursor-pointer"
              >
                <Plus size={13} />
                <span>New Trip</span>
              </button>
            )}
          </nav>
        )}

        {/* 3-Column Grid (>=1200px): 180px | 1fr | 330px; 2-Column (900-1199px); 1-Column (<900px) */}
        <div className="grid grid-cols-1 min-[900px]:grid-cols-[minmax(0,1fr)_310px] min-[1200px]:grid-cols-[180px_minmax(0,1fr)_330px] gap-4 items-start">
          {/* LEFT COLUMN (>=1200px): Vertical list of all trips */}
          <aside
            aria-label="All trips"
            className="hidden min-[1200px]:block sticky top-[70px] max-h-[calc(100vh-146px)] overflow-y-auto no-scrollbar pr-0.5 no-print"
          >
            <div className="flex flex-col gap-1">
              {itineraries.map((item) => {
                const selected = item.id === itinerary.id;
                const owned =
                  !item.ownerId ||
                  item.ownerId === 'guest' ||
                  item.ownerId === currentUid;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      setEditingTitle(false);
                      setSelectedDayNum(1);
                      onSelectItinerary(item.id);
                    }}
                    className={`w-full text-left flex items-center gap-1.5 px-3 py-2 rounded-xl text-[12.5px] font-semibold spring-tap cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#1d1b19] text-white shadow-xs'
                        : 'bg-transparent text-[#584236] hover:bg-[#f9f2ef] hover:text-[#1d1b19]'
                    }`}
                  >
                    {!owned && (
                      <span className="material-symbols-outlined text-[13px] shrink-0">
                        public
                      </span>
                    )}
                    <span className="line-clamp-2 leading-snug break-words">
                      {item.title ||
                        `${item.destinationName} · ${item.daysCount} Days`}
                    </span>
                  </button>
                );
              })}
              {onCreateCustomTrip && (
                <button
                  type="button"
                  onClick={() => setShowNewTripModal(true)}
                  className="mt-1 w-full text-left flex items-center gap-1.5 px-3 py-2 rounded-xl text-[12px] font-semibold text-[#9c4500] border border-dashed border-[#e0c0b1]/80 hover:border-[#ff7a1a] hover:bg-[#f9f2ef] transition-colors cursor-pointer"
                >
                  <Plus size={13} className="shrink-0" />
                  <span>New Trip</span>
                </button>
              )}
            </div>
          </aside>

          {/* CENTER COLUMN */}
          <div className="min-w-0 space-y-2.5">
            {/* 1. Trip title + edit icon (left); Private, Offline, Share Card, PDF, Delete (right, with labels) */}
            <div className="flex flex-wrap items-center justify-between gap-2 no-print">
              <div className="w-full min-[1200px]:w-auto min-[1200px]:flex-1 flex items-center gap-1.5 min-w-0">
                {editingTitle && !isReadOnly ? (
                  <form
                    onSubmit={handleSaveTitle}
                    className="flex items-center gap-1.5 flex-1 min-w-0"
                  >
                    <input
                      type="text"
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      maxLength={120}
                      autoFocus
                      className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-white text-sm font-bold text-[#1d1b19] border border-[#ff7a1a] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 h-9 rounded-full bg-[#ff7a1a] text-white text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTitle(false)}
                      className="px-2.5 h-9 rounded-full bg-[#f9f2ef] text-[#584236] text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <h1 className="font-display text-[20px] min-[1200px]:text-[22px] font-extrabold tracking-tight text-[#1d1b19] truncate">
                      {displayTitle}
                    </h1>
                    {!isReadOnly && (
                      <button
                        type="button"
                        aria-label="Rename itinerary"
                        onClick={() => {
                          setTitleDraft(displayTitle);
                          setEditingTitle(true);
                        }}
                        className="w-8 h-8 min-w-[32px] max-[899px]:w-11 max-[899px]:h-11 rounded-full hover:bg-[#f9f2ef] flex items-center justify-center text-[#8c7264] hover:text-[#9c4500] shrink-0 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          edit
                        </span>
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full min-[1200px]:shrink-0">
                {!isReadOnly && (
                  <button
                    type="button"
                    aria-label={
                      itinerary.isPublic
                        ? 'Make itinerary private'
                        : 'Make itinerary public'
                    }
                    onClick={handleTogglePublic}
                    className={`min-h-[44px] min-[900px]:min-h-[34px] flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-semibold border border-[#e0c0b1]/45 spring-tap cursor-pointer transition-colors ${
                      itinerary.isPublic
                        ? 'bg-[#c9e6ff] text-[#004c6e]'
                        : 'bg-white text-[#584236] hover:bg-[#f9f2ef]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      {itinerary.isPublic ? 'public' : 'lock'}
                    </span>
                    <span>{itinerary.isPublic ? 'Public' : 'Private'}</span>
                  </button>
                )}

                {!isReadOnly && (
                  <button
                    type="button"
                    aria-label="Toggle Offline Mode"
                    onClick={handleToggleOffline}
                    className={`min-h-[44px] min-[900px]:min-h-[34px] flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-semibold border border-[#e0c0b1]/45 spring-tap cursor-pointer transition-colors ${
                      itinerary.isOfflineSaved
                        ? 'bg-[#ffdbca] text-[#773300]'
                        : 'bg-white text-[#584236] hover:bg-[#f9f2ef]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {itinerary.isOfflineSaved ? 'cloud_done' : 'cloud_off'}
                    </span>
                    <span>
                      {itinerary.isOfflineSaved ? 'Offline Ready' : 'Offline'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Share trip summary card"
                  onClick={() => setShareSummaryOpen(true)}
                  title="Share trip summary poster"
                  className="min-h-[44px] min-[900px]:min-h-[34px] px-3 py-1.5 rounded-full bg-[#1d1b19] hover:bg-[#383330] text-white flex items-center gap-1.5 text-[11.5px] font-semibold spring-tap cursor-pointer shrink-0"
                >
                  <Share2 size={13} />
                  <span>Share Card</span>
                </button>

                <button
                  type="button"
                  aria-label="Export PDF"
                  onClick={handleExportPdf}
                  title="Download PDF summary of daily stops"
                  className="min-h-[44px] min-[900px]:min-h-[34px] px-3 py-1.5 rounded-full bg-white hover:bg-[#f9f2ef] text-[#584236] border border-[#e0c0b1]/45 flex items-center gap-1.5 text-[11.5px] font-semibold spring-tap cursor-pointer shrink-0"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    picture_as_pdf
                  </span>
                  <span>PDF</span>
                </button>

                {!isReadOnly && !confirmDelete && (
                  <button
                    type="button"
                    aria-label="Delete itinerary"
                    onClick={() => setConfirmDelete(true)}
                    title="Delete itinerary"
                    className="min-h-[44px] min-[900px]:min-h-[34px] px-3 py-1.5 rounded-full bg-white hover:bg-[#ffdad6] text-[#584236] hover:text-[#ba1a1a] border border-[#e0c0b1]/45 flex items-center gap-1.5 text-[11.5px] font-semibold spring-tap cursor-pointer shrink-0"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      delete
                    </span>
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>

            {/* Delete confirmation bar */}
            {confirmDelete && !isReadOnly && (
              <div className="flex items-center justify-between gap-3 bg-[#ffdad6]/70 text-[#93000a] px-4 py-2 rounded-2xl text-xs font-semibold no-print">
                <span>Delete &ldquo;{displayTitle}&rdquo;?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[36px] px-3 py-1 rounded-full bg-white text-[#584236] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      onDeleteItinerary(itinerary.id);
                    }}
                    className="min-h-[36px] px-3 py-1 rounded-full bg-[#ba1a1a] text-white cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}

            {/* 2. Trip subtitle (left); Edit Details + Turn into Trip Pod (right) */}
            <div className="flex flex-wrap items-center justify-between gap-2 no-print">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[12.5px] text-[#584236] truncate">
                  {isReadOnly
                    ? `Shared Public Route · ${itinerary.budgetTier}`
                    : `${itinerary.subtitle} · ${itinerary.budgetTier}`}
                </span>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={handleOpenEditTrip}
                    className="shrink-0 text-[11px] font-semibold text-[#9c4500] hover:underline cursor-pointer px-1.5 py-0.5 rounded-full hover:bg-[#f9f2ef]"
                  >
                    Edit trip
                  </button>
                )}
              </div>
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
                  className="min-h-[44px] min-[900px]:min-h-[32px] flex items-center gap-1.5 bg-[#ffdbca] hover:bg-[#ffb68e]/60 text-[#773300] px-3.5 py-1 rounded-full text-[12px] font-semibold spring-tap shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    groups
                  </span>
                  <span>Turn into Trip Pod</span>
                </button>
              )}
            </div>

            {/* Guest / Error / Sync / Rescue Status Notices */}
            {isGuestMode && (
              <div className="rounded-2xl bg-gradient-to-r from-[#fff3e6] to-[#ffdbca]/60 border border-[#ff7a1a]/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 no-print">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-full bg-[#ff7a1a] text-white flex items-center justify-center shrink-0">
                    <Sparkles size={13} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#1d1b19]">
                      Guest Trip Preview · Saved locally on this device
                    </p>
                    <p className="text-[11px] text-[#584236]">
                      Edit stops, try AI Smart Rescue, or check in. Sign in anytime to sync and plan unlimited trips.
                    </p>
                  </div>
                </div>
                {onRequestSignIn && (
                  <button
                    type="button"
                    onClick={() =>
                      onRequestSignIn(
                        'Sign in to save your guest trip permanently, build unlimited itineraries, and unlock Tribes.'
                      )
                    }
                    className="spring-tap min-h-[44px] min-[900px]:min-h-[34px] px-4 rounded-full bg-[#1d1b19] hover:bg-[#383330] text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Save &amp; Sync
                  </button>
                )}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-2xl bg-[#ffdad6] text-[#93000a] px-4 py-2.5 text-sm font-medium no-print"
              >
                {error}
              </div>
            )}

            {itinerary.syncError && !itinerary.isOfflineSaved && (
              <button
                type="button"
                onClick={handleRetrySync}
                role="alert"
                className="w-full flex items-center justify-between bg-[#ffdad6] text-[#93000a] px-4 py-2 rounded-xl spring-tap cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-lg">
                    sync_problem
                  </span>
                  <span className="text-[13px] font-semibold">
                    {syncRetrying
                      ? 'Retrying sync...'
                      : 'Sync paused — tap to retry'}
                  </span>
                </div>
                <span
                  className={`material-symbols-outlined text-base ${
                    syncRetrying ? 'animate-spin' : ''
                  }`}
                >
                  refresh
                </span>
              </button>
            )}

            {rescueSuccessMsg && (
              <div
                className="flex items-center justify-between bg-[#c9e6ff] text-[#004c6e] px-4 py-2.5 rounded-xl"
                role="status"
              >
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined material-symbols-filled text-[#006491]">
                    check_circle
                  </span>
                  <span className="text-[13px] font-semibold">
                    {rescueSuccessMsg}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRescueSuccessMsg(null)}
                  className="text-xs font-bold cursor-pointer"
                >
                  OK
                </button>
              </div>
            )}

            {/* 3. Day tabs (scroll horizontally if needed) + List/Map toggle on one row */}
            <div className="flex items-center justify-between gap-2 no-print">
              <div className="flex items-center gap-1 p-1 rounded-full bg-[#f9f2ef] border border-[#e0c0b1]/45 overflow-x-auto no-scrollbar min-w-0 flex-1">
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
                      className={`flex-1 min-w-fit shrink-0 min-h-[44px] min-[900px]:min-h-[30px] px-3 py-1 rounded-full text-[12px] font-semibold spring-tap cursor-pointer transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#ff7a1a] text-white shadow-xs'
                          : 'bg-transparent text-[#584236] hover:bg-white/70'
                      }`}
                    >
                      <span>Day {day.dayNumber}</span>
                      {dayDone && (
                        <Check
                          size={12}
                          strokeWidth={2.6}
                          className={
                            isSelected ? 'text-white' : 'text-[#15803D]'
                          }
                        />
                      )}
                      {dayAllSkipped && (
                        <SkipForward
                          size={11}
                          className={
                            isSelected ? 'text-white/90' : 'text-[#78716C]'
                          }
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
                    className="shrink-0 min-h-[44px] min-[900px]:min-h-[30px] px-2.5 py-1 rounded-full text-[11.5px] font-semibold text-[#9c4500] hover:bg-white transition-colors inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                  >
                    <Plus size={12} />
                    <span>Day</span>
                  </button>
                )}
              </div>

              <div
                className="flex items-center gap-1 p-1 rounded-full bg-[#f9f2ef] border border-[#e0c0b1]/45 shrink-0"
                role="group"
                aria-label="Itinerary view mode"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('timeline')}
                  className={`min-h-[44px] min-[900px]:min-h-[30px] flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-semibold spring-tap cursor-pointer ${
                    viewMode === 'timeline'
                      ? 'bg-white text-[#9c4500] shadow-xs'
                      : 'text-[#584236] hover:text-[#1d1b19]'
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
                  className={`min-h-[44px] min-[900px]:min-h-[30px] flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-semibold spring-tap cursor-pointer ${
                    viewMode === 'map'
                      ? 'bg-[#ff7a1a] text-white shadow-xs'
                      : 'text-[#584236] hover:text-[#1d1b19]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    map
                  </span>
                  <span>Map</span>
                </button>
              </div>
            </div>

            {/* 4. All / Upcoming / Done / Skipped filter, full width, with counts */}
            <div
              className="flex items-center gap-1 p-1 rounded-full bg-[#f9f2ef] border border-[#e0c0b1]/45 overflow-x-auto no-scrollbar no-print"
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
                    className={`flex-1 min-h-[44px] min-[900px]:min-h-[30px] px-2 sm:px-3 py-1 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-1 spring-tap cursor-pointer ${
                      isActive
                        ? 'bg-white text-[#9c4500] shadow-xs'
                        : 'text-[#584236] hover:text-[#1d1b19]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`tabular-nums text-[11px] ${
                        isActive ? 'text-[#ff7a1a] font-bold' : 'text-[#8c7264]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Items 5–7 (replaced by Map view when viewMode === 'map') */}
            {!activeDay ? (
              <section className="rounded-3xl bg-[#f9f2ef] border border-[#e0c0b1]/45 p-7 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-white text-[#9c4500] mx-auto flex items-center justify-center border border-[#e0c0b1]/40">
                  {dayFilter === 'completed' ? (
                    <Check size={20} />
                  ) : dayFilter === 'skipped' ? (
                    <SkipForward size={20} />
                  ) : (
                    <Calendar size={20} />
                  )}
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-[#1d1b19]">
                    {dayFilter === 'completed'
                      ? 'No completed days yet'
                      : dayFilter === 'skipped'
                        ? 'No skipped days yet'
                        : 'No upcoming days left'}
                  </h2>
                  <p className="text-xs text-[#584236] max-w-sm mx-auto">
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
                  className="min-h-[44px] px-5 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-xs font-bold cursor-pointer spring-tap"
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
                className="space-y-2.5 pt-1"
              >
                {/* 5. Day heading and stats (left), Verify GPS (right), progress bar below */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-display text-[15.5px] font-bold text-[#1d1b19] leading-tight">
                        Day {activeDay.dayNumber} · {activeDay.title}
                      </h2>
                      <span className="text-[11px] font-medium text-[#584236] tabular-nums">
                        {activeDay.stops.length} stops · {totalHours}h ·{' '}
                        {activeDayCompletion?.visitedCount ?? 0} visited
                        {activeDayCompletion?.isDayComplete
                          ? ' · Day Complete!'
                          : ''}
                      </span>
                    </div>

                    {!isReadOnly && (
                      <div className="flex items-center gap-1.5 no-print shrink-0">
                        {itinerary.days.length > 1 &&
                          (confirmRemoveDayNum === activeDay.dayNumber ? (
                            <div className="flex items-center gap-1 bg-[#ffdad6] px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#93000a]">
                              <span>Remove Day {activeDay.dayNumber}?</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveDay(activeDay.dayNumber)}
                                className="underline font-bold cursor-pointer"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveDayNum(null)}
                                className="text-[#584236] cursor-pointer"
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
                              className="min-h-[44px] min-[900px]:min-h-[32px] px-2.5 rounded-full bg-white hover:bg-[#ffdad6]/70 border border-[#e0c0b1]/60 text-[11px] font-semibold text-[#584236] hover:text-[#ba1a1a] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 size={11} />
                              <span>Remove Day</span>
                            </button>
                          ))}
                        <button
                          type="button"
                          onClick={fetchCurrentPosition}
                          className="min-h-[44px] min-[900px]:min-h-[32px] px-3 rounded-full bg-[#ffdbca]/65 hover:bg-[#ffdbca] border border-[#e0c0b1]/60 text-[11px] font-semibold text-[#773300] inline-flex items-center gap-1.5 spring-tap cursor-pointer shrink-0"
                        >
                          <Navigation
                            size={12}
                            className={
                              gpsStatus === 'checking'
                                ? 'animate-pulse text-[#EA580C]'
                                : 'text-[#EA580C]'
                            }
                          />
                          <span>
                            {gpsStatus === 'checking'
                              ? 'Checking GPS...'
                              : gpsStatus === 'granted'
                                ? 'GPS Active'
                                : gpsStatus === 'denied'
                                  ? 'Location Off (Manual OK)'
                                  : 'Verify GPS (150m)'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {gpsErrorMsg && (
                    <p
                      role="status"
                      className="text-[11px] font-medium text-[#93000a] bg-[#ffdad6]/65 rounded-xl px-3 py-1.5"
                    >
                      {gpsErrorMsg}
                    </p>
                  )}

                  {activeDayCompletion && activeDayCompletion.totalCount > 0 && (
                    <div className="w-full h-1.5 rounded-full bg-[#f3ede9] overflow-hidden no-print">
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

                {/* 6. Compact Stop Rows */}
                <div className="space-y-2.5">
                  {activeDay.stops.length === 0 && (
                    <div className="min-[900px]:ml-[76px] rounded-2xl bg-[#f9f2ef]/80 border border-dashed border-[#e0c0b1] px-4 py-5 text-center">
                      <p className="text-[13px] font-semibold text-[#584236]">
                        Free time — no stops scheduled for Day {activeDay.dayNumber}
                      </p>
                      <p className="text-[11px] text-[#8c7264] mt-0.5">
                        Unique local places are already planned on earlier days. Add a custom stop below if you&apos;d like.
                      </p>
                    </div>
                  )}
                  {activeDay.stops.map((stop, stopIdx) => {
                    const status = getStopStatus(stop);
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

                    return (
                      <div
                        key={stop.id}
                        className="flex flex-col min-[900px]:flex-row min-[900px]:items-start gap-1.5 min-[900px]:gap-2.5"
                      >
                        {/* 66px Time Column on >=900px (compact top label on mobile) */}
                        <div className="min-[900px]:w-[66px] min-[900px]:shrink-0 min-[900px]:pt-3.5 text-[11.5px] font-semibold text-[#9c4500] tabular-nums leading-tight">
                          {stop.time}
                        </div>

                        {/* Stop Card */}
                        <div
                          className={`flex-1 min-w-0 bg-white rounded-2xl p-3 ambient-shadow border transition-opacity ${
                            status === 'skipped'
                              ? 'border-[#d6d3d1] bg-[#fafaf9] opacity-75'
                              : status === 'visited'
                                ? 'border-[#86efac]/80'
                                : 'border-[#e0c0b1]/30'
                          }`}
                        >
                          {/* 150m Proximity Check-in Banner */}
                          {isWithin150m && !isReadOnly && (
                            <div className="mb-2.5 rounded-xl bg-gradient-to-r from-[#FFF7ED] to-[#FFEDD5] border border-[#FB923C]/50 px-3 py-1.5 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Sparkles
                                  size={14}
                                  className="text-[#EA580C] shrink-0"
                                />
                                <span className="text-[11.5px] font-bold text-[#9C4500] truncate">
                                  Near stop (~{distMeters}m) · Check in?
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={verifyingStopId === stop.id}
                                onClick={() => void handleGpsVerifyCheckIn(stop)}
                                className="min-h-[44px] min-[900px]:min-h-[28px] px-3 py-1 rounded-full bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                              >
                                {verifyingStopId === stop.id
                                  ? 'Verifying...'
                                  : isGuestMode
                                    ? 'Check in'
                                    : 'Verify GPS'}
                              </button>
                            </div>
                          )}

                          {stopCheckInFeedback[stop.id] && !isReadOnly && status !== 'visited' && (
                            <div className="mb-2.5 rounded-xl bg-[#ffdad6]/50 border border-[#ba1a1a]/25 px-3 py-2 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-[11px] font-semibold text-[#93000a] leading-snug">
                                  {stopCheckInFeedback[stop.id].message}
                                </p>
                                <button
                                  type="button"
                                  aria-label="Dismiss message"
                                  onClick={() => clearStopCheckInFeedback(stop.id)}
                                  className="text-[#584236] hover:text-[#1d1b19] text-[11px] font-bold shrink-0 cursor-pointer"
                                >
                                  Dismiss
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[10px] text-[#584236]">
                                  {GPS_PRESENCE_DISCLAIMER}
                                </span>
                                {stopCheckInFeedback[stop.id].canManualFallback && (
                                  <button
                                    type="button"
                                    onClick={() => handleManualCheckIn(stop)}
                                    className="px-2.5 py-1 rounded-full bg-[#1d1b19] text-white text-[10.5px] font-bold cursor-pointer shrink-0"
                                  >
                                    Manual Check-in
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap min-[900px]:flex-nowrap items-start gap-3">
                            {/* 58px Image or Neutral Placeholder */}
                            {stop.image || stop.placeId ? (
                              <PlacePhotoThumb
                                placeId={stop.placeId}
                                localSrc={stop.image}
                                alt={stop.title}
                                attribution={stop.photoAttribution}
                                className="w-[58px] h-[58px] rounded-xl object-cover shrink-0"
                              />
                            ) : (
                              <div
                                aria-hidden="true"
                                className="w-[58px] h-[58px] rounded-xl bg-[#f3ede9] border border-[#e0c0b1]/35 shrink-0 flex items-center justify-center text-[#8c7264]"
                              >
                                <span className="material-symbols-outlined text-[20px]">
                                  location_on
                                </span>
                              </div>
                            )}

                            {/* Middle Details */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2 min-[900px]:block">
                                <h3
                                  className={`font-display text-[14.5px] font-bold text-[#1d1b19] leading-snug ${
                                    status === 'skipped'
                                      ? 'line-through text-[#78716C]'
                                      : ''
                                  }`}
                                >
                                  {stop.title}
                                </h3>

                                {/* Mobile top-right price + check toggle */}
                                <div className="flex min-[900px]:hidden items-center gap-1.5 shrink-0">
                                  <span className="text-[12.5px] font-semibold text-[#1d1b19] tabular-nums">
                                    {stop.costEstimated ? '~' : ''}₹
                                    {stop.cost.toLocaleString('en-IN')}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isStopAlreadyVisited(stop)}
                                    aria-label={
                                      stop.completed
                                        ? 'Already visited'
                                        : 'Manual check-in'
                                    }
                                    onClick={() =>
                                      handleToggleStopComplete(stop.id)
                                    }
                                    className="w-11 h-11 -mr-2 flex items-center justify-center text-[#9c4500] hover:text-[#ff7a1a] disabled:opacity-80 disabled:cursor-default cursor-pointer"
                                  >
                                    <span
                                      className={`material-symbols-outlined text-[20px] ${
                                        stop.completed
                                          ? 'material-symbols-filled'
                                          : ''
                                      }`}
                                    >
                                      {stop.completed
                                        ? 'check_circle'
                                        : 'radio_button_unchecked'}
                                    </span>
                                  </button>
                                </div>
                              </div>

                              <p className="text-[11.5px] text-[#584236] mt-0.5 leading-snug">
                                <span className="tabular-nums">
                                  {stop.durationEstimated ? '~' : ''}
                                  {stop.duration}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span>{stop.tags.join(' · ')}</span>
                                <span aria-hidden="true"> · </span>
                                <span className="text-[#9c4500] font-medium">
                                  {tribeCount} people from your tribe stamped here
                                </span>
                              </p>

                              {stop.rescuedFrom && (
                                <p className="text-[11px] font-medium text-[#006491] mt-0.5">
                                  Rescued from {stop.rescuedFrom}
                                </p>
                              )}

                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span
                                  title={
                                    status === 'visited' && stop.verifiedCheckIn
                                      ? GPS_PRESENCE_DISCLAIMER
                                      : undefined
                                  }
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    status === 'visited'
                                      ? 'bg-[#DCFCE7] text-[#15803D]'
                                      : status === 'skipped'
                                        ? 'bg-[#E7E5E4] text-[#57534E]'
                                        : 'bg-[#FFEDD5] text-[#9C4500]'
                                  }`}
                                >
                                  {status === 'visited'
                                    ? stop.verifiedCheckIn === true
                                      ? `Visited · GPS Verified${typeof stop.checkInDistanceMeters === 'number' ? ` (${stop.checkInDistanceMeters}m)` : ''}`
                                      : 'Visited · Manual Check-in'
                                    : status === 'skipped'
                                      ? 'Skipped'
                                      : 'Upcoming'}
                                </span>
                                {hasMissingPlaceRef && (
                                  <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#f3ede9] text-[#584236]">
                                    Saved snapshot
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Right Side (>=900px): Price + check toggle above; Actions + Directions below */}
                            <div className="w-full min-[900px]:w-auto flex flex-col min-[900px]:items-end justify-between gap-2 shrink-0 pt-1 min-[900px]:pt-0 border-t border-[#f3ede9] min-[900px]:border-t-0 no-print">
                              {/* Desktop top-right price + check toggle */}
                              <div className="hidden min-[900px]:flex items-center gap-1.5">
                                <span className="text-[12.5px] font-semibold text-[#1d1b19] tabular-nums">
                                  {stop.costEstimated ? '~' : ''}₹
                                  {stop.cost.toLocaleString('en-IN')}
                                </span>
                                <button
                                  type="button"
                                  disabled={isStopAlreadyVisited(stop)}
                                  aria-label={
                                    stop.completed
                                      ? 'Already visited'
                                      : 'Manual check-in'
                                  }
                                  onClick={() => handleToggleStopComplete(stop.id)}
                                  className="text-[#9c4500] hover:text-[#ff7a1a] disabled:opacity-80 disabled:cursor-default cursor-pointer flex items-center"
                                >
                                  <span
                                    className={`material-symbols-outlined text-[19px] ${
                                      stop.completed
                                        ? 'material-symbols-filled'
                                        : ''
                                    }`}
                                  >
                                    {stop.completed
                                      ? 'check_circle'
                                      : 'radio_button_unchecked'}
                                  </span>
                                </button>
                              </div>

                              {/* Bottom Actions: Stamped / Check in / Skip / Mark Upcoming / Reroute + Directions */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                {!isReadOnly && (
                                  <>
                                    {status === 'visited' ? (
                                      <span
                                        title={
                                          stop.checkedInAt
                                            ? `Checked in at ${new Date(stop.checkedInAt).toLocaleString('en-IN')}`
                                            : undefined
                                        }
                                        className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-bold whitespace-nowrap"
                                      >
                                        <Check size={12} strokeWidth={2.6} />
                                        <span>Stamped in Passport</span>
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
                                        className="min-h-[44px] min-[900px]:min-h-[30px] inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-[11px] font-bold shadow-xs spring-tap cursor-pointer whitespace-nowrap"
                                      >
                                        <StampIcon size={12} />
                                        <span>
                                          {verifyingStopId === stop.id
                                            ? 'Verifying GPS...'
                                            : !isGuestMode &&
                                                stop.placeId &&
                                                gpsStatus !== 'denied'
                                              ? 'Check in'
                                              : 'Manual Check-in'}
                                        </span>
                                      </button>
                                    )}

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
                                        className="min-h-[44px] min-[900px]:min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f9f2ef] hover:bg-[#e7e1de] text-[#584236] text-[11px] font-semibold spring-tap cursor-pointer whitespace-nowrap"
                                      >
                                        <SkipForward size={12} />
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
                                        className="min-h-[44px] min-[900px]:min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca] text-[#773300] text-[11px] font-semibold spring-tap cursor-pointer whitespace-nowrap"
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
                                          }
                                        }}
                                        className="min-h-[44px] min-[900px]:min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#c9e6ff]/65 hover:bg-[#c9e6ff] text-[#004c6e] text-[11px] font-semibold spring-tap cursor-pointer whitespace-nowrap"
                                      >
                                        <span>Reroute</span>
                                      </button>
                                    )}
                                  </>
                                )}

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
                                  className="min-h-[44px] min-[900px]:min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ffdbca]/70 hover:bg-[#ffdbca] text-[#773300] text-[11px] font-semibold spring-tap shrink-0 whitespace-nowrap"
                                >
                                  <span className="material-symbols-outlined text-[13px]">
                                    directions
                                  </span>
                                  <span>Directions</span>
                                </a>
                              </div>

                              {!isReadOnly && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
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
                                    className="w-7 h-7 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/60 disabled:opacity-35 text-[#584236] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                                    title="Move up"
                                  >
                                    <ArrowUp size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Move ${stop.title} down`}
                                    disabled={stopIdx === activeDay.stops.length - 1}
                                    onClick={() =>
                                      handleMoveStopOrder(
                                        activeDay.dayNumber,
                                        stop.id,
                                        'down'
                                      )
                                    }
                                    className="w-7 h-7 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/60 disabled:opacity-35 text-[#584236] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                                    title="Move down"
                                  >
                                    <ArrowDown size={12} />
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
                                      className="h-7 px-2 rounded-full bg-[#f9f2ef] text-[10.5px] font-semibold text-[#584236] border border-[#e0c0b1]/45 cursor-pointer"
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
                                      handleOpenEditStop(activeDay.dayNumber, stop)
                                    }
                                    className="h-7 px-2 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/60 text-[#584236] hover:text-[#9c4500] inline-flex items-center gap-1 text-[10.5px] font-semibold cursor-pointer"
                                    title="Edit stop"
                                  >
                                    <Pencil size={11} />
                                    <span>Edit</span>
                                  </button>
                                  {confirmDeleteStopId === stop.id ? (
                                    <div className="inline-flex items-center gap-1 bg-[#ffdad6] px-2 h-7 rounded-full text-[10.5px] font-semibold text-[#93000a]">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleDeleteStop(
                                            activeDay.dayNumber,
                                            stop.id,
                                            stop.title
                                          )
                                        }
                                        className="font-bold underline cursor-pointer"
                                      >
                                        Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteStopId(null)}
                                        className="text-[#584236] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`Delete ${stop.title}`}
                                      onClick={() => setConfirmDeleteStopId(stop.id)}
                                      className="w-7 h-7 rounded-full bg-[#f9f2ef] hover:bg-[#ffdad6] text-[#584236] hover:text-[#ba1a1a] flex items-center justify-center cursor-pointer"
                                      title="Delete stop"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {hasOsmStopsInDay && (
                  <p className="min-[900px]:pl-[76px] text-[10px] text-[#8c7264]">
                    Place data: {OSM_ATTRIBUTION_TEXT}
                  </p>
                )}

                {/* 7. Add Stop to Day N */}
                {!isReadOnly && (
                  <div className="min-[900px]:pl-[76px] pt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowAddStopModal(true)}
                      className="w-full min-h-[44px] min-[900px]:min-h-[40px] py-2 rounded-2xl border border-dashed border-[#e0c0b1] text-[13px] font-semibold text-[#584236] hover:text-[#9c4500] hover:border-[#ff7a1a] flex items-center justify-center gap-1.5 spring-tap cursor-pointer no-print"
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        add
                      </span>
                      Add Stop to Day {activeDay.dayNumber}
                    </button>
                  </div>
                )}
              </motion.section>
            )}
          </div>

          {/* RIGHT COLUMN (sticky, scrolls independently if taller than viewport) */}
          <aside className="min-[900px]:sticky min-[900px]:top-[70px] min-[900px]:max-h-[calc(100vh-84px)] min-[900px]:overflow-y-auto no-scrollbar space-y-3 pb-2 min-[900px]:pb-16 min-[1200px]:pb-2 no-print">
            {/* 1. Trip dates, Dynamic Island note, Set Active Today, Today Widget */}
            {(onActivateTripToday || onOpenTodayWidgetStudio) && (
              <section className="rounded-2xl bg-[#f9f2ef] border border-[#e0c0b1]/45 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <Calendar
                    size={15}
                    className="text-[#9c4500] shrink-0 mt-0.5"
                  />
                  <div className="min-w-0">
                    <p className="text-[12px] font-bold text-[#1d1b19] truncate tabular-nums">
                      {itinerary.startDate && itinerary.endDate
                        ? `${itinerary.startDate} → ${itinerary.endDate}`
                        : 'No trip dates set yet'}
                    </p>
                    <p className="text-[11px] text-[#584236] leading-snug">
                      {itinerary.startDate
                        ? `Dynamic Island active during these dates (${itinerary.timezone || 'Asia/Kolkata'})`
                        : 'Schedule dates to enable Dynamic Island & Today Card'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onActivateTripToday && !isReadOnly && (
                    <button
                      type="button"
                      onClick={() => onActivateTripToday(itinerary)}
                      className="min-h-[44px] min-[900px]:min-h-[34px] px-3.5 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[11.5px] font-bold cursor-pointer spring-tap"
                    >
                      Set Active Today
                    </button>
                  )}
                  {onOpenTodayWidgetStudio && (
                    <button
                      type="button"
                      onClick={onOpenTodayWidgetStudio}
                      className="min-h-[44px] min-[900px]:min-h-[34px] px-3 rounded-full bg-white hover:bg-[#fef8f4] text-[#584236] border border-[#e0c0b1]/60 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Smartphone size={13} />
                      <span>Today Widget</span>
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* 2. Budget Summary with Share Summary */}
            <section className="bg-[#ffdbca]/45 border border-[#e0c0b1]/40 rounded-2xl p-3.5">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px] text-[#9c4500]">
                    account_balance_wallet
                  </span>
                  <span className="text-[13.5px] font-semibold text-[#1d1b19]">
                    Budget Summary
                  </span>
                </div>
                <span className="text-[11.5px] font-semibold text-[#9c4500] tabular-nums">
                  {percentUsed}% used
                </span>
              </div>

              <div className="flex items-baseline justify-between mb-2">
                <span className="font-display text-[19px] font-bold text-[#1d1b19] tabular-nums">
                  ₹{totalPlannedSpend.toLocaleString('en-IN')}{' '}
                  <span className="text-[12px] font-normal text-[#584236]">
                    / ₹{itinerary.budgetCap.toLocaleString('en-IN')}
                  </span>
                </span>
              </div>

              <div className="w-full h-1.5 bg-white rounded-full overflow-hidden mb-2">
                <div
                  className="h-full bg-[#ff7a1a] rounded-full transition-all duration-300"
                  style={{ width: `${percentUsed}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#773300] tabular-nums">
                  {bufferLeft >= 0
                    ? `₹${bufferLeft.toLocaleString('en-IN')} buffer left`
                    : `₹${Math.abs(bufferLeft).toLocaleString('en-IN')} over`}
                </span>
                <button
                  type="button"
                  onClick={() => setShareSummaryOpen(true)}
                  className="min-h-[44px] min-[900px]:min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-[#fef8f4] text-[#9c4500] border border-[#e0c0b1]/60 text-[11px] font-semibold spring-tap cursor-pointer"
                >
                  <Share2 size={11} />
                  <span>Share Summary</span>
                </button>
              </div>
            </section>

            {/* 3. Instant Trip Rescue with all four steps */}
            <section className="bg-[#f9f2ef] rounded-2xl p-3.5 ambient-shadow border border-[#e0c0b1]/40">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="material-symbols-outlined text-[19px] text-[#ff7a1a] shrink-0">
                    emergency_home
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-[14.5px] font-bold text-[#1d1b19] leading-tight truncate">
                      Instant Trip Rescue
                    </h2>
                    <p className="text-[10.5px] text-[#773300] font-medium truncate">
                      {aiRescueEntry
                        ? 'AI Smart Rescue · Live nearby swaps'
                        : '4-Step Smart Rerouting'}
                    </p>
                  </div>
                </div>
                {targetStop && (
                  <button
                    type="button"
                    disabled={aiRescueLoading}
                    onClick={() => setAiRescueTick((t) => t + 1)}
                    className={`spring-tap min-h-[44px] min-[900px]:min-h-[28px] px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                      aiRescueLoading
                        ? 'bg-[#ff7a1a] text-white karvaan-ai-shimmer'
                        : 'bg-white hover:bg-[#ffdbca]/60 text-[#9c4500] border border-[#e0c0b1]/60'
                    }`}
                  >
                    <Sparkles size={11} />
                    <span>{aiRescueLoading ? 'Finding...' : 'Ask AI'}</span>
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {/* Step 1: Disruption */}
                <div>
                  <p className="text-[11px] font-semibold text-[#584236] mb-1">
                    1. Disruption
                  </p>
                  <div className="grid grid-cols-4 gap-1">
                    {DISRUPTION_TYPES.map((dType) => {
                      const active = disruption === dType;
                      return (
                        <button
                          key={dType}
                          type="button"
                          onClick={() => setDisruption(dType)}
                          className={`min-h-[44px] min-[900px]:min-h-[30px] py-1 rounded-full text-[11.5px] font-semibold spring-tap cursor-pointer ${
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
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label
                      htmlFor="rescue-stop-select"
                      className="block text-[11px] font-semibold text-[#584236]"
                    >
                      2. Pick Unvisited Activity
                    </label>
                    <span className="text-[10px] font-medium text-[#8c7264]">
                      Visited stops stay locked
                    </span>
                  </div>
                  {unvisitedDayStops.length === 0 ? (
                    <div className="rounded-xl bg-[#DCFCE7] px-3 py-2 text-[11.5px] font-semibold text-[#15803D] border border-[#86efac]/70 text-center">
                      {rescueDay
                        ? `All stops on Day ${rescueDay.dayNumber} are visited!`
                        : 'No scheduled days yet in this itinerary.'}
                    </div>
                  ) : (
                    <select
                      id="rescue-stop-select"
                      value={targetStop?.id || ''}
                      onChange={(e) => setPickedStopId(e.target.value)}
                      className="w-full h-11 min-[900px]:h-10 px-3 rounded-xl bg-white text-[12px] font-semibold text-[#1d1b19] border border-[#e0c0b1]/50 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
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
                {!activeRescueSuggestion && targetStop && (aiRescueEntry?.note || aiRescueNotice) && (
                  <div className="bg-white rounded-2xl p-3 space-y-1.5 border border-[#e0c0b1]/25">
                    <span className="text-[11px] font-semibold text-[#584236]">
                      3. Compare Nearby Alternatives
                    </span>
                    <p className="text-[11px] font-medium text-[#773300] bg-[#fff3e6] px-2.5 py-1.5 rounded-lg">
                      {aiRescueEntry?.note || aiRescueNotice}
                    </p>
                    <p className="text-[10px] text-[#8c7264]">
                      {OSM_ATTRIBUTION_TEXT}
                    </p>
                  </div>
                )}

                {activeRescueSuggestion && targetStop && (
                  <div className="bg-white rounded-2xl p-3 space-y-2 border border-[#e0c0b1]/25">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#584236]">
                        3. Compare Nearby Alternatives
                      </span>
                      <span className="text-[11px] font-bold text-[#006491] tabular-nums">
                        {activeRescueSuggestion.matchPercent}% Match
                      </span>
                    </div>

                    {aiRescueEntry?.note && (
                      <p className="text-[11px] font-medium text-[#773300] bg-[#fff3e6] px-2.5 py-1.5 rounded-lg">
                        {aiRescueEntry.note}
                      </p>
                    )}

                    {!aiRescueEntry?.note && aiRescueNotice && (
                      <p className="text-[11px] font-medium text-[#773300] bg-[#fff3e6] px-2.5 py-1.5 rounded-lg">
                        {aiRescueNotice}
                      </p>
                    )}

                    {topRescueAlternatives.length > 1 && (
                      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                        {topRescueAlternatives.map((alt, idx) => {
                          const letter = ['A', 'B', 'C'][idx] || String(idx + 1);
                          const isSelected = alt.id === activeRescueSuggestion.id;
                          return (
                            <button
                              key={alt.id}
                              type="button"
                              onClick={() => setSelectedRescueAltId(alt.id)}
                              className={`shrink-0 min-h-[44px] min-[900px]:min-h-[28px] px-2.5 py-1 rounded-full text-[11px] font-semibold border spring-tap cursor-pointer ${
                                isSelected
                                  ? 'bg-[#ff7a1a] text-white border-[#ff7a1a]'
                                  : 'bg-[#f9f2ef] text-[#584236] border-[#e0c0b1]/50 hover:border-[#ff7a1a]'
                              }`}
                            >
                              {letter}. {alt.title}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-start gap-2.5">
                      {activeRescueSuggestion.image && (
                        <PlacePhotoThumb
                          placeId={activeRescueSuggestion.placeId}
                          localSrc={activeRescueSuggestion.image}
                          alt={activeRescueSuggestion.title}
                          attribution={activeRescueSuggestion.photoAttribution}
                          className="w-12 h-12 rounded-xl object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-semibold text-[#1d1b19]">
                          {activeRescueSuggestion.title}
                        </p>
                        <p className="text-[11.5px] text-[#584236] mt-0.5">
                          {activeRescueSuggestion.indoor ? 'Indoor' : 'Outdoor'} ·{' '}
                          {activeRescueSuggestion.durationEstimated ? '~' : ''}
                          {activeRescueSuggestion.duration} · Cost delta:{' '}
                          <span className="text-[#006491] font-semibold tabular-nums">
                            {activeRescueSuggestion.costEstimated ? '~' : ''}
                            {activeRescueSuggestion.costDelta <= 0
                              ? `-₹${Math.abs(activeRescueSuggestion.costDelta)}`
                              : `+₹${activeRescueSuggestion.costDelta}`}
                          </span>
                        </p>
                        <p className="text-[11.5px] text-[#584236] mt-1">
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
                      <p className="text-[10px] text-[#8c7264]">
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
                    className="w-full min-h-[44px] min-[900px]:min-h-[40px] flex items-center justify-between bg-[#c9e6ff]/70 hover:bg-[#c9e6ff] text-[#004c6e] px-3.5 py-2 rounded-xl spring-tap cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="material-symbols-outlined material-symbols-filled text-[#006491] text-[18px]">
                        check_circle
                      </span>
                      <span className="text-[12px] font-semibold truncate">
                        4. Rescue &amp; Update Day {rescueDay.dayNumber}
                      </span>
                    </div>
                    <span className="text-[10.5px] font-bold shrink-0">
                      Tap to apply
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
                    className="w-full min-h-[44px] min-[900px]:min-h-[36px] px-3 rounded-xl bg-white hover:bg-[#ffdbca]/40 border border-[#e0c0b1]/60 text-[#773300] text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw size={12} />
                    <span>Rearrange Unvisited Stops Only</span>
                  </button>
                )}

                {isReadOnly && (
                  <p className="text-[11.5px] text-[#584236] bg-white px-3 py-2 rounded-xl border border-[#e0c0b1]/35">
                    This is a public itinerary shared by another traveler. Build
                    your own trip from Discover to edit or apply rescues.
                  </p>
                )}
              </div>
            </section>

            {/* 4. Offline Map Pack with download button */}
            <section
              aria-label="Offline map download"
              className={`rounded-2xl border p-3.5 space-y-2.5 ${
                justBuiltItineraryId === itinerary.id && !offlinePack
                  ? 'bg-[#fff3e6] border-[#ff7a1a]/60'
                  : 'bg-[#f9f2ef] border-[#e0c0b1]/45'
              }`}
            >
              <div className="min-w-0">
                <p className="text-[12.5px] font-bold text-[#1d1b19] truncate">
                  {offlinePack
                    ? `Offline map saved · ${offlinePack.destinationName}`
                    : justBuiltItineraryId === itinerary.id
                      ? 'Trip ready! Download map for offline use'
                      : 'Offline Map Pack (3 km buffer · z10–16)'}
                </p>
                <p className="text-[11px] text-[#584236] tabular-nums truncate mt-0.5">
                  {offlinePack
                    ? `${formatMegabytes(offlinePack.downloadedBytes)} cached · ${offlinePack.tileCount} tiles`
                    : `Est. ${formatMegabytes(offlineEstimate.estimatedBytes)} (${offlineEstimate.tileCount} tiles)`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {offlineDownloading ? (
                  <button
                    type="button"
                    onClick={() => offlineAbortRef.current?.abort()}
                    className="min-h-[44px] min-[900px]:min-h-[34px] px-3 rounded-full bg-white text-[#93000a] text-[11px] font-semibold border border-[#e0c0b1]/60 cursor-pointer"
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
                      className={`min-h-[44px] min-[900px]:min-h-[32px] px-3 rounded-full text-[11px] font-semibold border cursor-pointer ${
                        offlineKeepForever
                          ? 'bg-[#DCFCE7] text-[#15803D] border-[#86efac]'
                          : 'bg-white text-[#584236] border-[#e0c0b1]/60'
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
                      className="w-11 h-11 min-[900px]:w-8 min-[900px]:h-8 rounded-full bg-white text-[#584236] hover:text-[#ba1a1a] flex items-center justify-center border border-[#e0c0b1]/50 cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      void handleDownloadOfflinePack();
                    }}
                    className="min-h-[44px] min-[900px]:min-h-[34px] px-3.5 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer spring-tap"
                  >
                    <CloudDownload size={14} />
                    <span>Download map for offline use</span>
                  </button>
                )}
              </div>

              {offlineDownloading && (
                <div className="w-full h-1.5 bg-white rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#ff7a1a] rounded-full transition-all duration-200"
                    style={{ width: `${offlineDownloadPct}%` }}
                  />
                </div>
              )}

              {offlinePack && !offlineKeepForever && (
                <p className="text-[10px] text-[#8c7264] flex items-center gap-1">
                  <CloudOff size={11} />
                  Auto-cleans 3 days after trip ends unless &ldquo;Keep offline map&rdquo; is enabled.
                </p>
              )}
            </section>

            {/* 5. Pre-Trip Checklist (collapsible) */}
            <section
              aria-label="Pre-Trip Checklist"
              className="rounded-2xl bg-[#f9f2ef] border border-[#e0c0b1]/45 overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={checklistExpanded}
                onClick={() => setChecklistExpanded((prev) => !prev)}
                className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#f3ede9]/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a]"
              >
                <div className="min-w-0">
                  <h2 className="font-display text-[13.5px] font-bold text-[#1d1b19] truncate">
                    Pre-Trip Checklist
                  </h2>
                  <p className="text-[11px] text-[#584236] tabular-nums">
                    {checklistCompletedCount} of {checklistItems.length} ready
                    {checklistItems.length > 0 &&
                    checklistCompletedCount === checklistItems.length
                      ? ' · All set!'
                      : ''}
                  </p>
                </div>

                <span
                  className={`material-symbols-outlined text-[#584236] text-[20px] transition-transform duration-200 shrink-0 ${
                    checklistExpanded ? 'rotate-180' : 'rotate-0'
                  }`}
                >
                  expand_more
                </span>
              </button>

              <div className="px-3.5 pb-2.5">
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
                  <div className="px-3.5 pb-3.5 pt-2 space-y-2 border-t border-[#e0c0b1]/30">
                    {checklistItems.length === 0 ? (
                      <div className="bg-white rounded-xl p-3.5 text-center space-y-2 border border-[#e0c0b1]/25">
                        <p className="text-[12px] text-[#584236]">
                          Your pre-trip checklist is empty.
                        </p>
                        <button
                          type="button"
                          onClick={handleRestoreChecklist}
                          className="min-h-[44px] min-[900px]:min-h-[32px] px-3.5 py-1.5 rounded-full bg-[#ffdbca] text-[#773300] text-[11.5px] font-semibold hover:bg-[#ffb68e]/60 spring-tap cursor-pointer"
                        >
                          Restore default checklist
                        </button>
                      </div>
                    ) : (
                      <ul className="space-y-1.5">
                        {checklistItems.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-1.5 bg-white rounded-xl px-2 py-0.5 border border-[#e0c0b1]/25"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleChecklistItem(item.id)}
                              aria-pressed={item.checked}
                              className="flex-1 min-h-[44px] flex items-center gap-2 text-left py-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a] rounded-lg"
                            >
                              <span
                                className={`material-symbols-outlined text-[19px] shrink-0 transition-colors ${
                                  item.checked
                                    ? 'text-[#ff7a1a] material-symbols-filled'
                                    : 'text-[#8c7264]'
                                }`}
                              >
                                {item.checked
                                  ? 'check_box'
                                  : 'check_box_outline_blank'}
                              </span>
                              <div className="min-w-0 flex-1">
                                <span
                                  className={`block text-[12.5px] leading-snug transition-colors ${
                                    item.checked
                                      ? 'line-through text-[#8c7264]'
                                      : 'text-[#1d1b19] font-medium'
                                  }`}
                                >
                                  {item.label}
                                </span>
                                <span className="block text-[10.5px] text-[#8c7264]">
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
                                className="w-11 h-11 min-[900px]:w-8 min-[900px]:h-8 rounded-full flex items-center justify-center text-[#8c7264] hover:text-[#ba1a1a] hover:bg-[#ffdad6]/50 transition-colors shrink-0 cursor-pointer"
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
                        className="flex items-center gap-1.5 pt-1"
                      >
                        <input
                          type="text"
                          value={newChecklistLabel}
                          onChange={(e) => setNewChecklistLabel(e.target.value)}
                          placeholder="Add custom prep item..."
                          aria-label="New pre-trip checklist item"
                          className="flex-1 min-w-0 h-11 min-[900px]:h-9 px-3 rounded-xl bg-white text-[12px] text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/50 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                        />
                        <button
                          type="submit"
                          disabled={!newChecklistLabel.trim()}
                          className="h-11 min-[900px]:h-9 px-3.5 rounded-xl bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-45 disabled:hover:bg-[#ff7a1a] text-white text-[12px] font-semibold spring-tap shrink-0 cursor-pointer"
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
      </main>

      {/* Mobile Floating Rescue FAB (below 900px) */}
      <button
        type="button"
        aria-label="Open Rescue Mode"
        onClick={() => setRescueSheetOpen(true)}
        className="min-[900px]:hidden fixed bottom-[84px] right-4 z-30 min-h-[44px] flex items-center gap-1.5 bg-[#ff7a1a] hover:bg-[#9c4500] text-white px-4 py-2.5 rounded-full ambient-shadow spring-tap cursor-pointer no-print"
      >
        <span className="material-symbols-outlined text-[20px]">sos</span>
        <span className="text-[13px] font-semibold">Rescue</span>
      </button>

      {/* Mobile Rescue Bottom Sheet Drawer */}
      {rescueSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end justify-center min-[900px]:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[430px] bg-[#fef8f4] rounded-t-3xl p-5 pb-8 shadow-2xl space-y-4">
            <div className="w-10 h-1 bg-[#e0c0b1] rounded-full mx-auto" />
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-[#1d1b19]">
                  {rescueDay ? `Rescue Day ${rescueDay.dayNumber}` : 'Rescue Day'}
                </h3>
                <p className="text-[11px] text-[#773300] font-medium">
                  {aiRescueEntry ? 'AI Smart Rescue active' : 'Instant nearby swaps'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {targetStop && (
                  <button
                    type="button"
                    disabled={aiRescueLoading}
                    onClick={() => setAiRescueTick((t) => t + 1)}
                    className={`spring-tap min-h-[44px] px-3 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                      aiRescueLoading
                        ? 'bg-[#ff7a1a] text-white karvaan-ai-shimmer'
                        : 'bg-white text-[#9c4500] border border-[#e0c0b1]/60'
                    }`}
                  >
                    <Sparkles size={12} />
                    <span>{aiRescueLoading ? 'Finding...' : 'Ask AI'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRescueSheetOpen(false)}
                  className="w-11 h-11 rounded-full bg-white flex items-center justify-center text-[#584236] spring-tap cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {DISRUPTION_TYPES.map((dType) => (
                <button
                  key={dType}
                  type="button"
                  onClick={() => setDisruption(dType)}
                  className={`min-h-[44px] py-2 rounded-full text-xs font-semibold spring-tap cursor-pointer ${
                    disruption === dType
                      ? 'bg-[#ff7a1a] text-white'
                      : 'bg-white text-[#584236]'
                  }`}
                >
                  {dType}
                </button>
              ))}
            </div>

            {unvisitedDayStops.length === 0 ? (
              <div className="rounded-xl bg-white px-3.5 py-3 text-xs font-semibold text-[#15803D] border border-[#86efac]/70">
                {rescueDay
                  ? `All stops on Day ${rescueDay.dayNumber} are already visited!`
                  : 'No scheduled days yet in this itinerary.'}
              </div>
            ) : (
              <select
                value={targetStop?.id || ''}
                onChange={(e) => setPickedStopId(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-white text-sm font-semibold text-[#1d1b19] border border-[#e0c0b1]/60"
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
              <div className="bg-white rounded-2xl p-4 space-y-2 border border-[#e0c0b1]/30">
                <p className="text-[11px] font-medium text-[#773300] bg-[#fff3e6] px-2.5 py-1.5 rounded-lg">
                  {aiRescueEntry?.note || aiRescueNotice}
                </p>
                <p className="text-[10px] text-[#8c7264]">
                  {OSM_ATTRIBUTION_TEXT}
                </p>
              </div>
            )}

            {activeRescueSuggestion && targetStop && (
              <div className="bg-white rounded-2xl p-4 space-y-2.5 border border-[#e0c0b1]/30">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-[#9c4500]">Recommended Swap</span>
                  <span className="text-[#006491]">
                    {activeRescueSuggestion.matchPercent}% Match
                  </span>
                </div>
                {aiRescueEntry?.note && (
                  <p className="text-[11px] font-medium text-[#773300] bg-[#fff3e6] px-2.5 py-1.5 rounded-lg">
                    {aiRescueEntry.note}
                  </p>
                )}
                {!aiRescueEntry?.note && aiRescueNotice && (
                  <p className="text-[11px] font-medium text-[#773300] bg-[#fff3e6] px-2.5 py-1.5 rounded-lg">
                    {aiRescueNotice}
                  </p>
                )}
                <div className="flex items-start gap-2.5">
                  {activeRescueSuggestion.image && (
                    <PlacePhotoThumb
                      placeId={activeRescueSuggestion.placeId}
                      localSrc={activeRescueSuggestion.image}
                      alt={activeRescueSuggestion.title}
                      attribution={activeRescueSuggestion.photoAttribution}
                      className="w-12 h-12 rounded-xl object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-bold text-[#1d1b19]">
                      {activeRescueSuggestion.title}
                    </p>
                    <p className="text-[11.5px] text-[#584236] mt-0.5">
                      {activeRescueSuggestion.indoor ? 'Indoor' : 'Outdoor'} ·{' '}
                      {activeRescueSuggestion.durationEstimated ? '~' : ''}
                      {activeRescueSuggestion.duration} · Cost delta:{' '}
                      {activeRescueSuggestion.costEstimated ? '~' : ''}
                      {activeRescueSuggestion.costDelta <= 0
                        ? `-₹${Math.abs(activeRescueSuggestion.costDelta)}`
                        : `+₹${activeRescueSuggestion.costDelta}`}
                    </p>
                    <p className="text-xs text-[#584236] mt-0.5">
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
                  <p className="text-[10px] text-[#8c7264]">
                    {OSM_ATTRIBUTION_TEXT}
                  </p>
                )}
              </div>
            )}

            {rescueDay && activeRescueSuggestion && targetStop && !isReadOnly && (
              <button
                type="button"
                onClick={() => handleApplyRescue(activeRescueSuggestion)}
                className="w-full h-12 rounded-full bg-[#ff7a1a] text-white font-semibold text-sm flex items-center justify-center gap-2 spring-tap cursor-pointer"
              >
                <span className="material-symbols-outlined">check_circle</span>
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
                className="w-full h-11 rounded-full bg-white border border-[#e0c0b1] text-[#773300] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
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
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-5"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAddCustomStop}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-[#1d1b19]">
                  Add Stop to Day {rescueDay.dayNumber}
                </h3>
                <p className="text-[11px] text-[#584236]">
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
                className="w-11 h-11 rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {addStopError && (
              <p
                role="alert"
                className="rounded-xl bg-[#ffdad6] text-[#93000a] px-3 py-2 text-xs font-semibold"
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
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#584236]">
                    Local Shortlist ({itinerary.destinationName})
                  </span>
                  <span className="text-[10px] text-[#8c7264]">
                    {OSM_ATTRIBUTION_TEXT}
                  </span>
                </div>
                {shortlistLoading ? (
                  <p className="text-[11px] text-[#8c7264] py-2">
                    Loading local places...
                  </p>
                ) : (
                  <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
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
                          className={`w-full text-left px-3 py-2 rounded-xl border transition-colors ${
                            alreadyUsed
                              ? 'bg-[#f5f0ec] border-[#e0c0b1]/30 text-[#8c7264] opacity-65 cursor-not-allowed'
                              : isSelected
                                ? 'bg-[#FFF7ED] border-[#ff7a1a] text-[#1d1b19] cursor-pointer'
                                : 'bg-[#fefaf7] border-[#e0c0b1]/45 hover:border-[#ff7a1a] text-[#1d1b19] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] font-semibold truncate">
                              {pl.name}
                            </span>
                            <span className="text-[10px] font-bold shrink-0 text-[#9c4500]">
                              {alreadyUsed
                                ? 'Added'
                                : `${pl.costEstimated ? '~' : ''}₹${pl.cost}`}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#584236] truncate">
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
                className="h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
              <input
                type="number"
                min={0}
                value={newStopCost}
                onChange={(e) => setNewStopCost(e.target.value)}
                placeholder="Cost ₹"
                aria-label="Estimated cost in Rupees"
                className="h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a] tabular-nums"
              />
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              Add to Timeline
            </button>
          </form>
        </div>
      )}

      {/* Edit Stop Modal */}
      {editingStopCtx && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Edit stop"
        >
          <form
            onSubmit={handleSaveEditedStop}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-[#1d1b19]">
                  Edit Stop · Day {editingStopCtx.dayNumber}
                </h3>
                <p className="text-[11px] text-[#584236]">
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
                className="w-11 h-11 rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {editStopError && (
              <p
                role="alert"
                className="rounded-xl bg-[#ffdad6] text-[#93000a] px-3 py-2 text-xs font-semibold"
              >
                {editStopError}
              </p>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="edit-stop-title"
                  className="block text-[11px] font-semibold text-[#584236] mb-1"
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
                  className="w-full h-11 px-4 rounded-xl bg-[#f9f2ef] disabled:opacity-70 text-sm text-[#1d1b19] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="edit-stop-time"
                    className="block text-[11px] font-semibold text-[#584236] mb-1"
                  >
                    Time
                  </label>
                  <input
                    id="edit-stop-time"
                    type="text"
                    value={editStopTime}
                    onChange={(e) => setEditStopTime(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-stop-duration"
                    className="block text-[11px] font-semibold text-[#584236] mb-1"
                  >
                    Duration
                  </label>
                  <input
                    id="edit-stop-duration"
                    type="text"
                    value={editStopDuration}
                    onChange={(e) => setEditStopDuration(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-stop-cost"
                    className="block text-[11px] font-semibold text-[#584236] mb-1"
                  >
                    Cost (₹)
                  </label>
                  <input
                    id="edit-stop-cost"
                    type="number"
                    min={0}
                    value={editStopCost}
                    onChange={(e) => setEditStopCost(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-stop-category"
                  className="block text-[11px] font-semibold text-[#584236] mb-1"
                >
                  Category
                </label>
                <select
                  id="edit-stop-category"
                  value={editStopCategory}
                  onChange={(e) =>
                    setEditStopCategory(e.target.value as StampCategory)
                  }
                  className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm font-semibold text-[#1d1b19] border border-[#e0c0b1]/40"
                >
                  <option value="Culture">Culture</option>
                  <option value="Nature">Nature</option>
                  <option value="Food">Food</option>
                  <option value="Adventure">Adventure</option>
                  <option value="Nightlife">Nightlife</option>
                </select>
              </div>

              {shortlistPlaces.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#584236]">
                      Swap with Curated Place (optional)
                    </span>
                    <span className="text-[10px] text-[#8c7264]">
                      {OSM_ATTRIBUTION_TEXT}
                    </span>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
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
                          className={`w-full text-left px-3 py-1.5 rounded-xl border text-[11.5px] flex items-center justify-between gap-2 ${
                            usedElsewhere
                              ? 'bg-[#f5f0ec] border-[#e0c0b1]/30 text-[#8c7264] opacity-60 cursor-not-allowed'
                              : picked
                                ? 'bg-[#FFF7ED] border-[#ff7a1a] text-[#1d1b19] font-semibold cursor-pointer'
                                : 'bg-[#fefaf7] border-[#e0c0b1]/45 hover:border-[#ff7a1a] text-[#1d1b19] cursor-pointer'
                          }`}
                        >
                          <span className="truncate">{pl.name}</span>
                          <span className="text-[10px] text-[#9c4500] shrink-0">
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
                className="flex-1 h-11 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-sm cursor-pointer"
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
                className="h-11 px-4 rounded-full bg-[#ffdad6] text-[#93000a] font-semibold text-xs cursor-pointer"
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
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Edit trip details"
        >
          <form
            onSubmit={handleSaveTripDetails}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-[#1d1b19]">
                  Edit Trip Details
                </h3>
                <p className="text-[11px] text-[#584236]">
                  Update title, subtitle, budget, and travel dates
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowEditTripModal(false)}
                className="w-11 h-11 rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {editTripError && (
              <p className="rounded-xl bg-[#ffdad6] text-[#93000a] px-3 py-2 text-xs font-semibold">
                {editTripError}
              </p>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="edit-trip-title"
                  className="block text-[11px] font-semibold text-[#584236] mb-1"
                >
                  Title
                </label>
                <input
                  id="edit-trip-title"
                  type="text"
                  maxLength={120}
                  value={editTripTitle}
                  onChange={(e) => setEditTripTitle(e.target.value)}
                  className="w-full h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-trip-subtitle"
                  className="block text-[11px] font-semibold text-[#584236] mb-1"
                >
                  Subtitle
                </label>
                <input
                  id="edit-trip-subtitle"
                  type="text"
                  maxLength={140}
                  value={editTripSubtitle}
                  onChange={(e) => setEditTripSubtitle(e.target.value)}
                  className="w-full h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="edit-trip-tier"
                    className="block text-[11px] font-semibold text-[#584236] mb-1"
                  >
                    Budget Tier
                  </label>
                  <select
                    id="edit-trip-tier"
                    value={editTripBudgetTier}
                    onChange={(e) =>
                      setEditTripBudgetTier(e.target.value as BudgetTier)
                    }
                    className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm font-semibold text-[#1d1b19] border border-[#e0c0b1]/40"
                  >
                    <option value="Save">Save</option>
                    <option value="Balanced">Balanced</option>
                    <option value="Splurge">Splurge</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="edit-trip-cap"
                    className="block text-[11px] font-semibold text-[#584236] mb-1"
                  >
                    Budget Cap (₹)
                  </label>
                  <input
                    id="edit-trip-cap"
                    type="number"
                    min={0}
                    value={editTripBudgetCap}
                    onChange={(e) => setEditTripBudgetCap(e.target.value)}
                    className="w-full h-11 px-4 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="edit-trip-start"
                    className="block text-[11px] font-semibold text-[#584236] mb-1"
                  >
                    Start Date
                  </label>
                  <input
                    id="edit-trip-start"
                    type="date"
                    value={editTripStartDate}
                    onChange={(e) => setEditTripStartDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-trip-end"
                    className="block text-[11px] font-semibold text-[#584236] mb-1"
                  >
                    End Date
                  </label>
                  <input
                    id="edit-trip-end"
                    type="date"
                    value={editTripEndDate}
                    onChange={(e) => setEditTripEndDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm text-[#1d1b19] border border-[#e0c0b1]/40"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-sm transition-colors cursor-pointer"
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
