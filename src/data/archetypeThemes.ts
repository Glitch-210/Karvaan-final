import { ArchetypeDistributionStats, ArchetypeName } from '../types/karvaan';

export interface RarityBadgeInfo {
  badgeText: string;
  detailText: string;
  isLive: boolean;
}

export function formatRarityFromStats(
  primary: ArchetypeName,
  stats: ArchetypeDistributionStats | null,
  loading: boolean
): RarityBadgeInfo {
  const fallback = ARCHETYPE_CARD_THEMES[primary].rarityLabel;

  if (loading && !stats) {
    return {
      badgeText: fallback,
      detailText: 'Checking live traveler distribution...',
      isLive: false,
    };
  }

  if (!stats || stats.totalCount <= 0) {
    return {
      badgeText: fallback,
      detailText: 'Live distribution builds as travelers take the quiz',
      isLive: false,
    };
  }

  const count = Math.max(0, stats.counts[primary] ?? 0);
  if (count === 0) {
    return {
      badgeText: 'Rare · <1% of travelers',
      detailText: `0 of ${stats.totalCount} ${stats.totalCount === 1 ? 'traveler' : 'travelers'} so far`,
      isLive: true,
    };
  }

  const pct = Math.max(1, Math.round((count / stats.totalCount) * 100));
  return {
    badgeText: `Top ${pct}% of travelers`,
    detailText: `${count} of ${stats.totalCount} ${stats.totalCount === 1 ? 'traveler' : 'travelers'} (${pct}%)`,
    isLive: true,
  };
}

export type ArchetypeEmblemId =
  | 'cartographer'
  | 'solitude'
  | 'adrenaline'
  | 'slow'
  | 'social'
  | 'luxury'
  | 'flavour'
  | 'surprise';

export interface ArchetypeCardTheme {
  emblemId: ArchetypeEmblemId;
  primaryHex: string;
  secondaryHex: string;
  highlightHex: string;
  glowRgba: string;
  rarityLabel: string;
  traits: [string, string, string];
  signatureDestination: string;
  bestSeason: string;
  lore: string;
}

export const ARCHETYPE_CARD_THEMES: Record<ArchetypeName, ArchetypeCardTheme> = {
  'Culture Cartographer': {
    emblemId: 'cartographer',
    primaryHex: '#ff7a1a',
    secondaryHex: '#f59e0b',
    highlightHex: '#ffe1c2',
    glowRgba: 'rgba(255, 122, 26, 0.38)',
    rarityLabel: 'Top 8% of travelers',
    traits: ['Living Heritage', 'Dawn Walks', 'Story-Led'],
    signatureDestination: 'Hampi, Karnataka',
    bestSeason: 'Oct – Feb',
    lore: 'Drawn to weathered sandstone stepwells, temple acoustics at sunrise, and the quiet artisans who keep centuries of craft alive.',
  },
  'Solitude Seeker': {
    emblemId: 'solitude',
    primaryHex: '#38bdf8',
    secondaryHex: '#8aceff',
    highlightHex: '#e0f2fe',
    glowRgba: 'rgba(56, 189, 248, 0.34)',
    rarityLabel: 'Top 6% · Alpine Rare',
    traits: ['High Passes', 'Stargazing', 'Off-Grid'],
    signatureDestination: 'Spiti Valley, HP',
    bestSeason: 'Jun – Sep',
    lore: 'Measures altitude in stillness—finding clarity above the treeline where prayer flags outnumber footprints and night skies blaze.',
  },
  'Adrenaline Nomad': {
    emblemId: 'adrenaline',
    primaryHex: '#fb7185',
    secondaryHex: '#ff7a1a',
    highlightHex: '#ffe4e6',
    glowRgba: 'rgba(251, 113, 133, 0.36)',
    rarityLabel: 'Top 9% · Trailblazer',
    traits: ['Ridge Climbs', 'River Crossings', 'Light Pack'],
    signatureDestination: 'Rishikesh & Zanskar',
    bestSeason: 'Mar – Jun',
    lore: 'Chases steep switchbacks, cold glacial rapids, and the earned exhaustion that only a sunrise summit ridge delivers.',
  },
  'Slow Wanderer': {
    emblemId: 'slow',
    primaryHex: '#4ade80',
    secondaryHex: '#eab308',
    highlightHex: '#dcfce7',
    glowRgba: 'rgba(74, 222, 128, 0.30)',
    rarityLabel: 'Top 11% of travelers',
    traits: ['Unhurried Mornings', 'Tea Verandahs', 'Gentle Pace'],
    signatureDestination: 'Alleppey, Kerala',
    bestSeason: 'Nov – Feb',
    lore: 'Refuses checklists in favor of long wooden boat drifts, warm filter coffee on rain-kissed porches, and afternoon stillness.',
  },
  'Social Explorer': {
    emblemId: 'social',
    primaryHex: '#fbbf24',
    secondaryHex: '#f97316',
    highlightHex: '#fef3c7',
    glowRgba: 'rgba(251, 191, 36, 0.36)',
    rarityLabel: 'Top 12% of travelers',
    traits: ['Bonfire Nights', 'Local Festivals', 'Crew Energy'],
    signatureDestination: 'Gokarna & Kasol',
    bestSeason: 'Oct – Mar',
    lore: 'Turns strangers into instant trail squads—gathering around cliffside guitars, night bazaars, and shared sleeper-train snacks.',
  },
  'Luxury Escapist': {
    emblemId: 'luxury',
    primaryHex: '#f5d08a',
    secondaryHex: '#d49a6a',
    highlightHex: '#fef9e7',
    glowRgba: 'rgba(245, 208, 138, 0.38)',
    rarityLabel: 'Top 5% · Heritage Gold',
    traits: ['Palace Havelis', 'Restorative', 'Curated Calm'],
    signatureDestination: 'Udaipur, Rajasthan',
    bestSeason: 'Oct – Mar',
    lore: 'Savors rosewater courtyards, candlelit lakeside terraces, and effortless transitions where every detail arrives quietly on cue.',
  },
  'Flavour Pilgrim': {
    emblemId: 'flavour',
    primaryHex: '#fb923c',
    secondaryHex: '#ef4444',
    highlightHex: '#ffedd5',
    glowRgba: 'rgba(251, 146, 60, 0.38)',
    rarityLabel: 'Top 7% · Spice Guild',
    traits: ['Heirloom Kitchens', 'Night Bazaars', 'Regional Thalis'],
    signatureDestination: 'Old Delhi & Kochi',
    bestSeason: 'Nov – Mar',
    lore: 'Navigates every city by aroma—from dawn jalebis sizzling in brass kadhais to slow-simmered coastal spice curries.',
  },
  'Surprise Me': {
    emblemId: 'surprise',
    primaryHex: '#ffb68e',
    secondaryHex: '#2dd4bf',
    highlightHex: '#f0fdfa',
    glowRgba: 'rgba(45, 212, 191, 0.34)',
    rarityLabel: 'Top 4% · Wildcard',
    traits: ['Spontaneous', 'Genre-Bending', 'Serendipity'],
    signatureDestination: 'Ziro Valley, Arunachal',
    bestSeason: 'Sep – Nov',
    lore: 'Follows last-minute monsoon detours and local whispers—equally at home in misty bamboo valleys or bustling coastal ferries.',
  },
};

