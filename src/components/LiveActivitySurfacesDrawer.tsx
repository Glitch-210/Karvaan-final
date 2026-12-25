import {
  BatteryCharging,
  Calendar,
  Check,
  Compass,
  Layers,
  MapPin,
  Navigation,
  RefreshCw,
  SkipForward,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { SavedItinerary } from '../types/karvaan';
import {
  addDaysYYYYMMDD,
  COMMON_TRIP_TIMEZONES,
  LiveActivityEvaluation,
  LiveActivitySettings,
  TOP_TAG_ACCENTS,
} from '../utils/liveActivityEngine';

interface LiveActivitySurfacesDrawerProps {
  open: boolean;
  evaluation: LiveActivityEvaluation;
  settings: LiveActivitySettings;
  itineraries: SavedItinerary[];
  onClose: () => void;
  onUpdateSettings: (patch: Partial<LiveActivitySettings>) => void;
  onSetItineraryDates: (
    itineraryId: string,
    startDate: string,
    endDate: string,
    timezone: string
  ) => void;
  onNavigateStop: () => void;
  onCheckInStop: () => void;
  onSkipStop: () => void;
  onSeeAlternatives: (stopId?: string) => void;
  onOpenPlanTrip: () => void;
}

type DrawerTab = 'surfaces' | 'schedule';

export const LiveActivitySurfacesDrawer: React.FC<
  LiveActivitySurfacesDrawerProps
> = ({
  open,
  evaluation,
  settings,
  itineraries,
  onClose,
  onUpdateSettings,
  onSetItineraryDates,
  onNavigateStop,
  onCheckInStop,
  onSkipStop,
  onSeeAlternatives,
  onOpenPlanTrip,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('surfaces');
  const [selectedItinId, setSelectedItinId] = useState<string>(
    () => evaluation.activeItinerary?.id || itineraries[0]?.id || ''
  );

  const targetItin = useMemo(
    () =>
      itineraries.find((it) => it.id === selectedItinId) ||
      evaluation.activeItinerary ||
      itineraries[0] ||
      null,
    [itineraries, selectedItinId, evaluation.activeItinerary]
  );

  if (!open) return null;

  const { contentState, beforeTripWidget, todayLocalDateDefault } = evaluation;
  const tagAccent = contentState
    ? TOP_TAG_ACCENTS[contentState.topTag]
    : TOP_TAG_ACCENTS.Adventure;

  const isAlert = contentState?.mode === 'alert' && Boolean(contentState.alert);
  const isArrival = contentState?.mode === 'arrival';
  const isEndOfDay = contentState?.mode === 'end_of_day';
  const isFreeDay = contentState?.mode === 'free_day';

  const nextStopTitle = contentState
    ? isAlert
      ? contentState.alert?.message || 'Stop closed'
      : isEndOfDay
        ? 'Day complete'
        : isFreeDay
          ? `Free day in ${contentState.destinationName}`
          : contentState.nextStop?.title || contentState.destinationName
    : beforeTripWidget.title;

  const progressRatio =
    contentState && contentState.totalStopsCount > 0
      ? Math.round(
          (contentState.completedCount / contentState.totalStopsCount) * 100
        )
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Today Widget Surfaces & Trip Schedule"
    >
      <div className="w-full max-w-2xl max-h-[90dvh] bg-[#fef8f4] text-[#1d1b19] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#e0c0b1]/60 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="px-5 py-4 bg-white border-b border-[#e0c0b1]/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-full bg-[#1d1b19] text-white flex items-center justify-center shrink-0">
              <Layers size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold truncate">
                Today Widget · All Surfaces
              </h2>
              <p className="text-xs text-[#584236] truncate">
                {contentState
                  ? `${contentState.destinationName} · Day ${contentState.dayNumber} · ${contentState.timezone}`
                  : beforeTripWidget.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close surfaces preview"
            className="w-11 h-11 rounded-full bg-[#f9f2ef] hover:bg-[#f3ede9] flex items-center justify-center text-[#1d1b19] cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </header>

        {/* Sub-Navigation */}
        <div className="px-5 pt-3 pb-2.5 bg-white border-b border-[#e0c0b1]/30 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              { id: 'surfaces', label: 'Lock Screen & Widgets' },
              { id: 'schedule', label: 'Trip Dates & Settings' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-4 rounded-full text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#1d1b19] text-white'
                  : 'bg-[#f9f2ef] text-[#584236] hover:bg-[#f3ede9]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'surfaces' && (
            <>
              {/* 1. Lock-Screen Live Banner */}
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#1d1b19]">
                    1. Lock-Screen Live Banner
                  </h3>
                  <span className="text-[11px] font-semibold text-[#584236] whitespace-nowrap">
                    Live updates on lock screen
                  </span>
                </div>

                {contentState && evaluation.islandVisible ? (
                  <div
                    className="rounded-3xl p-4 text-white shadow-lg border border-white/15 space-y-3"
                    style={{
                      background: isAlert
                        ? 'linear-gradient(135deg, #2b1d08 0%, #120d06 100%)'
                        : contentState.timeOfDayTheme === 'night'
                          ? 'linear-gradient(135deg, #131628 0%, #090a12 100%)'
                          : 'linear-gradient(135deg, #1d1b19 0%, #100f0e 100%)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{
                            backgroundColor: isAlert
                              ? '#F59E0B'
                              : tagAccent.hex,
                          }}
                        />
                        Karvaan · Day {contentState.dayNumber}/
                        {contentState.totalDays} · {contentState.destinationName}
                      </span>
                      <span className="tabular-nums">
                        {contentState.weatherLabel}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-display text-base font-bold truncate">
                          {nextStopTitle}
                        </p>
                        <p className="text-xs text-white/70 mt-0.5 tabular-nums">
                          {isAlert
                            ? 'Tap See alternatives to reroute'
                            : isArrival
                              ? "You're here. Check in for passport stamp."
                              : isEndOfDay
                                ? `${contentState.completedCount} of ${contentState.totalStopsCount} stops visited`
                                : `${contentState.nextStop?.time || ''} · ${contentState.openingHoursLabel}`}
                        </p>
                      </div>
                      {contentState.locationEnabled &&
                        contentState.etaLabel &&
                        !isEndOfDay &&
                        !isFreeDay && (
                          <div className="text-right shrink-0 tabular-nums">
                            <p className="text-sm font-bold">
                              {contentState.etaLabel}
                            </p>
                            <p className="text-[11px] text-white/60">
                              {contentState.distanceLabel}
                            </p>
                          </div>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isAlert ? (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSeeAlternatives(contentState.alert?.stopId);
                          }}
                          className="min-h-[44px] px-4 rounded-full bg-amber-400 text-[#1d1b19] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <RefreshCw size={13} />
                          <span>See alternatives</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={onNavigateStop}
                            className="min-h-[44px] px-4 rounded-full bg-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Navigation size={13} />
                            <span>Navigate</span>
                          </button>
                          <button
                            type="button"
                            onClick={onCheckInStop}
                            className="min-h-[44px] px-4 rounded-full text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            style={{ backgroundColor: tagAccent.hex }}
                          >
                            <Check size={13} />
                            <span>Check in</span>
                          </button>
                          <button
                            type="button"
                            onClick={onSkipStop}
                            className="min-h-[44px] px-4 rounded-full bg-white/10 text-white/85 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <SkipForward size={13} />
                            <span>Skip</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white border border-[#e0c0b1]/50 p-4 text-xs text-[#584236]">
                    Your lock-screen live banner appears automatically during an
                    active trip.
                  </div>
                )}
              </section>

              {/* 2. Home-Screen Widgets (Small & Medium) */}
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#1d1b19]">
                    2. Home-Screen Widgets
                  </h3>
                  <span className="text-[11px] font-semibold text-[#584236] whitespace-nowrap">
                    Countdown before trip · Next stop during trip
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  {/* Small Widget (2x2) */}
                  <div className="sm:col-span-5 rounded-3xl bg-white border border-[#e0c0b1]/60 p-4 shadow-sm flex flex-col justify-between min-h-[152px]">
                    <div className="flex items-center justify-between">
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center text-white"
                        style={{
                          backgroundColor: contentState
                            ? tagAccent.hex
                            : '#ff7a1a',
                        }}
                      >
                        <Compass size={14} />
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#8c7264] tabular-nums">
                        {contentState
                          ? `Day ${contentState.dayNumber}`
                          : 'Karvaan'}
                      </span>
                    </div>

                    {contentState ? (
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold text-[#9c4500] truncate">
                          {contentState.destinationName}
                        </p>
                        <p className="font-display text-sm font-bold text-[#1d1b19] line-clamp-2">
                          {nextStopTitle}
                        </p>
                        <p className="text-[11px] text-[#584236] tabular-nums">
                          {contentState.etaLabel ||
                            contentState.nextStop?.time ||
                            `${contentState.completedCount}/${contentState.totalStopsCount} done`}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <p className="font-display text-base font-bold text-[#1d1b19]">
                          {beforeTripWidget.title}
                        </p>
                        <p className="text-[11px] text-[#584236] line-clamp-2">
                          {beforeTripWidget.subtitle}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Medium Widget (4x2) */}
                  <div className="sm:col-span-7 rounded-3xl bg-white border border-[#e0c0b1]/60 p-4 shadow-sm flex flex-col justify-between min-h-[152px]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Calendar size={14} className="text-[#9c4500]" />
                        <span className="text-xs font-bold text-[#1d1b19]">
                          {contentState
                            ? `${contentState.destinationName} · Today`
                            : 'Upcoming Journey'}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-[#584236] tabular-nums">
                        {contentState
                          ? `${contentState.completedCount}/${contentState.totalStopsCount} stops`
                          : beforeTripWidget.kind === 'countdown'
                            ? 'Countdown'
                            : 'Ready'}
                      </span>
                    </div>

                    {contentState ? (
                      <div className="space-y-2">
                        <div>
                          <p className="font-display text-base font-bold text-[#1d1b19] truncate">
                            {nextStopTitle}
                          </p>
                          <p className="text-xs text-[#584236] truncate">
                            {contentState.openingHoursLabel}
                            {contentState.etaLabel
                              ? ` · ${contentState.etaLabel}`
                              : ''}
                          </p>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#f3ede9] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${progressRatio}%`,
                              backgroundColor: tagAccent.hex,
                            }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-display text-base font-bold text-[#1d1b19] truncate">
                            {beforeTripWidget.title}
                          </p>
                          <p className="text-xs text-[#584236] mt-0.5">
                            {beforeTripWidget.subtitle}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPlanTrip();
                          }}
                          className="min-h-[44px] px-4 rounded-full bg-[#ff7a1a] text-white text-xs font-bold shrink-0 cursor-pointer whitespace-nowrap"
                        >
                          {beforeTripWidget.kind === 'countdown'
                            ? 'Checklist'
                            : 'Plan trip'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* 3. Android Lock Screen & Widget */}
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#1d1b19] flex items-center gap-1.5">
                    <Smartphone size={15} className="text-[#9c4500]" />
                    <span>3. Android Notification &amp; Widget</span>
                  </h3>
                  <span className="text-[11px] font-semibold text-[#584236] whitespace-nowrap">
                    Live progress &amp; home widget
                  </span>
                </div>

                {contentState && evaluation.islandVisible ? (
                  <div className="rounded-3xl bg-[#1f2421] text-white p-4 space-y-3 border border-white/10">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold text-white tabular-nums"
                        style={{ backgroundColor: tagAccent.hex }}
                      >
                        <MapPin size={11} />
                        <span>
                          {contentState.etaLabel ||
                            `Day ${contentState.dayNumber}`}
                        </span>
                      </span>
                      <span className="text-[11px] text-white/65">
                        Live Trip Progress
                      </span>
                    </div>

                    <div>
                      <p className="font-display text-sm font-bold">
                        {nextStopTitle}
                      </p>
                      <p className="text-xs text-white/70 mt-0.5">
                        {contentState.destinationName} ·{' '}
                        {contentState.completedCount}/
                        {contentState.totalStopsCount} stops ·{' '}
                        {contentState.openingHoursLabel}
                      </p>
                    </div>

                    <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(12, progressRatio)}%`,
                          backgroundColor: tagAccent.hex,
                        }}
                      />
                    </div>

                    <div className="flex items-center gap-4 pt-1 text-xs font-bold text-emerald-300">
                      <button
                        type="button"
                        onClick={onNavigateStop}
                        className="min-h-[44px] cursor-pointer hover:underline whitespace-nowrap"
                      >
                        NAVIGATE
                      </button>
                      <button
                        type="button"
                        onClick={onCheckInStop}
                        className="min-h-[44px] cursor-pointer hover:underline whitespace-nowrap"
                      >
                        CHECK IN
                      </button>
                      <button
                        type="button"
                        onClick={onSkipStop}
                        className="min-h-[44px] cursor-pointer text-white/70 hover:underline whitespace-nowrap"
                      >
                        SKIP
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white border border-[#e0c0b1]/50 p-4 text-xs text-[#584236]">
                    Between trips, only the home-screen countdown widget is
                    shown.
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === 'schedule' && (
            <div className="space-y-5">
              {/* Trip Dates & Timezone Configurator */}
              <section className="rounded-3xl bg-white border border-[#e0c0b1]/60 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#1d1b19]">
                    Trip Dates &amp; Destination Timezone
                  </h3>
                  {evaluation.overlappingTripsCount > 1 && (
                    <span className="text-[11px] font-semibold text-[#9c4500]">
                      {evaluation.overlappingTripsCount} overlapping trips ·
                      nearest stop active
                    </span>
                  )}
                </div>

                {targetItin ? (
                  <>
                    <select
                      aria-label="Select itinerary to schedule"
                      value={targetItin.id}
                      onChange={(e) => setSelectedItinId(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-[#f9f2ef] text-sm font-semibold text-[#1d1b19] border border-[#e0c0b1]/50"
                    >
                      {itineraries.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.title || it.destinationName} ({it.daysCount} days)
                        </option>
                      ))}
                    </select>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const start = todayLocalDateDefault;
                          const end = addDaysYYYYMMDD(
                            start,
                            Math.max(0, targetItin.daysCount - 1)
                          );
                          onSetItineraryDates(
                            targetItin.id,
                            start,
                            end,
                            targetItin.timezone || 'Asia/Kolkata'
                          );
                          onUpdateSettings({
                            enabled: true,
                            dayStartedForDate: start,
                            hiddenForDate: null,
                            simulatedDateOffsetDays: 0,
                          });
                        }}
                        className="min-h-[44px] px-4 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-xs font-bold cursor-pointer whitespace-nowrap transition-colors"
                      >
                        Start Trip Today
                      </button>

                      {(targetItin.startDate || targetItin.endDate) && (
                        <button
                          type="button"
                          onClick={() =>
                            onSetItineraryDates(
                              targetItin.id,
                              '',
                              '',
                              targetItin.timezone || 'Asia/Kolkata'
                            )
                          }
                          className="min-h-[44px] px-4 rounded-full bg-[#f9f2ef] hover:bg-[#f3ede9] text-[#584236] border border-[#e0c0b1]/50 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
                        >
                          Clear Dates
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#584236] mb-1">
                          Start Date
                        </label>
                        <input
                          type="date"
                          value={targetItin.startDate || ''}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            if (!nextStart) return;
                            const nextEnd = addDaysYYYYMMDD(
                              nextStart,
                              Math.max(0, targetItin.daysCount - 1)
                            );
                            onSetItineraryDates(
                              targetItin.id,
                              nextStart,
                              nextEnd,
                              targetItin.timezone || 'Asia/Kolkata'
                            );
                          }}
                          className="w-full h-11 px-2.5 rounded-xl bg-[#f9f2ef] text-xs font-semibold border border-[#e0c0b1]/50"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#584236] mb-1">
                          End Date
                        </label>
                        <input
                          type="date"
                          value={targetItin.endDate || ''}
                          onChange={(e) => {
                            const nextEnd = e.target.value;
                            if (!nextEnd) return;
                            onSetItineraryDates(
                              targetItin.id,
                              targetItin.startDate || todayLocalDateDefault,
                              nextEnd,
                              targetItin.timezone || 'Asia/Kolkata'
                            );
                          }}
                          className="w-full h-11 px-2.5 rounded-xl bg-[#f9f2ef] text-xs font-semibold border border-[#e0c0b1]/50"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#584236] mb-1">
                          Destination Timezone
                        </label>
                        <select
                          value={targetItin.timezone || 'Asia/Kolkata'}
                          onChange={(e) =>
                            onSetItineraryDates(
                              targetItin.id,
                              targetItin.startDate || todayLocalDateDefault,
                              targetItin.endDate ||
                                addDaysYYYYMMDD(
                                  todayLocalDateDefault,
                                  Math.max(0, targetItin.daysCount - 1)
                                ),
                              e.target.value
                            )
                          }
                          className="w-full h-11 px-2.5 rounded-xl bg-[#f9f2ef] text-xs font-semibold border border-[#e0c0b1]/50"
                        >
                          {COMMON_TRIP_TIMEZONES.map((tz) => (
                            <option key={tz.id} value={tz.id}>
                              {tz.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-[#584236]">
                    Build an itinerary in Destinations first to schedule trip
                    dates.
                  </p>
                )}
              </section>

              {/* Companion Preferences */}
              <section className="rounded-3xl bg-white border border-[#e0c0b1]/60 p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-[#1d1b19]">
                  Companion Preferences
                </h3>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        locationEnabled: !settings.locationEnabled,
                      })
                    }
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#f9f2ef] border border-[#e0c0b1]/50 text-xs font-semibold flex items-center justify-between gap-3 cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Compass size={15} className="text-[#9c4500] shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-[#1d1b19] font-bold">
                          Location &amp; Walking ETA
                        </span>
                        <span className="block text-[11px] text-[#584236] font-normal">
                          Show live distance and arrival check-in prompts
                        </span>
                      </span>
                    </span>
                    <span className="font-bold text-[#1d1b19] shrink-0">
                      {settings.locationEnabled ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        iosLiveActivitiesAllowed:
                          !settings.iosLiveActivitiesAllowed,
                        liveActivityPromptDismissed: false,
                      })
                    }
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#f9f2ef] border border-[#e0c0b1]/50 text-xs font-semibold flex items-center justify-between gap-3 cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Sparkles
                        size={15}
                        className="text-[#9c4500] shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block text-[#1d1b19] font-bold">
                          Dynamic Island &amp; Lock Screen
                        </span>
                        <span className="block text-[11px] text-[#584236] font-normal">
                          Pin your next stop outside the app during trips
                        </span>
                      </span>
                    </span>
                    <span className="font-bold text-[#1d1b19] shrink-0">
                      {settings.iosLiveActivitiesAllowed ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        lowPowerMode: !settings.lowPowerMode,
                      })
                    }
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#f9f2ef] border border-[#e0c0b1]/50 text-xs font-semibold flex items-center justify-between gap-3 cursor-pointer text-left"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <BatteryCharging
                        size={15}
                        className="text-[#9c4500] shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block text-[#1d1b19] font-bold">
                          Battery Saver Mode
                        </span>
                        <span className="block text-[11px] text-[#584236] font-normal">
                          Minimize animations to conserve phone battery
                        </span>
                      </span>
                    </span>
                    <span className="font-bold text-[#1d1b19] shrink-0">
                      {settings.lowPowerMode ? 'On' : 'Off'}
                    </span>
                  </button>
                </div>

                {settings.hiddenForDate && (
                  <div className="pt-2 border-t border-[#e0c0b1]/40 flex items-center justify-between gap-3">
                    <span className="text-xs text-[#584236]">
                      Today Widget is currently hidden for today.
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ hiddenForDate: null })}
                      className="min-h-[44px] px-4 rounded-full bg-[#ff7a1a] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Show Today
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
