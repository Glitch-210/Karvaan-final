import assert from 'node:assert/strict';
import test from 'node:test';
import { PassportBadge } from '../types/karvaan';
import {
  filterMilestoneEntries,
  findUnlockedBadgeForConfig,
  getMilestoneTierCounts,
} from './badgeFilterUtils';
import { MILESTONE_BADGE_CONFIGS } from '../config/milestoneBadges';

const makeBadge = (overrides: Partial<PassportBadge>): PassportBadge => ({
  id: 'b-1',
  user_id: 'u-1',
  badge_type: 'wanderer',
  title: 'WANDERER',
  unlocked_at: '2026-12-21T00:00:00.000Z',
  milestone_count: 50,
  tier: 1,
  ...overrides,
});

test('filterMilestoneEntries filters by tier and unlockedOnly accurately', () => {
  const badges: PassportBadge[] = [
    makeBadge({ id: 'b-legend', badge_type: 'legend', tier: 3, milestone_count: 200, title: 'LEGEND' }),
    makeBadge({ id: 'b-city', badge_type: 'city_explorer', tier: undefined, milestone_count: 5, title: 'Jaipur Explorer' }),
  ];

  const all = filterMilestoneEntries(badges, 'all', false);
  assert.equal(all.length, 3);
  assert.equal(all.find((e) => e.config.badgeType === 'legend')?.isUnlocked, true);
  assert.equal(all.find((e) => e.config.badgeType === 'wanderer')?.isUnlocked, false);

  const unlockedOnly = filterMilestoneEntries(badges, 'all', true);
  assert.equal(unlockedOnly.length, 1);
  assert.equal(unlockedOnly[0].config.badgeType, 'legend');

  const rangerOnly = filterMilestoneEntries(badges, 'ranger', false);
  assert.equal(rangerOnly.length, 1);
  assert.equal(rangerOnly[0].config.badgeType, 'ranger');
  assert.equal(rangerOnly[0].isUnlocked, false);

  const rangerUnlockedOnly = filterMilestoneEntries(badges, 'ranger', true);
  assert.equal(rangerUnlockedOnly.length, 0);
});

test('findUnlockedBadgeForConfig matches legacy records by threshold and ignores city_explorer', () => {
  const badges: PassportBadge[] = [
    makeBadge({ id: 'b-city', badge_type: 'city_explorer', tier: undefined, milestone_count: 50 }),
    makeBadge({ id: 'b-legacy', badge_type: 'wanderer', tier: undefined, milestone_count: 100 }),
  ];

  const wandererCfg = MILESTONE_BADGE_CONFIGS.find((c) => c.badgeType === 'wanderer')!;
  const rangerCfg = MILESTONE_BADGE_CONFIGS.find((c) => c.badgeType === 'ranger')!;

  assert.equal(findUnlockedBadgeForConfig(wandererCfg, badges)?.id, 'b-legacy');
  assert.equal(findUnlockedBadgeForConfig(rangerCfg, badges)?.id, 'b-legacy');

  const counts = getMilestoneTierCounts([
    makeBadge({ id: 'b-1', badge_type: 'wanderer', tier: 1, milestone_count: 50 }),
    makeBadge({ id: 'b-3', badge_type: 'legend', tier: 3, milestone_count: 200 }),
  ]);
  assert.equal(counts.totalUnlocked, 2);
  assert.equal(counts.byTier.wanderer, true);
  assert.equal(counts.byTier.ranger, false);
  assert.equal(counts.byTier.legend, true);
});
