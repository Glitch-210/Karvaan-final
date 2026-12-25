import {
  ArchetypeName,
  DistanceUnit,
  PassportBadge,
  PassportStamp,
  StampCategory,
} from '../types/karvaan';

export type MilestoneTier = 1 | 2 | 3;
export type MilestoneBadgeType = 'wanderer' | 'ranger' | 'legend';
export type MilestoneBadgeName = 'WANDERER' | 'RANGER' | 'LEGEND';

export interface AudioCueMarker {
  atMs: number;
  stem:
    | 'sub_bass'
    | 'riser'
    | 'silence'
    | 'impact'
    | 'metal_foley'
    | 'spin_whoosh'
    | 'shockwave'
    | 'chime'
    | 'sparkle'
    | 'counter'
    | 'ambient_bed';
  label: string;
  caption?: string;
}

export interface SpinSample {
  rotYRad: number;
  rotXRad: number;
  angularVelocityRadSec: number;
  inSlowMo: boolean;
  dollyFactor: number;
  haloBloom: number;
  edgeGlintIntensity: number;
  motionBlurPx: number;
}

export interface MilestoneBadgeConfig {
  tier: MilestoneTier;
  badgeType: MilestoneBadgeType;
  name: MilestoneBadgeName;
  subtitle: string;
  threshold: number;
  statusLabel: 'EARNED' | 'PRESTIGIOUS' | 'LEGENDARY';
  materialIdentity: string;
  animatedLayerCount: number;
  shelfScale: number;
  palette: {
    primary: string;
    secondary: string;
    highlight: string;
    deep: string;
    panelTop: string;
    panelMid: string;
    panelDeep: string;
    frameStops: string[];
    glow: string;
    shadow: string;
    accentText: string;
    ribbonBg?: string;
    ribbonText?: string;
  };
  timings: {
    totalDurationMs: number;
    stage1EndMs: number; // Anticipation (0 -> 1.0s)
    freezeStartMs: number; // 200ms near-silence freeze right before reveal
    stage2EndMs: number; // Tension ends / Burst begins
    spinDurationMs: number; // Stage 3 360-degree spin
    stage3EndMs: number; // Reward begins
    stage4EndMs: number; // Pride & Share begins
    counterDurationMs: number;
    shockwaves: number;
    slowMoWindowMs: number; // 250ms 0.3x photo-finish beat
  };
  soundBrief: {
    identity: string;
    swellDesc: string;
    impactDesc: string;
    chimeNotesHz: number[];
    chimeDesc: string;
    reverbDecaySec: number;
    tickBaseHz: number;
    cueSheet: AudioCueMarker[];
  };
  hapticBrief: {
    iosCoreHaptics: string;
    androidComposition: string;
    anticipationTicksMs: number[];
    burstPatternMs: number[];
    spinPeakMs: number[];
  };
}

