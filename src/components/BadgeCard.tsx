import { Lock } from 'lucide-react';
import React, { useId, useMemo, useRef, useState } from 'react';
import {
  BadgeBackStats,
  getMilestoneConfigByTier,
  MilestoneTier,
} from '../config/milestoneBadges';
import { DistanceUnit } from '../types/karvaan';
import { formatStampDate } from '../utils/passportUtils';
import { BadgeBack } from './BadgeBack';

export type BadgeCardState = 'locked' | 'in-progress' | 'unlocked';

export interface BadgeCardProps {
  tier: MilestoneTier;
  name?: string;
  count: number;
  unlockedAt?: string;
  serial?: string;
  state: BadgeCardState;
  side?: 'front' | 'back';
  onSideChange?: (side: 'front' | 'back') => void;
  subtitle?: string;
  threshold?: number;
  userName?: string;
  stats?: BadgeBackStats;
  distanceUnit?: DistanceUnit;
  flippable?: boolean;
  defaultSide?: 'front' | 'back';
  reducedMotion?: boolean;
  gyroTilt?: { x: number; y: number };
  compact?: boolean;
  showNewRibbon?: boolean;
  onShareBadge?: () => void;
  className?: string;
}

const COMPASS_DOTS = Array.from({ length: 36 }).map((_, i) => {
  const angle = (i * 10 * Math.PI) / 180;
  return {
    cx: 60 + Math.cos(angle) * 39,
    cy: 60 + Math.sin(angle) * 39,
  };
});

/**
 * TIER I — WANDERER: Raised circular brushed-bronze medallion with dotted ring
 * and engraved 4-point compass rose matching the approved design reference.
 */
