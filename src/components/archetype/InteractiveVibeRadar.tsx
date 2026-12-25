import React, { useEffect, useMemo, useState } from 'react';
import { AxisScores } from '../../types/karvaan';

interface InteractiveVibeRadarProps {
  scores: AxisScores;
  primaryHex: string;
  secondaryHex: string;
  highlightHex: string;
  blendBadge: string;
}

const AXES = [
  { label: 'Adventure', hint: 'Trails, climbs & altitude' },
  { label: 'Social', hint: 'Group energy & local buzz' },
  { label: 'Budget', hint: 'Value-conscious pacing' },
  { label: 'Nature', hint: 'Valleys, coasts & wilderness' },
  { label: 'Culture', hint: 'Heritage, craft & food' },
] as const;

const CENTER = { x: 170, y: 142 };
const RADIUS = 88;
const ANGLES = [-90, -18, 54, 126, 198].map((deg) => (deg * Math.PI) / 180);

function getPoint(score: number, angle: number, progress: number) {
  const effective = score * progress;
  return {
    x: Number((CENTER.x + RADIUS * effective * Math.cos(angle)).toFixed(1)),
    y: Number((CENTER.y + RADIUS * effective * Math.sin(angle)).toFixed(1)),
  };
}

function ringPolygon(scale: number): string {
  return ANGLES.map((a) => {
    const x = (CENTER.x + RADIUS * scale * Math.cos(a)).toFixed(1);
    const y = (CENTER.y + RADIUS * scale * Math.sin(a)).toFixed(1);
    return `${x},${y}`;
  }).join(' ');
}

