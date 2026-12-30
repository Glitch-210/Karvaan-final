import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudOff,
  Compass,
  ExternalLink,
  Layers,
  MapPin,
  Minimize2,
  Navigation,
  RefreshCw,
  SkipForward,
  Sparkles,
  Timer,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  LiveActivityContentState,
  TOP_TAG_ACCENTS,
} from '../utils/liveActivityEngine';

interface DynamicIslandCompanionProps {
  visible: boolean;
  contentState: LiveActivityContentState | null;
  reducedMotionOverride?: boolean;
  onNavigateStop: () => void;
  onCheckInStop: () => void;
  onSkipStop: () => void;
  onSeeAlternatives: (stopId?: string) => void;
  onExploreNearby: () => void;
  onOpenTodayCardHandoff: () => void;
  onOpenSurfacesPreview: () => void;
  onViewPassport: () => void;
  onHideForToday: () => void;
  onDismissAlert: () => void;
}

const ISLAND_SPRING = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 24,
  mass: 1,
};

export const DynamicIslandCompanion: React.FC<DynamicIslandCompanionProps> = ({
  visible,
  contentState,
  reducedMotionOverride = false,
  onNavigateStop,
  onCheckInStop,
  onSkipStop,
  onSeeAlternatives,
  onExploreNearby,
  onOpenTodayCardHandoff,
  onOpenSurfacesPreview,
  onViewPassport,
  onHideForToday,
  onDismissAlert,
}) => {
  const osReducedMotion = useReducedMotion();
  const reducedMotion = Boolean(reducedMotionOverride || osReducedMotion);
  const location = useLocation();
  const isItineraries = location.pathname.startsWith('/itineraries');

  const [islandPresentation, setIslandPresentation] = useState<
    'compact' | 'minimal' | 'expanded'
  >('compact');
  const [checkInBurstKey, setCheckInBurstKey] = useState(0);
  const lastAlertStopIdRef = useRef<string | null>(null);
  const alertStopId = contentState?.alert?.stopId ?? null;

  // Auto-expand when an Alert arrives for a stop
  useEffect(() => {
    if (!alertStopId) {
      lastAlertStopIdRef.current = null;
      return;
    }
    if (alertStopId !== lastAlertStopIdRef.current) {
      lastAlertStopIdRef.current = alertStopId;
      setIslandPresentation('expanded');
    }
  }, [alertStopId]);

  if (!visible || !contentState) {
    return null;
  }

  const tagAccent = TOP_TAG_ACCENTS[contentState.topTag];
  const isAlert = contentState.mode === 'alert' && Boolean(contentState.alert);
  const isArrival = contentState.mode === 'arrival';
  const isEndOfDay = contentState.mode === 'end_of_day';
  const isFreeDay = contentState.mode === 'free_day';
  const pulseAllowed = !reducedMotion && !contentState.lowPowerMode;

  const themeBackground =
    isAlert
      ? 'linear-gradient(155deg, #271a07 0%, #110d06 60%, #0b0b0d 100%)'
      : contentState.timeOfDayTheme === 'morning'
        ? 'linear-gradient(155deg, #1b1410 0%, #0d0c0c 60%, #09090b 100%)'
        : contentState.timeOfDayTheme === 'night'
          ? 'linear-gradient(155deg, #111322 0%, #0a0b12 65%, #070709 100%)'
          : 'linear-gradient(155deg, #151518 0%, #0b0b0d 65%, #08080a 100%)';

  const handleTriggerCheckIn = () => {
    setCheckInBurstKey((k) => k + 1);
    onCheckInStop();
  };

  const endMins = Math.floor(contentState.endOfDaySecondsRemaining / 60);
  const endSecs = String(contentState.endOfDaySecondsRemaining % 60).padStart(
    2,
    '0'
  );

  const compactTitle = isAlert
    ? contentState.alert?.stopTitle || 'Stop Closed'
    : isEndOfDay
      ? 'Day complete'
      : isFreeDay
        ? `Free day · ${contentState.destinationName}`
        : isArrival
          ? `Arrived · ${contentState.nextStop?.title || 'Stop'}`
          : contentState.nextStop?.title || contentState.destinationName;

  const compactTrailing = isAlert
    ? 'Closed'
    : isEndOfDay
      ? `${contentState.completedCount}/${contentState.totalStopsCount}`
      : isFreeDay
        ? 'Nearby'
        : isArrival
          ? 'Check in'
          : contentState.isOffline
            ? 'Offline'
            : contentState.etaLabel ||
              contentState.nextStop?.time ||
              `Day ${contentState.dayNumber}`;

  const transitionSpec = reducedMotion
    ? { duration: 0.2, ease: 'easeOut' as const }
    : ISLAND_SPRING;

  return (
    <div
      className={`fixed bottom-[84px] left-4 right-auto md:bottom-auto md:left-0 md:right-0 z-50 flex md:justify-center md:px-3 pointer-events-none no-print ${
        isItineraries ? 'md:top-[2px]' : 'md:top-2'
      }`}
    >
      <motion.div
        transition={transitionSpec}
        role="region"
        aria-label={contentState.voiceOverSummary}
        style={{
          background: themeBackground,
          boxShadow: isAlert
            ? '0 16px 40px rgba(245, 158, 11, 0.25), 0 0 0 1px rgba(245, 158, 11, 0.45)'
            : isArrival
              ? `0 16px 40px ${tagAccent.glow}, 0 0 0 1px ${tagAccent.hex}`
              : '0 14px 36px rgba(0, 0, 0, 0.36), 0 0 0 1px rgba(255, 255, 255, 0.12)',
        }}
        className={`pointer-events-auto text-white overflow-hidden relative transition-all duration-300 ease-out ${
          islandPresentation === 'minimal'
            ? 'w-10 h-10 rounded-full flex items-center justify-center'
            : islandPresentation === 'compact'
              ? 'h-10 min-w-0 max-w-[calc(100vw-10.25rem)] md:min-w-[216px] md:max-w-[340px] rounded-full px-3 flex items-center justify-between gap-2'
              : 'w-full max-w-[calc(100vw-2rem)] md:max-w-[392px] rounded-[30px] p-4'
        }`}
      >
        {/* +1 Check-in Particle Burst */}
        <AnimatePresence>
          {checkInBurstKey > 0 && !reducedMotion && (
            <motion.div
              key={checkInBurstKey}
              initial={{ opacity: 1, scale: 0.6 }}
              animate={{ opacity: 0, scale: 1.45, y: -16 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
              aria-hidden="true"
              className="pointer-events-none absolute top-3 right-6 z-20 px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white"
              style={{ backgroundColor: tagAccent.hex }}
            >
              +1 Stamp
            </motion.div>
          )}
        </AnimatePresence>

        {/* MINIMAL PRESENTATION */}
        {islandPresentation === 'minimal' && (
          <button
            type="button"
            onClick={() => setIslandPresentation('expanded')}
            aria-label={`Expand ${contentState.destinationName} live trip pill`}
            className="w-full h-full flex items-center justify-center relative cursor-pointer active:scale-[0.96] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
          >
            <span
              className={`w-3.5 h-3.5 rounded-full ${
                pulseAllowed ? 'animate-pulse' : ''
              }`}
              style={{
                backgroundColor: isAlert ? '#F59E0B' : tagAccent.hex,
                boxShadow: `0 0 10px ${isAlert ? '#F59E0B' : tagAccent.hex}`,
              }}
            />
          </button>
        )}

        {/* COMPACT PRESENTATION */}
        {islandPresentation === 'compact' && (
          <button
            type="button"
            onClick={() => setIslandPresentation('expanded')}
            aria-expanded={false}
            className="w-full h-full flex items-center justify-between gap-2 text-left cursor-pointer active:scale-[0.96] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-full"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="relative flex items-center justify-center w-5 h-5 rounded-full shrink-0 bg-white/10">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    pulseAllowed ? 'animate-pulse' : ''
                  }`}
                  style={{
                    backgroundColor: isAlert ? '#F59E0B' : tagAccent.hex,
                  }}
                />
              </span>
              <span className="text-[12px] font-semibold tracking-tight text-white truncate">
                {compactTitle}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className="text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: isAlert
                    ? 'rgba(245, 158, 11, 0.22)'
                    : tagAccent.softBg,
                  color: isAlert ? '#FCD34D' : '#FFFFFF',
                }}
              >
                {compactTrailing}
              </span>
              <ChevronDown size={14} className="text-white/60" />
            </div>
          </button>
        )}

        {/* EXPANDED PRESENTATION */}
        {islandPresentation === 'expanded' && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0.2 : 0.25 }}
            className="space-y-3"
          >
            {/* Top Status Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    pulseAllowed ? 'animate-pulse' : ''
                  }`}
                  style={{
                    backgroundColor: isAlert ? '#F59E0B' : tagAccent.hex,
                  }}
                />
                <span className="text-[11px] font-semibold text-white/75 truncate tabular-nums">
                  Day {contentState.dayNumber} of {contentState.totalDays} ·{' '}
                  {contentState.destinationName}
                </span>
                {contentState.isOffline && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] font-semibold text-amber-300 shrink-0">
                    <CloudOff size={10} />
                    Offline
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <span className="text-[11px] font-medium text-white/65 tabular-nums mr-1">
                  {contentState.weatherLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setIslandPresentation('minimal')}
                  aria-label="Minimize to dot"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white/75 cursor-pointer active:scale-[0.96] transition-transform"
                >
                  <Minimize2 size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setIslandPresentation('compact')}
                  aria-label="Collapse Live Activity"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white/75 cursor-pointer active:scale-[0.96] transition-transform"
                >
                  <ChevronUp size={15} />
                </button>
              </div>
            </div>

            {/* ALERT MODE */}
            {isAlert && contentState.alert && (
              <div className="rounded-2xl bg-amber-500/15 border border-amber-400/35 p-3 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    size={18}
                    className="text-amber-300 shrink-0 mt-0.5"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-white leading-snug">
                      {contentState.alert.message}
                    </p>
                    <p className="text-[12px] text-amber-100/80 mt-0.5">
                      Rearrange your route with an indoor or nearby option.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIslandPresentation('compact');
                      onSeeAlternatives(contentState.alert?.stopId);
                    }}
                    className="flex-1 min-h-[44px] px-3.5 rounded-full bg-amber-400 hover:bg-amber-300 text-[#1d1b19] text-[13px] font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform"
                  >
                    <RefreshCw size={14} />
                    <span>See alternatives</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDismissAlert}
                    className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/15 text-white text-[13px] font-semibold cursor-pointer active:scale-[0.96] transition-transform"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {/* END OF DAY MODE */}
            {!isAlert && isEndOfDay && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-[17px] font-bold text-white">
                      Day complete
                    </h3>
                    <p className="text-[12px] text-white/70 tabular-nums">
                      {contentState.completedCount} of{' '}
                      {contentState.totalStopsCount} stops checked in
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold text-white/80 tabular-nums">
                    <Timer size={12} />
                    Ends in {endMins}:{endSecs}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIslandPresentation('compact');
                      onViewPassport();
                    }}
                    className="flex-1 min-h-[44px] rounded-full text-white text-[13px] font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform"
                    style={{ backgroundColor: tagAccent.hex }}
                  >
                    <Sparkles size={14} />
                    <span>View Passport</span>
                  </button>
                  <button
                    type="button"
                    onClick={onHideForToday}
                    className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/15 text-white/85 text-[13px] font-semibold cursor-pointer active:scale-[0.96] transition-transform"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}

            {/* FREE DAY MODE */}
            {!isAlert && isFreeDay && (
              <div className="space-y-3">
                <div>
                  <h3 className="font-display text-[17px] font-bold text-white">
                    Free day in {contentState.destinationName}
                  </h3>
                  <p className="text-[12px] text-white/70 mt-0.5">
                    {contentState.tribeTip}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIslandPresentation('compact');
                      onExploreNearby();
                    }}
                    className="flex-1 min-h-[44px] rounded-full text-white text-[13px] font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform"
                    style={{ backgroundColor: tagAccent.hex }}
                  >
                    <Compass size={15} />
                    <span>Find nearby</span>
                  </button>
                  <button
                    type="button"
                    onClick={onHideForToday}
                    className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/15 text-white/85 text-[13px] font-semibold cursor-pointer active:scale-[0.96] transition-transform"
                  >
                    Hide today
                  </button>
                </div>
              </div>
            )}

            {/* ACTIVE OR ARRIVAL MODE */}
            {!isAlert && !isEndOfDay && !isFreeDay && contentState.nextStop && (
              <>
                <div className="space-y-1.5">
                  {isArrival && (
                    <div
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold"
                      style={{
                        backgroundColor: tagAccent.softBg,
                        color: '#FFFFFF',
                      }}
                    >
                      <MapPin size={12} style={{ color: tagAccent.hex }} />
                      <span>You&apos;re here. Check in?</span>
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-[17px] font-bold text-white truncate">
                          {contentState.nextStop.title}
                        </h3>
                        {contentState.simultaneousCount > 1 && (
                          <span className="text-[11px] font-bold text-white/80 bg-white/12 px-2 py-0.5 rounded-full shrink-0 tabular-nums">
                            +{contentState.simultaneousCount - 1} more
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-white/70 mt-0.5 tabular-nums">
                        {contentState.nextStop.time} ·{' '}
                        {contentState.openingHoursLabel}
                      </p>
                    </div>

                    {contentState.locationEnabled &&
                    contentState.etaLabel &&
                    contentState.distanceLabel ? (
                      <div className="text-right shrink-0">
                        <p className="text-[14px] font-bold text-white tabular-nums">
                          {contentState.etaLabel}
                        </p>
                        <p className="text-[11px] text-white/60 tabular-nums">
                          {contentState.distanceLabel}
                        </p>
                      </div>
                    ) : (
                      <span className="text-[11px] text-white/55 shrink-0 pt-0.5">
                        Manual
                      </span>
                    )}
                  </div>
                </div>

                {/* Mini Timeline Dots (Done = filled, Next = pulsing 1.2s, Upcoming = hollow, Skipped = dashed) */}
                <div className="flex items-center justify-between gap-2 py-1">
                  <div
                    className="flex items-center gap-1.5"
                    aria-label={`${contentState.completedCount} of ${contentState.totalStopsCount} stops completed`}
                  >
                    {contentState.timelineDots.map((dot) => {
                      if (dot.status === 'done') {
                        return (
                          <span
                            key={dot.stopId}
                            title={`${dot.title} (Visited)`}
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: tagAccent.hex }}
                          />
                        );
                      }
                      if (dot.status === 'next') {
                        return (
                          <span
                            key={dot.stopId}
                            title={`${dot.title} (Next)`}
                            className={`w-3 h-3 rounded-full ring-2 ring-white ${
                              pulseAllowed ? 'animate-pulse' : ''
                            }`}
                            style={{ backgroundColor: tagAccent.hex }}
                          />
                        );
                      }
                      if (dot.status === 'skipped') {
                        return (
                          <span
                            key={dot.stopId}
                            title={`${dot.title} (Skipped)`}
                            className="w-2.5 h-2.5 rounded-full border border-dashed border-white/50"
                          />
                        );
                      }
                      return (
                        <span
                          key={dot.stopId}
                          title={`${dot.title} (Upcoming)`}
                          className="w-2.5 h-2.5 rounded-full border border-white/45"
                        />
                      );
                    })}
                    <span className="text-[11px] text-white/65 ml-1 tabular-nums">
                      {contentState.completedCount}/{contentState.totalStopsCount}
                    </span>
                  </div>

                  {contentState.runningLate && (
                    <button
                      type="button"
                      onClick={() => {
                        setIslandPresentation('compact');
                        onSeeAlternatives(contentState.nextStop?.id);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      <Clock size={11} />
                      <span>Running late?</span>
                    </button>
                  )}
                </div>

                {/* Single Tribe Tip */}
                <p className="text-[11.5px] text-white/75 leading-snug bg-white/[0.06] rounded-xl px-3 py-2">
                  {contentState.tribeTip}
                </p>

                {/* Primary Actions (>= 44px touch targets) */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={onNavigateStop}
                    className="min-h-[44px] rounded-full bg-white/12 hover:bg-white/18 text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform"
                  >
                    <Navigation size={13} />
                    <span>Navigate</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTriggerCheckIn}
                    className="min-h-[44px] rounded-full text-white text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform shadow-sm"
                    style={{ backgroundColor: tagAccent.hex }}
                  >
                    <Check size={14} strokeWidth={2.5} />
                    <span>Check in</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSkipStop}
                    className="min-h-[44px] rounded-full bg-white/10 hover:bg-white/16 text-white/85 text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.96] transition-transform"
                  >
                    <SkipForward size={13} />
                    <span>Skip</span>
                  </button>
                </div>
              </>
            )}

            {/* Footer Controls: Hero Hand-Off to Today Card + Surfaces Studio */}
            <div className="flex items-center justify-between pt-1 border-t border-white/10 text-[11px] text-white/65">
              <button
                type="button"
                onClick={() => {
                  setIslandPresentation('compact');
                  onOpenTodayCardHandoff();
                }}
                className="inline-flex items-center gap-1 hover:text-white font-semibold cursor-pointer py-1"
              >
                <ExternalLink size={12} />
                <span>Open Today Card</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIslandPresentation('compact');
                  onOpenSurfacesPreview();
                }}
                className="inline-flex items-center gap-1 hover:text-white font-semibold cursor-pointer py-1"
              >
                <Layers size={12} />
                <span>All Surfaces</span>
              </button>
            </div>
          </motion.div>
        )}
      </motion.div>
    </div>
  );
};
