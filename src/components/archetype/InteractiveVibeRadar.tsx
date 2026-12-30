import { ChevronLeft, ChevronRight } from 'lucide-react';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ARCHETYPE_LIST } from '../../data/karvaanData';
import {
  ArchetypeDistributionStats,
  ArchetypeName,
  AxisScores,
} from '../../types/karvaan';
import {
  buildRadarPolygonPoints,
  computeAxisDeltas,
  easeInOutCubic,
  easeOutCubic,
  formatPolygonPoints,
  formatSignedDeltaPct,
  interpolateAxisScores,
  normalizeAxisScores,
  RadarCompareMode,
  resolvePeerComparisonTarget,
  VIBE_AXES,
  ZERO_AXIS_SCORES,
} from '../../utils/radarComparison';

interface InteractiveVibeRadarProps {
  scores: AxisScores;
  primaryHex: string;
  secondaryHex: string;
  highlightHex: string;
  blendBadge: string;
  primaryArchetype?: ArchetypeName;
  rarityStats?: ArchetypeDistributionStats | null;
  surface?: 'light' | 'dark';
  embedded?: boolean;
  defaultCompareMode?: RadarCompareMode;
}

const CENTER = { x: 170, y: 142 };
const RADIUS = 88;
const ANGLES = [-90, -18, 54, 126, 198].map((deg) => (deg * Math.PI) / 180);

function ringPolygon(scale: number): string {
  return ANGLES.map((a) => {
    const x = (CENTER.x + RADIUS * scale * Math.cos(a)).toFixed(1);
    const y = (CENTER.y + RADIUS * scale * Math.sin(a)).toFixed(1);
    return `${x},${y}`;
  }).join(' ');
}

function scoresEqual(a: AxisScores, b: AxisScores): boolean {
  return a.every((v, idx) => Math.abs(v - b[idx]) < 0.0005);
}

