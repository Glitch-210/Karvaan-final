import {
  Award,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Compass,
  Lock,
  MapPin,
  RefreshCw,
  RotateCcw,
  Route,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stamp as StampIcon,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useMemo, useRef, useState } from 'react';
import {
  computeBadgeBackStats,
  MILESTONE_BADGE_CONFIGS,
} from '../config/milestoneBadges';
import {
  BudgetTier,
  Destination,
  DistanceUnit,
  PassportBadge,
  PassportStamp,
  UserSession,
} from '../types/karvaan';
import {
  BadgeTierFilter,
  filterMilestoneEntries,
  getMilestoneTierCounts,
} from '../utils/badgeFilterUtils';
import { formatStampDate } from '../utils/passportUtils';
import { BadgeCard, BadgeCardState } from './BadgeCard';
import { BadgeMilestoneModal } from './BadgeMilestoneModal';
import { BadgeShareModal } from './BadgeShareModal';
import { BadgeTierFilterBar } from './BadgeTierFilterBar';
import { PassportCoverCard } from './PassportCoverCard';
import { PassportPreferencesMenu } from './PassportPreferencesMenu';
import {
  PassportSectionTab,
  PassportSectionTabs,
  PassportTabItem,
} from './PassportSectionTabs';
import { Stamp } from './Stamp';
import { SurpriseMePassportSection } from './SurpriseMePassportSection';

interface PassportPageData {
  key: string;
  type: 'cover' | 'city';
  city?: string;
  cityPageNum?: number;
  cityTotalPages?: number;
  cityVisitedCount?: number;
  stamps: PassportStamp[];
}

interface PassportScreenProps {
  session: UserSession;
  stamps: PassportStamp[];
  badges: PassportBadge[];
  pendingSyncCount: number;
  isOnline: boolean;
  syncing: boolean;
  reducedMotionOverride: boolean;
  soundEnabled: boolean;
  hapticsEnabled?: boolean;
  captionsEnabled?: boolean;
  distanceUnit?: DistanceUnit;
  skipRepeatAnimations?: boolean;
  onToggleReducedMotion: () => void;
  onToggleSound: () => void;
  onToggleHaptics?: () => void;
  onToggleCaptions?: () => void;
  onToggleDistanceUnit?: () => void;
  onToggleSkipRepeat?: () => void;
  onSyncNow: () => void;
  onUpdateStampMeta: (
    stampId: string,
    patch: { note?: string; photo_url?: string }
  ) => void;
  onTriggerRerouteFromStamp: (stamp: PassportStamp) => void;
  onReplayMilestoneBadge: (badge: PassportBadge) => void;
  onMarkBadgeShared: (badgeId: string) => void;
  onNavigateItineraries: () => void;
  savedDestinationIds?: Set<string>;
  isBuildingItinerary?: boolean;
  onToggleSaveDestination?: (destinationId: string) => void;
  onBuildItinerary?: (
    destination: Destination,
    daysCount: number,
    budgetTier: BudgetTier
  ) => void;
}

