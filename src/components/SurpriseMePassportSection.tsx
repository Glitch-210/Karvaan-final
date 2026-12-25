import {
  Bookmark,
  BookmarkCheck,
  Compass,
  Loader2,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, {
  Component,
  ErrorInfo,
  ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { computeDestinationMatch, DESTINATIONS } from '../data/karvaanData';
import {
  ArchetypeName,
  AxisScores,
  BudgetTier,
  Destination,
} from '../types/karvaan';
import { badgeSoundEngine } from '../utils/badgeAudioHaptics';
import {
  checkWebGLSupport,
  detectGlobeCapability,
  formatRupeeBudget,
  pickRandomDestination,
} from '../utils/surpriseGlobeUtils';
import { SafeImage } from './SafeImage';
import type { SpinRequest } from './SurpriseGlobe3D';
import { SurpriseGlobePlaceholder } from './SurpriseGlobePlaceholder';

const LazySurpriseGlobe3D = React.lazy(() => import('./SurpriseGlobe3D'));

interface GlobeErrorBoundaryProps {
  onError: () => void;
  children: ReactNode;
}

interface GlobeErrorBoundaryState {
  hasError: boolean;
}

class GlobeErrorBoundary extends Component<
  GlobeErrorBoundaryProps,
  GlobeErrorBoundaryState
> {
  state: GlobeErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): GlobeErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) {
      return <SurpriseGlobePlaceholder />;
    }
    return this.props.children;
  }
}

export interface SurpriseMePassportSectionProps {
  userScores: AxisScores;
  primaryArchetype: ArchetypeName;
  reducedMotionOverride: boolean;
  soundEnabled?: boolean;
  savedDestinationIds?: Set<string>;
  isBuildingItinerary?: boolean;
  onToggleSaveDestination?: (destinationId: string) => void;
  onBuildItinerary?: (
    destination: Destination,
    daysCount: number,
    budgetTier: BudgetTier
  ) => void;
  onNavigateItineraries: () => void;
}

export const SurpriseMePassportSection: React.FC<
  SurpriseMePassportSectionProps