export const InteractiveVibeRadar: React.FC<InteractiveVibeRadarProps> = ({
  scores,
  primaryHex,
  secondaryHex,
  highlightHex,
  blendBadge,
}) => {
  const [drawProgress, setDrawProgress] = useState(0);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Ease-out draw-in animation on mount
  useEffect(() => {
    if (reducedMotion) {
      setDrawProgress(1);
      return;
    }
    setDrawProgress(0);
    const start = performance.now();
    const duration = 750;
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDrawProgress(eased);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion]);

  const points = useMemo(
    () => scores.map((score, i) => getPoint(score, ANGLES[i], drawProgress)),
    [scores, drawProgress]
  );

  const polygonStr = useMemo(
    () => points.map((p) => `${p.x},${p.y}`).join(' '),
    [points]
  );

  const labelAnchors = useMemo(
    () => [
      { x: CENTER.x, y: 26, anchor: 'middle' as const },
      { x: CENTER.x + RADIUS + 18, y: CENTER.y - 24, anchor: 'start' as const },
      { x: CENTER.x + 62, y: CENTER.y + RADIUS + 28, anchor: 'middle' as const },
      { x: CENTER.x - 62, y: CENTER.y + RADIUS + 28, anchor: 'middle' as const },
      { x: CENTER.x - RADIUS - 18, y: CENTER.y - 24, anchor: 'end' as const },
    ],
    []
  );

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <section
      aria-label="Travel vibe breakdown radar chart"
      className="rounded-3xl bg-white p-5 md:p-6 ambient-shadow border border-[#e0c0b1]/35 relative"
    >
      <div className="flex items-center justify-between gap-3 mb-2">
        <div>
          <h2 className="font-display text-[17px] font-semibold text-[#1d1b19]">
            Vibe Breakdown
          </h2>
          <p className="text-xs text-[#584236]">
            Hover or tap any axis node to inspect
          </p>
        </div>
        <span className="text-[11px] font-semibold text-[#9c4500] bg-[#ffdbca]/60 px-3 py-1 rounded-full shrink-0">
          {blendBadge}
        </span>
      </div>

      <div className="relative flex justify-center items-center py-1">
        <svg
          className="w-full max-w-[340px] h-auto overflow-visible"
          viewBox="0 0 340 278"
          role="img"
          aria-label="5-axis travel personality radar chart"
        >
          <defs>
            <linearGradient id="karvaan-radar-fill" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={primaryHex} stopOpacity="0.34" />
              <stop offset="100%" stopColor={secondaryHex} stopOpacity="0.16" />
            </linearGradient>
            <linearGradient id="karvaan-radar-stroke" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={primaryHex} />
              <stop offset="100%" stopColor={secondaryHex} />
            </linearGradient>
            <filter id="karvaan-dot-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Concentric Web Rings & Radial Spokes */}
          <g fill="none" stroke="#e0c0b1" strokeOpacity="0.55" strokeWidth="1">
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

          {/* Data Polygon */}
          <polygon
            className="radar-poly"
            fill="url(#karvaan-radar-fill)"
            points={polygonStr}
            stroke="url(#karvaan-radar-stroke)"
            strokeLinejoin="round"
            strokeWidth="2.5"
          />

          {/* Glowing Interactive Vertex Dots */}
          {points.map((pt, i) => {
            const isHovered = hoveredIdx === i;
            const pct = Math.round(scores[i] * 100);
            return (
              <g
                key={AXES[i].label}
                tabIndex={0}
                role="button"
                aria-label={`${AXES[i].label}: ${pct}% — ${AXES[i].hint}`}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(i)}
                onBlur={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx((prev) => (prev === i ? null : i))}
                className="cursor-pointer focus:outline-none"
              >
                {/* Invisible generous 24px hit area */}
                <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                {isHovered && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="11"
                    fill={highlightHex}
                    fillOpacity="0.45"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 6.5 : 5}
                  fill={i % 2 === 0 ? primaryHex : secondaryHex}
                  stroke="#ffffff"
                  strokeWidth="2"
                  filter="url(#karvaan-dot-glow)"
                  className="transition-all duration-150"
                />
              </g>
            );
          })}

          {/* Axis Labels */}
          {AXES.map((axis, i) => {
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
                className={`font-display text-[12.5px] font-semibold cursor-pointer transition-colors ${
                  isHovered ? 'fill-[#9c4500]' : 'fill-[#1d1b19]'
                }`}
              >
                {axis.label}
              </text>
            );
          })}

          {/* Crisp SVG Tooltip on Hover/Focus */}
          {hoveredIdx !== null && activePoint && (
            <g
              pointerEvents="none"
              transform={`translate(${Math.max(
                74,
                Math.min(266, activePoint.x)
              )}, ${activePoint.y < 85 ? activePoint.y + 42 : activePoint.y - 16})`}
            >
              <rect
                x="-68"
                y="-34"
                width="136"
                height="32"
                rx="10"
                fill="#1d1b19"
                fillOpacity="0.95"
              />
              <text
                x="0"
                y="-14"
                textAnchor="middle"
                className="fill-[#fef8f4] font-display text-[11.5px] font-semibold tabular-nums"
              >
                {AXES[hoveredIdx].label}: {Math.round(scores[hoveredIdx] * 100)}%
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Interactive Axis Summary Strip */}
      <div className="grid grid-cols-5 gap-1.5 pt-3 mt-1 border-t border-[#e0c0b1]/35 text-center">
        {AXES.map((axis, i) => {
          const isHovered = hoveredIdx === i;
          return (
            <button
              key={axis.label}
              type="button"
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(i)}
              onBlur={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx((prev) => (prev === i ? null : i))}
              className={`rounded-xl py-1.5 px-1 transition-colors cursor-pointer ${
                isHovered ? 'bg-[#ffdbca]/45' : 'hover:bg-[#f9f2ef]'
              }`}
            >
              <div className="text-[11px] text-[#584236] truncate">
                {axis.label}
              </div>
              <div className="text-sm font-bold text-[#1d1b19] tabular-nums mt-0.5">
                {Math.round(scores[i] * 100)}%
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
