import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Clock,
  CloudOff,
  Compass,
  EyeOff,
  Layers,
  MapPin,
  Navigation,
  RefreshCw,
  Share2,
  SkipForward,
  Sparkles,
  Sun,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { resolveKnownIndianPlace } from '../data/indiaPlacesCoords';
import { TravelMapMarker } from '../types/karvaan';
import {
  LiveActivityEvaluation,
  TOP_TAG_ACCENTS,
} from '../utils/liveActivityEngine';
import { inferStopCategory } from '../utils/passportUtils';
import { TravelMap } from './maps/TravelMap';

interface TodayTripCardProps {
  evaluation: LiveActivityEvaluation;
  heroHandoffActive: boolean;
  reducedMotionOverride?: boolean;
  onStartDay: () => void;
  onNavigateStop: () => void;
  onCheckInStop: () => void;
  onSkipStop: () => void;
  onSeeAlternatives: (stopId?: string) => void;
  onExploreNearby: () => void;
  onHideForToday: () => void;
  onDismissAlert: () => void;
  onEnableLiveActivities: () => void;
  onDismissLiveActivityPrompt: () => void;
  onOpenSurfacesDrawer: () => void;
  onOpenPassport: () => void;
  onOpenInteractiveMap?: () => void;
  onShareTripSummary?: () => void;
  onDismissAfterTripRecap: (tripId: string) => void;
}

const HANDOFF_SPRING = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 24,
  mass: 1,
};

