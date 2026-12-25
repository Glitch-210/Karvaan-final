import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ARCHETYPE_CARD_THEMES,
  computeCardSerial,
  formatRarityFromStats,
  resolveCardPalette,
} from '../../data/archetypeThemes';
import { ARCHETYPES } from '../../data/karvaanData';
import {
  ArchetypeDistributionStats,
  ArchetypeName,
  AxisScores,
} from '../../types/karvaan';
import { ArchetypeEmblem } from './ArchetypeEmblem';

const AXIS_SHORT_LABELS = [
  'Adventure',
  'Social',
  'Budget',
  'Nature',
  'Culture',
] as const;

const GRAIN_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")";

const BURST_PARTICLES = [
  { angle: -150, dist: 155, size: 8, delay: 0, kind: 'diamond' },
  { angle: -125, dist: 175, size: 10, delay: 40, kind: 'spark' },
  { angle: -95, dist: 165, size: 7, delay: 20, kind: 'circle' },
  { angle: -65, dist: 180, size: 9, delay: 50, kind: 'diamond' },
  { angle: -35, dist: 160, size: 11, delay: 10, kind: 'spark' },
  { angle: -10, dist: 150, size: 7, delay: 70, kind: 'circle' },
  { angle: 18, dist: 165, size: 9, delay: 30, kind: 'diamond' },
  { angle: 42, dist: 175, size: 10, delay: 55, kind: 'spark' },
  { angle: 75, dist: 150, size: 7, delay: 15, kind: 'circle' },
  { angle: 110, dist: 165, size: 9, delay: 45, kind: 'diamond' },
  { angle: 140, dist: 175, size: 10, delay: 25, kind: 'spark' },
  { angle: 168, dist: 155, size: 7, delay: 65, kind: 'circle' },
] as const;

interface MiniStatRingProps {
  label: string;
  valuePct: number;
  primaryHex: string;
  secondaryHex: string;
  idSuffix: string;
}

const MiniStatRing: React.FC<MiniStatRingProps> = ({
  label,
  valuePct,
  primaryHex,
  secondaryHex,
  idSuffix,
}) => {
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, valuePct));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;
  const gradId = `ring-${label}-${idSuffix}`;

  return (
    <div className="flex flex-col items-center gap-1 min-w-0">
      <div className="relative w-10 h-10 flex items-center justify-center">
        <svg viewBox="0 0 40 40" className="w-10 h-10 -rotate-90" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={primaryHex} />
              <stop offset="100%" stopColor={secondaryHex} />
            </linearGradient>
          </defs>
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="3.2"
          />
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-[stroke-dashoffset] duration-700 ease-out"
          />
        </svg>
        <span className="absolute text-[10px] font-bold text-[#fef8f4] tabular-nums">
          {clamped}
        </span>
      </div>
      <span className="text-[10px] font-medium text-[#e7ddd6]/80 truncate max-w-full">
        {label}
      </span>
    </div>
  );
};

export interface CollectibleArchetypeCardProps {
  primaryArchetype: ArchetypeName;
  secondaryArchetype: ArchetypeName;
  blendedScores: AxisScores;
  rarityStats?: ArchetypeDistributionStats | null;
  rarityLoading?: boolean;
  userName?: string;
  userId?: string;
  firstRevealTrigger?: number;
  interactive?: boolean;
  idSuffix?: string;
  className?: string;
}

