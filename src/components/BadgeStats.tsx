import {
  Compass,
  Landmark,
  Moon,
  Mountain,
  Utensils,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  BadgeBackStats,
  formatDistanceFromKm,
  getMilestoneConfigByTier,
  MilestoneTier,
} from '../config/milestoneBadges';
import { DistanceUnit, StampCategory } from '../types/karvaan';

export interface BadgeStatsProps {
  tier: MilestoneTier;
  threshold: number;
  stats: BadgeBackStats;
  distanceUnit?: DistanceUnit;
  animateCountUp?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
}

const CATEGORY_META: Record<
  StampCategory,
  { color: string; Icon: React.FC<{ size?: number; className?: string }> }
> = {
  Food: { color: '#F59E0B', Icon: Utensils },
  Nature: { color: '#34D399', Icon: Mountain },
  Culture: { color: '#60A5FA', Icon: Landmark },
  Adventure: { color: '#FB7185', Icon: Compass },
  Nightlife: { color: '#C084FC', Icon: Moon },
};

function useAnimatedNumber(
  target: number,
  enabled: boolean,
  durationMs = 700
): number {
  const [value, setValue] = useState(enabled ? 0 : target);

  useEffect(() => {
    if (!enabled) {
      setValue(target);
      return;
    }
    let rafId: number | null = null;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(target * eased));
      if (p < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [target, enabled, durationMs]);

  return value;
}

interface StatCell {
  key: string;
  label: string;
  value: React.ReactNode;
  sub?: string;
}

export const BadgeStats: React.FC<BadgeStatsProps> = ({
  tier,
  threshold,
  stats,
  distanceUnit = 'km',
  animateCountUp = true,
  reducedMotion = false,
  compact = false,
}) => {
  const cfg = getMilestoneConfigByTier(tier);
  const shouldAnimate = animateCountUp && !reducedMotion;

  const totalAnim = useAnimatedNumber(stats.totalStamps, shouldAnimate, 760);
  const citiesAnim = useAnimatedNumber(stats.citiesVisited, shouldAnimate, 640);
  const daysAnim = useAnimatedNumber(
    stats.daysSinceFirstStamp ?? 0,
    shouldAnimate && stats.daysSinceFirstStamp !== null,
    680
  );
  const countriesAnim = useAnimatedNumber(
    stats.countriesVisited,
    shouldAnimate,
    600
  );
  const tripsAnim = useAnimatedNumber(
    stats.tripsCompleted,
    shouldAnimate,
    620
  );

  const distLabel = formatDistanceFromKm(stats.distanceKm, distanceUnit);
  const favMeta = stats.favoriteCategory
    ? CATEGORY_META[stats.favoriteCategory]
    : null;

  // Hide any stat without real data — never show zero placeholders.
  const cells: StatCell[] = [];

  if (stats.totalStamps > 0) {
    cells.push({
      key: 'total',
      label: 'Total stamps',
      value: `${totalAnim}`,
      sub: `${threshold} tier · ${stats.totalStamps} total`,
    });
  }
  if (stats.firstStampDate) {
    cells.push({
      key: 'first',
      label: 'First stamp',
      value: stats.firstStampDate,
      sub: stats.firstStampPlace || undefined,
    });
  }
  if (stats.daysSinceFirstStamp !== null && stats.daysSinceFirstStamp > 0) {
    cells.push({
      key: 'days',
      label: 'Days since first',
      value: `${daysAnim}`,
    });
  }
  if (stats.citiesVisited > 0) {
    cells.push({
      key: 'cities',
      label: 'Cities visited',
      value: `${citiesAnim}`,
    });
  }
  if (stats.countriesVisited > 0) {
    cells.push({
      key: 'countries',
      label: 'Countries visited',
      value: `${countriesAnim}`,
    });
  }
  if (stats.tripsCompleted > 0) {
    cells.push({
      key: 'trips',
      label: 'Trips completed',
      value: `${tripsAnim}`,
    });
  }
  if (distLabel) {
    cells.push({
      key: 'distance',
      label: 'Distance traveled',
      value: distLabel,
    });
  }
  if (stats.topTag) {
    const tagCat = CATEGORY_META[stats.topTag as StampCategory];
    const TagIcon = tagCat?.Icon || Compass;
    cells.push({
      key: 'tag',
      label: 'Top travel tag',
      value: (
        <span
          className="inline-flex items-center gap-1 max-w-full overflow-hidden align-bottom"
          style={{ color: tagCat?.color || cfg.palette.highlight }}
        >
          <TagIcon size={compact ? 10 : 10} className="shrink-0" />
          <span className="truncate">{stats.topTag}</span>
        </span>
      ),
    });
  }
  if (stats.favoriteCategory && favMeta) {
    const FavIcon = favMeta.Icon;
    cells.push({
      key: 'fav',
      label: 'Favorite category',
      value: (
        <span
          className="inline-flex items-center gap-1 max-w-full overflow-hidden align-bottom"
          style={{ color: favMeta.color }}
        >
          <FavIcon size={compact ? 10 : 10} className="shrink-0" />
          <span className="truncate">{stats.favoriteCategory}</span>
        </span>
      ),
    });
  }
  if (stats.rarestStampTitle) {
    cells.push({
      key: 'rarest',
      label: 'Rarest stamp',
      value: stats.rarestStampTitle,
    });
  }
  if (stats.longestTripDays && stats.longestTripDays > 0) {
    cells.push({
      key: 'longest',
      label: 'Longest trip',
      value: `${stats.longestTripDays} day${stats.longestTripDays === 1 ? '' : 's'}`,
    });
  }
  if (stats.tribeSummary) {
    cells.push({
      key: 'tribe',
      label: 'Tribe',
      value: stats.tribeSummary,
    });
  }

  if (cells.length === 0) {
    return (
      <p className="text-[11px] text-white/75 text-center py-3">
        Record check-ins to populate live traveler stats.
      </p>
    );
  }

  const dividerClass =
    tier === 3
      ? 'border-[#FFD36B]/25'
      : tier === 2
        ? 'border-[#BFD7F5]/25'
        : 'border-[#F0C28A]/25';

  return (
    <dl
      className={`grid grid-cols-2 ${compact ? 'gap-x-2 gap-y-1' : 'gap-x-2.5 gap-y-1.5'}`}
      aria-label="Traveler milestone statistics"
    >
      {cells.map((cell) => (
        <div
          key={cell.key}
          className={`min-w-0 border-b ${dividerClass} ${compact ? 'pb-0.5' : 'pb-1'}`}
        >
          <dt
            className={`uppercase tracking-[0.09em] font-semibold leading-tight ${
              compact ? 'text-[7px]' : 'text-[7.5px]'
            } text-white/75 truncate`}
          >
            {cell.label}
          </dt>
          <dd
            className={`font-bold tabular-nums leading-snug truncate ${
              compact ? 'text-[10.5px]' : 'text-[11.5px]'
            }`}
            style={{ color: tier === 3 ? '#FFF2C2' : '#FFFFFF' }}
          >
            {cell.value}
          </dd>
          {cell.sub && (
            <p
              className={`text-white/72 truncate leading-tight ${
                compact ? 'text-[7px]' : 'text-[7.5px]'
              }`}
            >
              {cell.sub}
            </p>
          )}
        </div>
      ))}
    </dl>
  );
};
