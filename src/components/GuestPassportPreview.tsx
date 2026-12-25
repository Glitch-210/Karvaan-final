import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Award, ChevronRight, Compass } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { MILESTONE_BADGE_CONFIGS } from '../config/milestoneBadges';
import { DESTINATIONS } from '../data/karvaanData';
import {
  BudgetTier,
  Destination,
  UserSession,
} from '../types/karvaan';
import { BadgeTierFilter } from '../utils/badgeFilterUtils';
import { BadgeCard } from './BadgeCard';
import { BadgeTierFilterBar } from './BadgeTierFilterBar';
import { PassportCoverCard } from './PassportCoverCard';
import { PassportPreferencesMenu } from './PassportPreferencesMenu';
import {
  PassportSectionTab,
  PassportSectionTabs,
  PassportTabItem,
} from './PassportSectionTabs';
import { SurpriseMePassportSection } from './SurpriseMePassportSection';

interface GuestPassportPreviewProps {
  session: UserSession;
  reducedMotionOverride: boolean;
  soundEnabled: boolean;
  savedDestinationIds: Set<string>;
  isBuildingItinerary: boolean;
  onToggleReducedMotion: () => void;
  onToggleSound: () => void;
  onToggleSaveDestination: (destinationId: string) => void;
  onBuildItinerary: (
    destination: Destination,
    daysCount: number,
    budgetTier: BudgetTier
  ) => void;
  onNavigateItineraries: () => void;
  onRequestAuth: (reason: string) => void;
}

const GUEST_TABS: PassportTabItem[] = [
  { id: 'globe', label: 'Surprise Me' },
  { id: 'booklet', label: 'Booklet' },
  { id: 'badges', label: 'Badges', count: 3 },
];