export const InteractiveVibeRadar: React.FC<InteractiveVibeRadarProps> = ({
  scores,
  primaryHex,
  secondaryHex,
  highlightHex,
  blendBadge,
  primaryArchetype = 'Culture Cartographer',
  rarityStats = null,
  surface = 'light',
  embedded = false,
  defaultCompareMode = 'community',
}) => {
  const svgIdPrefix = useId().replace(/:/g, '');
  const normalizedUserScores = useMemo(
    () => normalizeAxisScores(scores),
    [scores]
  );

  const [reducedMotion, setReducedMotion] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [compareMode, setCompareMode] =
    useState<RadarCompareMode>(defaultCompareMode);
  const [selectedPeerArchetype, setSelectedPeerArchetype] =
    useState<ArchetypeName>(() => {
      const idx = ARCHETYPE_LIST.indexOf(primaryArchetype);
      return ARCHETYPE_LIST[(idx + 1) % ARCHETYPE_LIST.length];
    });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const peerTarget = useMemo(
    () =>
      resolvePeerComparisonTarget({
        mode: compareMode,
        selectedArchetype: selectedPeerArchetype,
        stats: rarityStats,
      }),
    [compareMode, selectedPeerArchetype, rarityStats]
  );

  // Smooth rAF interpolation for user's own polygon vertices
  const [displayedUserScores, setDisplayedUserScores] = useState<AxisScores>(
    () => (reducedMotion ? normalizedUserScores : ZERO_AXIS_SCORES)
  );
  const currentUserScoresRef = useRef<AxisScores>(displayedUserScores);
  currentUserScoresRef.current = displayedUserScores;
  const userHasMountedRef = useRef(false);

  useEffect(() => {
    if (reducedMotion) {
      setDisplayedUserScores(normalizedUserScores);
      userHasMountedRef.current = true;
      return;
    }

    const from = userHasMountedRef.current
      ? currentUserScoresRef.current
      : ZERO_AXIS_SCORES;
    const duration = userHasMountedRef.current ? 460 : 680;
    const easeFn = userHasMountedRef.current ? easeInOutCubic : easeOutCubic;
    userHasMountedRef.current = true;

    if (scoresEqual(from, normalizedUserScores)) {
      setDisplayedUserScores(normalizedUserScores);
      return;
    }

    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = easeFn(t);
      const next = interpolateAxisScores(from, normalizedUserScores, eased);
      setDisplayedUserScores(next);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [normalizedUserScores, reducedMotion]);

  // Smooth rAF morph + enter/exit interpolation for peer comparison polygon
  const [peerAnimState, setPeerAnimState] = useState<{
    visible: boolean;
    scores: AxisScores;
    opacity: number;
  }>(() => ({
    visible: Boolean(peerTarget),
    scores: reducedMotion && peerTarget ? peerTarget.scores : ZERO_AXIS_SCORES,
    opacity: reducedMotion && peerTarget ? 1 : 0,
  }));
  const currentPeerStateRef = useRef(peerAnimState);
  currentPeerStateRef.current = peerAnimState;
  const prevPeerActiveRef = useRef(false);

  useEffect(() => {
    const targetScores = peerTarget?.scores ?? null;

    if (reducedMotion) {
      setPeerAnimState({
        visible: Boolean(targetScores),
        scores: targetScores ?? ZERO_AXIS_SCORES,
        opacity: targetScores ? 1 : 0,
      });
      prevPeerActiveRef.current = Boolean(targetScores);
      return;
    }

    const prevState = currentPeerStateRef.current;
    let raf = 0;

    if (targetScores) {
      const isEntering = !prevPeerActiveRef.current || !prevState.visible;
      const fromScores = isEntering ? ZERO_AXIS_SCORES : prevState.scores;
      const fromOpacity = isEntering ? 0 : prevState.opacity;
      const duration = isEntering ? 560 : 460;
      const easeFn = isEntering ? easeOutCubic : easeInOutCubic;
      prevPeerActiveRef.current = true;

      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = easeFn(t);
        setPeerAnimState({
          visible: true,
          scores: interpolateAxisScores(fromScores, targetScores, eased),
          opacity: fromOpacity + (1 - fromOpacity) * eased,
        });
        if (t < 1) {
          raf = requestAnimationFrame(tick);
        }
      };

      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }

    // Exiting comparison: smoothly contract polygon toward center & fade out
    if (!prevState.visible && prevState.opacity <= 0.01) {
      prevPeerActiveRef.current = false;
      return;
    }

    const fromScores = prevState.scores;
    const fromOpacity = prevState.opacity;
    const duration = 300;
    const start = performance.now();
    prevPeerActiveRef.current = false;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = easeOutCubic(t);
      const nextOpacity = Math.max(0, fromOpacity * (1 - eased));
      setPeerAnimState({
        visible: t < 1,
        scores: interpolateAxisScores(fromScores, ZERO_AXIS_SCORES, eased),
        opacity: nextOpacity,
      });
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [peerTarget, reducedMotion]);

  const userPoints = useMemo(
    () => buildRadarPolygonPoints(displayedUserScores, CENTER, RADIUS, ANGLES),
    [displayedUserScores]
  );

  const userPolygonStr = useMemo(
    () => formatPolygonPoints(userPoints),
    [userPoints]
  );

  const peerPoints = useMemo(
    () => buildRadarPolygonPoints(peerAnimState.scores, CENTER, RADIUS, ANGLES),
    [peerAnimState.scores]
  );

  const peerPolygonStr = useMemo(
    () => formatPolygonPoints(peerPoints),
    [peerPoints]
  );

  const axisDeltas = useMemo(
    () =>
      peerTarget
        ? computeAxisDeltas(normalizedUserScores, peerTarget.scores)
        : null,
    [normalizedUserScores, peerTarget]
  );

  const labelAnchors = useMemo(
    () => [
      { x: CENTER.x, y: 26, anchor: 'middle' as const },
      {
        x: CENTER.x + RADIUS + 18,
        y: CENTER.y - 24,
        anchor: 'start' as const,
      },
      {
        x: CENTER.x + 62,
        y: CENTER.y + RADIUS + 28,
        anchor: 'middle' as const,
      },
      {
        x: CENTER.x - 62,
        y: CENTER.y + RADIUS + 28,
        anchor: 'middle' as const,
      },
      { x: CENTER.x - RADIUS - 18, y: CENTER.y - 24, anchor: 'end' as const },
    ],
    []
  );

  const isDark = surface === 'dark';
  const peerStrokeHex = isDark ? '#38bdf8' : '#0284c7';
  const peerFillHex = isDark ? '#38bdf8' : '#006491';

  const activePoint = hoveredIdx !== null ? userPoints[hoveredIdx] : null;
  const activePeerPct =
    hoveredIdx !== null && peerTarget
      ? Math.round(peerTarget.scores[hoveredIdx] * 100)
      : null;
  const activeDelta =
    hoveredIdx !== null && axisDeltas ? axisDeltas[hoveredIdx] : null;

  const cyclePeerArchetype = (step: -1 | 1) => {
    const idx = ARCHETYPE_LIST.indexOf(selectedPeerArchetype);
    const nextIdx =
      (idx + step + ARCHETYPE_LIST.length) % ARCHETYPE_LIST.length;
    setSelectedPeerArchetype(ARCHETYPE_LIST[nextIdx]);
    if (compareMode !== 'archetype') {
      setCompareMode('archetype');
    }
  };

  const fillGradId = `karvaan-radar-fill-${svgIdPrefix}`;
  const strokeGradId = `karvaan-radar-stroke-${svgIdPrefix}`;
  const peerFillGradId = `karvaan-peer-fill-${svgIdPrefix}`;
  const glowFilterId = `karvaan-dot-glow-${svgIdPrefix}`;

  const wrapperClass = embedded
    ? isDark
      ? 'border-t border-white/[0.08] pt-4 space-y-3'
      : 'border-t border-[#e0c0b1]/35 pt-4 space-y-3'
    : isDark
      ? 'rounded-[20px] bg-[#161618] border border-white/[0.06] p-4 md:p-5 space-y-3'
      : 'rounded-3xl bg-white p-5 md:p-6 ambient-shadow border border-[#e0c0b1]/35 space-y-3';

  return (
    <section
      aria-label="Travel vibe breakdown radar chart"
      className={wrapperClass}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2
            className={`font-display text-[16px] font-bold ${
              isDark ? 'text-white' : 'text-[#1d1b19]'
            }`}
          >
            Archetype Radar
          </h2>
          <p
            className={`text-[12px] mt-0.5 ${
              isDark ? 'text-white/60' : 'text-[#584236]'
            }`}
          >
            {blendBadge} · Hover or tap any node to compare
          </p>
        </div>

        {/* Interactive Comparison Mode Switcher */}
        <div
          role="group"
          aria-label="Peer comparison mode"
          className={`inline-flex items-center gap-1 p-1 rounded-xl ${
            isDark
              ? 'bg-[#1C1C1E] border border-white/[0.08]'
              : 'bg-[#f9f2ef] border border-[#e0c0b1]/45'
          }`}
        >
          {(
            [
              { id: 'none', label: 'You' },
              { id: 'community', label: 'Peers Avg' },
              { id: 'archetype', label: 'Archetype' },
            ] as const
          ).map((opt) => {
            const active = compareMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCompareMode(opt.id)}
                className={`min-h-[36px] md:min-h-[32px] px-2.5 rounded-lg text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] ${
                  active
                    ? isDark
                      ? 'bg-[#EA580C] text-[#0B0B0C]'
                      : 'bg-[#1d1b19] text-white'
                    : isDark
                      ? 'text-white/75 hover:text-white'
                      : 'text-[#584236] hover:text-[#1d1b19]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Peer Archetype Picker when comparing against a specific archetype */}
      {compareMode === 'archetype' && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Previous peer archetype"
            onClick={() => cyclePeerArchetype(-1)}
            className={`w-10 h-10 md:w-8 md:h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] ${
              isDark
                ? 'bg-[#1C1C1E] hover:bg-[#242427] border border-white/[0.08] text-white'
                : 'bg-[#f9f2ef] hover:bg-[#ffdbca]/60 border border-[#e0c0b1]/45 text-[#1d1b19]'
            }`}
          >
            <ChevronLeft size={16} />
          </button>

          <select
            aria-label="Select peer archetype to compare"
            value={selectedPeerArchetype}
            onChange={(e) =>
              setSelectedPeerArchetype(e.target.value as ArchetypeName)
            }
            className={`flex-1 min-w-0 h-10 md:h-8 px-3 rounded-xl text-[12px] font-semibold focus:outline-none focus:ring-2 focus:ring-[#EA580C] cursor-pointer ${
              isDark
                ? 'bg-[#1C1C1E] border border-white/[0.08] text-white'
                : 'bg-[#f9f2ef] border border-[#e0c0b1]/45 text-[#1d1b19]'
            }`}
          >
            {ARCHETYPE_LIST.map((name) => (
              <option key={name} value={name}>
                {name === primaryArchetype ? `${name} (Baseline)` : name}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-label="Next peer archetype"
            onClick={() => cyclePeerArchetype(1)}
            className={`w-10 h-10 md:w-8 md:h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] ${
              isDark
                ? 'bg-[#1C1C1E] hover:bg-[#242427] border border-white/[0.08] text-white'
                : 'bg-[#f9f2ef] hover:bg-[#ffdbca]/60 border border-[#e0c0b1]/45 text-[#1d1b19]'
            }`}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {/* Clean Unboxed Legend & Context */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 text-[12px] ${
          isDark ? 'text-white/75' : 'text-[#584236]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-2 font-semibold">
            <svg width="16" height="4" aria-hidden="true">
              <line
                x1="0"
                y1="2"
                x2="16"
                y2="2"
                stroke={primaryHex}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
            <span className={isDark ? 'text-white' : 'text-[#1d1b19]'}>
              You
            </span>
          </span>

          {peerTarget && (
            <span className="inline-flex items-center gap-2 font-semibold">
              <svg width="16" height="4" aria-hidden="true">
                <line
                  x1="0"
                  y1="2"
                  x2="16"
                  y2="2"
                  stroke={peerStrokeHex}
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
              </svg>
              <span className={isDark ? 'text-[#8aceff]' : 'text-[#006491]'}>
                {peerTarget.label}
              </span>
            </span>
          )}
        </div>

        {peerTarget && (
          <span
            className={`text-[12px] tabular-nums ${
              isDark ? 'text-white/55' : 'text-[#584236]'
            }`}
          >
            {peerTarget.subtitle}
          </span>
        )}
      </div>

      {/* Interactive SVG Radar */}
      <div className="relative flex justify-center items-center py-1">
        <svg
          className="w-full max-w-[340px] h-auto overflow-visible"
          viewBox="0 0 340 278"
          role="img"
          aria-label={
            peerTarget
              ? `5-axis travel personality radar chart comparing your scores against ${peerTarget.label}`
              : '5-axis travel personality radar chart'
          }
        >
          <defs>
            <linearGradient
              id={fillGradId}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop
                offset="0%"
                stopColor={primaryHex}
                stopOpacity={isDark ? '0.38' : '0.34'}
              />
              <stop
                offset="100%"
                stopColor={secondaryHex}
                stopOpacity={isDark ? '0.18' : '0.16'}
              />
            </linearGradient>
            <linearGradient
              id={strokeGradId}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop offset="0%" stopColor={primaryHex} />
              <stop offset="100%" stopColor={secondaryHex} />
            </linearGradient>
            <linearGradient
              id={peerFillGradId}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop
                offset="0%"
                stopColor={peerFillHex}
                stopOpacity={isDark ? '0.22' : '0.16'}
              />
              <stop
                offset="100%"
                stopColor={peerStrokeHex}
                stopOpacity={isDark ? '0.10' : '0.08'}
              />
            </linearGradient>
            <filter
              id={glowFilterId}
              x="-60%"
              y="-60%"
              width="220%"
              height="220%"
            >
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Concentric Web Rings & Radial Spokes */}
          <g
            fill="none"
            stroke={isDark ? '#ffffff' : '#e0c0b1'}
            strokeOpacity={isDark ? '0.14' : '0.55'}
            strokeWidth="1"
          >
            {[1, 0.75, 0.5, 0.25].map((scale) => (
              <polygon key={scale} points={ringPolygon(scale)} />
            ))}
            {ANGLES.map((a, idx) => (
              <line
                key={idx}
                x1={CENTER.x}
                y1={CENTER.y}
                x2={(CENTER.x + RADIUS * Math.cos(a)).toFixed(1)}
                y2={(CENTER.y + RADIUS * Math.sin(a)).toFixed(1)}
              />
            ))}
          </g>

          {/* Smoothly Morphing Peer Comparison Polygon Layer */}
          {peerAnimState.visible && peerAnimState.opacity > 0.01 && (
            <g style={{ opacity: peerAnimState.opacity }}>
              {/* Subtle Radial Delta Bridges connecting User & Peer vertices */}
              {userPoints.map((uPt, i) => {
                const pPt = peerPoints[i];
                const isAxisHighlighted = hoveredIdx === i;
                return (
                  <line
                    key={`delta-bridge-${VIBE_AXES[i].label}`}
                    x1={uPt.x}
                    y1={uPt.y}
                    x2={pPt.x}
                    y2={pPt.y}
                    stroke={peerStrokeHex}
                    strokeWidth={isAxisHighlighted ? 2 : 1}
                    strokeOpacity={isAxisHighlighted ? 0.85 : 0.35}
                    strokeDasharray={isAxisHighlighted ? undefined : '2 2'}
                  />
                );
              })}

              <polygon
                data-testid="peer-radar-polygon"
                fill={`url(#${peerFillGradId})`}
                points={peerPolygonStr}
                stroke={peerStrokeHex}
                strokeDasharray="5 4"
                strokeLinejoin="round"
                strokeWidth="2"
              />

              {peerPoints.map((pt, i) => {
                const isHovered = hoveredIdx === i;
                return (
                  <circle
                    key={`peer-node-${VIBE_AXES[i].label}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 4.5 : 3}
                    fill={peerStrokeHex}
                    stroke={isDark ? '#161618' : '#ffffff'}
                    strokeWidth="1.5"
                    pointerEvents="none"
                  />
                );
              })}
            </g>
          )}

          {/* User Data Polygon */}
          <polygon
            data-testid="user-radar-polygon"
            fill={`url(#${fillGradId})`}
            points={userPolygonStr}
            stroke={`url(#${strokeGradId})`}
            strokeLinejoin="round"
            strokeWidth="2.5"
          />

          {/* Interactive Vertex Nodes */}
          {userPoints.map((pt, i) => {
            const isHovered = hoveredIdx === i;
            const userPct = Math.round(normalizedUserScores[i] * 100);
            const peerPct = peerTarget
              ? Math.round(peerTarget.scores[i] * 100)
              : null;
            const ariaDetail =
              peerPct !== null && axisDeltas
                ? `${VIBE_AXES[i].label}: ${userPct}% vs ${peerTarget?.label} ${peerPct}% (${formatSignedDeltaPct(axisDeltas[i])}) — ${VIBE_AXES[i].hint}`
                : `${VIBE_AXES[i].label}: ${userPct}% — ${VIBE_AXES[i].hint}`;

            return (
              <g
                key={VIBE_AXES[i].label}
                tabIndex={0}
                role="button"
                aria-label={ariaDetail}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(i)}
                onBlur={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx((prev) => (prev === i ? null : i))}
                className="cursor-pointer focus:outline-none"
              >
                <circle cx={pt.x} cy={pt.y} r="16" fill="transparent" />
                {isHovered && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="11"
                    fill={highlightHex}
                    fillOpacity="0.38"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 6.5 : 5}
                  fill={i % 2 === 0 ? primaryHex : secondaryHex}
                  stroke={isDark ? '#161618' : '#ffffff'}
                  strokeWidth="2"
                  filter={`url(#${glowFilterId})`}
                  className="transition-[r] duration-150"
                />
              </g>
            );
          })}

          {/* Axis Labels */}
          {VIBE_AXES.map((axis, i) => {
            const pos = labelAnchors[i];
            const isHovered = hoveredIdx === i;
            return (
              <text
                key={axis.label}
                x={pos.x}
                y={pos.y}
                textAnchor={pos.anchor}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={`font-display text-[12px] font-semibold cursor-pointer transition-colors ${
                  isHovered
                    ? isDark
                      ? 'fill-[#fb923c]'
                      : 'fill-[#9c4500]'
                    : isDark
                      ? 'fill-white/85'
                      : 'fill-[#1d1b19]'
                }`}
              >
                {axis.label}
              </text>
            );
          })}

          {/* Crisp SVG Tooltip on Hover/Focus/Tap */}
          {hoveredIdx !== null && activePoint && (
            <g
              pointerEvents="none"
              transform={`translate(${Math.max(
                88,
                Math.min(252, activePoint.x)
              )}, ${activePoint.y < 92 ? activePoint.y + 46 : activePoint.y - 16})`}
            >
              <rect
                x={peerTarget ? '-86' : '-68'}
                y={peerTarget ? '-46' : '-34'}
                width={peerTarget ? '172' : '136'}
                height={peerTarget ? '44' : '32'}
                rx="10"
                fill={isDark ? '#0B0B0C' : '#1d1b19'}
                stroke={isDark ? 'rgba(255,255,255,0.18)' : 'none'}
                fillOpacity="0.96"
              />
              <text
                x="0"
                y={peerTarget ? '-27' : '-14'}
                textAnchor="middle"
                className="fill-[#fef8f4] font-display text-[12px] font-semibold tabular-nums"
              >
                {VIBE_AXES[hoveredIdx].label}: You{' '}
                {Math.round(normalizedUserScores[hoveredIdx] * 100)}%
              </text>
              {peerTarget && activePeerPct !== null && activeDelta !== null && (
                <text
                  x="0"
                  y="-10"
                  textAnchor="middle"
                  className="fill-[#8aceff] font-display text-[12px] font-medium tabular-nums"
                >
                  Peer {activePeerPct}% ({formatSignedDeltaPct(activeDelta)})
                </text>
              )}
            </g>
          )}
        </svg>
      </div>

      {/* Interactive 5-Axis Tabular Breakdown Strip */}
      <div
        className={`grid grid-cols-5 gap-1.5 pt-3 border-t text-center ${
          isDark ? 'border-white/[0.08]' : 'border-[#e0c0b1]/35'
        }`}
      >
        {VIBE_AXES.map((axis, i) => {
          const isHovered = hoveredIdx === i;
          const userPct = Math.round(normalizedUserScores[i] * 100);
          const peerPct = peerTarget
            ? Math.round(peerTarget.scores[i] * 100)
            : null;
          const delta = axisDeltas ? axisDeltas[i] : null;
          const deltaClass =
            delta === null
              ? ''
              : delta > 0
                ? isDark
                  ? 'text-emerald-400'
                  : 'text-[#15803D]'
                : delta < 0
                  ? isDark
                    ? 'text-[#8aceff]'
                    : 'text-[#006491]'
                  : isDark
                    ? 'text-white/55'
                    : 'text-[#584236]';

          return (
            <button
              key={axis.label}
              type="button"
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(i)}
              onBlur={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx((prev) => (prev === i ? null : i))}
              className={`min-h-[44px] rounded-xl py-1.5 px-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] ${
                isHovered
                  ? isDark
                    ? 'bg-white/[0.08]'
                    : 'bg-[#ffdbca]/45'
                  : isDark
                    ? 'hover:bg-white/[0.04]'
                    : 'hover:bg-[#f9f2ef]'
              }`}
            >
              <div
                className={`text-[12px] truncate ${
                  isDark ? 'text-white/70' : 'text-[#584236]'
                }`}
              >
                {axis.label}
              </div>
              <div
                className={`text-[14px] font-bold tabular-nums mt-0.5 ${
                  isDark ? 'text-white' : 'text-[#1d1b19]'
                }`}
              >
                {userPct}%
              </div>
              {peerPct !== null && delta !== null && (
                <div
                  className={`text-[12px] font-semibold tabular-nums mt-0.5 ${deltaClass}`}
                >
                  {formatSignedDeltaPct(delta)}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};
