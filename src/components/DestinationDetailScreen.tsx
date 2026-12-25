import React, { useState } from 'react';
import { computeDestinationMatch } from '../data/karvaanData';
import { ArchetypeName, AxisScores, BudgetTier, Destination } from '../types/karvaan';
import { SafeImage } from './SafeImage';
import { DestinationSpotsMapCard } from './maps/DestinationSpotsMapModal';
import { WeatherForecastWidget } from './WeatherForecastWidget';

interface DestinationDetailScreenProps {
  destination: Destination;
  userScores: AxisScores;
  primaryArchetype?: ArchetypeName;
  isSaved: boolean;
  isBuildingItinerary?: boolean;
  onToggleSave: (destinationId: string) => void;
  onBack: () => void;
  onBuildItinerary: (
    destination: Destination,
    daysCount: number,
    budgetTier: BudgetTier,
    customNote?: string
  ) => void;
}

export const DestinationDetailScreen: React.FC<DestinationDetailScreenProps> = ({
  destination,
  userScores,
  primaryArchetype,
  isSaved,
  isBuildingItinerary = false,
  onToggleSave,
  onBack,
  onBuildItinerary,
}) => {
  const [days, setDays] = useState<number>(destination.defaultDays);
  const [budgetTier, setBudgetTier] = useState<BudgetTier>('Balanced');
  const [activeTab, setActiveTab] = useState<'spots' | 'food' | 'stays'>('spots');
  const [customNote, setCustomNote] = useState('');

  const matchPercent = computeDestinationMatch(userScores, destination.axes);
  const sliderPercent = ((days - 3) / (10 - 3)) * 100;
  const dailyEstimate = destination.dailyBudget[budgetTier];
  const highlightList = destination.highlights[activeTab];

  return (
    <div className="min-h-screen bg-[#f9f2ef] pb-[108px]">
      <div className="w-full max-w-[430px] md:max-w-5xl mx-auto bg-white md:rounded-[32px] md:my-6 md:shadow-xl overflow-hidden min-h-screen md:min-h-0">
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Column on Desktop / Top Hero on Mobile */}
          <div className="md:col-span-5 flex flex-col">
            {/* Full-Bleed Hero Photo */}
            <div className="relative w-full h-[340px] md:h-[420px] rounded-b-3xl md:rounded-b-none md:rounded-br-3xl overflow-hidden shadow-md">
              <SafeImage
                src={destination.heroImage}
                alt={destination.name}
                fallbackLabel={destination.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1d1b19]/80 via-[#1d1b19]/20 to-transparent" />

              {/* Top Floating Controls */}
              <div className="absolute top-0 left-0 right-0 p-5 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Go back"
                  onClick={onBack}
                  className="w-11 h-11 rounded-full bg-white/85 backdrop-blur-xl flex items-center justify-center text-[#1d1b19] shadow-sm spring-tap cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    arrow_back
                  </span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleSave(destination.id)}
                    aria-pressed={isSaved}
                    className={`min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 rounded-full backdrop-blur-xl shadow-sm text-[13px] font-semibold spring-tap cursor-pointer ${
                      isSaved
                        ? 'bg-[#ff7a1a] text-white'
                        : 'bg-white/85 text-[#1d1b19] hover:bg-white'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-[16px] ${
                        isSaved ? 'material-symbols-filled' : ''
                      }`}
                    >
                      bookmark
                    </span>
                    <span>{isSaved ? 'Saved' : 'Save'}</span>
                  </button>

                  <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/85 backdrop-blur-xl shadow-sm">
                    <span className="material-symbols-outlined material-symbols-filled text-[#ff7a1a] text-[16px]">
                      auto_awesome
                    </span>
                    <span className="text-[13px] font-semibold text-[#1d1b19] tabular-nums">
                      {matchPercent}% Match
                    </span>
                  </div>
                </div>
              </div>

              {/* Hero Title Overlay */}
              <div className="absolute bottom-0 left-0 right-0 p-5 pb-6">
                <div className="flex items-center gap-1.5 text-[#ffdbca] mb-1">
                  <span className="material-symbols-outlined text-[16px]">
                    location_on
                  </span>
                  <span className="text-[13px] font-semibold">
                    {destination.subtitle}
                  </span>
                </div>
                <h1 className="font-display text-[32px] leading-[38px] font-bold text-white">
                  {destination.name}
                </h1>
                <p className="text-[13px] text-white/90 mt-1">
                  {destination.description}
                </p>
              </div>
            </div>

            {/* Frosted-Glass Local Intel Card (shown in left column on desktop) */}
            <div className="hidden md:block p-6">
              <section className="rounded-3xl bg-[#f9f2ef] p-5 border border-[#e0c0b1]/35">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#ffdbca] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined material-symbols-filled text-[#ff7a1a] text-[20px]">
                      lightbulb
                    </span>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-[17px] font-semibold text-[#1d1b19]">
                        Local Intel
                      </h3>
                      <span className="text-xs font-semibold text-[#93000a]">
                        Insider Tip
                      </span>
                    </div>
                    <p className="text-[13px] leading-[19px] text-[#584236] mt-1.5">
                      {destination.localIntel}
                    </p>
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* Right Column on Desktop / Main Content Canvas on Mobile */}
          <main className="md:col-span-7 px-5 md:px-8 pt-6 pb-8 space-y-6">
            {/* Interactive Duration Slider */}
            <section className="bg-[#f9f2ef] rounded-2xl p-4 md:p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#ff7a1a] text-[20px]">
                    calendar_today
                  </span>
                  <span className="font-display text-[17px] font-semibold text-[#1d1b19]">
                    Trip Duration
                  </span>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#ffdbca] text-[#9c4500] font-semibold text-[13px] tabular-nums">
                  {days} Days
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={10}
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                aria-label="Trip duration in days"
                className="karvaan-slider w-full"
                style={{
                  background: `linear-gradient(to right, #ff7a1a 0%, #ff7a1a ${sliderPercent}%, #e7e1de ${sliderPercent}%, #e7e1de 100%)`,
                }}
              />
              <div className="flex justify-between mt-2 text-[11px] font-semibold text-[#8c7264] tabular-nums">
                <span>3 Days</span>
                <span>6 Days</span>
                <span>10 Days</span>
              </div>
            </section>

            {/* Budget Toggle Segmented Pill */}
            <section>
              <div className="flex items-center justify-between mb-2.5">
                <span className="font-display text-[17px] font-semibold text-[#1d1b19]">
                  Travel Style &amp; Budget
                </span>
                <span className="text-[13px] font-medium text-[#584236] tabular-nums">
                  ~₹{dailyEstimate.toLocaleString('en-IN')} / day
                </span>
              </div>
              <div className="bg-[#f9f2ef] p-1 rounded-full grid grid-cols-3 gap-1">
                {(['Save', 'Balanced', 'Splurge'] as BudgetTier[]).map(
                  (tier) => {
                    const active = budgetTier === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setBudgetTier(tier)}
                        className={`py-2.5 rounded-full font-semibold text-[13px] spring-tap cursor-pointer ${
                          active
                            ? 'bg-white text-[#ff7a1a] shadow-sm'
                            : 'text-[#584236] hover:text-[#1d1b19]'
                        }`}
                      >
                        {tier}
                      </button>
                    );
                  }
                )}
              </div>
            </section>

            {/* Live Current Weather & 5-Day Packing Outlook */}
            <WeatherForecastWidget
              key={destination.id}
              destination={destination}
            />

            {/* Highlights Section with Tabs */}
            <section>
              <div className="flex items-center justify-between mb-3 gap-2">
                <h2 className="font-display text-[20px] font-semibold text-[#1d1b19]">
                  Curated Highlights
                </h2>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: 'spots', label: 'Spots' },
                      { id: 'food', label: 'Food' },
                      { id: 'stays', label: 'Stays' },
                    ] as const
                  ).map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-3.5 py-1.5 rounded-full font-semibold text-[13px] spring-tap cursor-pointer ${
                          active
                            ? 'bg-[#ffdbca] text-[#9c4500]'
                            : 'bg-[#f9f2ef] text-[#584236] hover:bg-[#f3ede9]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeTab === 'spots' && (
                <DestinationSpotsMapCard
                  destinationName={destination.name}
                  spots={destination.highlights.spots}
                />
              )}

              <div className="grid grid-cols-2 gap-4">
                {highlightList.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white rounded-2xl overflow-hidden shadow-sm border border-[#e0c0b1]/25 karvaan-card-hover"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden">
                      <SafeImage
                        src={item.image}
                        fallbackSrc={destination.heroImage}
                        alt={item.title}
                        fallbackLabel={item.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3">
                      <span className="text-[11px] font-semibold text-[#ff7a1a]">
                        {item.category}
                      </span>
                      <h3 className="font-display text-[16px] font-semibold text-[#1d1b19] mt-0.5 truncate">
                        {item.title}
                      </h3>
                      <p className="text-[13px] text-[#584236] mt-0.5 line-clamp-1">
                        {item.subtitle}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* Mobile Local Intel Peek Card */}
            <section className="md:hidden rounded-3xl bg-[#f9f2ef]/90 backdrop-blur-xl p-4 shadow-sm">
              <div className="w-9 h-1 bg-[#e0c0b1] rounded-full mx-auto mb-3" />
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-[#ffdbca] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined material-symbols-filled text-[#ff7a1a] text-[20px]">
                    lightbulb
                  </span>
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-[17px] font-semibold text-[#1d1b19]">
                      Local Intel
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#ffdad6] text-[#93000a] text-[11px] font-semibold">
                      Tip
                    </span>
                  </div>
                  <p className="text-[13px] text-[#584236] mt-1">
                    {destination.localIntel}
                  </p>
                </div>
              </div>
            </section>

            {/* AI Personalization Prompt */}
            <section className="rounded-2xl bg-[#f9f2ef] p-4 border border-[#e0c0b1]/35 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="ai-trip-note"
                  className="font-display text-[14px] font-semibold text-[#1d1b19] flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[18px] text-[#ff7a1a]">
                    auto_awesome
                  </span>
                  <span>AI Route Personalization</span>
                </label>
                {primaryArchetype && (
                  <span className="text-[11px] font-semibold text-[#9c4500]">
                    Tuned for {primaryArchetype}
                  </span>
                )}
              </div>
              <input
                id="ai-trip-note"
                type="text"
                maxLength={180}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Optional request: e.g. sunrise ruins, quiet cafes, vegetarian food"
                className="w-full h-11 px-3.5 rounded-xl bg-white text-[13px] text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/45 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
            </section>

            {/* Desktop Inline Build CTA */}
            <div className="hidden md:block pt-1">
              <button
                type="button"
                disabled={isBuildingItinerary}
                onClick={() =>
                  onBuildItinerary(
                    destination,
                    days,
                    budgetTier,
                    customNote.trim() || undefined
                  )
                }
                className={`w-full h-12 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-85 text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-md spring-tap cursor-pointer ${
                  isBuildingItinerary ? 'karvaan-ai-shimmer' : ''
                }`}
              >
                {isBuildingItinerary ? (
                  <>
                    <span className="material-symbols-outlined text-[20px] animate-spin">
                      progress_activity
                    </span>
                    <span>Personalizing {days}-Day Route...</span>
                  </>
                ) : (
                  <>
                    <span>Build {days}-Day AI Itinerary</span>
                    <span className="material-symbols-outlined text-[20px]">
                      arrow_forward
                    </span>
                  </>
                )}
              </button>
            </div>
          </main>
        </div>
      </div>

      {/* Mobile Sticky Bottom Bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 mx-auto max-w-[430px] bg-white/90 backdrop-blur-xl px-5 py-3.5 shadow-[0_-8px_24px_rgba(29,27,25,0.08)] z-40">
        <button
          type="button"
          disabled={isBuildingItinerary}
          onClick={() =>
            onBuildItinerary(
              destination,
              days,
              budgetTier,
              customNote.trim() || undefined
            )
          }
          className={`w-full h-12 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-85 text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-md spring-tap cursor-pointer ${
            isBuildingItinerary ? 'karvaan-ai-shimmer' : ''
          }`}
        >
          {isBuildingItinerary ? (
            <>
              <span className="material-symbols-outlined text-[20px] animate-spin">
                progress_activity
              </span>
              <span>Personalizing {days}-Day Route...</span>
            </>
          ) : (
            <>
              <span>Build {days}-Day AI Itinerary</span>
              <span className="material-symbols-outlined text-[20px]">
                arrow_forward
              </span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