export interface MorphedCardPalette {
  primaryHex: string;
  secondaryHex: string;
  highlightHex: string;
  glowRgba: string;
  borderGradient: string;
  titleGradient: string;
}

export function resolveCardPalette(
  primary: ArchetypeName,
  secondary: ArchetypeName
): MorphedCardPalette {
  const p = ARCHETYPE_CARD_THEMES[primary];
  const s = ARCHETYPE_CARD_THEMES[secondary];
  const isBlended = secondary !== primary;

  if (!isBlended) {
    return {
      primaryHex: p.primaryHex,
      secondaryHex: p.secondaryHex,
      highlightHex: p.highlightHex,
      glowRgba: p.glowRgba,
      borderGradient: `linear-gradient(135deg, ${p.primaryHex} 0%, ${p.highlightHex} 38%, ${p.secondaryHex} 70%, ${p.primaryHex} 100%)`,
      titleGradient: `linear-gradient(125deg, #ffffff 0%, ${p.highlightHex} 45%, ${p.primaryHex} 100%)`,
    };
  }

  return {
    primaryHex: p.primaryHex,
    secondaryHex: s.primaryHex,
    highlightHex: p.highlightHex,
    glowRgba: p.glowRgba,
    borderGradient: `linear-gradient(135deg, ${p.primaryHex} 0%, ${p.highlightHex} 34%, ${s.primaryHex} 68%, ${s.secondaryHex} 100%)`,
    titleGradient: `linear-gradient(125deg, #ffffff 0%, ${p.highlightHex} 40%, ${p.primaryHex} 72%, ${s.primaryHex} 100%)`,
  };
}

export function computeCardSerial(
  userId?: string,
  userName?: string,
  primary?: ArchetypeName
): string {
  const seed = `${userId || ''}:${userName || 'Explorer'}:${primary || 'Culture Cartographer'}`;
  if (
    !userId &&
    (!userName || userName === 'Explorer') &&
    (!primary || primary === 'Culture Cartographer')
  ) {
    return 'KRV-0427';
  }
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 10000;
  }
  const num = ((hash % 8999) + 1000).toString().padStart(4, '0');
  return `KRV-${num}`;
}
