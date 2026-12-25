import React, { useMemo, useState } from 'react';
import {
  computeDestinationMatch,
  DESTINATIONS,
  VIBE_FILTERS,
} from '../data/karvaanData';
import { AxisScores, Destination } from '../types/karvaan';
import { DestinationsMapPanel } from './DestinationsMapPanel';
import { SafeImage } from './SafeImage';

interface DestinationsScreenProps {
  userScores: AxisScores;
  savedDestinationIds: Set<string>;
  todayCardSlot?: React.ReactNode;
  onSelectDestination: (dest: Destination) => void;
  onToggleSaveDestination: (destinationId: string) => void;
}

export const DestinationsScreen: React.FC<DestinationsScreenProps> = ({
  userScores,
  savedDestinationIds,
  todayCardSlot,
  onSelectDestination,
  onToggleSaveDestination,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeVibe, setActiveVibe] = useState<string>('Hidden Gems');
  const [showFilters, setShowFilters] = useState(false);
  const [maxBudgetPerDay, setMaxBudgetPerDay] = useState<number>(6000);
  const [selectedRegion, setSelectedRegion] = useState<string>('All');
  const [showAlerts, setShowAlerts] = useState(false);
  const [alertsRead, setAlertsRead] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'map'>('grid');

  const regions = useMemo(() => {
    const set = new Set(DESTINATIONS.map((d) => d.region));
    return ['All', ...Array.from(set)];
  }, []);

  const enrichedDestinations = useMemo(() => {
    return DESTINATIONS.map((dest) => ({
      dest,
      match: computeDestinationMatch(userScores, dest.axes),
      estTotal: dest.dailyBudget.Balanced * dest.defaultDays,
    }))
      .filter(({ dest }) => {
        const q = searchQuery.trim().toLowerCase();
        const matchesSearch =
          !q ||
          dest.name.toLowerCase().includes(q) ||
          dest.state.toLowerCase().includes(q) ||
          dest.region.toLowerCase().includes(q) ||
          dest.vibes.some((v) => v.toLowerCase().includes(q));

        const matchesVibe =
          activeVibe === 'All Vibes' || dest.vibes.includes(activeVibe);

        const matchesRegion =
          selectedRegion === 'All' || dest.region === selectedRegion;

        const matchesBudget = dest.dailyBudget.Balanced <= maxBudgetPerDay;

        return matchesSearch && matchesVibe && matchesRegion && matchesBudget;
      })
      .sort((a, b) => b.match - a.match);
  }, [userScores, searchQuery, activeVibe, selectedRegion, maxBudgetPerDay]);

  return (
    <div className="min-h-screen bg-white md:bg-[#fef8f4] pb-[108px]">
      {/* Alerts Popover */}
      {showAlerts && (
        <div className="max-w-[430px] md:max-w-6xl mx-auto px-5 md:px-6 pt-3">
          <div className="bg-[#f9f2ef] border border-[#e0c0b1]/50 rounded-2xl p-4 shadow-sm flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#1d1b19]">
                Seasonal Route Advisory
              </p>
              <p className="text-xs text-[#584236] mt-0.5">
                Clear skies reported across Spiti &amp; Hampi this week. Inner
                Line Permits for Ziro Valley are processing in under 15 mins.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAlerts(false)}
              className="text-xs font-semibold text-[#9c4500] shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-[430px] md:max-w-6xl mx-auto px-5 md:px-6 pt-5 md:pt-8 space-y-6">
        {/* Pinned Today Card (visible only during active trip or one-time recap) */}
        {todayCardSlot}

        {/* Discover India Header & Search Pill */}
        <section className="space-y-4 md:flex md:items-end md:justify-between md:space-y-0 md:gap-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-[32px] leading-[38px] font-bold text-[#1d1b19] tracking-tight">
                Discover India
              </h1>
              <p className="text-[13px] md:text-[15px] text-[#584236] mt-1">
                Curated journeys matched to your vibe
              </p>
            </div>
            <button
              type="button"
              aria-label="Trip updates"
              onClick={() => {
                setShowAlerts((v) => !v);
                setAlertsRead(true);
              }}
              className="relative flex items-center justify-center w-10 h-10 rounded-full bg-[#f9f2ef] md:bg-white text-[#584236] hover:bg-[#f3ede9] border border-[#e0c0b1]/30 spring-tap shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">
                notifications
              </span>
              {!alertsRead && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#ff7a1a]" />
              )}
            </button>
          </div>

          <div className="relative flex items-center md:w-[380px]">
            <span className="material-symbols-outlined absolute left-4 text-[#584236] text-[20px]">
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Ziro, Hampi, or a vibe..."
              className="w-full h-12 pl-11 pr-12 rounded-full bg-[#f9f2ef] text-[#1d1b19] placeholder:text-[#584236]/70 text-[15px] border border-transparent focus:border-[#ff7a1a]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]/30 transition-all"
            />
            <button
              type="button"
              aria-label="Filter destinations"
              onClick={() => setShowFilters((v) => !v)}
              className={`absolute right-2 w-9 h-9 rounded-full flex items-center justify-center shadow-sm spring-tap cursor-pointer ${
                showFilters
                  ? 'bg-[#ff7a1a] text-white'
                  : 'bg-white text-[#584236]'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                tune
              </span>
            </button>
          </div>
        </section>

        {/* Optional Filter Drawer */}
        {showFilters && (
          <section className="rounded-3xl bg-[#f9f2ef] p-5 border border-[#e0c0b1]/40 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold text-[#584236] mb-2">
                Region
              </label>
              <div className="flex flex-wrap gap-2">
                {regions.map((region) => (
                  <button
                    key={region}
                    type="button"
                    onClick={() => setSelectedRegion(region)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      selectedRegion === region
                        ? 'bg-[#ff7a1a] text-white'
                        : 'bg-white text-[#584236] border border-[#e0c0b1]/50'
                    }`}
                  >
                    {region}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="budget-cap-slider"
                  className="text-xs font-semibold text-[#584236]"
                >
                  Max Daily Balanced Budget
                </label>
                <span className="text-xs font-bold text-[#9c4500] tabular-nums">
                  Up to ₹{maxBudgetPerDay.toLocaleString('en-IN')}/day
                </span>
              </div>
              <input
                id="budget-cap-slider"
                type="range"
                min={3500}
                max={6000}
                step={250}
                value={maxBudgetPerDay}
                onChange={(e) => setMaxBudgetPerDay(Number(e.target.value))}
                className="karvaan-slider w-full bg-[#e7e1de]"
              />
            </div>
          </section>
        )}

        {/* Vibe Filters & Grid/Map View Toggle */}
        <section
          aria-label="Vibe Filters and View Mode"
          className="flex flex-col md:flex-row md:items-center md:justify-between gap-3"
        >
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 md:mx-0 md:px-0 py-1 min-w-0">
            {VIBE_FILTERS.map((vibe) => {
              const isActive = activeVibe === vibe;
              return (
                <button
                  key={vibe}
                  type="button"
                  onClick={() => setActiveVibe(vibe)}
                  className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition-all duration-200 spring-tap whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-[#ff7a1a] text-white shadow-sm'
                      : 'bg-white text-[#1d1b19] border border-[#e0c0b1]/60 hover:border-[#ff7a1a]/60'
                  }`}
                >
                  {vibe}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
            <span className="text-[12px] font-medium text-[#584236] tabular-nums md:hidden">
              {enrichedDestinations.length}{' '}
              {enrichedDestinations.length === 1 ? 'destination' : 'destinations'}
            </span>
            <div
              role="tablist"
              aria-label="Destinations view mode"
              className="inline-flex items-center gap-1 p-1 rounded-full bg-[#f9f2ef] border border-[#e0c0b1]/55 shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className={`min-h-[38px] px-3.5 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 spring-tap cursor-pointer transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-white text-[#9c4500] shadow-sm'
                    : 'text-[#584236] hover:text-[#1d1b19]'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  grid_view
                </span>
                <span>Grid</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'map'}
                onClick={() => setViewMode('map')}
                className={`min-h-[38px] px-3.5 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 spring-tap cursor-pointer transition-colors ${
                  viewMode === 'map'
                    ? 'bg-[#ff7a1a] text-white shadow-sm'
                    : 'text-[#584236] hover:text-[#1d1b19]'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  map
                </span>
                <span>Map</span>
              </button>
            </div>
          </div>
        </section>

        {/* Destinations Grid or Interactive Map */}
        {enrichedDestinations.length === 0 ? (
          <div className="rounded-3xl bg-[#f9f2ef] p-10 text-center space-y-3">
            <span className="material-symbols-outlined text-4xl text-[#9c4500]">
              travel_explore
            </span>
            <h2 className="font-display text-lg font-bold text-[#1d1b19]">
              No matching destinations
            </h2>
            <p className="text-sm text-[#584236]">
              Try switching your vibe filter or clearing the search query.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveVibe('All Vibes');
                setSelectedRegion('All');
                setMaxBudgetPerDay(6000);
              }}
              className="px-5 py-2.5 rounded-full bg-[#ff7a1a] text-white text-sm font-semibold cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : viewMode === 'map' ? (
          <DestinationsMapPanel
            items={enrichedDestinations}
            savedDestinationIds={savedDestinationIds}
            onSelectDestination={onSelectDestination}
            onToggleSaveDestination={onToggleSaveDestination}
          />
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {enrichedDestinations.map(({ dest, match, estTotal }) => {
              const isSaved = savedDestinationIds.has(dest.id);
              return (
                <article
                  key={dest.id}
                  onClick={() => onSelectDestination(dest)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectDestination(dest);
                    }
                  }}
                  className="group karvaan-card-hover rounded-3xl bg-white shadow-[0_12px_32px_rgba(31,29,27,0.08)] overflow-hidden active:scale-[0.985] cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden">
                    <SafeImage
                      src={dest.heroImage}
                      alt={`${dest.name}, ${dest.state}`}
                      fallbackLabel={dest.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1d1b19]/50 via-transparent to-transparent" />

                    <div className="absolute top-3.5 left-3.5 flex items-center gap-1.5 rounded-full bg-white/85 backdrop-blur-md px-3 py-1.5 shadow-sm">
                      <span className="material-symbols-outlined material-symbols-filled text-[15px] text-[#ff7a1a]">
                        auto_awesome
                      </span>
                      <span className="text-[11px] font-bold text-[#1d1b19] tabular-nums">
                        {match}% Match
                      </span>
                    </div>

                    <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5">
                      <div className="flex items-center gap-1 rounded-full bg-white/85 backdrop-blur-md px-2.5 py-1.5 shadow-sm">
                        <span
                          className={`material-symbols-outlined text-[15px] ${
                            dest.weatherIcon === 'ac_unit'
                              ? 'text-[#006491]'
                              : 'text-[#9c4500]'
                          }`}
                        >
                          {dest.weatherIcon}
                        </span>
                        <span className="text-[11px] font-semibold text-[#1d1b19] tabular-nums">
                          {dest.weather}
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-label={
                          isSaved
                            ? `Remove ${dest.name} from saved`
                            : `Save ${dest.name}`
                        }
                        aria-pressed={isSaved}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSaveDestination(dest.id);
                        }}
                        className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm backdrop-blur-md spring-tap cursor-pointer ${
                          isSaved
                            ? 'bg-[#ff7a1a] text-white'
                            : 'bg-white/90 text-[#1d1b19] hover:bg-white'
                        }`}
                      >
                        <span
                          className={`material-symbols-outlined text-[18px] ${
                            isSaved ? 'material-symbols-filled' : ''
                          }`}
                        >
                          bookmark
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-[20px] leading-[26px] font-semibold text-[#1d1b19] truncate">
                        {dest.name}
                      </h2>
                      <p className="text-[13px] text-[#584236] mt-0.5 truncate">
                        {dest.state} · {dest.region}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-[15px] font-bold text-[#1d1b19] tabular-nums">
                        ₹{estTotal.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[11px] font-semibold text-[#584236] tabular-nums">
                        Est. {dest.defaultDays} Days
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
};