export const MILESTONE_BADGE_CONFIGS: readonly MilestoneBadgeConfig[] = [
  {
    tier: 1,
    badgeType: 'wanderer',
    name: 'WANDERER',
    subtitle: 'The road has noticed you.',
    threshold: 50,
    statusLabel: 'EARNED',
    materialIdentity: 'Brushed bronze and copper',
    animatedLayerCount: 1,
    shelfScale: 1.0,
    palette: {
      primary: '#C98B4B',
      secondary: '#8C5A2B',
      highlight: '#F0C28A',
      deep: '#241409',
      panelTop: '#3E2614',
      panelMid: '#2D1A0E',
      panelDeep: '#1E1109',
      frameStops: ['#F0C28A', '#8C5A2B', '#C98B4B', '#5E3A1A'],
      glow: 'rgba(201, 139, 75, 0.45)',
      shadow: 'rgba(26, 13, 5, 0.78)',
      accentText: '#F0C28A',
    },
    timings: {
      totalDurationMs: 5000,
      stage1EndMs: 1000,
      freezeStartMs: 1800,
      stage2EndMs: 2000,
      spinDurationMs: 970, // 720ms base + 250ms photo-finish slow-mo beat
      stage3EndMs: 3000,
      stage4EndMs: 4650,
      counterDurationMs: 1150,
      shockwaves: 1,
      slowMoWindowMs: 250,
    },
    soundBrief: {
      identity: 'Warm and earthy bronze resonance',
      swellDesc: 'Sub-bass warmth and gentle strings swell into silence.',
      impactDesc: 'Soft wooden mallet hit with warm bronze anvil resonance.',
      chimeNotesHz: [261.63, 329.63, 392.0, 523.25],
      chimeDesc: 'Clean resonant C-major bronze bell chime with warm room decay.',
      reverbDecaySec: 1.8,
      tickBaseHz: 860,
      cueSheet: [
        { atMs: 0, stem: 'sub_bass', label: 'Sub-bass swell in', caption: 'Warm low rumble rises' },
        { atMs: 1000, stem: 'riser', label: 'Warm string & brush riser', caption: 'Tension builds' },
        { atMs: 1800, stem: 'silence', label: '200ms near-silence freeze' },
        { atMs: 2000, stem: 'impact', label: 'Bronze mallet impact', caption: 'Warm bronze strike' },
        { atMs: 2020, stem: 'metal_foley', label: 'Bronze ring scrape' },
        { atMs: 2050, stem: 'spin_whoosh', label: 'Doppler spin whoosh (1 turn)' },
        { atMs: 2080, stem: 'shockwave', label: 'Shockwave 1' },
        { atMs: 2220, stem: 'chime', label: 'Clean C-major bronze chime', caption: 'Resonant C-major bell chime' },
        { atMs: 2450, stem: 'sparkle', label: 'Copper shimmer tail' },
        { atMs: 3000, stem: 'counter', label: 'Wooden counter ticks (0→50)', caption: 'Stamps counting up' },
        { atMs: 3100, stem: 'ambient_bed', label: 'Warm tonal pad bed' },
      ],
    },
    hapticBrief: {
      iosCoreHaptics:
        'Accelerating heartbeat transients (0.25→0.58) → 200ms silence → medium bronze thud (0.82) + warm ring tap.',
      androidComposition:
        'PRIMITIVE_TICK ×4 ascending → PRIMITIVE_THUD (0.8) + PRIMITIVE_CLICK.',
      anticipationTicksMs: [14, 140, 14, 110, 18, 82, 22, 58, 24],
      burstPatternMs: [60, 40, 90],
      spinPeakMs: [28],
    },
  },
  {
    tier: 2,
    badgeType: 'ranger',
    name: 'RANGER',
    subtitle: 'Far from where you started.',
    threshold: 100,
    statusLabel: 'PRESTIGIOUS',
    materialIdentity: 'Polished platinum, sapphire face',
    animatedLayerCount: 2,
    shelfScale: 1.05,
    palette: {
      primary: '#9FB6CD',
      secondary: '#2358B8',
      highlight: '#EEF3F9',
      deep: '#071533',
      panelTop: '#2358B8',
      panelMid: '#0B2A5B',
      panelDeep: '#071533',
      frameStops: ['#FFFFFF', '#9FB6CD', '#EEF3F9', '#7F97B3'],
      glow: 'rgba(59, 130, 246, 0.56)',
      shadow: 'rgba(5, 16, 40, 0.84)',
      accentText: '#D9E8F8',
    },
    timings: {
      totalDurationMs: 7000,
      stage1EndMs: 1000,
      freezeStartMs: 1800,
      stage2EndMs: 2000,
      spinDurationMs: 1750, // 1 full turn + 15° X-tilt + 250ms photo-finish slow-mo
      stage3EndMs: 3900,
      stage4EndMs: 6350,
      counterDurationMs: 1650,
      shockwaves: 2,
      slowMoWindowMs: 250,
    },
    soundBrief: {
      identity: 'Bright and crystalline platinum-sapphire sheen',
      swellDesc: 'Sub-bass and shimmering glass harmonica harmonic riser.',
      impactDesc: 'Sapphire crystal shatter transient over deep sub-drop.',
      chimeNotesHz: [293.66, 369.99, 440.0, 554.37, 659.25, 880.0],
      chimeDesc: 'Wide stereo D-major 9th glass harmonica & steel chime.',
      reverbDecaySec: 2.8,
      tickBaseHz: 1120,
      cueSheet: [
        { atMs: 0, stem: 'sub_bass', label: 'Sub-bass swell in', caption: 'Deep crystal swell rises' },
        { atMs: 1000, stem: 'riser', label: 'Glass harmonica tension riser', caption: 'Crystal pitch climbs' },
        { atMs: 1800, stem: 'silence', label: '200ms near-silence freeze' },
        { atMs: 2000, stem: 'impact', label: 'Sapphire crystal shatter + sub-drop', caption: 'Crystal burst and chime' },
        { atMs: 2020, stem: 'metal_foley', label: 'Platinum steel ping' },
        { atMs: 2050, stem: 'spin_whoosh', label: 'Stereo whoosh segment 1' },
        { atMs: 2250, stem: 'shockwave', label: 'Shockwave 1' },
        { atMs: 2700, stem: 'shockwave', label: 'Shockwave 2' },
        { atMs: 2800, stem: 'spin_whoosh', label: 'Stereo whoosh segment 2' },
        { atMs: 2400, stem: 'chime', label: 'Major-9th sapphire glass chord', caption: 'Shimmering chord blooms' },
        { atMs: 2950, stem: 'sparkle', label: 'Sapphire crystal sparkle tail' },
        { atMs: 3900, stem: 'counter', label: 'Crystalline counter ticks (0→100)', caption: 'Stamps counting up' },
        { atMs: 4000, stem: 'ambient_bed', label: 'Wide airy harmonic bed' },
      ],
    },
    hapticBrief: {
      iosCoreHaptics:
        'Accelerating ticks → continuous crystal tension rumble → double sapphire snap (0.92, sharpness 0.88) + fine rattle.',
      androidComposition:
        'PRIMITIVE_TICK ×5 → PRIMITIVE_SPIN → double PRIMITIVE_THUD (0.9) + PRIMITIVE_QUICK_RISE.',
      anticipationTicksMs: [12, 130, 14, 100, 16, 76, 20, 52, 24, 38, 22],
      burstPatternMs: [65, 35, 70, 40, 110, 30, 22, 22],
      spinPeakMs: [24, 32, 24],
    },
  },
  {
    tier: 3,
    badgeType: 'legend',
    name: 'LEGEND',
    subtitle: 'A legend in the making.',
    threshold: 200,
    statusLabel: 'LEGENDARY',
    materialIdentity: 'Obsidian, 24k gold foil, holographic aurora',
    animatedLayerCount: 4,
    shelfScale: 1.1,
    palette: {
      primary: '#FFD36B',
      secondary: '#FFB300',
      highlight: '#FFF3C4',
      deep: '#07070D',
      panelTop: '#2D1640',
      panelMid: '#18142C',
      panelDeep: '#090912',
      frameStops: ['#FFF5C8', '#E5B03B', '#B87A14', '#FFE58A', '#8C5B08'],
      glow: 'rgba(255, 200, 72, 0.72)',
      shadow: 'rgba(0, 0, 0, 0.92)',
      accentText: '#FFE184',
      ribbonBg: 'linear-gradient(135deg, #FFF2BD 0%, #D9A438 55%, #8A5D0A 100%)',
      ribbonText: '#1A1102',
    },
    timings: {
      totalDurationMs: 10000,
      stage1EndMs: 1000,
      freezeStartMs: 2000,
      stage2EndMs: 2200,
      spinDurationMs: 3200, // 2 Y turns + X barrel roll + 250ms photo-finish slow-mo
      stage3EndMs: 5600,
      stage4EndMs: 9200,
      counterDurationMs: 2150,
      shockwaves: 3,
      slowMoWindowMs: 250,
    },
    soundBrief: {
      identity: 'Cinematic and epic orchestral gold fanfare',
      swellDesc: 'Deep orchestral sub-bass, brass swell, and filtered noise riser.',
      impactDesc: 'Golden lightning crack, thunder rumble, and orchestral hit.',
      chimeNotesHz: [261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99, 1046.5],
      chimeDesc: 'Full choir-like pad, brass fanfare, and layered 24k gold chime cascade.',
      reverbDecaySec: 4.2,
      tickBaseHz: 1320,
      cueSheet: [
        { atMs: 0, stem: 'sub_bass', label: 'Sub-bass in', caption: 'Deep cinematic rumble' },
        { atMs: 1000, stem: 'riser', label: 'Orchestral riser start', caption: 'Rising golden tension' },
        { atMs: 1800, stem: 'riser', label: 'Riser peak' },
        { atMs: 2000, stem: 'silence', label: 'Silence 200ms freeze frame' },
        { atMs: 2200, stem: 'impact', label: 'Gold-lightning crack & orchestral hit', caption: 'Thunderous golden reveal' },
        { atMs: 2220, stem: 'metal_foley', label: '24k gold coin-spin shimmer' },
        { atMs: 2400, stem: 'spin_whoosh', label: 'Doppler spin whoosh begins (pan tracks rotation)' },
        { atMs: 3000, stem: 'shockwave', label: 'Shockwave 1' },
        { atMs: 3600, stem: 'shockwave', label: 'Shockwave 2' },
        { atMs: 4200, stem: 'shockwave', label: 'Shockwave 3' },
        { atMs: 4600, stem: 'chime', label: 'Choir chord & brass fanfare bloom', caption: 'Triumphant choir and brass bloom' },
        { atMs: 5500, stem: 'sparkle', label: 'Constellation draw shimmer cascade', caption: 'Golden shimmer cascade' },
        { atMs: 6200, stem: 'counter', label: 'Counter ticks (0→200)', caption: 'Stamps counting to 200' },
        { atMs: 9000, stem: 'chime', label: 'Halo bloom resolves' },
        { atMs: 9500, stem: 'ambient_bed', label: 'Shimmering cathedral pad fades' },
      ],
    },
    hapticBrief: {
      iosCoreHaptics:
        'Layered heartbeat crescendo → 200ms silence → thunderous supernova transient (1.0) + triple shockwave pulse + barrel-roll shimmer.',
      androidComposition:
        'PRIMITIVE_TICK ×6 → PRIMITIVE_THUD (1.0) + PRIMITIVE_SLOW_RISE + triple shockwave ripple.',
      anticipationTicksMs: [14, 125, 16, 98, 20, 74, 24, 52, 28, 36, 32],
      burstPatternMs: [80, 35, 100, 40, 140, 45, 90, 35, 55],
      spinPeakMs: [34, 40, 34, 28],
    },
  },
] as const;