export const TodayTripCard: React.FC<TodayTripCardProps> = ({
  evaluation,
  heroHandoffActive,
  reducedMotionOverride = false,
  onStartDay,
  onNavigateStop,
  onCheckInStop,
  onSkipStop,
  onSeeAlternatives,
  onExploreNearby,
  onHideForToday,
  onDismissAlert,
  onEnableLiveActivities,
  onDismissLiveActivityPrompt,
  onOpenSurfacesDrawer,
  onOpenPassport,
  onOpenInteractiveMap,
  onShareTripSummary,
  onDismissAfterTripRecap,
}) => {
  const osReducedMotion = useReducedMotion();
  const reducedMotion = Boolean(reducedMotionOverride || osReducedMotion);
  const [burstCount, setBurstCount] = useState(0);

  const {
    phase,
    contentState,
    todayCardVisible,
    showEnableLiveActivitiesPrompt,
    afterTripRecap,
  } = evaluation;

  const nextStopCoord = useMemo(() => {
    const cs = evaluation.contentState;
    if (!cs?.nextStop) return null;
    if (
      typeof cs.nextStop.lat === 'number' &&
      typeof cs.nextStop.lng === 'number'
    ) {
      return { lat: cs.nextStop.lat, lng: cs.nextStop.lng };
    }
    const known = resolveKnownIndianPlace(
      cs.nextStop.title,
      cs.destinationName
    );
    return { lat: known.lat, lng: known.lng };
  }, [evaluation.contentState]);

  const staticPreviewMarkers: TravelMapMarker[] = useMemo(() => {
    const cs = evaluation.contentState;
    if (!cs?.nextStop || !nextStopCoord) return [];
    return [
      {
        id: cs.nextStop.id,
        lat: nextStopCoord.lat,
        lng: nextStopCoord.lng,
        category: inferStopCategory(cs.nextStop),
        state: 'upcoming',
        label: '1',
        title: cs.nextStop.title,
        selected: true,
      },
    ];
  }, [evaluation.contentState, nextStopCoord]);

  // One-time After-Trip Recap prompt when no trip is currently active
  if (!todayCardVisible || !contentState) {
    if (!afterTripRecap) return null;
    return (
      <section
        aria-label="Trip complete recap"
        className="rounded-3xl bg-[#f9f2ef] border border-[#e0c0b1]/60 p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="space-y-0.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#9c4500]">
            Trip Complete
          </p>
          <h2 className="font-display text-lg font-bold text-[#1d1b19]">
            {afterTripRecap.destinationName} complete — view your recap
          </h2>
          <p className="text-xs text-[#584236]">
            Your Dynamic Island companion closed after your{' '}
            {afterTripRecap.daysCount}-day journey.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onShareTripSummary && (
            <button
              type="button"
              onClick={onShareTripSummary}
              className="min-h-[44px] px-4 rounded-full bg-[#1d1b19] hover:bg-[#383330] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer spring-tap"
            >
              <Share2 size={13} />
              <span>Share Card</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onDismissAfterTripRecap(afterTripRecap.tripId);
              onOpenPassport();
            }}
            className="min-h-[44px] px-5 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-xs font-bold cursor-pointer spring-tap"
          >
            View Recap
          </button>
          <button
            type="button"
            onClick={() => onDismissAfterTripRecap(afterTripRecap.tripId)}
            className="min-h-[44px] px-4 rounded-full bg-white text-[#584236] border border-[#e0c0b1]/60 text-xs font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </section>
    );
  }

  const tagAccent = TOP_TAG_ACCENTS[contentState.topTag];
  const isAlert = contentState.mode === 'alert' && Boolean(contentState.alert);
  const isArrival = contentState.mode === 'arrival';
  const isEndOfDay = contentState.mode === 'end_of_day';
  const isFreeDay = contentState.mode === 'free_day';
  const isPreMorning = phase === 'pre_morning_wait';
  const pulseAllowed = !reducedMotion && !contentState.lowPowerMode;

  const triggerCheckIn = () => {
    setBurstCount((c) => c + 1);
    onCheckInStop();
  };

  const cardSurfaceClass =
    contentState.timeOfDayTheme === 'night'
      ? 'bg-[#17161d] text-white border-white/10'
      : contentState.timeOfDayTheme === 'morning'
        ? 'bg-gradient-to-br from-[#fffaf5] via-white to-[#ffefe2] text-[#1d1b19] border-[#e0c0b1]/60'
        : 'bg-white text-[#1d1b19] border-[#e0c0b1]/55';

  const isDarkTheme = contentState.timeOfDayTheme === 'night';

  return (
    <motion.section
      id="karvaan-today-card"
      initial={
        reducedMotion
          ? { opacity: 0 }
          : { opacity: 0, y: -12, scale: 0.98 }
      }
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={
        reducedMotion ? { duration: 0.2 } : HANDOFF_SPRING
      }
      aria-label={`Today trip card for ${contentState.destinationName}`}
      className={`relative rounded-3xl border p-5 md:p-6 ambient-shadow space-y-4 overflow-hidden ${cardSurfaceClass}`}
      style={{
        boxShadow: heroHandoffActive
          ? `0 0 0 2px ${tagAccent.hex}, 0 20px 44px rgba(29,27,25,0.14)`
          : undefined,
      }}
    >
      {/* Subtle 0 -> 20px Backdrop Blur Hand-off Wash */}
      <AnimatePresence>
        {heroHandoffActive && !reducedMotion && (
          <motion.div
            initial={{ opacity: 0, backdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(20px)' }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-3xl bg-[#ff7a1a]/[0.06]"
          />
        )}
      </AnimatePresence>

      {/* Once-only Live Activities disabled in iOS Settings prompt */}
      {showEnableLiveActivitiesPrompt && (
        <div className="relative z-10 rounded-2xl bg-[#fff3e6] text-[#5e2700] border border-[#ffb68e] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <p className="text-xs font-medium">
            Live Activities are turned off in iOS Settings. Turn them on to pin
            your next stop on the Dynamic Island.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEnableLiveActivities}
              className="min-h-[36px] px-3.5 rounded-full bg-[#ff7a1a] text-white text-xs font-bold cursor-pointer"
            >
              Enable
            </button>
            <button
              type="button"
              onClick={onDismissLiveActivityPrompt}
              className="min-h-[36px] px-3 rounded-full bg-white text-[#5e2700] text-xs font-semibold cursor-pointer"
            >
              Not now
            </button>
          </div>
        </div>
      )}

      {/* Header Row */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-3 h-3 rounded-full shrink-0 ${
              pulseAllowed ? 'animate-pulse' : ''
            }`}
            style={{ backgroundColor: isAlert ? '#F59E0B' : tagAccent.hex }}
          />
          <span
            className={`text-xs font-bold uppercase tracking-wider tabular-nums ${
              isDarkTheme ? 'text-white/75' : 'text-[#9c4500]'
            }`}
          >
            Today · Day {contentState.dayNumber} of {contentState.totalDays} ·{' '}
            {contentState.destinationName}
          </span>
          {contentState.isOffline && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500 text-[11px] font-bold">
              <CloudOff size={11} />
              Offline
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-xs font-semibold tabular-nums ${
              isDarkTheme ? 'text-white/70' : 'text-[#584236]'
            }`}
          >
            {contentState.weatherLabel} · {contentState.localTimeStr}
          </span>
          <button
            type="button"
            onClick={onOpenSurfacesDrawer}
            className={`min-h-[36px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              isDarkTheme
                ? 'bg-white/10 hover:bg-white/15 text-white'
                : 'bg-[#f9f2ef] hover:bg-[#f3ede9] text-[#584236]'
            }`}
          >
            <Layers size={13} />
            <span>Surfaces</span>
          </button>
          <button
            type="button"
            onClick={onHideForToday}
            aria-label="Hide Today Card for today"
            title="Hide for today"
            className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              isDarkTheme
                ? 'bg-white/10 hover:bg-white/15 text-white/75'
                : 'bg-[#f9f2ef] hover:bg-[#f3ede9] text-[#584236]'
            }`}
          >
            <EyeOff size={14} />
          </button>
        </div>
      </div>

      {/* PRE-MORNING WAIT STATE */}
      {isPreMorning && (
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold">
              Ready for Day {contentState.dayNumber} in{' '}
              {contentState.destinationName}?
            </h2>
            <p
              className={`text-sm ${
                isDarkTheme ? 'text-white/75' : 'text-[#584236]'
              }`}
            >
              Dynamic Island starts automatically at your morning window or
              first stop departure. Tap below to start early.
            </p>
          </div>
          <button
            type="button"
            onClick={onStartDay}
            className="min-h-[44px] px-5 rounded-full text-white text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer active:scale-[0.96] transition-transform"
            style={{ backgroundColor: tagAccent.hex }}
          >
            <Sun size={16} />
            <span>Start my day</span>
          </button>
        </div>
      )}

      {/* ALERT STATE */}
      {!isPreMorning && isAlert && contentState.alert && (
        <div className="relative z-10 rounded-2xl bg-amber-500/15 border border-amber-400/50 p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              size={20}
              className="text-amber-500 shrink-0 mt-0.5"
            />
            <div>
              <h2 className="font-display text-lg font-bold">
                {contentState.alert.message}
              </h2>
              <p
                className={`text-xs mt-0.5 ${
                  isDarkTheme ? 'text-white/80' : 'text-[#584236]'
                }`}
              >
                Swap in a nearby open spot without losing the rest of your day.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSeeAlternatives(contentState.alert?.stopId)}
              className="min-h-[44px] px-5 rounded-full bg-amber-500 hover:bg-amber-400 text-[#1d1b19] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform"
            >
              <RefreshCw size={14} />
              <span>See alternatives</span>
            </button>
            <button
              type="button"
              onClick={onDismissAlert}
              className={`min-h-[44px] px-4 rounded-full text-xs font-semibold cursor-pointer ${
                isDarkTheme
                  ? 'bg-white/10 text-white'
                  : 'bg-white text-[#584236] border border-[#e0c0b1]/60'
              }`}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* END OF DAY STATE */}
      {!isPreMorning && !isAlert && isEndOfDay && (
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold">
              Day {contentState.dayNumber} complete
            </h2>
            <p
              className={`text-sm tabular-nums ${
                isDarkTheme ? 'text-white/75' : 'text-[#584236]'
              }`}
            >
              {contentState.completedCount} of {contentState.totalStopsCount}{' '}
              stops checked in. Review your passport stamps or rest up for
              tomorrow.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onShareTripSummary && (
              <button
                type="button"
                onClick={onShareTripSummary}
                className={`min-h-[44px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform ${
                  isDarkTheme
                    ? 'bg-white/15 hover:bg-white/25 text-white'
                    : 'bg-[#1d1b19] hover:bg-[#383330] text-white'
                }`}
              >
                <Share2 size={14} />
                <span>Share Card</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPassport}
              className="min-h-[44px] px-5 rounded-full text-white text-sm font-bold inline-flex items-center gap-2 shrink-0 cursor-pointer active:scale-[0.96] transition-transform"
              style={{ backgroundColor: tagAccent.hex }}
            >
              <Sparkles size={16} />
              <span>Open Passport</span>
            </button>
          </div>
        </div>
      )}

      {/* FREE DAY STATE */}
      {!isPreMorning && !isAlert && isFreeDay && (
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold">
              Free day in {contentState.destinationName}
            </h2>
            <p
              className={`text-sm ${
                isDarkTheme ? 'text-white/75' : 'text-[#584236]'
              }`}
            >
              {contentState.tribeTip}
            </p>
          </div>
          <button
            type="button"
            onClick={onExploreNearby}
            className="min-h-[44px] px-5 rounded-full text-white text-sm font-bold inline-flex items-center gap-2 shrink-0 cursor-pointer active:scale-[0.96] transition-transform"
            style={{ backgroundColor: tagAccent.hex }}
          >
            <Compass size={16} />
            <span>Find nearby</span>
          </button>
        </div>
      )}

      {/* ACTIVE / ARRIVAL MAIN STOP BODY */}
      {!isPreMorning &&
        !isAlert &&
        !isEndOfDay &&
        !isFreeDay &&
        contentState.nextStop && (
          <div className="relative z-10 space-y-4">
            {isArrival && (
              <div
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
                style={{
                  backgroundColor: tagAccent.softBg,
                  color: isDarkTheme ? '#FFFFFF' : tagAccent.hex,
                }}
              >
                <MapPin size={13} />
                <span>You&apos;re here. Check in?</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl md:text-2xl font-bold tracking-tight">
                    {contentState.nextStop.title}
                  </h2>
                  {contentState.simultaneousCount > 1 && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                        isDarkTheme
                          ? 'bg-white/15 text-white'
                          : 'bg-[#f9f2ef] text-[#9c4500]'
                      }`}
                    >
                      +{contentState.simultaneousCount - 1} more
                    </span>
                  )}
                </div>
                <p
                  className={`text-xs md:text-sm tabular-nums ${
                    isDarkTheme ? 'text-white/70' : 'text-[#584236]'
                  }`}
                >
                  {contentState.nextStop.time} ·{' '}
                  {contentState.openingHoursLabel}
                </p>
              </div>

              {contentState.locationEnabled &&
              contentState.etaLabel &&
              contentState.distanceLabel ? (
                <div
                  className={`px-3.5 py-2 rounded-2xl shrink-0 tabular-nums ${
                    isDarkTheme ? 'bg-white/10' : 'bg-[#f9f2ef]'
                  }`}
                >
                  <p className="text-sm font-bold">{contentState.etaLabel}</p>
                  <p
                    className={`text-[11px] ${
                      isDarkTheme ? 'text-white/65' : 'text-[#584236]'
                    }`}
                  >
                    {contentState.distanceLabel} away
                  </p>
                </div>
              ) : (
                <span
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 ${
                    isDarkTheme
                      ? 'bg-white/10 text-white/75'
                      : 'bg-[#f9f2ef] text-[#584236]'
                  }`}
                >
                  Location off · Manual check-in
                </span>
              )}
            </div>

            {/* Mini-timeline dots + Running late prompt */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {contentState.timelineDots.map((dot) => {
                  if (dot.status === 'done') {
                    return (
                      <span
                        key={dot.stopId}
                        title={`${dot.title} · Done`}
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: tagAccent.hex }}
                      />
                    );
                  }
                  if (dot.status === 'next') {
                    return (
                      <span
                        key={dot.stopId}
                        title={`${dot.title} · Next`}
                        className={`w-3.5 h-3.5 rounded-full ring-2 ${
                          isDarkTheme ? 'ring-white' : 'ring-[#1d1b19]'
                        } ${pulseAllowed ? 'animate-pulse' : ''}`}
                        style={{ backgroundColor: tagAccent.hex }}
                      />
                    );
                  }
                  if (dot.status === 'skipped') {
                    return (
                      <span
                        key={dot.stopId}
                        title={`${dot.title} · Skipped`}
                        className={`w-3 h-3 rounded-full border border-dashed ${
                          isDarkTheme
                            ? 'border-white/50'
                            : 'border-[#8c7264]'
                        }`}
                      />
                    );
                  }
                  return (
                    <span
                      key={dot.stopId}
                      title={`${dot.title} · Upcoming`}
                      className={`w-3 h-3 rounded-full border ${
                        isDarkTheme ? 'border-white/45' : 'border-[#8c7264]'
                      }`}
                    />
                  );
                })}
                <span
                  className={`text-xs font-semibold tabular-nums ml-1 ${
                    isDarkTheme ? 'text-white/75' : 'text-[#584236]'
                  }`}
                >
                  {contentState.completedCount} of {contentState.totalStopsCount}{' '}
                  stops
                  {contentState.totalStopsCount > 0
                    ? ` · ${Math.round(
                        (contentState.completedCount /
                          contentState.totalStopsCount) *
                          100
                      )}%`
                    : ''}
                </span>
              </div>

              {contentState.runningLate && (
                <button
                  type="button"
                  onClick={() => onSeeAlternatives(contentState.nextStop?.id)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-500 cursor-pointer"
                >
                  <Clock size={13} />
                  <span>Running late? Reroute day</span>
                </button>
              )}
            </div>

            {/* Lightweight Static Map Preview (swaps to interactive on tap) */}
            {nextStopCoord && (
              <TravelMap
                id={`today-static-${contentState.tripId}-d${contentState.dayNumber}`}
                mode="static"
                snapshotKey={`today_${contentState.tripId}_${contentState.dayNumber}_${contentState.nextStop.id}`}
                heightClassName="h-[132px]"
                center={nextStopCoord}
                zoom={14}
                markers={staticPreviewMarkers}
                isOffline={contentState.isOffline}
                reducedMotion={reducedMotion}
                themeMode={isDarkTheme ? 'dark' : 'light'}
                onMapPress={onOpenInteractiveMap || onNavigateStop}
                overlayBottomLeft={
                  <span className="px-2.5 py-1 rounded-full bg-white/92 text-[#1d1b19] text-[10px] font-semibold shadow-xs border border-[#e0c0b1]/45">
                    Tap for interactive route map
                  </span>
                }
              />
            )}

            {/* Single Tribe Tip */}
            <p
              className={`text-xs md:text-sm rounded-2xl px-3.5 py-2.5 ${
                isDarkTheme
                  ? 'bg-white/[0.07] text-white/85'
                  : 'bg-[#f9f2ef] text-[#584236]'
              }`}
            >
              {contentState.tribeTip}
            </p>

            {/* Primary Actions (>= 44px touch targets) */}
            <div className="flex flex-wrap items-center gap-2.5 relative">
              <button
                type="button"
                onClick={onNavigateStop}
                className={`min-h-[44px] px-4 rounded-full text-xs md:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform ${
                  isDarkTheme
                    ? 'bg-white/12 hover:bg-white/18 text-white'
                    : 'bg-[#f9f2ef] hover:bg-[#f3ede9] text-[#1d1b19]'
                }`}
              >
                <Navigation size={15} />
                <span>Navigate</span>
              </button>

              <button
                type="button"
                onClick={triggerCheckIn}
                className="min-h-[44px] px-5 rounded-full text-white text-xs md:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform shadow-sm"
                style={{ backgroundColor: tagAccent.hex }}
              >
                <Check size={16} strokeWidth={2.5} />
                <span>Check in</span>
              </button>

              <button
                type="button"
                onClick={onSkipStop}
                className={`min-h-[44px] px-4 rounded-full text-xs md:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform ${
                  isDarkTheme
                    ? 'bg-white/10 hover:bg-white/15 text-white/80'
                    : 'bg-white hover:bg-[#f9f2ef] text-[#584236] border border-[#e0c0b1]/60'
                }`}
              >
                <SkipForward size={15} />
                <span>Skip</span>
              </button>

              <AnimatePresence>
                {burstCount > 0 && !reducedMotion && (
                  <motion.span
                    key={burstCount}
                    initial={{ opacity: 1, y: 0, scale: 0.7 }}
                    animate={{ opacity: 0, y: -22, scale: 1.25 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.5 }}
                    aria-hidden="true"
                    className="pointer-events-none ml-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white"
                    style={{ backgroundColor: tagAccent.hex }}
                  >
                    +1
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>
        )}
    </motion.section>
  );
};
