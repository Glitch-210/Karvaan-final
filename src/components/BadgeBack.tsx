import { ChevronRight, RotateCw, Share2 } from 'lucide-react';
import React from 'react';
import {
  BadgeBackStats,
  getMilestoneConfigByTier,
  MILESTONE_BADGE_CONFIGS,
  MilestoneTier,
} from '../config/milestoneBadges';
import { DistanceUnit } from '../types/karvaan';
import { BadgeMiniRouteMap } from './BadgeMiniRouteMap';
import { BadgeStats } from './BadgeStats';

export interface BadgeBackProps {
  tier: MilestoneTier;
  name: string;
  threshold: number;
  unlockedDateLabel: string;
  serial: string;
  stats: BadgeBackStats;
  distanceUnit?: DistanceUnit;
  reducedMotion?: boolean;
  compact?: boolean;
  flippable?: boolean;
  onShareClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onFlipBackClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export const BadgeBack: React.FC<BadgeBackProps> = ({
  tier,
  name,
  threshold,
  unlockedDateLabel,
  serial,
  stats,
  distanceUnit = 'km',
  reducedMotion = false,
  compact = false,
  flippable = true,
  onShareClick,
  onFlipBackClick,
}) => {
  const cfg = getMilestoneConfigByTier(tier);
  const nextCfg = MILESTONE_BADGE_CONFIGS.find((c) => c.tier === tier + 1) || null;
  const stampsToNext = nextCfg
    ? Math.max(0, nextCfg.threshold - stats.totalStamps)
    : 0;

  const backSurfaceStyle: React.CSSProperties =
    tier === 1
      ? {
          background:
            'radial-gradient(circle at 22% 16%, rgba(240,194,138,0.16), transparent 55%), linear-gradient(160deg, #3A2413 0%, #26160B 56%, #1A0E07 100%)',
        }
      : tier === 2
        ? {
            background:
              'radial-gradient(circle at 75% 15%, rgba(159,182,205,0.22), transparent 52%), linear-gradient(155deg, #163C85 0%, #0A224D 54%, #06132B 100%)',
          }
        : {
            background:
              'radial-gradient(circle at 20% 20%, rgba(168,85,247,0.18), transparent 46%), radial-gradient(circle at 82% 72%, rgba(6,182,212,0.14), transparent 50%), linear-gradient(165deg, #0D0B18 0%, #080810 60%, #040407 100%)',
          };

  const titleColor = tier === 3 ? '#FFD36B' : '#FFFFFF';
  const accentColor = cfg.palette.highlight;

  return (
    <div
      className={`relative h-full w-full rounded-[15px] overflow-hidden flex flex-col justify-between text-white ${
        compact ? 'p-2 gap-1' : 'p-3 gap-1.5'
      }`}
      style={backSurfaceStyle}
    >
      {/* Subtle tier texture overlay */}
      {tier === 1 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20 mix-blend-overlay"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, rgba(255,255,255,0.12) 0px, rgba(0,0,0,0.22) 1px, transparent 2px, transparent 4px)',
          }}
        />
      )}
      {tier === 3 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-16 mix-blend-color-dodge"
          style={{
            background:
              'linear-gradient(130deg, rgba(255,0,153,0.45) 0%, rgba(0,229,255,0.4) 40%, rgba(255,211,107,0.48) 100%)',
          }}
        />
      )}

      {/* Header */}
      <header className="relative z-10 flex items-start justify-between gap-2 border-b border-white/15 pb-1 shrink-0">
        <div className="min-w-0">
          <p
            className="text-[7.5px] font-bold tracking-[0.18em] uppercase truncate"
            style={{ color: accentColor }}
          >
            TIER {tier === 1 ? 'I' : tier === 2 ? 'II' : 'III'} · TRAVELER STATS
          </p>
          <h4
            className={`font-cinzel font-bold tracking-[0.14em] leading-tight truncate ${
              compact ? 'text-[11px]' : 'text-[13.5px]'
            }`}
            style={{ color: titleColor }}
          >
            {name}
          </h4>
        </div>
        <div className="text-right shrink-0">
          <p
            className={`font-mono font-semibold tabular-nums leading-tight ${
              compact ? 'text-[8px]' : 'text-[9.5px]'
            }`}
            style={{ color: accentColor }}
          >
            {serial}
          </p>
          <p className="text-[7.5px] text-white/70 tabular-nums leading-tight">
            {unlockedDateLabel}
          </p>
        </div>
      </header>

      {/* Stats + route map + progression strip */}
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5 flex flex-col justify-between">
        <BadgeStats
          tier={tier}
          threshold={threshold}
          stats={stats}
          distanceUnit={distanceUnit}
          reducedMotion={reducedMotion}
          compact={compact}
        />

        {stats.routePoints.length >= 2 && (
          <BadgeMiniRouteMap
            tier={tier}
            points={stats.routePoints}
            regionLabel={stats.mostVisitedRegionLabel}
            compact={compact}
          />
        )}

        {/* Tier progression strip */}
        <div className="space-y-0.5 pt-0.5">
          <div
            className={`flex items-center justify-center gap-1 font-semibold uppercase tracking-[0.1em] ${
              compact ? 'text-[7.5px]' : 'text-[8.5px]'
            }`}
          >
            {MILESTONE_BADGE_CONFIGS.map((m, i) => {
              const isCurrent = m.tier === tier;
              const isPassed = m.tier < tier;
              return (
                <React.Fragment key={m.badgeType}>
                  <span
                    className={
                      isCurrent
                        ? 'font-bold'
                        : isPassed
                          ? 'text-white/80'
                          : 'text-white/40'
                    }
                    style={isCurrent ? { color: accentColor } : undefined}
                  >
                    {m.name}
                  </span>
                  {i < MILESTONE_BADGE_CONFIGS.length - 1 && (
                    <ChevronRight
                      size={compact ? 8 : 9}
                      className="text-white/35"
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
          {nextCfg && stampsToNext > 0 && (
            <p className="text-center text-[8px] text-white/70 tabular-nums">
              {stampsToNext} stamps to go for {nextCfg.name}.
            </p>
          )}
        </div>

        {/* Rarity line: hidden when real server data is unavailable */}
        {typeof stats.rarityPercent === 'number' &&
          Number.isFinite(stats.rarityPercent) &&
          stats.rarityPercent > 0 && (
            <p
              className={`text-center font-medium italic ${
                compact ? 'text-[8px]' : 'text-[9.5px]'
              }`}
              style={{ color: accentColor }}
            >
              Only {stats.rarityPercent}% of Karvaan travelers reach this.
            </p>
          )}
      </div>

      {/* Footer Actions */}
      <footer className="relative z-10 pt-1.5 border-t border-white/15 flex items-center justify-between gap-2 shrink-0">
        {onShareClick ? (
          <button
            type="button"
            onClick={onShareClick}
            className="h-7 px-3 rounded-full bg-white/12 hover:bg-white/22 border border-white/20 text-[9.5px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Share2 size={10} />
            <span>Share</span>
          </button>
        ) : (
          <span className="text-[8.5px] text-white/60 uppercase tracking-wider">
            Verified Record
          </span>
        )}
        {flippable && (
          <button
            type="button"
            onClick={onFlipBackClick}
            className="h-7 px-3 rounded-full bg-black/35 hover:bg-black/55 border border-white/15 text-[9.5px] font-semibold text-white/90 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCw size={10} />
            <span>Flip back</span>
          </button>
        )}
      </footer>
    </div>
  );
};