export const CollectibleArchetypeCard: React.FC<CollectibleArchetypeCardProps> = ({
  primaryArchetype,
  secondaryArchetype,
  blendedScores,
  rarityStats = null,
  rarityLoading = false,
  userName,
  userId,
  firstRevealTrigger = 0,
  interactive = true,
  idSuffix = 'live',
  className = '',
}) => {
  const theme = ARCHETYPE_CARD_THEMES[primaryArchetype];
  const archInfo = ARCHETYPES[primaryArchetype];
  const rarity = useMemo(
    () => formatRarityFromStats(primaryArchetype, rarityStats, rarityLoading),
    [primaryArchetype, rarityStats, rarityLoading]
  );
  const palette = useMemo(
    () => resolveCardPalette(primaryArchetype, secondaryArchetype),
    [primaryArchetype, secondaryArchetype]
  );
  const serial = useMemo(
    () => computeCardSerial(userId, userName, primaryArchetype),
    [userId, userName, primaryArchetype]
  );
  const isBlended = secondaryArchetype !== primaryArchetype;

  const [reducedMotion, setReducedMotion] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showBurst, setShowBurst] = useState(false);
  const [tilt, setTilt] = useState({
    rx: 0,
    ry: 0,
    sheenX: 50,
    sheenY: 28,
    hovering: false,
  });
  const [displayPcts, setDisplayPcts] = useState<number[]>(() =>
    interactive
      ? [0, 0, 0, 0, 0]
      : blendedScores.map((s) => Math.round(s * 100))
  );

  const cardRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const lastRevealRef = useRef<number>(-1);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const scoresKey = blendedScores.join(',');

  // Count-up stat rings smoothly on mount or score blend change
  useEffect(() => {
    const targets = blendedScores.map((s) => Math.round(s * 100));
    if (!interactive || reducedMotion) {
      setDisplayPcts(targets);
      return;
    }

    const startVals = [...displayPcts];
    const startTime = performance.now();
    const duration = 700;
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayPcts(
        targets.map((target, idx) =>
          Math.round(startVals[idx] + (target - startVals[idx]) * eased)
        )
      );
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoresKey, interactive, reducedMotion]);

  // First-time reveal animation (face-down flip + sparkle burst)
  useEffect(() => {
    if (!interactive || firstRevealTrigger <= 0) return;
    if (lastRevealRef.current === firstRevealTrigger) return;
    lastRevealRef.current = firstRevealTrigger;

    if (reducedMotion) {
      setIsFlipped(false);
      return;
    }

    setIsFlipped(true);
    setShowBurst(false);

    const flipTimer = window.setTimeout(() => {
      setIsFlipped(false);
      setShowBurst(true);
    }, 160);

    const burstTimer = window.setTimeout(() => {
      setShowBurst(false);
    }, 1250);

    return () => {
      window.clearTimeout(flipTimer);
      window.clearTimeout(burstTimer);
    };
  }, [firstRevealTrigger, interactive, reducedMotion]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || reducedMotion || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));

    const rx = Number((-ny * 9).toFixed(2));
    const ry = Number((nx * 9).toFixed(2));
    const sheenX = Number((((nx + 1) / 2) * 100).toFixed(1));
    const sheenY = Number((((ny + 1) / 2) * 100).toFixed(1));

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      setTilt({ rx, ry, sheenX, sheenY, hovering: true });
    });
  };

  const handlePointerLeave = () => {
    if (!interactive) return;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    setTilt({ rx: 0, ry: 0, sheenX: 50, sheenY: 28, hovering: false });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerDownRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    // Do not hijack button clicks inside card back
    if ((e.target as HTMLElement).closest('button')) return;

    if (pointerDownRef.current) {
      const dx = Math.abs(e.clientX - pointerDownRef.current.x);
      const dy = Math.abs(e.clientY - pointerDownRef.current.y);
      if (dx > 12 || dy > 12) return;
    }
    setIsFlipped((prev) => !prev);
  };

  const handleReplayReveal = () => {
    if (reducedMotion) {
      setIsFlipped(false);
      return;
    }
    setIsFlipped(true);
    setShowBurst(false);
    window.setTimeout(() => {
      setIsFlipped(false);
      setShowBurst(true);
    }, 240);
    window.setTimeout(() => {
      setShowBurst(false);
    }, 1300);
  };

  const parallaxEmblemX = interactive && !reducedMotion ? tilt.ry * 0.85 : 0;
  const parallaxEmblemY = interactive && !reducedMotion ? -tilt.rx * 0.85 : 0;
  const parallaxTitleX = interactive && !reducedMotion ? tilt.ry * 0.45 : 0;
  const parallaxTitleY = interactive && !reducedMotion ? -tilt.rx * 0.45 : 0;
  const parallaxOrbX = interactive && !reducedMotion ? -tilt.ry * 1.4 : 0;
  const parallaxOrbY = interactive && !reducedMotion ? tilt.rx * 1.4 : 0;

  return (
    <div className={`relative select-none ${className}`}>
      {/* Confetti / Sparkle Burst on First Reveal */}
      {showBurst && !reducedMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center z-30 overflow-visible"
        >
          {BURST_PARTICLES.map((pt, idx) => {
            const rad = (pt.angle * Math.PI) / 180;
            const tx = Math.round(Math.cos(rad) * pt.dist);
            const ty = Math.round(Math.sin(rad) * pt.dist);
            const color =
              idx % 3 === 0
                ? palette.primaryHex
                : idx % 3 === 1
                  ? palette.secondaryHex
                  : palette.highlightHex;
            return (
              <span
                key={idx}
                className="karvaan-burst-particle absolute block"
                style={
                  {
                    '--burst-tx': `${tx}px`,
                    '--burst-ty': `${ty}px`,
                    animationDelay: `${pt.delay}ms`,
                    width: `${pt.size}px`,
                    height: `${pt.size}px`,
                    backgroundColor: pt.kind === 'circle' ? color : undefined,
                    borderRadius: pt.kind === 'circle' ? '9999px' : undefined,
                  } as React.CSSProperties
                }
              >
                {pt.kind !== 'circle' && (
                  <svg viewBox="0 0 16 16" className="w-full h-full">
                    {pt.kind === 'diamond' ? (
                      <polygon points="8,1 15,8 8,15 1,8" fill={color} />
                    ) : (
                      <polygon
                        points="8,0 10,6 16,8 10,10 8,16 6,10 0,8 6,6"
                        fill={color}
                      />
                    )}
                  </svg>
                )}
              </span>
            );
          })}
        </div>
      )}

      {/* 3D Perspective Stage */}
      <div
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onClick={handleCardClick}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        aria-label={
          interactive
            ? `${archInfo.name} collectible trading card, serial ${serial}. Activate to flip card.`
            : undefined
        }
        onKeyDown={
          interactive
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsFlipped((prev) => !prev);
                }
              }
            : undefined
        }
        className={`relative w-full aspect-[3/4] ${
          interactive ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7a1a] rounded-[30px]' : ''
        }`}
        style={{ perspective: '1200px' }}
      >
        {/* Inner 3D Tilt Wrapper */}
        <div
          className="relative w-full h-full"
          style={{
            transformStyle: 'preserve-3d',
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry + (isFlipped ? 180 : 0)}deg)`,
            transition: tilt.hovering
              ? 'transform 90ms linear'
              : reducedMotion
                ? 'none'
                : 'transform 680ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* ==================== FRONT FACE ==================== */}
          <div
            className="absolute inset-0 rounded-[28px] p-[2px] overflow-hidden"
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              background: palette.borderGradient,
              boxShadow: `0 24px 56px -12px ${palette.glowRgba}, 0 12px 24px -8px rgba(29, 27, 25, 0.35)`,
            }}
          >
            {/* Charcoal Foil Base */}
            <div className="relative w-full h-full rounded-[26px] bg-[#1b1816] overflow-hidden flex flex-col justify-between p-4 sm:p-5 text-[#fef8f4]">
              {/* Archetype Radial Mesh */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none transition-all duration-500"
                style={{
                  background: `radial-gradient(circle at 22% 14%, ${palette.primaryHex}30 0%, transparent 48%), radial-gradient(circle at 82% 84%, ${palette.secondaryHex}28 0%, transparent 52%), linear-gradient(165deg, #241f1c 0%, #191614 55%, #211b17 100%)`,
                }}
              />

              {/* Subtle Grain Overlay */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none opacity-[0.06] mix-blend-overlay"
                style={{ backgroundImage: GRAIN_DATA_URI }}
              />

              {/* Floating Blurred Orbs (with Parallax) */}
              <div
                aria-hidden="true"
                className="absolute -top-10 -right-8 w-44 h-44 rounded-full blur-3xl pointer-events-none transition-transform duration-150"
                style={{
                  background: palette.primaryHex,
                  opacity: 0.24,
                  transform: `translate3d(${parallaxOrbX}px, ${parallaxOrbY}px, 0)`,
                }}
              />
              <div
                aria-hidden="true"
                className="absolute -bottom-12 -left-10 w-44 h-44 rounded-full blur-3xl pointer-events-none transition-transform duration-150"
                style={{
                  background: palette.secondaryHex,
                  opacity: 0.2,
                  transform: `translate3d(${-parallaxOrbX * 0.8}px, ${-parallaxOrbY * 0.8}px, 0)`,
                }}
              />

              {/* Moving Holographic Cursor Shine */}
              {interactive && !reducedMotion && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none transition-opacity duration-200"
                  style={{
                    opacity: tilt.hovering ? 0.55 : 0.18,
                    background: `radial-gradient(circle 220px at ${tilt.sheenX}% ${tilt.sheenY}%, rgba(255,255,255,0.28) 0%, ${palette.highlightHex}1e 32%, transparent 72%)`,
                    mixBlendMode: 'screen',
                  }}
                />
              )}

              {/* Glassmorphism Inner Panel */}
              <div className="relative z-10 w-full h-full rounded-[20px] bg-white/[0.04] backdrop-blur-md border border-white/[0.11] p-3.5 sm:p-4 flex flex-col justify-between">
                {/* Top Metadata Row: Live Rarity & Serial */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    title={rarity.detailText}
                    aria-label={`Rarity badge: ${rarity.badgeText}. ${rarity.detailText}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold tracking-wide border"
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.06)',
                      borderColor: `${palette.primaryHex}55`,
                      color: palette.highlightHex,
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: palette.primaryHex }}
                    />
                    <span>{rarity.badgeText}</span>
                  </span>

                  <span className="font-mono text-[10px] font-semibold tracking-wider text-[#e7ddd6]/75 tabular-nums">
                    {serial}
                  </span>
                </div>

                {/* Emblem + Tracked Header + Gradient Title + Tagline */}
                <div className="flex flex-col items-center text-center my-auto py-1">
                  <div
                    className="transition-transform duration-150 mb-1.5"
                    style={{
                      transform: `translate3d(${parallaxEmblemX}px, ${parallaxEmblemY}px, 24px)`,
                    }}
                  >
                    <ArchetypeEmblem
                      emblemId={theme.emblemId}
                      primaryHex={palette.primaryHex}
                      secondaryHex={palette.secondaryHex}
                      highlightHex={palette.highlightHex}
                      idSuffix={idSuffix}
                      className="w-20 h-20 sm:w-24 sm:h-24 drop-shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
                    />
                  </div>

                  <p className="text-[10px] font-display font-semibold tracking-[0.22em] text-[#e7ddd6]/70 uppercase mb-1">
                    YOUR TRAVEL ARCHETYPE
                  </p>

                  <h1
                    className="font-display text-[26px] sm:text-[28px] leading-[1.12] font-extrabold tracking-tight text-balance bg-clip-text text-transparent transition-transform duration-150"
                    style={{
                      backgroundImage: palette.titleGradient,
                      transform: `translate3d(${parallaxTitleX}px, ${parallaxTitleY}px, 16px)`,
                    }}
                  >
                    {archInfo.name}
                  </h1>

                  {isBlended && (
                    <p
                      className="text-[11px] font-semibold mt-1 tracking-wide"
                      style={{ color: palette.highlightHex }}
                    >
                      {secondaryArchetype} × {primaryArchetype}
                    </p>
                  )}

                  <p className="text-[12px] sm:text-[12.5px] leading-[1.45] text-[#e7ddd6]/85 italic mt-1.5 max-w-[270px] line-clamp-2">
                    &ldquo;{archInfo.tagline}&rdquo;
                  </p>
                </div>

                {/* 5 Mini Progress Rings */}
                <div className="grid grid-cols-5 gap-1 pt-2.5 pb-2 border-t border-white/[0.08]">
                  {AXIS_SHORT_LABELS.map((axisLabel, i) => (
                    <MiniStatRing
                      key={axisLabel}
                      label={axisLabel}
                      valuePct={displayPcts[i]}
                      primaryHex={palette.primaryHex}
                      secondaryHex={palette.secondaryHex}
                      idSuffix={idSuffix}
                    />
                  ))}
                </div>

                {/* Trait Chips (3 per archetype) */}
                <div className="flex items-center justify-center flex-wrap gap-1.5 py-1.5">
                  {theme.traits.map((trait) => (
                    <span
                      key={trait}
                      className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wide bg-white/[0.06] border border-white/[0.12] text-[#fef8f4]/90"
                    >
                      {trait}
                    </span>
                  ))}
                </div>

                {/* Signature Destination & Best Season Footer */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08] text-[11px]">
                  <div className="min-w-0">
                    <span className="block text-[9px] uppercase tracking-wider text-[#e7ddd6]/55">
                      Signature Destination
                    </span>
                    <span className="font-semibold text-[#fef8f4] truncate block">
                      {theme.signatureDestination}
                    </span>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="block text-[9px] uppercase tracking-wider text-[#e7ddd6]/55">
                      Best Season
                    </span>
                    <span
                      className="font-semibold tabular-nums"
                      style={{ color: palette.highlightHex }}
                    >
                      {theme.bestSeason}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ==================== BACK FACE ==================== */}
          <div
            className="absolute inset-0 rounded-[28px] p-[2px] overflow-hidden"
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
              background: palette.borderGradient,
              boxShadow: `0 24px 56px -12px ${palette.glowRgba}, 0 12px 24px -8px rgba(29, 27, 25, 0.35)`,
            }}
          >
            <div className="relative w-full h-full rounded-[26px] bg-[#181513] overflow-hidden flex flex-col justify-between p-5 text-[#fef8f4]">
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none opacity-25"
                style={{
                  background: `radial-gradient(circle at 50% 45%, ${palette.primaryHex}40 0%, transparent 62%)`,
                }}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none opacity-[0.06]"
                style={{ backgroundImage: GRAIN_DATA_URI }}
              />

              <div className="relative z-10 w-full h-full rounded-[20px] bg-white/[0.04] border border-white/[0.12] p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between text-[10px] tracking-[0.2em] uppercase text-[#e7ddd6]/70">
                  <span>KARVAAN COLLECTOR</span>
                  <span className="font-mono tabular-nums">{serial}</span>
                </div>

                <div className="flex flex-col items-center text-center space-y-3 my-auto">
                  <div className="opacity-85">
                    <ArchetypeEmblem
                      emblemId={theme.emblemId}
                      primaryHex={palette.primaryHex}
                      secondaryHex={palette.secondaryHex}
                      highlightHex={palette.highlightHex}
                      idSuffix={`${idSuffix}-back`}
                      className="w-20 h-20"
                    />
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#fef8f4]">
                      {archInfo.name}
                    </h2>
                    {isBlended && (
                      <p
                        className="text-xs font-semibold mt-0.5"
                        style={{ color: palette.highlightHex }}
                      >
                        Blended with {secondaryArchetype}
                      </p>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-[#e7ddd6]/85 max-w-[270px]">
                    {theme.lore}
                  </p>
                </div>

                <div className="space-y-2.5 pt-3 border-t border-white/[0.1]">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-[#e7ddd6]/65 shrink-0">Rarity</span>
                    <span
                      className="font-semibold text-right truncate tabular-nums"
                      style={{ color: palette.highlightHex }}
                    >
                      {rarity.isLive ? rarity.detailText : rarity.badgeText}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-[#e7ddd6]/65 shrink-0">Top Trail</span>
                    <span className="font-semibold text-[#fef8f4] text-right truncate">
                      {theme.signatureDestination} · {theme.bestSeason}
                    </span>
                  </div>

                  {interactive && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleReplayReveal}
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-[#fef8f4] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          auto_awesome
                        </span>
                        <span>Replay Reveal</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFlipped(false)}
                        className="min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold text-[#1d1b19] cursor-pointer"
                        style={{ backgroundColor: palette.highlightHex }}
                      >
                        Front
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Interactive Hint & Explicit Accessible Flip Control */}
      {interactive && (
        <div className="flex items-center justify-between gap-2 mt-3 px-1">
          <span className="text-xs text-[#584236]">
            {reducedMotion
              ? 'Tap card to inspect front & back'
              : 'Move cursor to tilt · Tap card to flip'}
          </span>
          <button
            type="button"
            onClick={() => setIsFlipped((prev) => !prev)}
            className="min-h-[36px] px-3 py-1 rounded-full bg-white hover:bg-[#f9f2ef] border border-[#e0c0b1]/60 text-xs font-semibold text-[#584236] hover:text-[#9c4500] inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]">
              flip
            </span>
            <span>{isFlipped ? 'Show Front' : 'Card Back'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