const WandererMedallion: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const baseGrad = `wandererBase-${uid}`;
  const bevelGrad = `wandererBevel-${uid}`;
  const starLight = `wandererStarL-${uid}`;
  return (
    <svg
      viewBox="0 0 120 120"
      className={compact ? 'w-[86px] h-[86px]' : 'w-[126px] h-[126px]'}
      style={{
        filter:
          'drop-shadow(0 12px 18px rgba(0,0,0,0.62)) drop-shadow(0 2px 4px rgba(0,0,0,0.45))',
      }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={baseGrad} cx="36%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#E4B379" />
          <stop offset="48%" stopColor="#B88149" />
          <stop offset="86%" stopColor="#7C4E24" />
          <stop offset="100%" stopColor="#4A2A10" />
        </radialGradient>
        <linearGradient id={bevelGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5CFA0" />
          <stop offset="50%" stopColor="#8C5A2B" />
          <stop offset="100%" stopColor="#4A2A10" />
        </linearGradient>
        <linearGradient id={starLight} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F7D7AD" />
          <stop offset="50%" stopColor="#C48D52" />
          <stop offset="100%" stopColor="#5C3618" />
        </linearGradient>
      </defs>
      {/* Outer raised coin bevel */}
      <circle cx="60" cy="60" r="54" fill={`url(#${bevelGrad})`} />
      {/* Inner recessed bronze dome */}
      <circle
        cx="60"
        cy="60"
        r="49"
        fill={`url(#${baseGrad})`}
        stroke="#4A290F"
        strokeWidth="1.4"
      />
      {/* Dotted compass perimeter */}
      {COMPASS_DOTS.map((d, i) => (
        <circle key={i} cx={d.cx} cy={d.cy} r="1" fill="#F6D8AE" opacity="0.82" />
      ))}
      {/* Engraved 4-point compass rose */}
      <polygon
        points="60,22 69,51 98,60 69,69 60,98 51,69 22,60 51,51"
        fill={`url(#${starLight})`}
        stroke="#361B07"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {/* Crisp bevel facets inside compass rose */}
      <polygon points="60,22 60,60 51,51" fill="#FCE5C4" opacity="0.45" />
      <polygon points="98,60 60,60 69,51" fill="#FCE5C4" opacity="0.3" />
      <polygon points="60,98 60,60 69,69" fill="#3B1E08" opacity="0.35" />
      <polygon points="22,60 60,60 51,69" fill="#3B1E08" opacity="0.28" />
      {/* Bright center rivet */}
      <circle
        cx="60"
        cy="60"
        r="5.5"
        fill="#FFF0D6"
        stroke="#4A2A10"
        strokeWidth="1.5"
      />
    </svg>
  );
};

/**
 * TIER II — RANGER: Polished platinum circular medallion cradling a winged
 * dark-sapphire meridian globe and glowing crystal dot (matched to reference).
 */
const RangerMedallion: React.FC<{
  compact?: boolean;
  reducedMotion?: boolean;
}> = ({ compact, reducedMotion }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const discGrad = `rangerDisc-${uid}`;
  const globeGrad = `rangerGlobe-${uid}`;
  const wingGrad = `rangerWing-${uid}`;
  return (
    <svg
      viewBox="0 0 120 120"
      className={compact ? 'w-[90px] h-[90px]' : 'w-[132px] h-[132px]'}
      style={{
        filter:
          'drop-shadow(0 12px 22px rgba(3, 12, 34, 0.72)) drop-shadow(0 0 18px rgba(96, 165, 250, 0.35))',
      }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={discGrad} cx="42%" cy="24%" r="76%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor="#CBD9EB" />
          <stop offset="86%" stopColor="#8AA3C0" />
          <stop offset="100%" stopColor="#5D7491" />
        </radialGradient>
        <radialGradient id={globeGrad} cx="40%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#2858A8" />
          <stop offset="55%" stopColor="#0E2859" />
          <stop offset="100%" stopColor="#071530" />
        </radialGradient>
        <linearGradient id={wingGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5F8FC" />
          <stop offset="55%" stopColor="#B8CADF" />
          <stop offset="100%" stopColor="#6D84A0" />
        </linearGradient>
      </defs>

      {/* Platinum medallion sphere */}
      <circle cx="60" cy="60" r="54" fill={`url(#${discGrad})`} />

      {/* Left Wing (3 crisp layered feathers) */}
      <g stroke="#284266" strokeWidth="1.2" strokeLinejoin="round">
        <path
          d="M44 55 C28 45, 16 42, 10 47 C22 50, 32 54, 42 59 Z"
          fill={`url(#${wingGrad})`}
        />
        <path
          d="M42 60 C27 56, 17 56, 12 60 C24 62, 33 63, 42 65 Z"
          fill={`url(#${wingGrad})`}
        />
        <path
          d="M44 66 C30 66, 21 67, 17 71 C27 72, 36 71, 45 69 Z"
          fill={`url(#${wingGrad})`}
        />
      </g>

      {/* Right Wing */}
      <g stroke="#284266" strokeWidth="1.2" strokeLinejoin="round">
        <path
          d="M76 55 C92 45, 104 42, 110 47 C98 50, 88 54, 78 59 Z"
          fill={`url(#${wingGrad})`}
        />
        <path
          d="M78 60 C93 56, 103 56, 108 60 C96 62, 87 63, 78 65 Z"
          fill={`url(#${wingGrad})`}
        />
        <path
          d="M76 66 C90 66, 99 67, 103 71 C93 72, 84 71, 75 69 Z"
          fill={`url(#${wingGrad})`}
        />
      </g>

      {/* Deep Sapphire Meridian Globe */}
      <circle
        cx="60"
        cy="62"
        r="21"
        fill={`url(#${globeGrad})`}
        stroke="#DCE7F5"
        strokeWidth="1.6"
      />
      <ellipse
        cx="60"
        cy="62"
        rx="9.5"
        ry="20.5"
        fill="none"
        stroke="#D4E4F7"
        strokeWidth="1.15"
        strokeOpacity="0.82"
      />
      <line
        x1="60"
        y1="41.5"
        x2="60"
        y2="82.5"
        stroke="#D4E4F7"
        strokeWidth="1.15"
        strokeOpacity="0.72"
      />
      <line
        x1="39.5"
        y1="62"
        x2="80.5"
        y2="62"
        stroke="#D4E4F7"
        strokeWidth="1.15"
        strokeOpacity="0.82"
      />
      <path
        d="M42 52 Q60 56 78 52"
        fill="none"
        stroke="#D4E4F7"
        strokeWidth="1.05"
        strokeOpacity="0.7"
      />
      <path
        d="M42 72 Q60 68 78 72"
        fill="none"
        stroke="#D4E4F7"
        strokeWidth="1.05"
        strokeOpacity="0.7"
      />

      {/* Glowing Sapphire Crystal Inlay perched above globe (Animated Layer 2) */}
      <g
        className={reducedMotion ? '' : 'karvaan-ranger-sparkle'}
        style={{ transformOrigin: '60px 30px' }}
      >
        <circle cx="60" cy="30" r="8" fill="#3B82F6" opacity="0.28" />
        <circle
          cx="60"
          cy="30"
          r="4.2"
          fill="#60A5FA"
          stroke="#DBEAFE"
          strokeWidth="0.9"
        />
        <circle cx="58.7" cy="28.7" r="1.2" fill="#FFFFFF" opacity="0.92" />
      </g>
    </svg>
  );
};

/**
 * TIER III — LEGEND: Luminous 24k gold medallion with constellation compass,
 * radiating lines, white star nodes, and pulsing golden halo.
 */
const LegendMedallion: React.FC<{
  compact?: boolean;
  reducedMotion?: boolean;
}> = ({ compact, reducedMotion }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const discGrad = `legendDisc-${uid}`;
  const rimGrad = `legendRim-${uid}`;
  const haloGrad = `legendHalo-${uid}`;
  return (
    <svg
      viewBox="0 0 132 132"
      className={compact ? 'w-[94px] h-[94px]' : 'w-[140px] h-[140px]'}
      style={{
        filter:
          'drop-shadow(0 12px 24px rgba(0, 0, 0, 0.7)) drop-shadow(0 0 24px rgba(255, 200, 72, 0.55))',
      }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={haloGrad} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFE98A" stopOpacity="0.65" />
          <stop offset="68%" stopColor="#FFB300" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#FFB300" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={discGrad} cx="42%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#FFF7C4" />
          <stop offset="38%" stopColor="#FFD23F" />
          <stop offset="78%" stopColor="#E69B00" />
          <stop offset="100%" stopColor="#A66500" />
        </radialGradient>
        <linearGradient id={rimGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF6C9" />
          <stop offset="50%" stopColor="#E2B03B" />
          <stop offset="100%" stopColor="#8A5D0A" />
        </linearGradient>
      </defs>

      {/* Breathing Halo (Animated Layer 4) */}
      <circle
        cx="66"
        cy="66"
        r="64"
        fill={`url(#${haloGrad})`}
        className={reducedMotion ? '' : 'karvaan-legend-halo'}
        style={{ transformOrigin: '66px 66px' }}
      />

      {/* Outer gold bezel */}
      <circle cx="66" cy="66" r="54" fill={`url(#${rimGrad})`} />
      <circle
        cx="66"
        cy="66"
        r="49"
        fill={`url(#${discGrad})`}
        stroke="#6B4200"
        strokeWidth="1.4"
      />

      {/* Diagonal constellation rays with white star nodes */}
      {[
        [36, 36],
        [96, 36],
        [96, 96],
        [36, 96],
      ].map(([x, y], i) => (
        <g key={i}>
          <line
            x1="66"
            y1="66"
            x2={x}
            y2={y}
            stroke="#FFF9DC"
            strokeWidth="1.3"
            strokeOpacity="0.88"
          />
          <circle cx={x} cy={y} r="3.2" fill="#FFFFFF" />
        </g>
      ))}

      {/* Razor-sharp engraved 4-point compass star */}
      <polygon
        points="66,18 75,57 114,66 75,75 66,114 57,75 18,66 57,57"
        fill="#FFD447"
        stroke="#4D2E00"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <polygon points="66,18 66,66 57,57" fill="#FFF7C8" opacity="0.72" />
      <polygon points="114,66 66,66 75,57" fill="#FFF7C8" opacity="0.55" />
      <polygon points="66,114 66,66 75,75" fill="#9A6000" opacity="0.45" />
      <polygon points="18,66 66,66 57,75" fill="#9A6000" opacity="0.32" />

      {/* Blazing core star */}
      <circle
        cx="66"
        cy="66"
        r="6.2"
        fill="#FFFFFF"
        stroke="#6B4200"
        strokeWidth="1.6"
      />
    </svg>
  );
};

const LEGEND_STARFIELD = [
  { top: '14%', left: '16%' },
  { top: '19%', left: '70%' },
  { top: '26%', left: '24%' },
  { top: '34%', left: '84%' },
  { top: '44%', left: '11%' },
  { top: '52%', left: '89%' },
  { top: '61%', left: '17%' },
  { top: '67%', left: '78%' },
  { top: '72%', left: '28%' },
  { top: '71%', left: '66%' },
  { top: '39%', left: '34%' },
  { top: '64%', left: '46%' },
];

export const BadgeCard: React.FC<BadgeCardProps> = ({
  tier,
  name,
  count,
  unlockedAt,
  serial,
  state,
  side: controlledSide,
  onSideChange,
  subtitle,
  threshold,
  userName = 'YOUR NAME',
  stats,
  distanceUnit = 'km',
  flippable = true,
  defaultSide = 'front',
  reducedMotion = false,
  gyroTilt,
  compact = false,
  showNewRibbon = false,
  onShareBadge,
  className = '',
}) => {
  const cfg = getMilestoneConfigByTier(tier);
  const resolvedName = name || cfg.name;
  const resolvedSubtitle = subtitle || cfg.subtitle;
  const resolvedThreshold = threshold || cfg.threshold;
  const resolvedSerial = serial || 'No. 000000';

  const [internalSide, setInternalSide] = useState<'front' | 'back'>(defaultSide);
  const activeSide = controlledSide ?? internalSide;

  const [pointerTilt, setPointerTilt] = useState({ x: 0, y: 0 });
  const [glintKey, setGlintKey] = useState(0);
  const swipeStartXRef = useRef<number | null>(null);

  const effectiveTiltX =
    state === 'unlocked' && !reducedMotion
      ? Math.max(-10, Math.min(10, pointerTilt.x + (gyroTilt?.x || 0)))
      : 0;
  const effectiveTiltY =
    state === 'unlocked' && !reducedMotion
      ? Math.max(-10, Math.min(10, pointerTilt.y + (gyroTilt?.y || 0)))
      : 0;

  const setSide = (next: 'front' | 'back') => {
    if (onSideChange) onSideChange(next);
    else setInternalSide(next);
  };

  const progressPct = Math.min(
    100,
    Math.round((count / Math.max(1, resolvedThreshold)) * 100)
  );
  const ringRadius = compact ? 30 : 40;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset =
    ringCircumference - (progressPct / 100) * ringCircumference;

  // Emblem parallax: ~60px perceived float above full-size surface via Z + XY shift
  const parallaxX = compact ? effectiveTiltY * 0.5 : effectiveTiltY * 1.1;
  const parallaxY = compact ? -effectiveTiltX * 0.5 : -effectiveTiltX * 1.1;
  const holoAngle = 126 + effectiveTiltY * 4.5 - effectiveTiltX * 3;

  const goldDustParticles = useMemo(
    () => [
      { left: '15%', delay: '0s', dur: '4.1s', drift: '9px' },
      { left: '30%', delay: '1.3s', dur: '4.6s', drift: '-10px' },
      { left: '54%', delay: '0.5s', dur: '3.9s', drift: '12px' },
      { left: '72%', delay: '2.0s', dur: '4.9s', drift: '-11px' },
      { left: '86%', delay: '2.7s', dur: '4.2s', drift: '7px' },
    ],
    []
  );

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || state !== 'unlocked') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setPointerTilt({
      x: -py * 13,
      y: px * 13,
    });
  };

  const handlePointerLeave = () => {
    setPointerTilt({ x: 0, y: 0 });
  };

  const handleToggleSide = () => {
    if (!flippable || state !== 'unlocked') return;
    if (!reducedMotion) {
      setGlintKey((k) => k + 1);
    }
    setSide(activeSide === 'front' ? 'back' : 'front');
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    swipeStartXRef.current = e.clientX;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeStartXRef.current !== null) {
      const dx = e.clientX - swipeStartXRef.current;
      swipeStartXRef.current = null;
      if (Math.abs(dx) > 42 && flippable && state === 'unlocked') {
        handleToggleSide();
      }
    }
  };

  const fallbackStats: BadgeBackStats = stats || {
    totalStamps: count,
    firstStampDate: '',
    firstStampPlace: '',
    daysSinceFirstStamp: null,
    citiesVisited: 0,
    countriesVisited: 0,
    tripsCompleted: 0,
    distanceKm: 0,
    topTag: '',
    favoriteCategory: '',
    rarestStampTitle: '',
    longestTripDays: null,
    tribeSummary: '',
    routePoints: [],
    mostVisitedRegionLabel: '',
    rarityPercent: null,
  };

  // ---------------------------------------------------------------------------
  // LOCKED & IN-PROGRESS SILHOUETTE STATES
  // ---------------------------------------------------------------------------
  if (state !== 'unlocked') {
    const isInProgress = state === 'in-progress';
    const blurredPreview =
      tier === 1
        ? 'linear-gradient(155deg, #8C5A2B, #3E2614, #1A0F08)'
        : tier === 2
          ? 'linear-gradient(155deg, #2358B8, #0B2A5B, #06132B)'
          : 'radial-gradient(circle at 25% 25%, #A855F7, transparent 52%), radial-gradient(circle at 80% 70%, #06B6D4, transparent 50%), #090912';

    return (
      <div
        aria-label={`${resolvedName} Tier ${tier} badge — ${count} of ${resolvedThreshold} stamps (${isInProgress ? 'In progress' : 'Locked'})`}
        className={`relative aspect-[19/27] w-full rounded-[26px] ${compact ? 'p-[8px]' : 'p-[12px]'} select-none overflow-hidden ${className}`}
        style={{
          background:
            'linear-gradient(145deg, rgba(255,255,255,0.14), rgba(255,255,255,0.03))',
          boxShadow: isInProgress
            ? `0 18px 36px -12px rgba(0,0,0,0.72), 0 0 24px -8px ${cfg.palette.glow}`
            : '0 14px 30px -12px rgba(0,0,0,0.7)',
        }}
      >
        <div className="relative h-full w-full rounded-[15px] overflow-hidden flex flex-col justify-between p-4 text-white bg-[#0B0B10]">
          {/* Blurred material preview */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-45 blur-md pointer-events-none"
            style={{ background: blurredPreview }}
          />
          <div className="relative z-10 text-center text-[9.5px] font-semibold tracking-[0.22em] uppercase text-white/65">
            TIER {tier === 1 ? 'I' : tier === 2 ? 'II' : 'III'} · {cfg.statusLabel}
          </div>

          <div className="relative z-10 flex flex-col items-center justify-center my-auto gap-3">
            <div className="relative flex items-center justify-center">
              <svg
                className={compact ? 'w-[72px] h-[72px] -rotate-90' : 'w-24 h-24 -rotate-90'}
                viewBox={compact ? '0 0 72 72' : '0 0 96 96'}
                aria-hidden="true"
              >
                <circle
                  cx={compact ? 36 : 48}
                  cy={compact ? 36 : 48}
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth={compact ? 4 : 5}
                />
                {isInProgress && (
                  <circle
                    cx={compact ? 36 : 48}
                    cy={compact ? 36 : 48}
                    r={ringRadius}
                    fill="none"
                    stroke={cfg.palette.primary}
                    strokeWidth={compact ? 4 : 5}
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                    className="transition-all duration-500"
                  />
                )}
              </svg>
              <div
                className={`absolute rounded-full bg-black/60 border border-white/15 flex items-center justify-center ${
                  compact ? 'w-11 h-11' : 'w-14 h-14'
                }`}
              >
                <Lock
                  size={compact ? 17 : 22}
                  style={{
                    color: isInProgress
                      ? cfg.palette.highlight
                      : 'rgba(255,255,255,0.52)',
                  }}
                />
              </div>
            </div>

            <div className="text-center space-y-1">
              <p
                className={`font-cinzel font-bold tracking-[0.18em] ${
                  compact ? 'text-[15px]' : 'text-[20px]'
                }`}
                style={{ color: cfg.palette.highlight }}
              >
                {resolvedName}
              </p>
              <p className="text-[11px] font-semibold tabular-nums text-white/85">
                {count} / {resolvedThreshold} stamps
              </p>
            </div>
          </div>

          <div className="relative z-10 border-t border-white/12 pt-2 text-center">
            <p className="text-[9.5px] text-white/60">
              {isInProgress
                ? `${Math.max(0, resolvedThreshold - count)} more to unlock`
                : 'Sealed milestone'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // UNLOCKED COLLECTIBLE CARD (MATCHES APPROVED DESIGN REFERENCE 1:1)
  // ---------------------------------------------------------------------------
  const bevelFrameStyle: React.CSSProperties =
    tier === 1
      ? {
          background:
            'linear-gradient(145deg, #F0C28A 0%, #8C5A2B 36%, #C98B4B 68%, #5E3A1A 100%)',
          boxShadow: `0 24px 48px -12px ${cfg.palette.shadow}, 0 0 32px -4px ${cfg.palette.glow}`,
        }
      : tier === 2
        ? {
            background:
              'linear-gradient(145deg, #FFFFFF 0%, #9FB6CD 30%, #EEF3F9 64%, #7F97B3 100%)',
            boxShadow: `0 28px 56px -12px ${cfg.palette.shadow}, 0 0 38px -2px ${cfg.palette.glow}`,
          }
        : {
            background:
              'conic-gradient(from 135deg, #FFF5C8, #E5B03B, #9A660C, #FFE58A, #C99124, #FFF5C8)',
            boxShadow: `0 32px 66px -10px ${cfg.palette.shadow}, 0 0 54px 2px ${cfg.palette.glow}`,
          };

  const innerPanelStyle: React.CSSProperties =
    tier === 1
      ? {
          background:
            'radial-gradient(circle at 50% 34%, rgba(201,139,75,0.2), transparent 55%), linear-gradient(180deg, #3E2614 0%, #2D1A0E 55%, #1E1109 100%)',
        }
      : tier === 2
        ? {
            background:
              'radial-gradient(circle at 46% 32%, rgba(96,165,250,0.34), transparent 52%), linear-gradient(155deg, #2358B8 0%, #0B2A5B 52%, #071533 100%)',
          }
        : {
            background:
              'radial-gradient(circle at 14% 26%, rgba(168,36,128,0.68), transparent 48%), radial-gradient(circle at 86% 42%, rgba(20,178,184,0.52), transparent 48%), radial-gradient(circle at 54% 88%, rgba(88,36,158,0.62), transparent 56%), linear-gradient(165deg, #1E0E2A 0%, #0C0C1E 54%, #06060D 100%)',
          };

  const formattedUnlockDate = unlockedAt
    ? formatStampDate(unlockedAt).toUpperCase()
    : '21 DEC 2026';

  const tierRoman = tier === 1 ? 'I' : tier === 2 ? 'II' : 'III';
  const paddingFrame = compact ? 'p-[8px]' : 'p-[12px]';

  const frontFaceContent = (
    <div
      className={`relative h-full w-full rounded-[15px] overflow-hidden flex flex-col justify-between text-white ${
        compact ? 'px-3 pt-4 pb-3' : 'px-5 pt-6 pb-5'
      }`}
      style={innerPanelStyle}
    >
      {/* TIER I: Fine brushed-metal vertical grain + 1 animated light sweep */}
      {tier === 1 && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-28 mix-blend-overlay"
            style={{
              backgroundImage:
                'repeating-linear-gradient(90deg, rgba(255,255,255,0.16) 0px, rgba(0,0,0,0.28) 1px, transparent 2px, transparent 3px)',
            }}
          />
          {!reducedMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-y-12 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#FFE8C8]/25 to-transparent karvaan-badge-sweep-6s"
            />
          )}
        </>
      )}

      {/* TIER II: Faceted diagonal sapphire highlights + tilt sweep */}
      {tier === 2 && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-50"
            style={{
              background: `linear-gradient(${122 + effectiveTiltY * 3.5}deg, transparent 18%, rgba(255,255,255,0.18) 38%, rgba(147,197,253,0.08) 44%, transparent 62%)`,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-35"
            style={{
              background:
                'linear-gradient(218deg, rgba(255,255,255,0.18) 0%, transparent 32%, transparent 68%, rgba(96,165,250,0.22) 100%)',
            }}
          />
          {!reducedMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-y-12 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent karvaan-badge-sweep-6s"
            />
          )}
        </>
      )}

      {/* TIER III: Living aurora + tilt-reactive color-dodge holo + starfield + gold dust + diagonal LEGENDARY ribbon */}
      {tier === 3 && (
        <>
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-6 opacity-80 ${
              reducedMotion ? '' : 'karvaan-legend-aurora'
            }`}
            style={{
              background:
                'radial-gradient(circle at 20% 24%, rgba(196,42,136,0.58), transparent 46%), radial-gradient(circle at 82% 40%, rgba(22,196,198,0.48), transparent 46%), radial-gradient(circle at 50% 85%, rgba(110,56,198,0.52), transparent 52%)',
            }}
          />
          {/* Subtle starfield dots */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            {LEGEND_STARFIELD.map((st, idx) => (
              <span
                key={idx}
                className="absolute w-[2px] h-[2px] rounded-full bg-white/65"
                style={{ top: st.top, left: st.left }}
              />
            ))}
          </div>
          {/* Holographic color-dodge layer shifting with tilt */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-32 mix-blend-color-dodge"
            style={{
              background: `linear-gradient(${holoAngle}deg, rgba(255,0,153,0.45) 0%, rgba(0,229,255,0.45) 36%, rgba(168,85,247,0.42) 70%, rgba(255,211,107,0.52) 100%)`,
            }}
          />
          {/* Light sweep */}
          {!reducedMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-y-12 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#FFF0BC]/34 to-transparent karvaan-badge-sweep-6s"
            />
          )}
          {/* Gold-dust rising particles */}
          {!reducedMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              {goldDustParticles.map((p, i) => (
                <span
                  key={i}
                  className="absolute bottom-8 w-[3px] h-[3px] rounded-full bg-[#FFE28A] shadow-[0_0_6px_#FFB300] karvaan-legend-dust"
                  style={
                    {
                      left: p.left,
                      animationDelay: p.delay,
                      '--dust-dur': p.dur,
                      '--dust-x': p.drift,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          )}
          {/* Top-right diagonal LEGENDARY ribbon matching approved design */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute z-20 text-center font-extrabold tracking-[0.18em] uppercase shadow-md ${
              compact
                ? 'top-[13px] -right-[28px] w-[104px] py-[2.5px] text-[6.5px]'
                : 'top-[15px] -right-[40px] w-[138px] py-[3.5px] text-[8px]'
            } rotate-45`}
            style={{
              background: cfg.palette.ribbonBg,
              color: cfg.palette.ribbonText,
            }}
          >
            {showNewRibbon ? 'NEW · LEGEND' : 'LEGENDARY'}
          </div>
        </>
      )}

      {/* NEW ribbon for Tier I & II right after unlock */}
      {showNewRibbon && tier < 3 && (
        <span
          className="absolute top-3 right-3 z-20 px-2 py-0.5 rounded-sm text-[8px] font-extrabold tracking-[0.18em] uppercase shadow"
          style={{
            background: cfg.palette.highlight,
            color: tier === 2 ? '#071533' : '#241409',
          }}
        >
          NEW
        </span>
      )}

      {/* Moving tilt specular highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-28"
        style={{
          background: `radial-gradient(circle at ${50 + effectiveTiltY * 3.5}% ${
            32 - effectiveTiltX * 3.5
          }%, rgba(255,255,255,0.45), transparent 52%)`,
        }}
      />

      {/* Top Tier Label */}
      <div className="relative z-10 text-center shrink-0 pr-0.5">
        <span
          className={`font-semibold uppercase ${
            compact
              ? 'text-[8px] tracking-[0.18em]'
              : 'text-[9.5px] tracking-[0.2em]'
          }`}
          style={{ color: tier === 1 ? '#E6C7A3' : tier === 2 ? '#DCE8F8' : '#F6E7FF' }}
        >
          TIER {tierRoman} · {cfg.statusLabel}
        </span>
      </div>

      {/* Central Raised Circular Medallion Emblem (with tilt parallax) */}
      <div
        className="relative z-10 flex-1 min-h-0 flex items-center justify-center"
        style={{
          transform: `translate3d(${parallaxX}px, ${parallaxY}px, ${
            compact ? 22 : 60
          }px)`,
          transition: 'transform 140ms ease-out',
        }}
      >
        {tier === 1 && <WandererMedallion compact={compact} />}
        {tier === 2 && (
          <RangerMedallion compact={compact} reducedMotion={reducedMotion} />
        )}
        {tier === 3 && (
          <LegendMedallion compact={compact} reducedMotion={reducedMotion} />
        )}
      </div>

      {/* Cinzel Title, Stamp Count, Tagline */}
      <div
        className={`relative z-10 text-center shrink-0 ${
          compact ? 'space-y-1.5 mb-1.5' : 'space-y-2.5 mb-2.5'
        }`}
      >
        <h3
          className={`font-cinzel font-extrabold leading-none whitespace-nowrap ${
            compact
              ? 'text-[16px] tracking-[0.13em]'
              : tier === 1
                ? 'text-[22px] sm:text-[24px] tracking-[0.13em]'
                : 'text-[25px] sm:text-[27px] tracking-[0.16em]'
          }`}
          style={{
            color:
              tier === 3 ? '#FFE48B' : tier === 2 ? '#FFFFFF' : '#F0C892',
            textShadow:
              tier === 3
                ? '0 0 18px rgba(255, 200, 72, 0.72), 0 2px 6px rgba(0,0,0,0.65)'
                : tier === 2
                  ? '0 0 16px rgba(147, 197, 253, 0.6), 0 2px 6px rgba(0,0,0,0.5)'
                  : '0 0 14px rgba(240, 194, 138, 0.45), 0 2px 6px rgba(0,0,0,0.6)',
          }}
        >
          {resolvedName}
        </h3>
        <p
          className={`font-semibold uppercase tabular-nums ${
            compact
              ? 'text-[9.5px] tracking-[0.22em]'
              : 'text-[12px] tracking-[0.24em]'
          }`}
          style={{
            color: tier === 1 ? '#F2D6B4' : tier === 2 ? '#E4EFFC' : '#F7E9C4',
          }}
        >
          {resolvedThreshold} STAMPS
        </p>
        <p
          className={`italic ${
            compact ? 'text-[9.5px]' : 'text-[12.5px]'
          } text-white/85`}
        >
          {resolvedSubtitle}
        </p>
      </div>

      {/* Footer Hairline + User Name / Date / Serial */}
      <div
        className={`relative z-10 pt-2.5 border-t flex items-end justify-between gap-2 shrink-0 ${
          tier === 3
            ? 'border-[#FFD36B]/55'
            : tier === 2
              ? 'border-[#DCE8F8]/50'
              : 'border-[#E6C093]/45'
        }`}
      >
        <div className="text-left min-w-0">
          <p
            className={`font-semibold uppercase tracking-[0.08em] text-white/95 truncate leading-tight ${
              compact ? 'text-[8.5px]' : 'text-[10.5px]'
            }`}
          >
            {userName}
          </p>
          <p
            className={`uppercase tracking-[0.08em] text-white/75 tabular-nums leading-tight mt-0.5 ${
              compact ? 'text-[8px]' : 'text-[10px]'
            }`}
          >
            {formattedUnlockDate}
          </p>
        </div>
        <p
          className={`font-mono font-medium tracking-[0.06em] tabular-nums shrink-0 leading-tight ${
            compact ? 'text-[8.5px]' : 'text-[10.5px]'
          }`}
          style={{
            color: tier === 3 ? '#F5DFAA' : tier === 2 ? '#E2ECF9' : '#EAD1B1',
          }}
        >
          {resolvedSerial}
        </p>
      </div>
    </div>
  );

  const backFaceContent = (
    <BadgeBack
      tier={tier}
      name={resolvedName}
      threshold={resolvedThreshold}
      unlockedDateLabel={formattedUnlockDate}
      serial={resolvedSerial}
      stats={fallbackStats}
      distanceUnit={distanceUnit}
      reducedMotion={reducedMotion}
      compact={compact}
      flippable={flippable}
      onShareClick={
        onShareBadge
          ? (e) => {
              e.stopPropagation();
              onShareBadge();
            }
          : undefined
      }
      onFlipBackClick={(e) => {
        e.stopPropagation();
        handleToggleSide();
      }}
    />
  );

  // Flat export branch (e.g. PNG share cards)
  if (!flippable) {
    return (
      <div
        className={`relative aspect-[19/27] w-full select-none ${className}`}
        aria-label={`${resolvedName} Tier ${tier} badge card, ${resolvedThreshold} stamps`}
      >
        <div
          className={`relative w-full h-full rounded-[26px] ${paddingFrame} overflow-hidden`}
          style={bevelFrameStyle}
        >
          {activeSide === 'back' ? backFaceContent : frontFaceContent}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-[19/27] w-full select-none ${className}`}
      style={{ perspective: '1200px' }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onClick={handleToggleSide}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleToggleSide();
        }
      }}
      aria-label={`${resolvedName} Tier ${tier} badge card, ${resolvedThreshold} stamps, ${activeSide === 'front' ? 'front view' : 'stats back view'}, tap to flip`}
    >
      <div
        className="relative w-full h-full"
        style={{
          transformStyle: 'preserve-3d',
          transition: reducedMotion
            ? 'opacity 280ms ease'
            : 'transform 700ms cubic-bezier(0.22, 1.18, 0.36, 1)',
          transform: reducedMotion
            ? 'none'
            : `rotateX(${effectiveTiltX}deg) rotateY(${
                (activeSide === 'back' ? 180 : 0) + effectiveTiltY
              }deg)`,
        }}
      >
        {/* Edge glint sweeping across card during 3D flip */}
        {glintKey > 0 && !reducedMotion && (
          <div
            key={glintKey}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 rounded-[26px] overflow-hidden"
          >
            <div className="w-1/3 h-full bg-gradient-to-r from-transparent via-white/55 to-transparent karvaan-badge-edge-glint" />
          </div>
        )}

        {/* FRONT FACE */}
        <div
          aria-hidden={activeSide !== 'front'}
          className={`absolute inset-0 rounded-[26px] ${paddingFrame} overflow-hidden`}
          style={{
            ...bevelFrameStyle,
            transform: reducedMotion ? 'none' : 'rotateY(0deg)',
            opacity: reducedMotion ? (activeSide === 'front' ? 1 : 0) : 1,
            transition: reducedMotion ? 'opacity 260ms ease' : undefined,
            zIndex: activeSide === 'front' ? 2 : 1,
            pointerEvents: activeSide === 'front' ? 'auto' : 'none',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
        >
          {frontFaceContent}
        </div>

        {/* BACK FACE (STATS SHEET) */}
        <div
          aria-hidden={activeSide !== 'back'}
          className={`absolute inset-0 rounded-[26px] ${paddingFrame} overflow-hidden`}
          style={{
            ...bevelFrameStyle,
            transform: reducedMotion ? 'none' : 'rotateY(180deg)',
            opacity: reducedMotion ? (activeSide === 'back' ? 1 : 0) : 1,
            transition: reducedMotion ? 'opacity 260ms ease' : undefined,
            zIndex: activeSide === 'back' ? 2 : 1,
            pointerEvents: activeSide === 'back' ? 'auto' : 'none',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
        >
          {backFaceContent}
        </div>
      </div>
    </div>
  );
};