export function getMilestoneConfigByTier(
  tier: MilestoneTier
): MilestoneBadgeConfig {
  return (
    MILESTONE_BADGE_CONFIGS.find((c) => c.tier === tier) ||
    MILESTONE_BADGE_CONFIGS[0]
  );
}

export function getMilestoneConfigForBadge(
  badge:
    | Pick<PassportBadge, 'badge_type' | 'tier' | 'milestone_count' | 'threshold'>
    | null
    | undefined
): MilestoneBadgeConfig | null {
  if (!badge) return null;
  if (badge.badge_type === 'city_explorer') return null;
  if (badge.tier === 1 || badge.tier === 2 || badge.tier === 3) {
    return getMilestoneConfigByTier(badge.tier);
  }
  const byType = MILESTONE_BADGE_CONFIGS.find(
    (c) => c.badgeType === badge.badge_type
  );
  if (byType) return byType;
  const count =
    typeof badge.threshold === 'number'
      ? badge.threshold
      : badge.milestone_count;
  if (typeof count === 'number') {
    return MILESTONE_BADGE_CONFIGS.find((c) => c.threshold === count) || null;
  }
  return null;
}

/**
 * Normalizes any persisted milestone badge record (including historical docs
 * migrated from an earlier schema) strictly by tier or stamp threshold so no
 * deprecated badge names need to live in app code or UI copy.
 */
