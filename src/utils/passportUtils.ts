import {
  generateUniqueBadgeSerial,
  MILESTONE_BADGE_CONFIGS,
} from '../config/milestoneBadges';
import {
  ItineraryStop,
  PassportBadge,
  PassportStamp,
  StampCategory,
  StampRarity,
  StampShape,
} from '../types/karvaan';

export const DESTINATION_COORDS: Record<string, { lat: number; lng: number }> = {
  hampi: { lat: 15.335, lng: 76.46 },
  ziro: { lat: 27.5449, lng: 93.8196 },
  gokarna: { lat: 14.5479, lng: 74.3188 },
  spiti: { lat: 32.2461, lng: 78.0349 },
  kerala: { lat: 9.4981, lng: 76.3388 },
  udaipur: { lat: 24.5854, lng: 73.7125 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  varanasi: { lat: 25.3176, lng: 82.9739 },
  rishikesh: { lat: 30.0869, lng: 78.2676 },
  kochi: { lat: 9.9312, lng: 76.2673 },
};

export const STAMP_CATEGORY_META: Record<
  StampCategory,
  { hex: string; inkHex: string; lightBg: string; label: string }
> = {
  Food: {
    hex: '#DC2626',
    inkHex: '#B91C1C',
    lightBg: '#FEE2E2',
    label: 'Food',
  },
  Nature: {
    hex: '#16A34A',
    inkHex: '#15803D',
    lightBg: '#DCFCE7',
    label: 'Nature',
  },
  Culture: {
    hex: '#2563EB',
    inkHex: '#1D4ED8',
    lightBg: '#DBEAFE',
    label: 'Culture',
  },
  Adventure: {
    hex: '#EA580C',
    inkHex: '#C2410C',
    lightBg: '#FFEDD5',
    label: 'Adventure',
  },
  Nightlife: {
    hex: '#9333EA',
    inkHex: '#7E22CE',
    lightBg: '#F3E8FF',
    label: 'Nightlife',
  },
};

export function normalizePlaceId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `place_${Date.now()}`;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function inferStopCategory(stop: ItineraryStop): StampCategory {
  const haystack = `${stop.title} ${stop.tags.join(' ')}`.toLowerCase();

  if (
    /food|eat|breakfast|lunch|dinner|cafe|chai|coffee|bakery|street|thali|bazaar|spice|kitchen|dining|restaurant|sweet/.test(
      haystack
    )
  ) {
    return 'Food';
  }
  if (
    /trek|climb|kayak|raft|coracle|safari|adventure|jeep|hike|camp|ridge|zip|surf|paragliding|trail/.test(
      haystack
    )
  ) {
    return 'Adventure';
  }
  if (
    /night|bar|pub|club|aarti|music|evening|moonlight|stargaz|lounge|concert|lantern/.test(
      haystack
    )
  ) {
    return 'Nightlife';
  }
  if (
    /lake|river|beach|waterfall|falls|forest|valley|hills|sunrise|sunset|paddy|garden|nature|pine|meadow|backwater|island/.test(
      haystack
    )
  ) {
    return 'Nature';
  }
  return 'Culture';
}

export function pickStampShape(
  placeId: string,
  category: StampCategory
): StampShape {
  const shapes: StampShape[] = ['postmark', 'immigration', 'retro'];
  let hash = category.length;
  for (let i = 0; i < placeId.length; i++) {
    hash = (hash * 31 + placeId.charCodeAt(i)) % 997;
  }
  return shapes[hash % shapes.length];
}

export function randomStampRotation(): number {
  const raw = Math.random() * 16 - 8;
  return Math.round(raw * 10) / 10;
}

function isEarlyMorningSlot(stopTime?: string): boolean {
  if (!stopTime) return false;
  const match = stopTime.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return false;
  let hour = Number(match[1]);
  const meridiem = (match[3] || '').toUpperCase();
  if (meridiem === 'AM' && hour === 12) hour = 0;
  if (meridiem === 'PM' && hour < 12) hour += 12;
  return hour < 7;
}

export function evaluateRarityUnlock(params: {
  category: StampCategory;
  stopTime?: string;
  timestampIso: string;
  existingStamps: PassportStamp[];
}): { rarity: StampRarity; rarity_title?: string } {
  const { category, stopTime, timestampIso, existingStamps } = params;
  const visited = existingStamps.filter((s) => s.status !== 'skipped');

  const alreadySunrise = visited.some(
    (s) => s.rarity_title === 'Sunrise Chaser'
  );
  const checkInHour = new Date(timestampIso).getHours();
  if (
    !alreadySunrise &&
    (checkInHour < 7 || isEarlyMorningSlot(stopTime))
  ) {
    return { rarity: 'rare', rarity_title: 'Sunrise Chaser' };
  }

  const foodCount = visited.filter((s) => s.category === 'Food').length;
  const alreadyStreetFoodHero = visited.some(
    (s) => s.rarity_title === 'Street Food Hero'
  );
  if (category === 'Food' && foodCount + 1 >= 3 && !alreadyStreetFoodHero) {
    return { rarity: 'rare', rarity_title: 'Street Food Hero' };
  }

  return { rarity: 'common' };
}

export function evaluateNewlyUnlockedBadges(
  allStamps: PassportStamp[],
  existingBadges: PassportBadge[],
  city: string,
  userId: string
): PassportBadge[] {
  const visited = allStamps.filter((s) => s.status !== 'skipped');
  const unlocked: PassportBadge[] = [];
  const nowIso = new Date().toISOString();

  const cityNormalized = city.trim();
  const cityCount = visited.filter(
    (s) => s.city.trim().toLowerCase() === cityNormalized.toLowerCase()
  ).length;
  const hasCityBadge = existingBadges.some(
    (b) =>
      b.badge_type === 'city_explorer' &&
      b.city?.trim().toLowerCase() === cityNormalized.toLowerCase()
  );

  if (cityNormalized && cityCount >= 5 && !hasCityBadge) {
    const safeCity = cityNormalized
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .slice(0, 40);
    unlocked.push({
      id: `badge_${userId}_city_${safeCity}`,
      user_id: userId,
      badge_type: 'city_explorer',
      title: `${cityNormalized} Explorer`,
      city: cityNormalized,
      milestone_count: 5,
      unlocked_at: nowIso,
      synced: false,
    });
  }

  // Ordered ascending by tier so multi-threshold unlocks play lowest tier first
  const sortedTiers = [...MILESTONE_BADGE_CONFIGS].sort(
    (a, b) => a.tier - b.tier
  );

  sortedTiers.forEach((m) => {
    const alreadyUnlocked = existingBadges.some(
      (b) => b.badge_type === m.badgeType || b.tier === m.tier
    );
    if (allStamps.length >= m.threshold && !alreadyUnlocked) {
      unlocked.push({
        id: `badge_${userId}_${m.badgeType}`,
        user_id: userId,
        badge_type: m.badgeType,
        title: m.name,
        tier: m.tier,
        name: m.name,
        threshold: m.threshold,
        milestone_count: m.threshold,
        serial_number: generateUniqueBadgeSerial(userId, m.tier),
        shared: false,
        unlocked_at: nowIso,
        synced: false,
      });
    }
  });

  return unlocked;
}

export function getTribeStampCount(
  placeId: string,
  liveCount?: number
): number {
  let hash = 0;
  for (let i = 0; i < placeId.length; i++) {
    hash = (hash * 33 + placeId.charCodeAt(i)) % 15;
  }
  const base = 6 + hash; // 6..20 realistic tribe activity baseline
  return base + (liveCount || 0);
}

export function triggerStampHaptic(reducedMotion?: boolean): void {
  if (reducedMotion) return;
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([24, 32, 48]);
    }
  } catch {
    // Ignore unsupported vibration environments
  }
}

export function formatStampDate(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}
