import { DESTINATIONS } from '../data/karvaanData';
import {
  ArchetypeName,
  ItineraryDay,
  ItineraryStop,
  SavedItinerary,
  StopStatus,
} from '../types/karvaan';
import {
  DESTINATION_COORDS,
  haversineDistanceMeters,
  inferStopCategory,
} from './passportUtils';

export type TopTagCategory =
  | 'Foodie'
  | 'Nature'
  | 'Culture'
  | 'Adventure'
  | 'Nightlife';

export const TOP_TAG_ACCENTS: Record<
  TopTagCategory,
  {
    name: string;
    hex: string;
    softBg: string;
    glow: string;
    swiftColorName: string;
  }
> = {
  Foodie: {
    name: 'Foodie',
    hex: '#DC2626',
    softBg: 'rgba(220, 38, 38, 0.16)',
    glow: 'rgba(220, 38, 38, 0.35)',
    swiftColorName: 'KarvaanFoodieRed',
  },
  Nature: {
    name: 'Nature',
    hex: '#16A34A',
    softBg: 'rgba(22, 163, 74, 0.16)',
    glow: 'rgba(22, 163, 74, 0.35)',
    swiftColorName: 'KarvaanNatureGreen',
  },
  Culture: {
    name: 'Culture',
    hex: '#2563EB',
    softBg: 'rgba(37, 99, 235, 0.16)',
    glow: 'rgba(37, 99, 235, 0.35)',
    swiftColorName: 'KarvaanCultureBlue',
  },
  Adventure: {
    name: 'Adventure',
    hex: '#EA580C',
    softBg: 'rgba(234, 88, 12, 0.16)',
    glow: 'rgba(234, 88, 12, 0.35)',
    swiftColorName: 'KarvaanAdventureOrange',
  },
  Nightlife: {
    name: 'Nightlife',
    hex: '#9333EA',
    softBg: 'rgba(147, 51, 234, 0.16)',
    glow: 'rgba(147, 51, 234, 0.35)',
    swiftColorName: 'KarvaanNightlifePurple',
  },
};

export const COMMON_TRIP_TIMEZONES = [
  { id: 'Asia/Kolkata', label: 'IST · India (Asia/Kolkata)' },
  { id: 'Asia/Dubai', label: 'GST · Dubai (Asia/Dubai)' },
  { id: 'Asia/Bangkok', label: 'ICT · Bangkok (Asia/Bangkok)' },
  { id: 'Asia/Singapore', label: 'SGT · Singapore (Asia/Singapore)' },
  { id: 'Asia/Makassar', label: 'WITA · Bali (Asia/Makassar)' },
  { id: 'Asia/Tokyo', label: 'JST · Tokyo (Asia/Tokyo)' },
  { id: 'Europe/London', label: 'GMT/BST · London (Europe/London)' },
  { id: 'America/New_York', label: 'EST/EDT · New York (America/New_York)' },
];

export type LiveActivitySurfacePreview =
  | 'island'
  | 'lock_screen'
  | 'widget_small'
  | 'widget_medium'
  | 'android';

export interface LiveActivitySettings {
  enabled: boolean; // "Show trip on Dynamic Island"
  morningStartHour: number; // default 8 (8:00 AM local)
  morningStartMinute: number; // default 0
  hiddenForDate: string | null; // YYYY-MM-DD local date if "Hide for today" tapped
  dayStartedForDate: string | null; // YYYY-MM-DD local date if user tapped "Start my day"
  afterTripRecapShownForTripId: string | null;
  lowPowerMode: boolean;
  locationEnabled: boolean;
  iosLiveActivitiesAllowed: boolean;
  liveActivityPromptDismissed: boolean;
  offlineSimulated: boolean;
  eightHourSessionStartedAt: number | null;
  simulatedTimeMinutes: number | null; // null = real clock
  simulatedDateOffsetDays: number; // 0 = real today
  simulatedDistanceMeters: number | null; // null = real/fallback estimate, <= 150 = Arrival
  simulatedAlertStopId: string | null;
  simulatedTimezone: string | null;
  endOfDayCompletedAtMs: number | null;
  apnsPushToken: string;
  apnsStartToken: string;
}

