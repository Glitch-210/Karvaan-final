import type { BudgetTier, StampCategory } from '../types/karvaan';

export const SAFE_HTTPS_URL_RE = /^https:\/\/[^\s<>"'`]+$/i;
export const URL_IN_TEXT_RE = /(https?:\/\/[^\s<>"'`]+)/gi;

export interface ParsedDescriptionSegment {
  type: 'text' | 'link' | 'masked_link';
  value: string;
}

/**
 * Validates that an external group invite URL uses https:// only and does not exceed 300 chars.
 * Returns normalized URL or undefined when empty. Throws descriptive error on unsafe schemes.
 */
export function normalizeSafeGroupLink(raw?: string | null): {
  ok: true;
  value: string | undefined;
} | {
  ok: false;
  error: string;
} {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { ok: true, value: undefined };
  }
  if (trimmed.length > 300) {
    return { ok: false, error: 'Group link must be 300 characters or fewer.' };
  }
  if (!SAFE_HTTPS_URL_RE.test(trimmed)) {
    return {
      ok: false,
      error: 'Group link must start with https:// and contain no spaces.',
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname.includes('.')) {
      return { ok: false, error: 'Enter a valid https:// group invite URL.' };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: 'Enter a valid https:// group invite URL.' };
  }
}

/**
 * Splits a group/meetup description into text and URL segments.
 * When `canViewLinks` is false (non-member), URLs inside descriptions are replaced with masked placeholders
 * so group chat links stay hidden until a traveler joins.
 */
export function parseDescriptionWithLinks(
  description: string,
  canViewLinks: boolean
): ParsedDescriptionSegment[] {
  const text = String(description || '');
  if (!text) return [];
  const segments: ParsedDescriptionSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(URL_IN_TEXT_RE)) {
    const idx = match.index ?? 0;
    const rawUrl = match[0];
    if (idx > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, idx) });
    }
    const safe = normalizeSafeGroupLink(rawUrl);
    if (!canViewLinks) {
      segments.push({
        type: 'masked_link',
        value: '[group link hidden until you join]',
      });
    } else if (safe.ok && safe.value) {
      segments.push({ type: 'link', value: safe.value });
    } else {
      segments.push({ type: 'text', value: rawUrl });
    }
    lastIndex = idx + rawUrl.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return segments;
}

/**
 * Computes an archetype compatibility percentage (0-99) between two 5-axis Vibe Quiz score vectors.
 * Returns 72 baseline if either vector is missing/invalid.
 */
export function computeVibeCompatibilityPercent(
  userScores?: readonly number[],
  otherScores?: readonly number[]
): number {
  if (
    !Array.isArray(userScores) ||
    !Array.isArray(otherScores) ||
    userScores.length !== 5 ||
    otherScores.length !== 5
  ) {
    return 72;
  }
  let totalDiff = 0;
  for (let i = 0; i < 5; i += 1) {
    const a = Number(userScores[i]);
    const b = Number(otherScores[i]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 72;
    totalDiff += Math.abs(Math.max(0, Math.min(100, a)) - Math.max(0, Math.min(100, b)));
  }
  const avgDiff = totalDiff / 5;
  return Math.max(35, Math.min(99, Math.round(100 - avgDiff * 0.85)));
}

export function validateBuddyListingInput(input: {
  destinationName: string;
  datesLabel: string;
  travelPace: string;
  vibeNote: string;
}): {
  ok: true;
  destinationName: string;
  datesLabel: string;
  travelPace: 'Slow' | 'Balanced' | 'Fast';
  vibeNote: string;
} | { ok: false; error: string } {
  const destinationName = input.destinationName.trim();
  const datesLabel = input.datesLabel.trim();
  const vibeNote = input.vibeNote.trim();
  const pace = input.travelPace;

  if (!destinationName || destinationName.length > 100) {
    return { ok: false, error: 'Destination must be between 1 and 100 characters.' };
  }
  if (!datesLabel || datesLabel.length > 80) {
    return { ok: false, error: 'Travel dates must be between 1 and 80 characters.' };
  }
  if (pace !== 'Slow' && pace !== 'Balanced' && pace !== 'Fast') {
    return { ok: false, error: 'Select a valid travel pace (Slow, Balanced, or Fast).' };
  }
  if (!vibeNote || vibeNote.length > 280) {
    return { ok: false, error: 'Vibe note must be between 1 and 280 characters.' };
  }
  return {
    ok: true,
    destinationName,
    datesLabel,
    travelPace: pace,
    vibeNote,
  };
}

export function validateMeetupInput(input: {
  title: string;
  description: string;
  destinationName: string;
  spotName: string;
  dateTimeLabel: string;
  category: string;
  maxAttendees: number;
  groupLink?: string;
}): {
  ok: true;
  title: string;
  description: string;
  destinationName: string;
  spotName: string;
  dateTimeLabel: string;
  category: StampCategory;
  maxAttendees: number;
  groupLink?: string;
} | { ok: false; error: string } {
  const title = input.title.trim();
  const description = input.description.trim();
  const destinationName = input.destinationName.trim();
  const spotName = input.spotName.trim();
  const dateTimeLabel = input.dateTimeLabel.trim();
  const validCategories: readonly StampCategory[] = [
    'Food',
    'Nature',
    'Culture',
    'Adventure',
    'Nightlife',
  ];
  const category = validCategories.includes(input.category as StampCategory)
    ? (input.category as StampCategory)
    : null;
  const maxAttendees = Math.round(Number(input.maxAttendees));

  if (!title || title.length > 100) {
    return { ok: false, error: 'Meetup title must be 1–100 characters.' };
  }
  if (!description || description.length > 500) {
    return { ok: false, error: 'Meetup description must be 1–500 characters.' };
  }
  if (!destinationName || destinationName.length > 100) {
    return { ok: false, error: 'Destination must be 1–100 characters.' };
  }
  if (!spotName || spotName.length > 120) {
    return { ok: false, error: 'Meeting point must be 1–120 characters.' };
  }
  if (!dateTimeLabel || dateTimeLabel.length > 80) {
    return { ok: false, error: 'Date & time label must be 1–80 characters.' };
  }
  if (!category) {
    return { ok: false, error: 'Select a valid meetup category.' };
  }
  if (!Number.isFinite(maxAttendees) || maxAttendees < 2 || maxAttendees > 50) {
    return { ok: false, error: 'Attendee limit must be between 2 and 50.' };
  }

  const linkRes = normalizeSafeGroupLink(input.groupLink);
  if (!linkRes.ok) {
    return linkRes;
  }

  return {
    ok: true,
    title,
    description,
    destinationName,
    spotName,
    dateTimeLabel,
    category,
    maxAttendees,
    groupLink: linkRes.value,
  };
}

export function mapBudgetTierToPace(tier?: BudgetTier): 'Slow' | 'Balanced' | 'Fast' {
  if (tier === 'Save') return 'Slow';
  if (tier === 'Splurge') return 'Fast';
  return 'Balanced';
}