export function resolveNormalizedMilestoneType(
  rawType: string,
  rawTier?: number,
  rawThreshold?: number
): { badgeType: 'city_explorer' | MilestoneBadgeType; tier?: MilestoneTier } | null {
  if (rawType === 'city_explorer') {
    return { badgeType: 'city_explorer' };
  }
  if (rawType === 'wanderer') return { badgeType: 'wanderer', tier: 1 };
  if (rawType === 'ranger') return { badgeType: 'ranger', tier: 2 };
  if (rawType === 'legend') return { badgeType: 'legend', tier: 3 };

  if (rawTier === 1) return { badgeType: 'wanderer', tier: 1 };
  if (rawTier === 2) return { badgeType: 'ranger', tier: 2 };
  if (rawTier === 3) return { badgeType: 'legend', tier: 3 };

  if (rawThreshold === 200) return { badgeType: 'legend', tier: 3 };
  if (rawThreshold === 100) return { badgeType: 'ranger', tier: 2 };
  if (rawThreshold === 50) return { badgeType: 'wanderer', tier: 1 };

  return null;
}

export function generateUniqueBadgeSerial(
  uid: string,
  tier: MilestoneTier
): string {
  const seed = `${uid || 'karvaan'}_tier_${tier}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = ((Math.abs(hash) % 989999) + 10000 + tier * 73) % 999999;
  return `No. ${String(num).padStart(6, '0')}`;
}

/**
 * Pure 360-degree spin curve sampler (angle vs. time) used by both the Three.js
 * hero reveal canvas and the spatial Web Audio Doppler panner/whoosh.
 */
function easeOutBack(t: number): number {
  const c1 = 1.25;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Computes card orientation, slow-mo photo-finish window, angular velocity,
 * dolly zoom, edge glint, and velocity-capped motion blur at elapsedMs within
 * Stage 3 (0 -> cfg.timings.spinDurationMs).
 */
export function sampleSpinRotation(
  tier: MilestoneTier,
  elapsedMs: number
): SpinSample {
  const cfg = getMilestoneConfigByTier(tier);
  const totalMs = cfg.timings.spinDurationMs;
  const t = Math.max(0, Math.min(totalMs, elapsedMs));

  const sampleAt = (ms: number) => {
    const u = Math.max(0, Math.min(1, ms / totalMs));
    let rotYRad = 0;
    let rotXRad = 0;
    let inSlowMo = false;
    let haloBloom = 0;

    if (tier === 1) {
      // Wanderer: 1 full rotation (720ms ease-out with slight overshoot + 250ms 0.3x photo-finish)
      const slowStart = 470;
      const slowEnd = slowStart + 250;
      let effectiveProgress: number;
      if (ms < slowStart) {
        effectiveProgress = (ms / totalMs) * 1.05;
      } else if (ms <= slowEnd) {
        inSlowMo = true;
        const slowFrac = (ms - slowStart) / 250;
        effectiveProgress = (slowStart / totalMs) * 1.05 + slowFrac * 0.08;
      } else {
        const restStart = (slowStart / totalMs) * 1.05 + 0.08;
        const restFrac = (ms - slowEnd) / Math.max(1, totalMs - slowEnd);
        effectiveProgress = restStart + restFrac * (1 - restStart);
      }
      rotYRad = easeOutBack(Math.min(1, effectiveProgress)) * Math.PI * 2;
      rotXRad = Math.sin(u * Math.PI) * 0.08;
      haloBloom = Math.max(0, (u - 0.72) / 0.28) * 0.35;
    } else if (tier === 2) {
      // Ranger: 1 full rotation + slow 15° X-axis tilt + 250ms 0.3x photo-finish near front
      const slowStart = 1120;
      const slowEnd = slowStart + 250;
      let effU: number;
      if (ms < slowStart) {
        effU = (ms / slowStart) * 0.78;
      } else if (ms <= slowEnd) {
        inSlowMo = true;
        effU = 0.78 + ((ms - slowStart) / 250) * 0.06;
      } else {
        effU = 0.84 + ((ms - slowEnd) / Math.max(1, totalMs - slowEnd)) * 0.16;
      }
      rotYRad = easeOutBack(Math.min(1, effU)) * Math.PI * 2;
      // 15° peak tilt on X axis returning smoothly to 0°
      rotXRad = Math.sin(u * Math.PI) * ((15 * Math.PI) / 180);
      haloBloom = Math.sin(u * Math.PI) * 0.55;
    } else {
      // Legend: 2 full Y rotations (fast decelerating into slow) + 250ms 0.3x photo finish
      // at first front pass + 360° X-axis barrel-roll flourish + final gold halo bloom.
      const firstSpinEnd = 1150;
      const slowEnd = firstSpinEnd + 250;
      const secondSpinEnd = 2250;
      const barrelEnd = 3000;

      if (ms < firstSpinEnd) {
        rotYRad = easeOutCubic(ms / firstSpinEnd) * Math.PI * 2;
      } else if (ms <= slowEnd) {
        inSlowMo = true;
        const sf = (ms - firstSpinEnd) / 250;
        rotYRad = Math.PI * 2 + sf * 0.12;
      } else if (ms < secondSpinEnd) {
        const p2 = (ms - slowEnd) / (secondSpinEnd - slowEnd);
        rotYRad = Math.PI * 2 + 0.12 + easeInOutCubic(p2) * (Math.PI * 2 - 0.12);
      } else {
        rotYRad = Math.PI * 4;
      }

      if (ms >= secondSpinEnd && ms <= barrelEnd) {
        const pb = (ms - secondSpinEnd) / (barrelEnd - secondSpinEnd);
        rotXRad = easeInOutCubic(pb) * Math.PI * 2;
      } else if (ms > barrelEnd) {
        rotXRad = Math.PI * 2;
      }

      haloBloom =
        ms > secondSpinEnd
          ? Math.min(1, (ms - secondSpinEnd) / 700)
          : Math.sin(u * Math.PI) * 0.4;
    }

    return { rotYRad, rotXRad, inSlowMo, haloBloom };
  };

  const curr = sampleAt(t);
  const prev = sampleAt(Math.max(0, t - 16));
  const angVelY = Math.abs(curr.rotYRad - prev.rotYRad) / 0.016;
  const angVelX = Math.abs(curr.rotXRad - prev.rotXRad) / 0.016;
  const angularVelocityRadSec = Math.hypot(angVelY, angVelX);

  const u = totalMs > 0 ? t / totalMs : 1;
  // Subtle 3% dolly-in through the reveal settle
  const dollyFactor = 1 + 0.03 * easeOutCubic(u);

  // Edge glint peaks whenever card faces edge-on (cos(rotY) ~ 0)
  const edgeGlintIntensity = Math.pow(1 - Math.abs(Math.cos(curr.rotYRad)), 4);

  // Soft motion blur strictly capped so text stays crisp on settle frames
  const motionBlurPx = Math.min(
    tier === 3 ? 2.8 : 2.0,
    Math.max(0, (angularVelocityRadSec - 4.5) * 0.22)
  );

  return {
    rotYRad: curr.rotYRad,
    rotXRad: curr.rotXRad,
    angularVelocityRadSec,
    inSlowMo: curr.inSlowMo,
    dollyFactor,
    haloBloom: curr.haloBloom,
    edgeGlintIntensity,
    motionBlurPx,
  };
}

export interface RoutePoint {
  lat: number;
  lng: number;
  label: string;
}

export interface BadgeBackStats {
  totalStamps: number;
  firstStampDate: string;
  firstStampPlace: string;
  daysSinceFirstStamp: number | null;
  citiesVisited: number;
  countriesVisited: number;
  tripsCompleted: number;
  distanceKm: number;
  topTag: string;
  favoriteCategory: StampCategory | '';
  rarestStampTitle: string;
  longestTripDays: number | null;
  tribeSummary: string;
  routePoints: RoutePoint[];
  mostVisitedRegionLabel: string;
  rarityPercent: number | null;
}

export function computeHaversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistanceFromKm(
  km: number,
  unit: DistanceUnit = 'km'
): string {
  if (!Number.isFinite(km) || km <= 0) return '';
  if (unit === 'mi') {
    const miles = km * 0.621371;
    return `${Math.round(miles).toLocaleString('en-IN')} mi`;
  }
  return `${Math.round(km).toLocaleString('en-IN')} km`;
}

export interface BadgeStatsExtraContext {
  cityCoords?: Record<string, { lat: number; lng: number; country?: string }>;
  tribeName?: string;
  tribeContributionCount?: number;
  rarityPercent?: number | null;
  tripsCompleted?: number;
}

const DEFAULT_CITY_COORDS: Record<
  string,
  { lat: number; lng: number; country: string }
> = {
  jaipur: { lat: 26.9124, lng: 75.7873, country: 'India' },
  varanasi: { lat: 25.3176, lng: 82.9739, country: 'India' },
  rishikesh: { lat: 30.0869, lng: 78.2676, country: 'India' },
  kochi: { lat: 9.9312, lng: 76.2673, country: 'India' },
  hampi: { lat: 15.335, lng: 76.46, country: 'India' },
  udaipur: { lat: 24.5854, lng: 73.7125, country: 'India' },
  ziro: { lat: 27.5949, lng: 93.8385, country: 'India' },
  leh: { lat: 34.1526, lng: 77.5771, country: 'India' },
  goa: { lat: 15.2993, lng: 74.124, country: 'India' },
  gokarna: { lat: 14.5479, lng: 74.3188, country: 'India' },
  pondicherry: { lat: 11.9416, lng: 79.8083, country: 'India' },
  spiti: { lat: 32.2461, lng: 78.0349, country: 'India' },
  munnar: { lat: 10.0889, lng: 77.0595, country: 'India' },
};

const RARITY_RANK: Record<string, number> = {
  Legendary: 5,
  Rare: 4,
  Uncommon: 3,
  Common: 1,
};

export function computeBadgeBackStats(
  stamps: PassportStamp[],
  fallbackArchetype?: ArchetypeName,
  extra?: BadgeStatsExtraContext
): BadgeBackStats {
  const totalStamps = stamps.length;
  if (totalStamps === 0) {
    return {
      totalStamps: 0,
      firstStampDate: '',
      firstStampPlace: '',
      daysSinceFirstStamp: null,
      citiesVisited: 0,
      countriesVisited: 0,
      tripsCompleted: extra?.tripsCompleted || 0,
      distanceKm: 0,
      topTag: fallbackArchetype || '',
      favoriteCategory: '',
      rarestStampTitle: '',
      longestTripDays: null,
      tribeSummary: extra?.tribeName
        ? extra.tribeContributionCount && extra.tribeContributionCount > 0
          ? `${extra.tribeName} · ${extra.tribeContributionCount} check-ins`
          : extra.tribeName
        : '',
      routePoints: [],
      mostVisitedRegionLabel: '',
      rarityPercent:
        typeof extra?.rarityPercent === 'number' ? extra.rarityPercent : null,
    };
  }

  const coordsMap = { ...DEFAULT_CITY_COORDS, ...(extra?.cityCoords || {}) };
  const sortedByTime = [...stamps].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  let earliestMs = Infinity;
  let earliestStamp: PassportStamp | null = null;
  const cities = new Map<string, { label: string; count: number }>();
  const countries = new Set<string>();
  const categoryCounts: Record<string, number> = {};
  const tripSpans = new Map<string, { minMs: number; maxMs: number; days: Set<number> }>();
  let rarest: PassportStamp | null = null;
  let rarestScore = -1;

  sortedByTime.forEach((s) => {
    const ms = new Date(s.timestamp).getTime();
    if (Number.isFinite(ms) && ms < earliestMs) {
      earliestMs = ms;
      earliestStamp = s;
    }

    const rawCity = (s.city || '').trim();
    if (rawCity) {
      const key = rawCity.toLowerCase();
      const entry = cities.get(key) || { label: rawCity, count: 0 };
      entry.count += 1;
      cities.set(key, entry);

      const cityMeta = coordsMap[key];
      if (cityMeta?.country) {
        countries.add(cityMeta.country);
      } else {
        countries.add('India');
      }
    }

    if (s.category) {
      categoryCounts[s.category] = (categoryCounts[s.category] || 0) + 1;
    }

    const rarityRank =
      s.rarity_title && s.rarity_title in RARITY_RANK
        ? RARITY_RANK[s.rarity_title]
        : s.rarity === 'rare'
          ? 4
          : 0;
    if (rarityRank > rarestScore && rarityRank > 0) {
      rarestScore = rarityRank;
      rarest = s;
    }

    if (s.itinerary_id) {
      const span = tripSpans.get(s.itinerary_id) || {
        minMs: Infinity,
        maxMs: -Infinity,
        days: new Set<number>(),
      };
      if (Number.isFinite(ms)) {
        span.minMs = Math.min(span.minMs, ms);
        span.maxMs = Math.max(span.maxMs, ms);
      }
      if (typeof s.day_number === 'number' && s.day_number > 0) {
        span.days.add(s.day_number);
      }
      tripSpans.set(s.itinerary_id, span);
    }
  });

  // Compute real total distance between sequential geocoded check-ins
  const routePoints: RoutePoint[] = [];
  let distanceKm = 0;
  let lastCoord: { lat: number; lng: number } | null = null;
  sortedByTime.forEach((s) => {
    const key = (s.city || '').trim().toLowerCase();
    const coord = coordsMap[key] || null;
    if (!coord) return;

    if (lastCoord) {
      const seg = computeHaversineKm(lastCoord, coord);
      if (seg > 0.2) distanceKm += seg;
    }
    const label = s.place_name || s.city || 'Stop';
    const prev = routePoints[routePoints.length - 1];
    if (
      !prev ||
      Math.abs(prev.lat - coord.lat) > 0.01 ||
      Math.abs(prev.lng - coord.lng) > 0.01
    ) {
      routePoints.push({ lat: coord.lat, lng: coord.lng, label });
    }
    lastCoord = coord;
  });

  const sortedCategories = Object.entries(categoryCounts).sort(
    (a, b) => b[1] - a[1]
  );
  const favoriteCategory = (sortedCategories[0]?.[0] || '') as
    | StampCategory
    | '';

  let formattedFirst = '';
  let daysSinceFirstStamp: number | null = null;
  if (earliestStamp && Number.isFinite(earliestMs)) {
    const first = earliestStamp as PassportStamp;
    try {
      formattedFirst = new Date(first.timestamp).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      formattedFirst = first.timestamp;
    }
    const diffDays = Math.floor((Date.now() - earliestMs) / (1000 * 60 * 60 * 24));
    daysSinceFirstStamp = Math.max(0, diffDays);
  }

  let longestTripDays: number | null = null;
  tripSpans.forEach((span) => {
    const spanByDates =
      Number.isFinite(span.minMs) && Number.isFinite(span.maxMs)
        ? Math.max(1, Math.round((span.maxMs - span.minMs) / (1000 * 60 * 60 * 24)) + 1)
        : 0;
    const d = Math.max(span.days.size, spanByDates);
    if (d > 0 && (longestTripDays === null || d > longestTripDays)) {
      longestTripDays = d;
    }
  });

  const topCityEntry = Array.from(cities.values()).sort(
    (a, b) => b.count - a.count
  )[0];

  const rarestStampObj = rarest as PassportStamp | null;
  const firstStampObj = earliestStamp as PassportStamp | null;

  return {
    totalStamps,
    firstStampDate: formattedFirst,
    firstStampPlace: firstStampObj?.place_name || firstStampObj?.city || '',
    daysSinceFirstStamp,
    citiesVisited: cities.size,
    countriesVisited: countries.size,
    tripsCompleted: Math.max(extra?.tripsCompleted || 0, tripSpans.size),
    distanceKm: Math.round(distanceKm),
    topTag: fallbackArchetype || favoriteCategory || '',
    favoriteCategory,
    rarestStampTitle: rarestStampObj?.place_name || '',
    longestTripDays,
    tribeSummary: extra?.tribeName
      ? extra.tribeContributionCount && extra.tribeContributionCount > 0
        ? `${extra.tribeName} · ${extra.tribeContributionCount} check-ins`
        : extra.tribeName
      : '',
    routePoints: routePoints.slice(-14),
    mostVisitedRegionLabel: topCityEntry?.label || '',
    rarityPercent:
      typeof extra?.rarityPercent === 'number' ? extra.rarityPercent : null,
  };
}

/**
 * Evaluates which new-tier milestone badges should trigger a one-time catch-up
 * reveal based on total check-ins (verified + unverified).
 */
export function evaluateCatchUpMilestones(
  totalStampsCount: number,
  existingBadges: PassportBadge[]
): MilestoneBadgeConfig[] {
  return [...MILESTONE_BADGE_CONFIGS]
    .sort((a, b) => a.tier - b.tier)
    .filter((cfg) => {
      const hasBadge = existingBadges.some(
        (b) => b.badge_type === cfg.badgeType || b.tier === cfg.tier
      );
      return totalStampsCount >= cfg.threshold && !hasBadge;
    });
}