export const PassportScreen: React.FC<PassportScreenProps> = ({
  session,
  stamps,
  badges,
  pendingSyncCount,
  isOnline,
  syncing,
  reducedMotionOverride,
  soundEnabled,
  hapticsEnabled = true,
  captionsEnabled = false,
  distanceUnit = 'km',
  skipRepeatAnimations = false,
  onToggleReducedMotion,
  onToggleSound,
  onToggleHaptics,
  onToggleCaptions,
  onToggleDistanceUnit,
  onToggleSkipRepeat,
  onSyncNow,
  onUpdateStampMeta,
  onTriggerRerouteFromStamp,
  onReplayMilestoneBadge,
  onMarkBadgeShared,
  onNavigateItineraries,
  savedDestinationIds,
  isBuildingItinerary,
  onToggleSaveDestination,
  onBuildItinerary,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion || reducedMotionOverride);

  const [activeSection, setActiveSection] =
    useState<PassportSectionTab>('booklet');
  const [badgeTierFilter, setBadgeTierFilter] =
    useState<BadgeTierFilter>('all');
  const [unlockedBadgesOnly, setUnlockedBadgesOnly] = useState(false);
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [flipDirection, setFlipDirection] = useState<1 | -1>(1);
  const [selectedStamp, setSelectedStamp] = useState<PassportStamp | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [photoDraft, setPhotoDraft] = useState<string | undefined>(undefined);
  const [detailSavedMsg, setDetailSavedMsg] = useState<string | null>(null);
  const [detailErrorMsg, setDetailErrorMsg] = useState<string | null>(null);
  const [shareModalBadge, setShareModalBadge] = useState<PassportBadge | null>(
    null
  );
  const [milestoneShareBadge, setMilestoneShareBadge] =
    useState<PassportBadge | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const visitedStamps = useMemo(
    () => stamps.filter((s) => s.status !== 'skipped'),
    [stamps]
  );

  const visitedCitiesCount = useMemo(
    () => new Set(visitedStamps.map((s) => s.city.toLowerCase())).size,
    [visitedStamps]
  );

  const badgeBackStats = useMemo(
    () => computeBadgeBackStats(stamps, session.primaryArchetype),
    [stamps, session.primaryArchetype]
  );

  const tierCounts = useMemo(() => getMilestoneTierCounts(badges), [badges]);
  const unlockedMilestoneCount = tierCounts.totalUnlocked;

  const filteredMilestoneEntries = useMemo(
    () => filterMilestoneEntries(badges, badgeTierFilter, unlockedBadgesOnly),
    [badges, badgeTierFilter, unlockedBadgesOnly]
  );

  const nextMilestone = useMemo(() => {
    const total = stamps.length;
    const nextCfg = MILESTONE_BADGE_CONFIGS.find(
      (cfg) =>
        !badges.some(
          (b) =>
            b.badge_type === cfg.badgeType ||
            b.tier === cfg.tier ||
            (b.badge_type !== 'city_explorer' &&
              b.milestone_count === cfg.threshold)
        )
    );
    if (!nextCfg) return null;
    const remaining = Math.max(0, nextCfg.threshold - total);
    const pct = Math.min(100, (total / nextCfg.threshold) * 100);
    return { cfg: nextCfg, total, remaining, pct };
  }, [badges, stamps.length]);

  const cityExplorerBadges = useMemo(
    () => badges.filter((b) => b.badge_type === 'city_explorer'),
    [badges]
  );

  const sectionTabs: PassportTabItem[] = useMemo(
    () => [
      { id: 'booklet', label: 'Booklet', count: visitedStamps.length },
      { id: 'badges', label: 'Badges', count: badges.length },
      { id: 'globe', label: 'Surprise Me' },
    ],
    [badges.length, visitedStamps.length]
  );

  // Build cover + grouped city pages (6 stamps per page)
  const pages: PassportPageData[] = useMemo(() => {
    const out: PassportPageData[] = [
      {
        key: 'cover',
        type: 'cover',
        stamps: [],
      },
    ];

    const byCity = new Map<string, PassportStamp[]>();
    stamps.forEach((st) => {
      const cityKey = (st.city || 'India').trim();
      const arr = byCity.get(cityKey) || [];
      arr.push(st);
      byCity.set(cityKey, arr);
    });

    if (byCity.size === 0) {
      out.push({
        key: 'starter-page',
        type: 'city',
        city: 'India Explorer',
        cityPageNum: 1,
        cityTotalPages: 1,
        cityVisitedCount: 0,
        stamps: [],
      });
      return out;
    }

    Array.from(byCity.entries()).forEach(([city, cityStamps]) => {
      const cityVisitedCount = cityStamps.filter(
        (s) => s.status !== 'skipped'
      ).length;
      const totalCityPages = Math.max(1, Math.ceil(cityStamps.length / 6));
      for (let p = 0; p < totalCityPages; p++) {
        out.push({
          key: `city-${city}-${p}`,
          type: 'city',
          city,
          cityPageNum: p + 1,
          cityTotalPages: totalCityPages,
          cityVisitedCount,
          stamps: cityStamps.slice(p * 6, p * 6 + 6),
        });
      }
    });

    return out;
  }, [stamps]);

  const safePageIdx = Math.min(currentPageIdx, Math.max(0, pages.length - 1));
  const activePage = pages[safePageIdx];

  const cityTabs = useMemo(() => {
    const seen = new Set<string>();
    const list: { label: string; pageIdx: number }[] = [
      { label: 'Cover', pageIdx: 0 },
    ];
    pages.forEach((pg, idx) => {
      if (pg.type === 'city' && pg.city && !seen.has(pg.city)) {
        seen.add(pg.city);
        list.push({ label: pg.city, pageIdx: idx });
      }
    });
    return list;
  }, [pages]);

  const goToPage = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(pages.length - 1, nextIdx));
    if (clamped === safePageIdx) return;
    setFlipDirection(clamped > safePageIdx ? 1 : -1);
    setCurrentPageIdx(clamped);
  };

  const openStampDetail = (st: PassportStamp) => {
    setSelectedStamp(st);
    setNoteDraft(st.note || '');
    setPhotoDraft(st.photo_url);
    setDetailSavedMsg(null);
    setDetailErrorMsg(null);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setDetailErrorMsg('Please select a valid image file.');
      setDetailSavedMsg(null);
      return;
    }
    setDetailErrorMsg(null);
    const reader = new FileReader();
    reader.onerror = () => {
      setDetailErrorMsg('Could not read the selected image file.');
      setDetailSavedMsg(null);
    };
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setDetailErrorMsg('Could not read the selected image file.');
        return;
      }
      const img = new Image();
      img.onerror = () => {
        setDetailErrorMsg('Unsupported or corrupted image. Please try another.');
        setDetailSavedMsg(null);
      };
      img.onload = () => {
        try {
          const maxSide = 480;
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const w = Math.max(120, Math.round(img.width * scale));
          const h = Math.max(120, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setDetailErrorMsg('Unable to process image in this browser.');
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          setPhotoDraft(canvas.toDataURL('image/jpeg', 0.78));
        } catch {
          setDetailErrorMsg('Could not process this image. Please try another.');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveDetail = () => {
    if (!selectedStamp) return;
    setDetailErrorMsg(null);
    onUpdateStampMeta(selectedStamp.id, {
      note: noteDraft.trim(),
      photo_url: photoDraft,
    });
    setSelectedStamp((prev) =>
      prev
        ? {
            ...prev,
            note: noteDraft.trim(),
            photo_url: photoDraft,
          }
        : null
    );
    setDetailSavedMsg('Memory saved to passport');
  };

  const handleShareStamp = async (st: PassportStamp) => {
    const text = `I stamped ${st.place_name} in ${st.city} on ${formatStampDate(
      st.timestamp
    )} via Karvaan Passport!${
      st.rarity_title ? ` Unlocked rare "${st.rarity_title}" stamp.` : ''
    }`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Karvaan Stamp: ${st.place_name}`,
          text,
        });
        setDetailSavedMsg('Shared!');
        return;
      }
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setDetailSavedMsg('Stamp summary copied to clipboard');
      }
    } catch {
      setDetailSavedMsg('Share canceled');
    }
  };

  return (
    <div className="min-h-screen bg-[#FEF8F4] text-[#1D1B19] pb-[132px]">
      <main className="max-w-[430px] md:max-w-6xl mx-auto px-5 md:px-6 pt-4 md:pt-8 space-y-4 sm:space-y-6">
        {/* Flagship Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
          <div className="flex items-start justify-between gap-3 min-w-0">
            <div className="space-y-1 min-w-0">
              <h1 className="font-display text-[28px] sm:text-[32px] leading-[34px] sm:leading-[38px] font-bold tracking-tight text-[#1D1B19]">
                Travel Passport
              </h1>
              <p className="text-[13px] md:text-[15px] text-[#584236] tabular-nums">
                {session.name} · {session.primaryArchetype} ·{' '}
                {visitedStamps.length}{' '}
                {visitedStamps.length === 1 ? 'stamp' : 'stamps'} ·{' '}
                {visitedCitiesCount}{' '}
                {visitedCitiesCount === 1 ? 'city' : 'cities'} · {badges.length}{' '}
                {badges.length === 1 ? 'badge' : 'badges'}
              </p>
            </div>
            <div className="sm:hidden shrink-0">
              <PassportPreferencesMenu
                soundEnabled={soundEnabled}
                reducedMotionOverride={reducedMotionOverride}
                hapticsEnabled={hapticsEnabled}
                captionsEnabled={captionsEnabled}
                distanceUnit={distanceUnit}
                skipRepeatAnimations={skipRepeatAnimations}
                onToggleSound={onToggleSound}
                onToggleReducedMotion={onToggleReducedMotion}
                onToggleHaptics={onToggleHaptics}
                onToggleCaptions={onToggleCaptions}
                onToggleDistanceUnit={onToggleDistanceUnit}
                onToggleSkipRepeat={onToggleSkipRepeat}
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {(pendingSyncCount > 0 || !isOnline) && (
              <button
                type="button"
                onClick={onSyncNow}
                disabled={!isOnline || syncing}
                aria-label={
                  !isOnline
                    ? 'Offline mode active, check-ins saved locally'
                    : `Sync ${pendingSyncCount} pending check-ins`
                }
                className="spring-tap h-11 px-4 rounded-full bg-white border border-[#E0C0B1] text-[12px] font-semibold text-[#773300] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A]"
              >
                {!isOnline ? (
                  <>
                    <CloudOff size={15} className="text-[#EA580C]" />
                    <span>Offline ({pendingSyncCount})</span>
                  </>
                ) : (
                  <>
                    <RefreshCw
                      size={15}
                      className={`text-[#EA580C] ${syncing ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {syncing ? 'Syncing...' : `Sync ${pendingSyncCount}`}
                    </span>
                  </>
                )}
              </button>
            )}

            <div className="hidden sm:block shrink-0">
              <PassportPreferencesMenu
                soundEnabled={soundEnabled}
                reducedMotionOverride={reducedMotionOverride}
                hapticsEnabled={hapticsEnabled}
                captionsEnabled={captionsEnabled}
                distanceUnit={distanceUnit}
                skipRepeatAnimations={skipRepeatAnimations}
                onToggleSound={onToggleSound}
                onToggleReducedMotion={onToggleReducedMotion}
                onToggleHaptics={onToggleHaptics}
                onToggleCaptions={onToggleCaptions}
                onToggleDistanceUnit={onToggleDistanceUnit}
                onToggleSkipRepeat={onToggleSkipRepeat}
              />
            </div>
          </div>
        </header>

        {/* Unified Segmented Tabs */}
        <div>
          <PassportSectionTabs
            activeTab={activeSection}
            tabs={sectionTabs}
            onChange={setActiveSection}
            layoutId="passport-main-active-tab"
          />
        </div>

        {/* Focused View Stage */}
        <AnimatePresence mode="wait" initial={false}>
          {activeSection === 'booklet' && (
            <motion.div
              key="section-booklet"
              id="passport-panel-booklet"
              role="tabpanel"
              aria-labelledby="passport-tab-booklet"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0.1 : 0.2 }}
              className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start"
            >
              {/* Primary Booklet Column */}
              <div className="space-y-4 min-w-0">
                {/* City / Cover Quick Tabs */}
                <nav
                  aria-label="Passport sections"
                  className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
                >
                  {cityTabs.map((tab) => {
                    const active =
                      (tab.pageIdx === 0 && safePageIdx === 0) ||
                      (tab.pageIdx > 0 && activePage.city === tab.label);
                    return (
                      <button
                        key={tab.label}
                        type="button"
                        onClick={() => goToPage(tab.pageIdx)}
                        className={`h-10 px-4 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] ${
                          active
                            ? 'bg-[#EA580C] text-white shadow-sm'
                            : 'bg-white text-[#584236] border border-[#E0C0B1]/70 hover:bg-[#F9F2EF]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </nav>

                {/* Page-Flip Passport Book Container */}
                <section
                  aria-label="Passport booklet"
                  className="relative"
                  style={{ perspective: '1200px' }}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={activePage.key}
                      initial={
                        reduceMotion
                          ? { opacity: 0 }
                          : {
                              opacity: 0,
                              rotateY: flipDirection > 0 ? 16 : -16,
                              x: flipDirection > 0 ? 28 : -28,
                            }
                      }
                      animate={{ opacity: 1, rotateY: 0, x: 0 }}
                      exit={
                        reduceMotion
                          ? { opacity: 0 }
                          : {
                              opacity: 0,
                              rotateY: flipDirection > 0 ? -16 : 16,
                              x: flipDirection > 0 ? -28 : 28,
                            }
                      }
                      transition={{ duration: reduceMotion ? 0.12 : 0.28 }}
                      className="rounded-3xl overflow-hidden shadow-xl border border-[#D8C4A8]"
                    >
                      {activePage.type === 'cover' ? (
                        /* REDESIGNED LUXURY PASSPORT FOLIO COVER */
                        <PassportCoverCard
                          holderName={session.name}
                          topTag={session.primaryArchetype}
                          statusLine={
                            nextMilestone
                              ? `Next milestone · ${nextMilestone.cfg.name} (${nextMilestone.remaining} ${nextMilestone.remaining === 1 ? 'stamp' : 'stamps'} to go)`
                              : 'All 3 milestone cards unlocked'
                          }
                          stats={[
                            { label: 'Stamps', value: visitedStamps.length },
                            { label: 'Cities', value: visitedCitiesCount },
                            { label: 'Badges', value: badges.length },
                          ]}
                          secondaryActionLabel="Check in at Stops"
                          onSecondaryAction={onNavigateItineraries}
                          primaryActionLabel="Open City Pages"
                          onPrimaryAction={() => goToPage(1)}
                        />
                      ) : (
                        /* CITY STAMP PAGE (6 SLOTS PER PAGE) */
                        <div className="karvaan-paper-texture p-5 md:p-7 min-h-[420px] flex flex-col justify-between relative">
                          {/* Subtle stitched spine line */}
                          <div
                            aria-hidden="true"
                            className="hidden md:block absolute left-3 top-6 bottom-6 w-[2px] border-l-2 border-dashed border-[#CBB496]/60"
                          />

                          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#D8C4A8]">
                            <div>
                              <p className="text-[11px] font-mono uppercase tracking-widest text-[#8C7264]">
                                Visa &amp; Entry Stamp Page ·{' '}
                                {activePage.cityPageNum}/
                                {activePage.cityTotalPages}
                              </p>
                              <h2 className="font-display text-2xl font-extrabold text-[#1D1B19] flex items-center gap-2">
                                <MapPin size={19} className="text-[#EA580C]" />
                                <span>{activePage.city}</span>
                              </h2>
                            </div>

                            <div className="text-right">
                              <p className="text-[12px] font-semibold text-[#9C4500] tabular-nums">
                                {Math.min(5, activePage.cityVisitedCount || 0)}
                                /5 to {activePage.city} Explorer
                              </p>
                              <div className="w-32 h-1.5 bg-[#E7D8C3] rounded-full overflow-hidden mt-1 ml-auto">
                                <div
                                  className="h-full bg-[#EA580C] rounded-full transition-all duration-300"
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      ((activePage.cityVisitedCount || 0) / 5) *
                                        100
                                    )}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </div>

                          {/* 6-Slot Passport Stamp Grid */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 py-6">
                            {Array.from({ length: 6 }).map((_, slotIdx) => {
                              const stamp = activePage.stamps[slotIdx];
                              if (!stamp) {
                                return (
                                  <div
                                    key={`empty-${slotIdx}`}
                                    aria-label="Locked empty stamp slot"
                                    className="min-h-[144px] rounded-2xl border-2 border-dashed border-[#CDB99C] bg-[#F3E7D3]/45 flex flex-col items-center justify-center gap-1.5 text-[#9B856B] p-3"
                                  >
                                    <Lock size={18} strokeWidth={1.8} />
                                    <span className="text-[11px] font-medium">
                                      Stamp Slot {slotIdx + 1}
                                    </span>
                                  </div>
                                );
                              }

                              const isSkipped = stamp.status === 'skipped';
                              return (
                                <div
                                  key={stamp.id}
                                  className="min-h-[144px] flex flex-col items-center justify-center relative"
                                >
                                  <Stamp
                                    shape={stamp.stamp_type}
                                    color={stamp.category}
                                    rarity={stamp.rarity}
                                    category={stamp.category}
                                    rotation={stamp.rotation}
                                    size="md"
                                    disabled={isSkipped}
                                    onClick={() => openStampDetail(stamp)}
                                    text={{
                                      placeName: stamp.place_name,
                                      city: stamp.city,
                                      date: formatStampDate(stamp.timestamp),
                                      rarityTitle: stamp.rarity_title,
                                      verified: stamp.verified,
                                    }}
                                  />
                                  {isSkipped && (
                                    <span className="mt-1 text-[10px] font-semibold text-[#78716C]">
                                      Tap to reroute
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Page Footer Navigation */}
                          <div className="flex items-center justify-between pt-3 border-t border-[#D8C4A8] text-[12px] text-[#584236]">
                            <span>
                              Tap any stamp to view notes, photos, or reroute
                              skipped stops
                            </span>
                            <span className="font-mono tabular-nums font-semibold">
                              Page {safePageIdx + 1} of {pages.length}
                            </span>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>

                  {/* Page Flip Controls */}
                  <div className="flex items-center justify-between gap-3 pt-4">
                    <button
                      type="button"
                      disabled={safePageIdx === 0}
                      onClick={() => goToPage(safePageIdx - 1)}
                      className="spring-tap h-11 px-4 rounded-full bg-white hover:bg-[#F9F2EF] disabled:opacity-40 border border-[#E0C0B1] text-[#1D1B19] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ChevronLeft size={16} />
                      <span>Prev Page</span>
                    </button>

                    <span className="text-[12px] font-semibold text-[#584236] tabular-nums">
                      {safePageIdx === 0
                        ? 'Cover'
                        : `${activePage.city} (${safePageIdx}/${pages.length - 1})`}
                    </span>

                    <button
                      type="button"
                      disabled={safePageIdx >= pages.length - 1}
                      onClick={() => goToPage(safePageIdx + 1)}
                      className="spring-tap h-11 px-4 rounded-full bg-white hover:bg-[#F9F2EF] disabled:opacity-40 border border-[#E0C0B1] text-[#1D1B19] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Next Page</span>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </section>
              </div>

              {/* Quiet Companion Milestone & Action Rail */}
              <aside className="rounded-3xl bg-white border border-[#E0C0B1]/70 p-5 space-y-5 lg:mt-[56px]">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold text-[#9C4500]">
                      {nextMilestone ? 'Next Milestone' : 'Milestones Complete'}
                    </p>
                    <span className="text-[12px] text-[#584236] tabular-nums">
                      {unlockedMilestoneCount}/3 earned
                    </span>
                  </div>

                  {nextMilestone ? (
                    <>
                      <div>
                        <h2 className="font-display text-[20px] font-bold text-[#1D1B19]">
                          {nextMilestone.cfg.name}
                        </h2>
                        <p className="text-[13px] text-[#584236] tabular-nums mt-0.5">
                          {nextMilestone.remaining}{' '}
                          {nextMilestone.remaining === 1 ? 'stamp' : 'stamps'}{' '}
                          to go · {nextMilestone.total}/
                          {nextMilestone.cfg.threshold}
                        </p>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#F3EDE9] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#FF7A1A] transition-all duration-300"
                          style={{ width: `${nextMilestone.pct}%` }}
                        />
                      </div>
                    </>
                  ) : (
                    <div>
                      <h2 className="font-display text-[20px] font-bold text-[#1D1B19]">
                        All 3 Cards Unlocked
                      </h2>
                      <p className="text-[13px] text-[#584236] mt-0.5">
                        Flip any milestone card to view your traveler stats.
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveSection('badges')}
                    className="spring-tap w-full h-11 px-4 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Award size={15} />
                    <span>View Badges</span>
                  </button>
                </div>

                {/* Quick Snapshot Metrics */}
                <div className="pt-4 border-t border-[#F0E3DA] grid grid-cols-2 gap-4 tabular-nums">
                  <div>
                    <p className="font-display text-2xl font-bold text-[#1D1B19]">
                      {visitedCitiesCount}
                    </p>
                    <p className="text-[12px] text-[#584236]">Cities visited</p>
                  </div>
                  <div>
                    <p className="font-display text-2xl font-bold text-[#1D1B19]">
                      {cityExplorerBadges.length}
                    </p>
                    <p className="text-[12px] text-[#584236]">City badges</p>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="pt-4 border-t border-[#F0E3DA] flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveSection('globe')}
                    className="spring-tap h-11 px-4 rounded-full bg-[#F3EDE9] hover:bg-[#E7E1DE] text-[#1D1B19] text-[13px] font-semibold inline-flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Compass size={15} className="text-[#9C4500]" />
                      <span>Spin Surprise Globe</span>
                    </span>
                    <ChevronRight size={16} className="text-[#8C7264]" />
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateItineraries}
                    className="spring-tap h-11 px-4 rounded-full bg-white hover:bg-[#F9F2EF] border border-[#E0C0B1]/80 text-[#584236] text-[13px] font-semibold inline-flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <MapPin size={15} className="text-[#9C4500]" />
                      <span>Check in at Stops</span>
                    </span>
                    <ChevronRight size={16} className="text-[#8C7264]" />
                  </button>
                </div>
              </aside>
            </motion.div>
          )}

          {activeSection === 'badges' && (
            <motion.section
              key="section-badges"
              id="passport-panel-badges"
              role="tabpanel"
              aria-labelledby="passport-tab-badges"
              aria-label="Passport badges and milestones"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0.1 : 0.2 }}
              className="space-y-5"
            >
              {/* Clean Cream Section Header */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="font-display text-[22px] md:text-[26px] font-bold tracking-tight text-[#1D1B19]">
                    Milestone Badges
                  </h2>
                  <p className="text-[14px] text-[#584236] max-w-2xl">
                    Earn WANDERER (50), RANGER (100), and LEGEND (200)
                    collectible cards. Tap or swipe any unlocked card to flip
                    for traveler stats.
                  </p>
                </div>
                <p className="text-[12px] font-semibold text-[#9C4500] tabular-nums shrink-0">
                  {unlockedMilestoneCount}/3 milestones earned
                  {nextMilestone
                    ? ` · ${nextMilestone.remaining} to ${nextMilestone.cfg.name}`
                    : ''}
                </p>
              </div>

              {/* Quick-Action Tier Filter Bar */}
              <BadgeTierFilterBar
                selectedTier={badgeTierFilter}
                onSelectTier={setBadgeTierFilter}
                unlockedByTier={tierCounts.byTier}
                unlockedOnly={unlockedBadgesOnly}
                totalUnlocked={tierCounts.totalUnlocked}
                onToggleUnlockedOnly={() =>
                  setUnlockedBadgesOnly((prev) => !prev)
                }
                showUnlockedToggle
              />

              {/* Obsidian Gallery Plinth framing the metallic cards */}
              <div className="rounded-[28px] bg-[#0B0B11] text-white px-5 py-6 md:px-10 md:py-8 space-y-6 shadow-[0_24px_60px_rgba(12,10,16,0.28)]">
                {filteredMilestoneEntries.length === 0 ? (
                  <div className="py-10 flex flex-col items-center text-center gap-3">
                    <p className="font-display text-lg font-bold text-white">
                      {badgeTierFilter === 'all'
                        ? 'No milestone cards unlocked yet'
                        : `${badgeTierFilter.charAt(0).toUpperCase() + badgeTierFilter.slice(1)} is still locked`}
                    </p>
                    <p className="text-[13px] text-white/65 max-w-md">
                      {unlockedBadgesOnly
                        ? 'Turn off Unlocked only or choose another tier to inspect progress toward your next milestone card.'
                        : 'Check in at stops to start earning milestone cards.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setBadgeTierFilter('all');
                        setUnlockedBadgesOnly(false);
                      }}
                      className="spring-tap mt-1 h-10 px-5 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white text-[13px] font-bold cursor-pointer"
                    >
                      Show all tiers
                    </button>
                  </div>
                ) : filteredMilestoneEntries.length === 1 ? (
                  /* Single-Tier Collector Spotlight */
                  (() => {
                    const { config: cfg, unlockedBadge } =
                      filteredMilestoneEntries[0];
                    const totalStampsCount = stamps.length;
                    const cardState: BadgeCardState = unlockedBadge
                      ? 'unlocked'
                      : totalStampsCount > 0
                        ? 'in-progress'
                        : 'locked';
                    const remaining = Math.max(
                      0,
                      cfg.threshold - totalStampsCount
                    );
                    const pct = Math.min(
                      100,
                      (totalStampsCount / cfg.threshold) * 100
                    );
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)] gap-8 md:gap-12 items-center max-w-3xl mx-auto py-2">
                        <div className="w-[276px] sm:w-[296px] mx-auto shrink-0">
                          <BadgeCard
                            tier={cfg.tier}
                            name={cfg.name}
                            subtitle={cfg.subtitle}
                            threshold={cfg.threshold}
                            count={totalStampsCount}
                            unlockedAt={unlockedBadge?.unlocked_at}
                            serial={unlockedBadge?.serial_number}
                            state={cardState}
                            userName={session.name}
                            stats={badgeBackStats}
                            distanceUnit={distanceUnit}
                            flippable={cardState === 'unlocked'}
                            reducedMotion={reduceMotion}
                            onShareBadge={
                              unlockedBadge
                                ? () => setMilestoneShareBadge(unlockedBadge)
                                : undefined
                            }
                            className="w-full"
                          />
                        </div>

                        <div className="space-y-5 text-center md:text-left">
                          <div className="space-y-1.5">
                            <p
                              className="text-[11px] font-mono uppercase tracking-[0.2em] font-semibold"
                              style={{ color: cfg.palette.highlight }}
                            >
                              {unlockedBadge
                                ? `Unlocked · ${cfg.statusLabel}`
                                : `Locked · ${cfg.threshold} stamps`}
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

                          {!unlockedBadge && (
                            <div className="space-y-2 max-w-sm mx-auto md:mx-0">
                              <div className="flex items-center justify-between text-[12px] text-white/75 tabular-nums">
                                <span>
                                  {Math.min(totalStampsCount, cfg.threshold)} /{' '}
                                  {cfg.threshold} stamps
                                </span>
                                <span>{remaining} to go</span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor: cfg.palette.primary,
                                  }}
                                />
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                            {unlockedBadge && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onReplayMilestoneBadge(unlockedBadge)
                                  }
                                  className="h-11 px-5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer"
                                >
                                  <RotateCcw size={14} />
                                  <span>Replay Unlock</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMilestoneShareBadge(unlockedBadge)
                                  }
                                  className="h-11 px-5 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white text-[13px] font-bold inline-flex items-center gap-2 cursor-pointer"
                                >
                                  <Share2 size={14} />
                                  <span>Share Card</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setBadgeTierFilter('all');
                                setUnlockedBadgesOnly(false);
                              }}
                              className="h-11 px-4 rounded-full text-white/75 hover:text-white text-[13px] font-semibold cursor-pointer"
                            >
                              View all tiers
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  /* 3-Tier Collectible Milestone Cards (progressive shelf scale on md+) */
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-7 md:gap-10 px-1 md:px-4 pt-2 md:pt-6 pb-1 items-end">
                    {filteredMilestoneEntries.map(
                      ({ config: cfg, unlockedBadge }) => {
                        const totalStampsCount = stamps.length;
                        const cardState: BadgeCardState = unlockedBadge
                          ? 'unlocked'
                          : totalStampsCount > 0
                            ? 'in-progress'
                            : 'locked';

                        const remaining = Math.max(
                          0,
                          cfg.threshold - totalStampsCount
                        );

                        const shelfScaleClass =
                          !reduceMotion && cfg.tier === 3
                            ? 'md:scale-[1.08] md:origin-bottom'
                            : !reduceMotion && cfg.tier === 2
                              ? 'md:scale-[1.04] md:origin-bottom'
                              : '';

                        return (
                          <div
                            key={cfg.badgeType}
                            className={`flex flex-col items-center gap-3 transition-transform duration-300 ${shelfScaleClass}`}
                          >
                            <BadgeCard
                              tier={cfg.tier}
                              name={cfg.name}
                              subtitle={cfg.subtitle}
                              threshold={cfg.threshold}
                              count={totalStampsCount}
                              unlockedAt={unlockedBadge?.unlocked_at}
                              serial={unlockedBadge?.serial_number}
                              state={cardState}
                              userName={session.name}
                              stats={badgeBackStats}
                              distanceUnit={distanceUnit}
                              flippable={cardState === 'unlocked'}
                              reducedMotion={reduceMotion}
                              onShareBadge={
                                unlockedBadge
                                  ? () => setMilestoneShareBadge(unlockedBadge)
                                  : undefined
                              }
                              compact
                            />

                            {unlockedBadge ? (
                              <div className="w-full max-w-[280px] grid grid-cols-2 gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onReplayMilestoneBadge(unlockedBadge)
                                  }
                                  className="h-10 px-3 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                  <RotateCcw size={13} />
                                  <span>Replay</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMilestoneShareBadge(unlockedBadge)
                                  }
                                  className="h-10 px-3 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                  <Share2 size={13} />
                                  <span>Share</span>
                                </button>
                              </div>
                            ) : (
                              <p className="text-[12px] text-white/65 text-center tabular-nums">
                                {totalStampsCount === 0
                                  ? `Unlocks at ${cfg.threshold} stamps`
                                  : `${Math.min(totalStampsCount, cfg.threshold)}/${cfg.threshold} stamps · ${remaining} to go`}
                              </p>
                            )}
                          </div>
                        );
                      }
                    )}
                  </div>
                )}

                {/* Unlocked City Explorer Badges */}
                {cityExplorerBadges.length > 0 && (
                  <div className="space-y-3 pt-5 border-t border-white/10">
                    <p className="text-[12px] font-semibold text-white/75">
                      City Explorer Badges · 5 stamps in one city
                    </p>
                    <div className="flex flex-wrap gap-2.5">
                      {cityExplorerBadges.map((cb) => (
                        <button
                          key={cb.id}
                          type="button"
                          onClick={() => setShareModalBadge(cb)}
                          className="h-10 px-4 rounded-full bg-white/10 hover:bg-white/15 border border-amber-400/40 text-amber-200 text-[13px] font-bold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Sparkles size={14} className="text-[#FF7A1A]" />
                          <span>{cb.title}</span>
                          <Share2 size={13} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </motion.section>
          )}

          {activeSection === 'globe' && (
            <motion.div
              key="section-globe"
              id="passport-panel-globe"
              role="tabpanel"
              aria-labelledby="passport-tab-globe"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0.1 : 0.2 }}
            >
              {/* Surprise Me — Spinnable 3D Terracotta Globe */}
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
        </AnimatePresence>
      </main>

      {/* Stamp Detail Modal (View Note, Photo, Share, or Reroute Skipped Stop) */}
      <AnimatePresence>
        {selectedStamp && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`Details for ${selectedStamp.place_name}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setSelectedStamp(null)}
          >
            <motion.div
              initial={reduceMotion ? { opacity: 0 } : { scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-[#FBF4E6] text-[#1D1B19] border border-[#D8C4A8] p-6 shadow-2xl space-y-4 my-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] font-semibold text-[#9C4500]">
                    {selectedStamp.city} ·{' '}
                    {formatStampDate(selectedStamp.timestamp)}
                  </p>
                  <h3 className="font-display text-xl font-extrabold text-[#1D1B19]">
                    {selectedStamp.place_name}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close stamp detail"
                  onClick={() => setSelectedStamp(null)}
                  className="w-10 h-10 rounded-full bg-white/80 hover:bg-white flex items-center justify-center text-[#584236] cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex justify-center py-1">
                <Stamp
                  shape={selectedStamp.stamp_type}
                  color={selectedStamp.category}
                  rarity={selectedStamp.rarity}
                  category={selectedStamp.category}
                  rotation={selectedStamp.rotation}
                  size="lg"
                  disabled={selectedStamp.status === 'skipped'}
                  text={{
                    placeName: selectedStamp.place_name,
                    city: selectedStamp.city,
                    date: formatStampDate(selectedStamp.timestamp),
                    rarityTitle: selectedStamp.rarity_title,
                    verified: selectedStamp.verified,
                  }}
                />
              </div>

              {selectedStamp.status === 'skipped' ? (
                <div className="rounded-2xl bg-white/85 border border-[#D8C4A8] p-4 space-y-3">
                  <p className="text-[13px] text-[#584236]">
                    This stop was marked as skipped or closed. Launch Karvaan
                    Trip Rescue to swap it for an indoor or nearby alternative.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedStamp;
                      setSelectedStamp(null);
                      onTriggerRerouteFromStamp(target);
                    }}
                    className="w-full h-11 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white text-[13px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Route size={16} />
                    <span>Reroute Skipped Stop</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-[12px] font-semibold">
                    {selectedStamp.verified ? (
                      <span className="inline-flex items-center gap-1 text-[#15803D]">
                        <ShieldCheck size={15} />
                        <span>GPS Verified Check-in</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#78716C]">
                        <ShieldAlert size={15} />
                        <span>Manual Check-in (Unverified)</span>
                      </span>
                    )}
                    <span className="text-[#584236]">
                      {selectedStamp.category}
                    </span>
                  </div>

                  {photoDraft && (
                    <img
                      src={photoDraft}
                      alt={`${selectedStamp.place_name} memory`}
                      className="w-full h-44 object-cover rounded-2xl border border-[#D8C4A8]"
                    />
                  )}

                  <div className="space-y-2">
                    <label
                      htmlFor="detail-stamp-note"
                      className="block text-[12px] font-semibold text-[#584236]"
                    >
                      Passport Note
                    </label>
                    <textarea
                      id="detail-stamp-note"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      rows={2}
                      maxLength={500}
                      placeholder="Write a quick memory about this stop..."
                      className="w-full rounded-xl bg-white px-3 py-2 text-[13px] text-[#1D1B19] border border-[#D8C4A8] focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
                    />
                  </div>

                  {detailErrorMsg && (
                    <p
                      role="alert"
                      className="text-[12px] font-semibold text-[#93000a]"
                    >
                      {detailErrorMsg}
                    </p>
                  )}

                  {detailSavedMsg && (
                    <p
                      role="status"
                      className="text-[12px] font-semibold text-[#15803D] flex items-center gap-1"
                    >
                      <Check size={14} />
                      <span>{detailSavedMsg}</span>
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="h-11 px-3.5 rounded-full bg-white hover:bg-[#F3EDE9] border border-[#D8C4A8] text-[12px] font-semibold text-[#584236] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera size={14} className="text-[#EA580C]" />
                      <span>{photoDraft ? 'Photo' : 'Add Photo'}</span>
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void handleShareStamp(selectedStamp);
                      }}
                      className="h-11 px-3.5 rounded-full bg-white hover:bg-[#F3EDE9] border border-[#D8C4A8] text-[12px] font-semibold text-[#1D1B19] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Share2 size={14} />
                      <span>Share</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDetail}
                      className="flex-1 h-11 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <StampIcon size={14} />
                      <span>Save Note</span>
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shareable City Explorer Modal */}
      <BadgeMilestoneModal
        badge={shareModalBadge}
        userName={session.name}
        topTag={session.primaryArchetype}
        totalStamps={visitedStamps.length}
        reducedMotionOverride={reducedMotionOverride}
        onClose={() => setShareModalBadge(null)}
      />

      {/* Shareable Milestone Card (9:16 / 1:1) */}
      <BadgeShareModal
        badge={milestoneShareBadge}
        userName={session.name}
        topTag={session.primaryArchetype}
        totalStamps={visitedStamps.length}
        stats={badgeBackStats}
        onMarkShared={onMarkBadgeShared}
        onClose={() => setMilestoneShareBadge(null)}
      />
    </div>
  );
};
