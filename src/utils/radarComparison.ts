import { ARCHETYPES, ARCHETYPE_LIST } from '../data/karvaanData';
import {
  ArchetypeDistributionStats,
  ArchetypeName,
  AxisScores,
} from '../types/karvaan';

export interface VibeAxisMeta {
  label: string;
  hint: string;
}

export const VIBE_AXES: readonly VibeAxisMeta[] = [
  { label: 'Adventure', hint: 'Trails, climbs & altitude' },
  { label: 'Social', hint: 'Group energy & local buzz' },
  { label: 'Budget', hint: 'Value-conscious pacing' },
  { label: 'Nature', hint: 'Valleys, coasts & wilderness' },
  { label: 'Culture', hint: 'Heritage, craft & food' },
] as const;

export const ZERO_AXIS_SCORES: AxisScores = [0, 0, 0, 0, 0];

export type RadarCompareMode = 'none' | 'community' | 'archetype';

export interface PeerComparisonTarget {
  mode: Exclude<RadarCompareMode, 'none'>;
  label: string;
  subtitle: string;
  scores: AxisScores;
  archetype?: ArchetypeName;
  sampleCount?: number;
  isLive?: boolean;
}

export function clampUnit(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

export function normalizeAxisScores(
  raw?: readonly number[] | AxisScores | null
): AxisScores {
  if (!raw || raw.length === 0) return [0.5, 0.5, 0.5, 0.5, 0.5];
  const out = [0.5, 0.5, 0.5, 0.5, 0.5];
  for (let i = 0; i < 5; i++) {
    const v = raw[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      out[i] = 0.5;
      continue;
    }
    const unit = v > 1 ? v / 100 : v;
    out[i] = clampUnit(unit);
  }
  return out as AxisScores;
}

export function computeCommunityAverageScores(
  stats: ArchetypeDistributionStats | null | undefined
): { scores: AxisScores; sampleCount: number; isLive: boolean } {
  const totals = [0, 0, 0, 0, 0];

  if (stats && stats.totalCount > 0) {
    let countedWeight = 0;
    for (const name of ARCHETYPE_LIST) {
      const count = Math.max(0, Number(stats.counts?.[name] ?? 0));
      if (count <= 0) continue;
      const archScores = ARCHETYPES[name].scores;
      for (let i = 0; i < 5; i++) {
        totals[i] += archScores[i] * count;
      }
      countedWeight += count;
    }

    if (countedWeight > 0) {
      return {
        scores: totals.map((sum) =>
          clampUnit(Number((sum / countedWeight).toFixed(4)))
        ) as AxisScores,
        sampleCount: stats.totalCount,
        isLive: true,
      };
    }
  }

  for (const name of ARCHETYPE_LIST) {
    const archScores = ARCHETYPES[name].scores;
    for (let i = 0; i < 5; i++) {
      totals[i] += archScores[i];
    }
  }

  return {
    scores: totals.map((sum) =>
      clampUnit(Number((sum / ARCHETYPE_LIST.length).toFixed(4)))
    ) as AxisScores,
    sampleCount: 0,
    isLive: false,
  };
}

export function resolvePeerComparisonTarget(params: {
  mode: RadarCompareMode;
  selectedArchetype: ArchetypeName;
  stats?: ArchetypeDistributionStats | null;
}): PeerComparisonTarget | null {
  const { mode, selectedArchetype, stats = null } = params;
  if (mode === 'none') return null;

  if (mode === 'community') {
    const avg = computeCommunityAverageScores(stats);
    return {
      mode: 'community',
      label: 'All Travelers Avg',
      subtitle:
        avg.isLive && avg.sampleCount > 0
          ? `Weighted across ${avg.sampleCount} ${avg.sampleCount === 1 ? 'traveler' : 'travelers'}`
          : 'Baseline average across 8 archetypes',
      scores: avg.scores,
      sampleCount: avg.sampleCount,
      isLive: avg.isLive,
    };
  }

  const def = ARCHETYPES[selectedArchetype] ?? ARCHETYPES['Culture Cartographer'];
  const count =
    stats && stats.totalCount > 0
      ? Math.max(0, stats.counts?.[def.name] ?? 0)
      : undefined;

  return {
    mode: 'archetype',
    label: def.name,
    subtitle:
      typeof count === 'number' && stats && stats.totalCount > 0
        ? `${def.name} peer baseline (${count} ${count === 1 ? 'peer' : 'peers'})`
        : `${def.name} archetype baseline`,
    scores: normalizeAxisScores(def.scores),
    archetype: def.name,
    sampleCount: count,
    isLive: Boolean(stats && stats.totalCount > 0),
  };
}

export function easeOutCubic(t: number): number {
  const x = clampUnit(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t: number): number {
  const x = clampUnit(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function interpolateAxisScores(
  from: AxisScores,
  to: AxisScores,
  t: number
): AxisScores {
  const factor = clampUnit(t);
  return [
    clampUnit(from[0] + (to[0] - from[0]) * factor),
    clampUnit(from[1] + (to[1] - from[1]) * factor),
    clampUnit(from[2] + (to[2] - from[2]) * factor),
    clampUnit(from[3] + (to[3] - from[3]) * factor),
    clampUnit(from[4] + (to[4] - from[4]) * factor),
  ];
}

export function computeAxisDeltas(
  userScores: AxisScores,
  peerScores: AxisScores
): [number, number, number, number, number] {
  return [0, 1, 2, 3, 4].map((i) => {
    const userPct = Math.round(clampUnit(userScores[i]) * 100);
    const peerPct = Math.round(clampUnit(peerScores[i]) * 100);
    return userPct - peerPct;
  }) as [number, number, number, number, number];
}

export function formatSignedDeltaPct(delta: number): string {
  if (delta > 0) return `+${delta}%`;
  if (delta < 0) return `${delta}%`;
  return '0%';
}

export function buildRadarPolygonPoints(
  scores: AxisScores,
  center: { x: number; y: number },
  radius: number,
  angles: readonly number[]
): { x: number; y: number }[] {
  return scores.map((score, i) => {
    const s = clampUnit(score);
    const angle = angles[i] ?? 0;
    return {
      x: Number((center.x + radius * s * Math.cos(angle)).toFixed(2)),
      y: Number((center.y + radius * s * Math.sin(angle)).toFixed(2)),
    };
  });
}

export function formatPolygonPoints(
  points: readonly { x: number; y: number }[]
): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}