export interface TripScheduleOverride {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  timezone?: string;
}

export type TripLifecyclePhase =
  | 'none'
  | 'before_trip'
  | 'pre_morning_wait'
  | 'active_day'
  | 'free_day'
  | 'day_complete'
  | 'after_trip';

export type DynamicIslandMode =
  | 'active'
  | 'arrival'
  | 'alert'
  | 'end_of_day'
  | 'free_day';

export type TimeOfDayTheme = 'morning' | 'day' | 'night';

export interface LiveTimelineDot {
  stopId: string;
  title: string;
  time: string;
  status: 'done' | 'next' | 'upcoming' | 'skipped';
}

export interface LiveActivityAlert {
  type: 'closed' | 'weather' | 'delay';
  stopId: string;
  stopTitle: string;
  message: string;
}

export interface BeforeTripWidgetSummary {
  kind: 'countdown' | 'plan_prompt';
  title: string;
  subtitle: string;
  destinationName?: string;
  daysUntil?: number;
}

export interface LiveActivityContentState {
  tripId: string;
  tripName: string;
  destinationId: string;
  destinationName: string;
  timezone: string;
  localDateStr: string;
  localTimeStr: string;
  localMinutesSinceMidnight: number;
  startDate: string;
  endDate: string;
  dayNumber: number;
  totalDays: number;
  mode: DynamicIslandMode;
  timeOfDayTheme: TimeOfDayTheme;
  topTag: TopTagCategory;
  accentHex: string;
  nextStop: ItineraryStop | null;
  nextStopSlotMinutes: number | null;
  simultaneousCount: number; // > 1 shows "+X more"
  allStopsToday: ItineraryStop[];
  timelineDots: LiveTimelineDot[];
  completedCount: number;
  skippedCount: number;
  totalStopsCount: number;
  distanceMeters: number | null;
  distanceLabel: string | null;
  etaMinutes: number | null;
  etaLabel: string | null;
  weatherLabel: string;
  openingHoursLabel: string;
  tribeTip: string;
  runningLate: boolean;
  alert: LiveActivityAlert | null;
  isWithinArrivalRadius: boolean;
  endOfDaySecondsRemaining: number;
  isOffline: boolean;
  lowPowerMode: boolean;
  locationEnabled: boolean;
  eightHourElapsedMinutes: number;
  needsEightHourRestart: boolean;
  payloadBytes: number;
  payloadJson: string;
  voiceOverSummary: string;
}

export interface LiveActivityEvaluation {
  phase: TripLifecyclePhase;
  activeItinerary: SavedItinerary | null;
  activeDay: ItineraryDay | null;
  contentState: LiveActivityContentState | null;
  islandVisible: boolean;
  todayCardVisible: boolean;
  showEnableLiveActivitiesPrompt: boolean;
  beforeTripWidget: BeforeTripWidgetSummary;
  afterTripRecap: {
    tripId: string;
    destinationName: string;
    daysCount: number;
  } | null;
  overlappingTripsCount: number;
  todayLocalDateDefault: string;
}

export function getDefaultLiveActivitySettings(): LiveActivitySettings {
  return {
    enabled: true,
    morningStartHour: 8,
    morningStartMinute: 0,
    hiddenForDate: null,
    dayStartedForDate: null,
    afterTripRecapShownForTripId: null,
    lowPowerMode: false,
    locationEnabled: true,
    iosLiveActivitiesAllowed: true,
    liveActivityPromptDismissed: false,
    offlineSimulated: false,
    eightHourSessionStartedAt: null,
    simulatedTimeMinutes: null,
    simulatedDateOffsetDays: 0,
    simulatedDistanceMeters: null,
    simulatedAlertStopId: null,
    simulatedTimezone: null,
    endOfDayCompletedAtMs: null,
    apnsPushToken: 'apns_live_7f9a2c4e81d0b3a6f4c9',
    apnsStartToken: 'apns_pts_3b8e110c92f54a88d210',
  };
}

function settingsKey(uid: string): string {
  return `karvaan_live_activity_settings_v1_${uid || 'guest'}`;
}

function schedulesKey(uid: string): string {
  return `karvaan_trip_schedules_v1_${uid || 'guest'}`;
}

