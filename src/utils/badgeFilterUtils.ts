import {
  MILESTONE_BADGE_CONFIGS,
  MilestoneBadgeConfig,
  MilestoneBadgeType,
} from '../config/milestoneBadges';
import { PassportBadge } from '../types/karvaan';

export type BadgeTierFilter = 'all' | MilestoneBadgeType;

export interface FilteredMilestoneEntry {
  config: MilestoneBadgeConfig;
  unlockedBadge?: PassportBadge;
  isUnlocked: boolean;
}

/**
 * Matches a milestone config against the user's badges, supporting legacy
 * threshold/tier-only records as well as normalized badge_type values.
 */
export function findUnlockedBadgeForConfig(
  config: MilestoneBadgeConfig,
  badges: readonly PassportBadge[]
): PassportBadge | undefined {
  return badges.find(
    (b) =>
      b.badge_type === config.badgeType ||
      b.tier === config.tier ||
      (b.badge_type !== 'city_explorer' &&
        b.milestone_count === config.threshold)
  );
}

/**
 * Builds filtered milestone card entries for the Passport Badges tab.
 */
export function filterMilestoneEntries(
  badges: readonly PassportBadge[],
  tierFilter: BadgeTierFilter,
  unlockedOnly: boolean,
  configs: readonly MilestoneBadgeConfig[] = MILESTONE_BADGE_CONFIGS
): FilteredMilestoneEntry[] {
  return configs
    .map((config) => {
      const unlockedBadge = findUnlockedBadgeForConfig(config, badges);
      return {
        config,
        unlockedBadge,
        isUnlocked: Boolean(unlockedBadge),
      };
    })
    .filter((entry) => {
      if (tierFilter !== 'all' && entry.config.badgeType !== tierFilter) {
        return false;
      }
      if (unlockedOnly && !entry.isUnlocked) {
        return false;
      }
      return true;
    });
}

/**
 * Computes unlocked counts per tier filter option for quick-action bar labels.
 */
export function getMilestoneTierCounts(
  badges: readonly PassportBadge[],
  configs: readonly MilestoneBadgeConfig[] = MILESTONE_BADGE_CONFIGS
): {
  totalUnlocked: number;
  byTier: Record<MilestoneBadgeType, boolean>;
} {
  const byTier: Record<MilestoneBadgeType, boolean> = {
    wanderer: false,
    ranger: false,
    legend: false,
  };
  let totalUnlocked = 0;

  for (const cfg of configs) {
    if (findUnlockedBadgeForConfig(cfg, badges)) {
      byTier[cfg.badgeType] = true;
      totalUnlocked += 1;
    }
  }

  return { totalUnlocked, byTier };
}