export const GuestPassportPreview: React.FC<GuestPassportPreviewProps> = ({
  session,
  reducedMotionOverride,
  soundEnabled,
  savedDestinationIds,
  isBuildingItinerary,
  onToggleReducedMotion,
  onToggleSound,
  onToggleSaveDestination,
  onBuildItinerary,
  onNavigateItineraries,
  onRequestAuth,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion || reducedMotionOverride);

  // Guests land straight on the playable 3D Surprise Me globe inside the shared flagship shell
  const [activeSection, setActiveSection] = useState<PassportSectionTab>('globe');
  const [badgeTierFilter, setBadgeTierFilter] = useState<BadgeTierFilter>('all');

  const visibleBadgeConfigs = useMemo(
    () =>
      badgeTierFilter === 'all'
        ? MILESTONE_BADGE_CONFIGS
        : MILESTONE_BADGE_CONFIGS.filter((c) => c.badgeType === badgeTierFilter),
    [badgeTierFilter]
  );

  return (
    <div className="min-h-screen bg-[#FEF8F4] text-[#1D1B19] pb-[132px]">
      <main className="max-w-[430px] md:max-w-6xl mx-auto px-5 md:px-6 pt-4 md:pt-8 space-y-4 sm:space-y-6">
        {/* Flagship Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h1 className="font-display text-[28px] sm:text-[32px] leading-[34px] sm:leading-[38px] font-bold tracking-tight text-[#1D1B19]">
                Travel Passport
              </h1>
              <p className="text-[13px] md:text-[15px] text-[#584236] tabular-nums">
                Guest preview · {DESTINATIONS.length} escapes · Sign in to save stamps &amp; badges
              </p>
            </div>
            <div className="sm:hidden shrink-0">
              <PassportPreferencesMenu
                soundEnabled={soundEnabled}
                reducedMotionOverride={reducedMotionOverride}
                onToggleSound={onToggleSound}
                onToggleReducedMotion={onToggleReducedMotion}
              />
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2.5 shrink-0">
            <PassportPreferencesMenu
              soundEnabled={soundEnabled}
              reducedMotionOverride={reducedMotionOverride}
              onToggleSound={onToggleSound}
              onToggleReducedMotion={onToggleReducedMotion}
            />
            <button
              type="button"
              onClick={() =>
                onRequestAuth(
                  'Sign in with Google or Email to unlock your personal Travel Passport, verified stamps, and milestone badges.'
                )
              }
              className="spring-tap h-11 px-5 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white text-[13px] font-bold shadow-[0_8px_20px_rgba(255,122,26,0.25)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] focus-visible:ring-offset-2"
            >
              Unlock Passport
            </button>
          </div>
        </header>

        {/* Unified Segmented Tabs */}
        <div>
          <PassportSectionTabs
            activeTab={activeSection}
            tabs={GUEST_TABS}
            onChange={setActiveSection}
            layoutId="guest-passport-active-tab"
          />
        </div>

        {/* Focused View Stage */}
        <AnimatePresence mode="wait" initial={false}>
          {activeSection === 'globe' && (
            <motion.div
              key="guest-globe"
              id="passport-panel-globe"
              role="tabpanel"
              aria-labelledby="passport-tab-globe"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0.1 : 0.2 }}
            >
              <SurpriseMePassportSection
                userScores={session.blendedScores}
                primaryArchetype={session.primaryArchetype}
                reducedMotionOverride={reducedMotionOverride}
                soundEnabled={soundEnabled}
                savedDestinationIds={savedDestinationIds}
                isBuildingItinerary={isBuildingItinerary}
                onToggleSaveDestination={onToggleSaveDestination}
                onBuildItinerary={onBuildItinerary}
                onNavigateItineraries={onNavigateItineraries}
              />
            </motion.div>
          )}

          {activeSection === 'booklet' && (
            <motion.section
              key="guest-booklet"
              id="passport-panel-booklet"
              role="tabpanel"
              aria-labelledby="passport-tab-booklet"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0.1 : 0.2 }}
              className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start"
            >
              {/* Tactile Luxury Passport Cover Preview */}
              <div className="rounded-3xl overflow-hidden shadow-xl border border-[#D8C4A8]">
                <PassportCoverCard
                  holderName="Your Name Here"
                  topTag={session.primaryArchetype}
                  eyebrowLabel="TRAVELER PASSPORT PREVIEW"
                  statusLine="Sign in to start collecting GPS-verified ink stamps across India."
                  isGuest
                  stats={[
                    { label: 'Cities', value: DESTINATIONS.length },
                    { label: 'Slots / page', value: 6 },
                    { label: 'Milestones', value: 3 },
                  ]}
                  primaryActionLabel="Sign In to Collect Stamps"
                  onPrimaryAction={() =>
                    onRequestAuth(
                      'Sign in with Google or Email to unlock your Travel Passport and start stamping stops across India.'
                    )
                  }
                />
              </div>

              {/* Companion Info Rail */}
              <aside className="rounded-3xl bg-white border border-[#E0C0B1]/70 p-5 space-y-5">
                <div className="space-y-1.5">
                  <h2 className="font-display text-[17px] font-bold text-[#1D1B19]">
                    What unlocks inside
                  </h2>
                  <p className="text-[13px] text-[#584236] leading-relaxed">
                    Check in across Jaipur, Varanasi, Rishikesh, Kochi, Hampi, and more to collect GPS-verified ink stamps, travel notes, and photos.
                  </p>
                </div>

                <div className="pt-4 border-t border-[#F0E3DA] space-y-2.5 text-[13px] text-[#584236]">
                  <p>Page-flip booklet organized by city</p>
                  <p>Offline check-in queue with automatic sync</p>
                  <p>City Explorer badges at 5 stamps per city</p>
                </div>

                <div className="pt-4 border-t border-[#F0E3DA] flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveSection('badges')}
                    className="spring-tap h-11 px-4 rounded-full bg-[#F3EDE9] hover:bg-[#E7E1DE] text-[#1D1B19] text-[13px] font-semibold inline-flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Award size={15} className="text-[#9C4500]" />
                      <span>Preview Milestone Badges</span>
                    </span>
                    <ChevronRight size={16} className="text-[#8C7264]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSection('globe')}
                    className="spring-tap h-11 px-4 rounded-full bg-white hover:bg-[#F9F2EF] border border-[#E0C0B1]/80 text-[#584236] text-[13px] font-semibold inline-flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Compass size={15} className="text-[#9C4500]" />
                      <span>Spin Surprise Globe</span>
                    </span>
                    <ChevronRight size={16} className="text-[#8C7264]" />
                  </button>
                </div>
              </aside>
            </motion.section>
          )}

          {activeSection === 'badges' && (
            <motion.section
              key="guest-badges"
              id="passport-panel-badges"
              role="tabpanel"
              aria-labelledby="passport-tab-badges"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0.1 : 0.2 }}
              className="space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div className="space-y-1">
                  <h2 className="font-display text-[22px] md:text-[26px] font-bold tracking-tight text-[#1D1B19]">
                    Milestone Badges
                  </h2>
                  <p className="text-[14px] text-[#584236] max-w-2xl">
                    Collectible metallic cards awarded at 50, 100, and 200 check-in stamps. Sign in to track your real progress and flip unlocked cards for traveler stats.
                  </p>
                </div>
                <p className="text-[12px] font-semibold text-[#9C4500] shrink-0">
                  Preview edition · 3 tiers
                </p>
              </div>

              {/* Quick-Action Tier Filter Bar */}
              <BadgeTierFilterBar
                selectedTier={badgeTierFilter}
                onSelectTier={setBadgeTierFilter}
              />

              {/* Dark Obsidian Gallery Plinth */}
              <div className="rounded-[28px] bg-[#0B0B11] text-white px-5 py-6 md:px-10 md:py-8 shadow-[0_24px_60px_rgba(12,10,16,0.28)] space-y-6">
                {visibleBadgeConfigs.length === 1 ? (
                  (() => {
                    const cfg = visibleBadgeConfigs[0];
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)] gap-8 md:gap-12 items-center max-w-3xl mx-auto py-2">
                        <div className="w-[276px] sm:w-[296px] mx-auto shrink-0">
                          <BadgeCard
                            tier={cfg.tier}
                            name={cfg.name}
                            subtitle={cfg.subtitle}
                            threshold={cfg.threshold}
                            count={cfg.threshold}
                            serial="No. 004821"
                            unlockedAt="2026-12-21T00:00:00.000Z"
                            userName="YOUR NAME"
                            state="unlocked"
                            flippable={false}
                            reducedMotion={reduceMotion}
                            className="w-full"
                          />
                        </div>
                        <div className="space-y-4 text-center md:text-left">
                          <div className="space-y-1.5">
                            <p
                              className="text-[11px] font-mono uppercase tracking-[0.2em] font-semibold"
                              style={{ color: cfg.palette.highlight }}
                            >
                              {cfg.statusLabel} · {cfg.threshold} stamps
                            </p>
                            <h3 className="font-display text-2xl sm:text-3xl font-bold text-white">
                              {cfg.name}
                            </h3>
                            <p className="text-[14px] text-white/70">
                              {cfg.subtitle}
                            </p>
                            <p className="text-[12px] text-white/55">
                              {cfg.materialIdentity}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                            <button
                              type="button"
                              onClick={() => setBadgeTierFilter('all')}
                              className="h-10 px-4 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[13px] font-semibold cursor-pointer"
                            >
                              View all tiers
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-7 md:gap-10 px-1 md:px-4 pt-2 md:pt-6 pb-1 items-end">
                    {visibleBadgeConfigs.map((cfg) => {
                      const scaleClass =
                        !reduceMotion && cfg.tier === 3
                          ? 'md:scale-[1.08] md:origin-bottom'
                          : !reduceMotion && cfg.tier === 2
                            ? 'md:scale-[1.04] md:origin-bottom'
                            : '';
                      return (
                        <div
                          key={cfg.badgeType}
                          className={`flex flex-col items-center gap-2.5 transition-transform duration-300 ${scaleClass}`}
                        >
                          <BadgeCard
                            tier={cfg.tier}
                            name={cfg.name}
                            subtitle={cfg.subtitle}
                            threshold={cfg.threshold}
                            count={cfg.threshold}
                            serial="No. 004821"
                            unlockedAt="2026-12-21T00:00:00.000Z"
                            userName="YOUR NAME"
                            state="unlocked"
                            flippable={false}
                            reducedMotion={reduceMotion}
                            className="max-w-[280px]"
                          />
                          <p className="text-[12px] text-white/65 tabular-nums">
                            Unlocks at {cfg.threshold} stamps
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-[13px] text-white/75">
                    Start collecting stamps to earn your numbered Wanderer, Ranger, and Legend cards.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onRequestAuth(
                        'Sign in with Google or Email to track your stamps and unlock Wanderer, Ranger, and Legend cards.'
                      )
                    }
                    className="spring-tap h-11 px-5 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white text-[13px] font-bold shrink-0 cursor-pointer"
                  >
                    Start Collecting
                  </button>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
};