export function loadLiveActivitySettings(uid: string): LiveActivitySettings {
  const defaults = getDefaultLiveActivitySettings();
  try {
    const raw = localStorage.getItem(settingsKey(uid));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<LiveActivitySettings>;
    return {
      ...defaults,
      ...parsed,
      morningStartHour:
        typeof parsed.morningStartHour === 'number'
          ? Math.max(4, Math.min(12, Math.round(parsed.morningStartHour)))
          : defaults.morningStartHour,
      morningStartMinute:
        typeof parsed.morningStartMinute === 'number'
          ? Math.max(0, Math.min(59, Math.round(parsed.morningStartMinute)))
          : defaults.morningStartMinute,
      simulatedDateOffsetDays:
        typeof parsed.simulatedDateOffsetDays === 'number'
          ? parsed.simulatedDateOffsetDays
          : 0,
    };
  } catch {
    return defaults;
  }
}

export function saveLiveActivitySettings(
  uid: string,
  settings: LiveActivitySettings
): void {
  try {
    localStorage.setItem(settingsKey(uid), JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTripSchedules(
  uid: string
): Record<string, TripScheduleOverride> {
  try {
    const raw = localStorage.getItem(schedulesKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, TripScheduleOverride>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveTripSchedules(
  uid: string,
  schedules: Record<string, TripScheduleOverride>
): void {
  try {
    localStorage.setItem(schedulesKey(uid), JSON.stringify(schedules));
  } catch {
    // Ignore storage quota errors
  }
}

export function addDaysYYYYMMDD(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function diffDaysYYYYMMDD(later: string, earlier: string): number {
  const [y1, m1, d1] = later.split('-').map(Number);
  const [y2, m2, d2] = earlier.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc1 - utc2) / 86400000);
}

export function getLocalDateParts(
  nowMs: number,
  timeZone: string,
  simulatedTimeMinutes: number | null = null,
  simulatedDateOffsetDays = 0
): {
  dateStr: string;
  hour: number;
  minute: number;
  minutesSinceMidnight: number;
  timeStr: string;
} {
  let baseDate = new Date(nowMs);
  if (simulatedDateOffsetDays !== 0) {
    baseDate = new Date(nowMs + simulatedDateOffsetDays * 86400000);
  }

  let year = baseDate.getFullYear();
  let month = baseDate.getMonth() + 1;
  let day = baseDate.getDate();
  let hour = baseDate.getHours();
  let minute = baseDate.getMinutes();

  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(baseDate);
    const getPart = (type: string) =>
      Number(parts.find((p) => p.type === type)?.value || 0);
    year = getPart('year') || year;
    month = getPart('month') || month;
    day = getPart('day') || day;
    const rawHour = getPart('hour');
    hour = rawHour === 24 ? 0 : rawHour;
    minute = getPart('minute');
  } catch {
    // Fallback to device local time if timezone string is invalid
  }

  if (simulatedTimeMinutes !== null && Number.isFinite(simulatedTimeMinutes)) {
    const clamped = Math.max(0, Math.min(1439, Math.round(simulatedTimeMinutes)));
    hour = Math.floor(clamped / 60);
    minute = clamped % 60;
  }

  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const minutesSinceMidnight = hour * 60 + minute;
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const timeStr = `${h12}:${String(minute).padStart(2, '0')} ${ampm}`;

  return { dateStr, hour, minute, minutesSinceMidnight, timeStr };
}

export function parseStopTimeMinutes(timeStr?: string): number {
  if (!timeStr) return 9 * 60;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return 9 * 60;
  let hour = Number(match[1]);
  const minute = Number(match[2]) || 0;
  const meridiem = (match[3] || '').toUpperCase();
  if (meridiem === 'AM' && hour === 12) hour = 0;
  if (meridiem === 'PM' && hour < 12) hour += 12;
  return hour * 60 + minute;
}

export function formatMinutesToClock(minutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(minutes)));
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function getStopStatusSafe(stop: ItineraryStop): StopStatus {
  if (stop.status) return stop.status;
  return stop.completed ? 'visited' : 'upcoming';
}

export function mapStopToTopTag(
  stop: ItineraryStop | null,
  archetype: ArchetypeName
): TopTagCategory {
  if (stop) {
    const cat = inferStopCategory(stop);
    if (cat === 'Food') return 'Foodie';
    if (cat === 'Nature') return 'Nature';
    if (cat === 'Adventure') return 'Adventure';
    if (cat === 'Nightlife') return 'Nightlife';
    return 'Culture';
  }
  if (archetype === 'Flavour Pilgrim') return 'Foodie';
  if (archetype === 'Solitude Seeker' || archetype === 'Slow Wanderer')
    return 'Nature';
  if (archetype === 'Adrenaline Nomad') return 'Adventure';
  if (archetype === 'Social Explorer') return 'Nightlife';
  return 'Culture';
}

export function getTimeOfDayTheme(hour: number): TimeOfDayTheme {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 19 || hour < 5) return 'night';
  return 'day';
}

export function formatOpeningHoursForStop(stop: ItineraryStop | null): string {
  if (!stop) return 'Open today · Flexible pace';
  const cat = inferStopCategory(stop);
  const slotMin = parseStopTimeMinutes(stop.time);
  if (cat === 'Food') {
    return slotMin >= 18 * 60
      ? 'Opens 12:00 · Closes 23:00'
      : 'Opens 7:30 · Closes 22:00';
  }
  if (cat === 'Nightlife') {
    return 'Opens 17:00 · Closes 23:30';
  }
  if (cat === 'Nature') {
    return slotMin < 8 * 60
      ? 'Open 5:30 · Best at sunrise'
      : 'Opens 6:00 · Closes 19:00';
  }
  if (cat === 'Adventure') {
    return 'Opens 7:00 · Last entry 16:30';
  }
  return 'Opens 9:00 · Closes 18:00';
}

export function getTribeTipForStop(
  stop: ItineraryStop | null,
  destinationName: string
): string {
  if (!stop) {
    return `Tribe tip: Ask locals in ${destinationName} for an off-the-beaten-path chai spot today.`;
  }
  const cat = inferStopCategory(stop);
  if (cat === 'Food') {
    return `Tribe tip: Arrive 15 mins before the rush at ${stop.title} and order the house special.`;
  }
  if (cat === 'Nature') {
    return `Tribe tip: Carry water & catch the quiet golden light on the east edge of ${stop.title}.`;
  }
  if (cat === 'Adventure') {
    return `Tribe tip: Wear grippy shoes and keep offline maps ready around ${stop.title}.`;
  }
  if (cat === 'Nightlife') {
    return `Tribe tip: Grab a terrace corner early for the best evening vibe at ${stop.title}.`;
  }
  return `Tribe tip: Enter ${stop.title} via the quieter side gate for shorter queues and better photos.`;
}

export function getWeatherBadgeForDestination(
  destinationId: string,
  theme: TimeOfDayTheme
): string {
  const dest = DESTINATIONS.find((d) => d.id === destinationId);
  const base = dest?.weather || '26°C';
  if (theme === 'night') return `${base} · Clear eve`;
  if (theme === 'morning') return `${base} · Crisp AM`;
  return `${base} · Clear`;
}

export function formatDistanceLabel(meters: number | null): string | null {
  if (meters === null) return null;
  if (meters < 1000) return `${Math.max(10, Math.round(meters))} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function estimateEtaMinutes(
  meters: number | null,
  indoor?: boolean
): number | null {
  if (meters === null) return null;
  if (meters <= 150) return 1;
  if (meters <= 1200) return Math.max(2, Math.round(meters / 75)); // walking
  const speedMetersPerMin = indoor ? 420 : 480;
  return Math.max(3, Math.round(meters / speedMetersPerMin));
}

export function resolveEffectiveSchedule(
  itinerary: SavedItinerary,
  schedules: Record<string, TripScheduleOverride>
): { startDate: string; endDate: string; timezone: string } | null {
  const override = schedules[itinerary.id];
  const startDate = override?.startDate || itinerary.startDate;
  const endDate =
    override?.endDate ||
    itinerary.endDate ||
    (startDate
      ? addDaysYYYYMMDD(startDate, Math.max(0, (itinerary.daysCount || 1) - 1))
      : undefined);
  const timezone = override?.timezone || itinerary.timezone || 'Asia/Kolkata';

  if (!startDate || !endDate) return null;
  return { startDate, endDate, timezone };
}

export function evaluateLiveActivityState(params: {
  itineraries: SavedItinerary[];
  tripSchedules: Record<string, TripScheduleOverride>;
  settings: LiveActivitySettings;
  primaryArchetype: ArchetypeName;
  isOnline: boolean;
  userCoords: { lat: number; lng: number } | null;
  nowMs?: number;
}): LiveActivityEvaluation {
  const {
    itineraries,
    tripSchedules,
    settings,
    primaryArchetype,
    isOnline,
    userCoords,
    nowMs = Date.now(),
  } = params;

  const effectiveOnline = isOnline && !settings.offlineSimulated;
  const defaultTz = settings.simulatedTimezone || 'Asia/Kolkata';
  const defaultLocal = getLocalDateParts(
    nowMs,
    defaultTz,
    settings.simulatedTimeMinutes,
    settings.simulatedDateOffsetDays
  );

  const scheduledTrips = itineraries
    .map((it) => {
      const sched = resolveEffectiveSchedule(it, tripSchedules);
      if (!sched) return null;
      const effectiveTz = settings.simulatedTimezone || sched.timezone;
      const local = getLocalDateParts(
        nowMs,
        effectiveTz,
        settings.simulatedTimeMinutes,
        settings.simulatedDateOffsetDays
      );
      return {
        itinerary: it,
        startDate: sched.startDate,
        endDate: sched.endDate,
        timezone: effectiveTz,
        local,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  // Active trips: today between startDate and endDate in destination's local timezone
  const activeCandidates = scheduledTrips.filter(
    (item) =>
      item.local.dateStr >= item.startDate && item.local.dateStr <= item.endDate
  );

  // Upcoming trips (Before trip)
  const upcomingTrips = scheduledTrips
    .filter((item) => item.local.dateStr < item.startDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  // Recently ended trips (After trip)
  const endedTrips = scheduledTrips
    .filter((item) => item.local.dateStr > item.endDate)
    .sort((a, b) => b.endDate.localeCompare(a.endDate));

  const nextUpcoming = upcomingTrips[0];
  const beforeTripWidget: BeforeTripWidgetSummary = nextUpcoming
    ? (() => {
        const daysUntil = Math.max(
          1,
          diffDaysYYYYMMDD(nextUpcoming.startDate, nextUpcoming.local.dateStr)
        );
        return {
          kind: 'countdown',
          title: `${nextUpcoming.itinerary.destinationName} in ${daysUntil} ${
            daysUntil === 1 ? 'day' : 'days'
          }`,
          subtitle: `${nextUpcoming.itinerary.daysCount}-day ${nextUpcoming.itinerary.budgetTier} route ready`,
          destinationName: nextUpcoming.itinerary.destinationName,
          daysUntil,
        };
      })()
    : {
        kind: 'plan_prompt',
        title: 'Plan a trip',
        subtitle: 'Pick a destination & dates to unlock your live travel companion',
      };

  const recentEnded = endedTrips[0];
  const afterTripRecap =
    recentEnded &&
    settings.afterTripRecapShownForTripId !== recentEnded.itinerary.id
      ? {
          tripId: recentEnded.itinerary.id,
          destinationName: recentEnded.itinerary.destinationName,
          daysCount: recentEnded.itinerary.daysCount,
        }
      : null;

  // No active trip right now -> STRICTLY no Live Activity & no Today card
  if (activeCandidates.length === 0) {
    return {
      phase: upcomingTrips.length > 0 ? 'before_trip' : endedTrips.length > 0 ? 'after_trip' : 'none',
      activeItinerary: null,
      activeDay: null,
      contentState: null,
      islandVisible: false,
      todayCardVisible: false,
      showEnableLiveActivitiesPrompt: false,
      beforeTripWidget,
      afterTripRecap,
      overlappingTripsCount: 0,
      todayLocalDateDefault: defaultLocal.dateStr,
    };
  }

  // Resolve overlapping trips by picking the one with the nearest upcoming stop
  const scoredCandidates = activeCandidates.map((cand) => {
    const dayIndex =
      diffDaysYYYYMMDD(cand.local.dateStr, cand.startDate) + 1;
    const matchedDay =
      cand.itinerary.days.find((d) => d.dayNumber === dayIndex) ||
      cand.itinerary.days[dayIndex - 1] ||
      null;

    const upcomingStops = matchedDay
      ? matchedDay.stops.filter((st) => getStopStatusSafe(st) === 'upcoming')
      : [];

    const firstUpcoming = upcomingStops[0];
    const slotMin = firstUpcoming
      ? parseStopTimeMinutes(firstUpcoming.time)
      : 24 * 60 + 999;
    const distanceToNow = Math.abs(slotMin - cand.local.minutesSinceMidnight);

    return {
      ...cand,
      dayIndex,
      matchedDay,
      upcomingCount: upcomingStops.length,
      nearestSlotSortKey:
        upcomingStops.length > 0 ? distanceToNow : 10000 + dayIndex,
    };
  });

  scoredCandidates.sort(
    (a, b) => a.nearestSlotSortKey - b.nearestSlotSortKey
  );

  const winner = scoredCandidates[0];
  const { itinerary, local, timezone, startDate, endDate, dayIndex, matchedDay } =
    winner;
  const stopsToday = matchedDay?.stops || [];
  const totalStopsCount = stopsToday.length;
  const completedCount = stopsToday.filter(
    (s) => getStopStatusSafe(s) === 'visited'
  ).length;
  const skippedCount = stopsToday.filter(
    (s) => getStopStatusSafe(s) === 'skipped'
  ).length;
  const upcomingStops = stopsToday.filter(
    (s) => getStopStatusSafe(s) === 'upcoming'
  );
  const nextStop = upcomingStops[0] || null;

  const isHiddenToday = settings.hiddenForDate === local.dateStr;
  const morningGateMinutes =
    settings.morningStartHour * 60 + settings.morningStartMinute;
  const firstStopMinutes = stopsToday[0]
    ? parseStopTimeMinutes(stopsToday[0].time)
    : morningGateMinutes;
  const firstDepartureWindow = Math.max(0, firstStopMinutes - 30);
  const effectiveStartMinutes = Math.min(
    morningGateMinutes,
    firstDepartureWindow
  );
  const dayStarted =
    settings.dayStartedForDate === local.dateStr ||
    local.minutesSinceMidnight >= effectiveStartMinutes;

  const isFreeDay = totalStopsCount === 0;
  const isAllDoneToday =
    totalStopsCount > 0 && upcomingStops.length === 0;

  let endOfDaySecondsRemaining = 0;
  let endOfDayExpired = false;
  if (isAllDoneToday) {
    if (settings.endOfDayCompletedAtMs) {
      const elapsedSec = Math.floor(
        (nowMs - settings.endOfDayCompletedAtMs) / 1000
      );
      endOfDaySecondsRemaining = Math.max(0, 120 - elapsedSec);
      endOfDayExpired = elapsedSec >= 120;
    } else {
      endOfDaySecondsRemaining = 120;
    }
  }

  // Distance & arrival calculation (only when location permission is enabled)
  let distanceMeters: number | null = null;
  if (settings.locationEnabled && nextStop) {
    if (
      settings.simulatedDistanceMeters !== null &&
      Number.isFinite(settings.simulatedDistanceMeters)
    ) {
      distanceMeters = Math.max(0, Math.round(settings.simulatedDistanceMeters));
    } else if (userCoords) {
      const fallback = DESTINATION_COORDS[itinerary.destinationId];
      const lat = nextStop.lat ?? fallback?.lat;
      const lng = nextStop.lng ?? fallback?.lng;
      if (lat !== undefined && lng !== undefined) {
        distanceMeters = Math.round(
          haversineDistanceMeters(userCoords.lat, userCoords.lng, lat, lng)
        );
      }
    } else {
      // Deterministic route distance fallback when GPS coordinates aren't seeded in web preview
      let hash = 0;
      for (let i = 0; i < nextStop.id.length; i++) {
        hash = (hash * 31 + nextStop.id.charCodeAt(i)) % 3200;
      }
      distanceMeters = 650 + hash;
    }
  }

  const etaMinutes = settings.locationEnabled
    ? estimateEtaMinutes(distanceMeters, nextStop?.indoor)
    : null;
  const isWithinArrivalRadius = Boolean(
    settings.locationEnabled &&
      nextStop &&
      distanceMeters !== null &&
      distanceMeters <= 150
  );

  // Alert state: simulated closed/disrupted stop OR newly closed stop in today's list
  let activeAlert: LiveActivityAlert | null = null;
  if (settings.simulatedAlertStopId) {
    const alertTarget =
      stopsToday.find((s) => s.id === settings.simulatedAlertStopId) ||
      nextStop ||
      stopsToday[0];
    if (alertTarget) {
      activeAlert = {
        type: 'closed',
        stopId: alertTarget.id,
        stopTitle: alertTarget.title,
        message: `${alertTarget.title} is closed.`,
      };
    }
  }

  const nextStopSlotMinutes = nextStop
    ? parseStopTimeMinutes(nextStop.time)
    : null;
  const runningLate = Boolean(
    nextStop &&
      nextStopSlotMinutes !== null &&
      local.minutesSinceMidnight - nextStopSlotMinutes > 20
  );

  const simultaneousCount = nextStop
    ? upcomingStops.filter((s) => s.time === nextStop.time).length
    : 0;

  let mode: DynamicIslandMode = 'active';
  if (activeAlert) {
    mode = 'alert';
  } else if (isWithinArrivalRadius) {
    mode = 'arrival';
  } else if (isFreeDay) {
    mode = 'free_day';
  } else if (isAllDoneToday) {
    mode = 'end_of_day';
  }

  const timelineDots: LiveTimelineDot[] = stopsToday.slice(0, 7).map((st) => {
    const status = getStopStatusSafe(st);
    if (status === 'visited') {
      return {
        stopId: st.id,
        title: st.title,
        time: st.time,
        status: 'done',
      };
    }
    if (status === 'skipped') {
      return {
        stopId: st.id,
        title: st.title,
        time: st.time,
        status: 'skipped',
      };
    }
    if (nextStop && st.id === nextStop.id) {
      return {
        stopId: st.id,
        title: st.title,
        time: st.time,
        status: 'next',
      };
    }
    return {
      stopId: st.id,
      title: st.title,
      time: st.time,
      status: 'upcoming',
    };
  });

  const topTag = mapStopToTopTag(nextStop, primaryArchetype);
  const accentHex = TOP_TAG_ACCENTS[topTag].hex;
  const timeOfDayTheme = getTimeOfDayTheme(local.hour);
  const weatherLabel = getWeatherBadgeForDestination(
    itinerary.destinationId,
    timeOfDayTheme
  );
  const openingHoursLabel = formatOpeningHoursForStop(nextStop);
  const tribeTip = getTribeTipForStop(nextStop, itinerary.destinationName);

  const eightHourElapsedMinutes = settings.eightHourSessionStartedAt
    ? Math.max(
        0,
        Math.floor((nowMs - settings.eightHourSessionStartedAt) / 60000)
      )
    : 12;
  const needsEightHourRestart = eightHourElapsedMinutes >= 450; // 7.5 hours -> proactively renew before 8h limit

  const distanceLabel = formatDistanceLabel(distanceMeters);
  const etaLabel = etaMinutes !== null ? `${etaMinutes} min` : null;

  // Compact ActivityKit ContentState payload (< 4KB guaranteed)
  const compactActivityKitPayload = {
    tripId: itinerary.id.slice(0, 36),
    city: itinerary.destinationName.slice(0, 32),
    day: dayIndex,
    totalDays: itinerary.daysCount,
    mode,
    tag: topTag,
    theme: timeOfDayTheme,
    stop: nextStop
      ? {
          id: nextStop.id.slice(0, 36),
          name: nextStop.title.slice(0, 48),
          time: nextStop.time,
          hrs: openingHoursLabel.slice(0, 36),
          distM: distanceMeters,
          etaM: etaMinutes,
          more: Math.max(0, simultaneousCount - 1),
        }
      : null,
    dots: timelineDots.map((d) =>
      d.status === 'done'
        ? 'd'
        : d.status === 'next'
          ? 'n'
          : d.status === 'skipped'
            ? 's'
            : 'u'
    ),
    done: completedCount,
    total: totalStopsCount,
    wx: weatherLabel.slice(0, 24),
    tip: tribeTip.slice(0, 110),
    late: runningLate,
    alert: activeAlert
      ? {
          type: activeAlert.type,
          stopId: activeAlert.stopId.slice(0, 36),
          msg: activeAlert.message.slice(0, 64),
        }
      : null,
    offline: !effectiveOnline,
    lpm: settings.lowPowerMode,
  };

  const payloadJson = JSON.stringify(compactActivityKitPayload);
  const payloadBytes = new TextEncoder().encode(payloadJson).length;

  const voiceOverSummary = activeAlert
    ? `Alert for ${itinerary.destinationName} Day ${dayIndex}: ${activeAlert.message}. Actions available: See alternatives or Dismiss.`
    : isWithinArrivalRadius && nextStop
      ? `You have arrived at ${nextStop.title} in ${itinerary.destinationName}. Check in now to collect your passport stamp.`
      : isAllDoneToday
        ? `Day ${dayIndex} in ${itinerary.destinationName} complete. ${completedCount} of ${totalStopsCount} stops visited.`
        : isFreeDay
          ? `Free day in ${itinerary.destinationName}. No fixed stops scheduled today.`
          : `Next stop on Day ${dayIndex} in ${itinerary.destinationName}: ${nextStop?.title} at ${nextStop?.time}${
              etaLabel ? `, ${etaLabel} away` : ''
            }. ${openingHoursLabel}. ${completedCount} of ${totalStopsCount} stops completed.`;

  const contentState: LiveActivityContentState = {
    tripId: itinerary.id,
    tripName:
      itinerary.title ||
      `${itinerary.destinationName} · ${itinerary.daysCount} Days`,
    destinationId: itinerary.destinationId,
    destinationName: itinerary.destinationName,
    timezone,
    localDateStr: local.dateStr,
    localTimeStr: local.timeStr,
    localMinutesSinceMidnight: local.minutesSinceMidnight,
    startDate,
    endDate,
    dayNumber: dayIndex,
    totalDays: itinerary.daysCount,
    mode,
    timeOfDayTheme,
    topTag,
    accentHex,
    nextStop,
    nextStopSlotMinutes,
    simultaneousCount,
    allStopsToday: stopsToday,
    timelineDots,
    completedCount,
    skippedCount,
    totalStopsCount,
    distanceMeters,
    distanceLabel,
    etaMinutes,
    etaLabel,
    weatherLabel,
    openingHoursLabel,
    tribeTip,
    runningLate,
    alert: activeAlert,
    isWithinArrivalRadius,
    endOfDaySecondsRemaining,
    isOffline: !effectiveOnline,
    lowPowerMode: settings.lowPowerMode,
    locationEnabled: settings.locationEnabled,
    eightHourElapsedMinutes,
    needsEightHourRestart,
    payloadBytes,
    payloadJson,
    voiceOverSummary,
  };

  let phase: TripLifecyclePhase = 'active_day';
  if (!dayStarted) {
    phase = 'pre_morning_wait';
  } else if (isFreeDay) {
    phase = 'free_day';
  } else if (isAllDoneToday) {
    phase = 'day_complete';
  }

  const islandVisible = Boolean(
    settings.enabled &&
      settings.iosLiveActivitiesAllowed &&
      !isHiddenToday &&
      dayStarted &&
      !endOfDayExpired
  );

  const todayCardVisible = Boolean(!isHiddenToday);
  const showEnableLiveActivitiesPrompt = Boolean(
    settings.enabled &&
      !settings.iosLiveActivitiesAllowed &&
      !settings.liveActivityPromptDismissed
  );

  return {
    phase,
    activeItinerary: itinerary,
    activeDay: matchedDay,
    contentState,
    islandVisible,
    todayCardVisible,
    showEnableLiveActivitiesPrompt,
    beforeTripWidget,
    afterTripRecap,
    overlappingTripsCount: activeCandidates.length,
    todayLocalDateDefault: local.dateStr,
  };
}