> = ({
  userScores,
  primaryArchetype,
  reducedMotionOverride,
  soundEnabled = true,
  savedDestinationIds,
  isBuildingItinerary = false,
  onToggleSaveDestination,
  onBuildItinerary,
  onNavigateItineraries,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion || reducedMotionOverride);

  const [hydrated3D, setHydrated3D] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [webglSupported] = useState(() => checkWebGLSupport());

  const [isSpinning, setIsSpinning] = useState(false);
  const [spinRequest, setSpinRequest] = useState<SpinRequest | null>(null);
  const [selectedDestination, setSelectedDestination] =
    useState<Destination | null>(null);
  const [lastDestinationId, setLastDestinationId] = useState<string | null>(
    null
  );
  const [flipCount, setFlipCount] = useState(0);
  const [isGeneratingLocal, setIsGeneratingLocal] = useState(false);

  const fallbackTimerRef = useRef<number | null>(null);
  const seqRef = useRef(0);

  // Lazy-hydrate Three.js strictly after first paint
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setHydrated3D(true);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
      }
    };
  }, []);

  // Reset local button spinner once parent finishes building
  useEffect(() => {
    if (!isBuildingItinerary && isGeneratingLocal) {
      setIsGeneratingLocal(false);
    }
  }, [isBuildingItinerary, isGeneratingLocal]);

  const renderMode = useMemo(() => {
    if (webglFailed) return 'fallback';
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    const deviceMemory =
      nav && 'deviceMemory' in nav
        ? Number((nav as Navigator & { deviceMemory?: number }).deviceMemory)
        : undefined;
    return detectGlobeCapability({
      prefersReducedMotion: reduceMotion,
      hardwareConcurrency: nav?.hardwareConcurrency,
      deviceMemory: Number.isFinite(deviceMemory) ? deviceMemory : undefined,
      webglAvailable: webglSupported,
    });
  }, [reduceMotion, webglFailed, webglSupported]);

  const handleWebGLFallback = useCallback(() => {
    setWebglFailed(true);
    setIsSpinning(false);
  }, []);

  const revealDestination = useCallback(
    (destinationId: string) => {
      const found = DESTINATIONS.find((d) => d.id === destinationId) || null;
      if (found) {
        setSelectedDestination(found);
        setLastDestinationId(found.id);
        badgeSoundEngine.playDestinationUnlock(soundEnabled);
      }
      setIsSpinning(false);
    },
    [soundEnabled]
  );

  const triggerSpin = useCallback(() => {
    if (isSpinning || DESTINATIONS.length === 0) return;

    const next = pickRandomDestination(DESTINATIONS, lastDestinationId);
    if (!next) return;

    setIsSpinning(true);

    if (renderMode === '3d' && hydrated3D) {
      seqRef.current += 1;
      setSpinRequest({ seq: seqRef.current, destinationId: next.id });
      return;
    }

    // Card-flip fallback transition for low-end / reduced-motion devices
    badgeSoundEngine.playGlobeFallbackFlip(soundEnabled);
    setFlipCount((c) => c + 1);
    const delayMs = reduceMotion ? 160 : 620;
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
    }
    fallbackTimerRef.current = window.setTimeout(() => {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(18);
        } catch {
          // Ignore unsupported haptic calls
        }
      }
      revealDestination(next.id);
    }, delayMs);
  }, [
    hydrated3D,
    isSpinning,
    lastDestinationId,
    reduceMotion,
    renderMode,
    revealDestination,
    soundEnabled,
  ]);

  const handleSelectPin = useCallback(
    (destinationId: string) => {
      if (isSpinning) return;
      const found = DESTINATIONS.find((d) => d.id === destinationId);
      if (!found) return;
      setIsSpinning(true);
      seqRef.current += 1;
      setSpinRequest({ seq: seqRef.current, destinationId: found.id });
    },
    [isSpinning]
  );

  const handleGenerateItinerary = useCallback(() => {
    if (!selectedDestination || isBuildingItinerary) return;
    if (onBuildItinerary) {
      setIsGeneratingLocal(true);
      onBuildItinerary(
        selectedDestination,
        selectedDestination.defaultDays,
        'Balanced'
      );
      return;
    }
    onNavigateItineraries();
  }, [
    isBuildingItinerary,
    onBuildItinerary,
    onNavigateItineraries,
    selectedDestination,
  ]);

  const selectedMatch = useMemo(() => {
    if (!selectedDestination) return 0;
    return computeDestinationMatch(userScores, selectedDestination.axes);
  }, [selectedDestination, userScores]);

  const isSelectedSaved = selectedDestination
    ? Boolean(savedDestinationIds?.has(selectedDestination.id))
    : false;

  const estimatedBudget = selectedDestination
    ? selectedDestination.dailyBudget.Balanced * selectedDestination.defaultDays
    : 0;

  return (
    <section
      aria-labelledby="surprise-me-heading"
      data-testid="surprise-me-section"
      data-render-mode={renderMode}
      className="rounded-[28px] bg-white border border-[#E0C0B1]/70 shadow-[0_14px_38px_rgba(29,27,25,0.05)] overflow-hidden"
    >
      {/* Header + Globe Stage */}
      <div className="px-4 pt-4 pb-5 sm:px-6 md:px-8 md:pt-7 md:pb-7 space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-2 sm:gap-3">
          <div className="space-y-0.5 sm:space-y-1">
            <h2
              id="surprise-me-heading"
              className="font-display text-[21px] md:text-[26px] font-bold tracking-tight text-[#1D1B19]"
            >
              Surprise Me
            </h2>
            <p className="text-[13px] sm:text-[14px] text-[#584236] max-w-xl">
              Spin the globe to pick your next escape and launch a one-click
              itinerary.
            </p>
          </div>
          <span className="text-[12px] font-semibold text-[#9C4500]">
            {DESTINATIONS.length} curated escapes
          </span>
        </div>

        {/* Globe Viewport — radial warm clay backdrop, zero blur over WebGL */}
        <div className="relative mx-auto w-full max-w-[520px] h-[238px] sm:h-[312px] rounded-3xl bg-[radial-gradient(circle_at_50%_46%,#fff1e3_0%,#f7e6d6_56%,#f1d9c4_100%)] border border-[#EBD6C5] overflow-hidden flex items-center justify-center">
          {renderMode === '3d' && hydrated3D ? (
            <GlobeErrorBoundary onError={handleWebGLFallback}>
              <Suspense
                fallback={
                  <div className="w-[240px] h-[240px] sm:w-[272px] sm:h-[272px]">
                    <SurpriseGlobePlaceholder label="Loading interactive 3D globe" />
                  </div>
                }
              >
                <LazySurpriseGlobe3D
                  destinations={DESTINATIONS}
                  spinRequest={spinRequest}
                  selectedDestinationId={selectedDestination?.id ?? null}
                  soundEnabled={soundEnabled}
                  onSpinComplete={revealDestination}
                  onFlickSpin={triggerSpin}
                  onSelectPin={handleSelectPin}
                  onWebGLFallback={handleWebGLFallback}
                />
              </Suspense>
            </GlobeErrorBoundary>
          ) : (
            <motion.div
              key={flipCount}
              initial={
                reduceMotion
                  ? { opacity: 0.45 }
                  : { rotateY: -180, scale: 0.9, opacity: 0.4 }
              }
              animate={{ rotateY: 0, scale: 1, opacity: 1 }}
              transition={
                reduceMotion
                  ? { duration: 0.16 }
                  : { duration: 0.62, ease: [0.22, 1, 0.36, 1] }
              }
              style={{ transformPerspective: 900 }}
              className="w-[232px] h-[232px] sm:w-[264px] sm:h-[264px] flex flex-col items-center justify-center"
              data-testid="surprise-globe-fallback"
            >
              <SurpriseGlobePlaceholder
                label={
                  selectedDestination
                    ? `Illustrated globe landed on ${selectedDestination.name}`
                    : 'Illustrated matte terracotta globe'
                }
              />
            </motion.div>
          )}
        </div>

        {/* Spin Control Row */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          {!selectedDestination && (
            <button
              type="button"
              onClick={triggerSpin}
              disabled={isSpinning}
              className="spring-tap h-11 min-w-[168px] px-6 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white shadow-[0_8px_20px_rgba(255,122,26,0.28)] text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-75 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] focus-visible:ring-offset-2"
            >
              {isSpinning ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Spinning...</span>
                </>
              ) : (
                <>
                  <Compass size={16} />
                  <span>Spin Globe</span>
                </>
              )}
            </button>
          )}
          <p className="text-[12px] text-[#584236]">
            {isSpinning
              ? 'Finding your next escape...'
              : renderMode === '3d'
              ? 'Drag to spin · tap any glowing pin'
              : 'Tap Spin to flip to a random destination'}
          </p>
        </div>

        {/* Inline Result Card (reveals smoothly directly below the globe) */}
        <AnimatePresence mode="wait">
          {selectedDestination && (
            <motion.article
              key={selectedDestination.id}
              data-testid="surprise-result-card"
              initial={
                reduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 18, scale: 0.98 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                reduceMotion ? { opacity: 0 } : { opacity: 0, y: -10 }
              }
              transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
              className="mt-2 pt-5 border-t border-[#EEE0D5]"
            >
              <div className="grid grid-cols-1 md:grid-cols-[270px_1fr] gap-5 items-stretch">
                {/* Destination Image with Weather Chip */}
                <div className="relative rounded-2xl overflow-hidden bg-[#F3EDE9] aspect-[16/10] md:aspect-auto md:min-h-[210px]">
                  <SafeImage
                    src={selectedDestination.heroImage}
                    alt={`${selectedDestination.name}, ${selectedDestination.state}`}
                    fallbackLabel={selectedDestination.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-[#1D1B19]/80 text-white text-[12px] font-semibold inline-flex items-center gap-1.5">
                    <span
                      className="material-symbols-outlined text-[15px] text-[#FFB68E]"
                      aria-hidden="true"
                    >
                      {selectedDestination.weatherIcon}
                    </span>
                    <span>{selectedDestination.weather}</span>
                  </div>
                </div>

                {/* Details & One-Click Actions */}
                <div className="flex flex-col justify-between gap-4 py-0.5">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-[12px] font-semibold text-[#9C4500]">
                          {selectedDestination.state} ·{' '}
                          {selectedDestination.region}
                        </p>
                        <h3 className="font-display text-[24px] md:text-[26px] font-extrabold leading-tight text-[#1D1B19]">
                          {selectedDestination.name}
                        </h3>
                      </div>

                      {onToggleSaveDestination && (
                        <button
                          type="button"
                          onClick={() =>
                            onToggleSaveDestination(selectedDestination.id)
                          }
                          aria-label={
                            isSelectedSaved
                              ? `Remove ${selectedDestination.name} from saved`
                              : `Save ${selectedDestination.name}`
                          }
                          aria-pressed={isSelectedSaved}
                          className={`spring-tap h-11 w-11 shrink-0 rounded-full border inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] ${
                            isSelectedSaved
                              ? 'bg-[#FFDBCA] border-[#FF7A1A] text-[#9C4500]'
                              : 'bg-[#F9F2EF] border-[#E0C0B1] text-[#584236] hover:bg-[#F3EDE9]'
                          }`}
                        >
                          {isSelectedSaved ? (
                            <BookmarkCheck size={19} />
                          ) : (
                            <Bookmark size={19} />
                          )}
                        </button>
                      )}
                    </div>

                    <p className="text-[14px] text-[#584236] leading-relaxed">
                      {selectedDestination.subtitle}
                    </p>

                    {/* Clean unboxed inline metrics */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-semibold text-[#1D1B19] tabular-nums">
                      <span>{selectedDestination.defaultDays} days</span>
                      <span aria-hidden="true" className="text-[#8C7264]">
                        ·
                      </span>
                      <span>Est. {formatRupeeBudget(estimatedBudget)}</span>
                      <span aria-hidden="true" className="text-[#8C7264]">
                        ·
                      </span>
                      <span className="text-[#9C4500]">
                        {selectedMatch}% match for {primaryArchetype}
                      </span>
                    </div>

                    {/* Unboxed vibe match tags */}
                    <p className="text-[12px] text-[#584236]">
                      {selectedDestination.vibes.slice(0, 4).join(' · ')}
                    </p>
                  </div>

                  {/* Primary & Secondary Actions */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handleGenerateItinerary}
                      disabled={isBuildingItinerary && isGeneratingLocal}
                      className="spring-tap flex-1 sm:flex-none h-11 px-6 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-[0_8px_20px_rgba(255,122,26,0.28)] disabled:opacity-80 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] focus-visible:ring-offset-2"
                    >
                      {isBuildingItinerary && isGeneratingLocal ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          <span>Building itinerary...</span>
                        </>
                      ) : (
                        <>
                          <RotateCw size={15} />
                          <span>Generate Itinerary</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={triggerSpin}
                      disabled={isSpinning}
                      className="spring-tap h-11 px-5 rounded-full bg-[#F3EDE9] hover:bg-[#E7E1DE] text-[#1D1B19] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9C4500]"
                    >
                      <RefreshCw size={15} />
                      <span>Spin Again</span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.article>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
};
