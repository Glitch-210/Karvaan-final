import React from 'react';
import {
  getMilestoneConfigByTier,
  MilestoneTier,
  RoutePoint,
} from '../config/milestoneBadges';

export interface BadgeMiniRouteMapProps {
  tier: MilestoneTier;
  points: RoutePoint[];
  regionLabel?: string;
  compact?: boolean;
}

/**
 * Compact dark mini route map highlighting the traveler's real geocoded
 * check-in sequence with a glowing path in the badge tier's accent color.
 * Self-contained vector rendering guarantees zero tile watermarks or offline failures.
 */
export const BadgeMiniRouteMap: React.FC<BadgeMiniRouteMapProps> = ({
  tier,
  points,
  regionLabel,
  compact = false,
}) => {
  if (points.length < 2) return null;

  const cfg = getMilestoneConfigByTier(tier);
  const accent =
    tier === 3 ? '#FFD36B' : tier === 2 ? '#60A5FA' : '#F0C28A';
  const accentSoft =
    tier === 3
      ? 'rgba(255, 211, 107, 0.28)'
      : tier === 2
        ? 'rgba(96, 165, 250, 0.28)'
        : 'rgba(240, 194, 138, 0.24)';

  const lngs = points.map((p) => p.lng);
  const lats = points.map((p) => p.lat);
  const minLng = Math.min(...lngs);
  const spanLng = Math.max(0.25, Math.max(...lngs) - minLng);
  const minLat = Math.min(...lats);
  const spanLat = Math.max(0.25, Math.max(...lats) - minLat);

  const width = 220;
  const height = 56;
  const padX = 24;
  const padTop = 10;
  const padBottom = 14;

  // Preserve aspect feel while keeping route centered inside the compact card slot
  const usableW = width - padX * 2;
  const usableH = height - padTop - padBottom;

  const svgPts = points.map((p) => ({
    x: padX + ((p.lng - minLng) / spanLng) * usableW,
    y: padTop + (1 - (p.lat - minLat) / spanLat) * usableH,
    label: p.label,
  }));

  const polyPoints = svgPts
    .map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  const gradId = `routeGlow-${tier}`;

  return (
    <div
      className={`relative w-full rounded-lg overflow-hidden border border-white/15 shrink-0 ${
        compact ? 'h-[38px]' : 'h-[50px]'
      }`}
      style={{
        background: `radial-gradient(circle at 72% 45%, ${accentSoft}, transparent 60%), linear-gradient(155deg, ${cfg.palette.panelDeep} 0%, rgba(5,7,14,0.92) 100%)`,
      }}
      aria-label={`Route map of ${regionLabel || 'most visited region'}`}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.45" />
            <stop offset="65%" stopColor={accent} stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.98" />
          </linearGradient>
        </defs>

        {/* Subtle topographic graticule */}
        {[14, 28, 42].map((y) => (
          <line
            key={`h-${y}`}
            x1="0"
            y1={y}
            x2={width}
            y2={y}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="0.7"
          />
        ))}
        {[44, 88, 132, 176].map((x) => (
          <line
            key={`v-${x}`}
            x1={x}
            y1="0"
            x2={x}
            y2={height}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="0.7"
          />
        ))}

        {/* Soft outer neon glow along path */}
        <polyline
          points={polyPoints}
          fill="none"
          stroke={accent}
          strokeOpacity="0.32"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Crisp primary glowing path */}
        <polyline
          points={polyPoints}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Stop pins */}
        {svgPts.map((pt, i) => {
          const isLast = i === svgPts.length - 1;
          return (
            <g key={i}>
              {isLast && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="6"
                  fill={accent}
                  opacity="0.28"
                />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isLast ? 3.2 : 2.2}
                fill="#FFFFFF"
                stroke={accent}
                strokeWidth="1.2"
              />
            </g>
          );
        })}
      </svg>

      {regionLabel && (
        <span
          className="pointer-events-none absolute bottom-1 left-2 text-[7.5px] font-semibold tracking-[0.12em] uppercase text-white/90"
          style={{ textShadow: '0 1px 4px rgba(0,0,0,0.85)' }}
        >
          {regionLabel}
        </span>
      )}
      <span
        className="pointer-events-none absolute bottom-1 right-2 text-[7px] font-mono tabular-nums text-white/65"
        style={{ textShadow: '0 1px 4px rgba(0,0,0,0.85)' }}
      >
        {points.length} stops
      </span>
    </div>
  );
};
