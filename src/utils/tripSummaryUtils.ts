import {
  Destination,
  ItineraryStop,
  SavedItinerary,
  StampCategory,
} from '../types/karvaan';
import { inferStopCategory } from './passportUtils';

export type TripSummaryFormat = '4:5' | '1:1';

export interface TripSummaryData {
  title: string;
  destinationName: string;
  state: string;
  region: string;
  heroImage: string;
  daysCount: number;
  budgetTier: string;
  totalStops: number;
  visitedStops: number;
  skippedStops: number;
  upcomingStops: number;
  completionPct: number;
  totalPlannedCost: number;
  budgetCap: number;
  underBudgetDelta: number;
  datesLabel: string;
  statusLabel: 'Trip Complete' | 'Live Journey' | 'Upcoming Plan';
  topCategories: { category: StampCategory; count: number }[];
  highlights: string[];
  shareText: string;
}

function getStopStatus(stop: ItineraryStop): 'upcoming' | 'visited' | 'skipped' {
  if (stop.status) return stop.status;
  return stop.completed ? 'visited' : 'upcoming';
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const dt = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function buildTripSummaryFilename(
  destinationName: string,
  format: TripSummaryFormat
): string {
  const slug = destinationName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const fmtTag = format === '4:5' ? 'post' : 'square';
  return `karvaan-${slug || 'trip'}-summary-${fmtTag}.png`;
}

export function computeTripSummary(
  itinerary: SavedItinerary,
  destination?: Destination
): TripSummaryData {
  const allStops: ItineraryStop[] = [];
  for (const day of itinerary.days) {
    for (const stop of day.stops) {
      allStops.push(stop);
    }
  }

  let visitedStops = 0;
  let skippedStops = 0;
  let upcomingStops = 0;
  let activityCost = 0;
  const catCounts = new Map<StampCategory, number>();
  const visitedTitles: string[] = [];
  const plannedTitles: string[] = [];

  for (const stop of allStops) {
    const status = getStopStatus(stop);
    if (status === 'visited') {
      visitedStops += 1;
      visitedTitles.push(stop.title);
    } else if (status === 'skipped') {
      skippedStops += 1;
    } else {
      upcomingStops += 1;
      plannedTitles.push(stop.title);
    }

    activityCost += Math.max(0, Number(stop.cost) || 0);

    const cat = inferStopCategory(stop);
    catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
  }

  const totalStops = allStops.length;
  const completionPct =
    totalStops > 0 ? Math.round((visitedStops / totalStops) * 100) : 0;

  const stayBaseline = Math.round(itinerary.budgetCap * 0.55);
  const totalPlannedCost = Math.min(
    itinerary.budgetCap + 2000,
    stayBaseline + activityCost
  );
  const underBudgetDelta = itinerary.budgetCap - totalPlannedCost;

  const statusLabel: TripSummaryData['statusLabel'] =
    totalStops > 0 && upcomingStops === 0 && visitedStops > 0
      ? 'Trip Complete'
      : visitedStops > 0
        ? 'Live Journey'
        : 'Upcoming Plan';

  const startShort = formatShortDate(itinerary.startDate);
  const endShort = formatShortDate(itinerary.endDate);
  const datesLabel =
    startShort && endShort
      ? `${startShort} – ${endShort}`
      : startShort
        ? `Starts ${startShort}`
        : `${itinerary.daysCount}-day ${itinerary.budgetTier} journey`;

  const topCategories = Array.from(catCounts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const uniqueHighlights: string[] = [];
  for (const t of [...visitedTitles, ...plannedTitles]) {
    if (t && !uniqueHighlights.includes(t)) {
      uniqueHighlights.push(t);
    }
    if (uniqueHighlights.length >= 4) break;
  }

  const title =
    itinerary.title || `${itinerary.destinationName} · ${itinerary.daysCount} Days`;

  const shareText = [
    `${title} (${statusLabel})`,
    `${datesLabel} · ${itinerary.budgetTier}`,
    totalStops > 0
      ? `${visitedStops}/${totalStops} stops (${completionPct}%) · Est. ₹${totalPlannedCost.toLocaleString('en-IN')}`
      : `Est. ₹${totalPlannedCost.toLocaleString('en-IN')}`,
    uniqueHighlights.length > 0
      ? `Highlights: ${uniqueHighlights.slice(0, 3).join(', ')}`
      : '',
    'Planned with Karvaan · karvaan.app',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    title,
    destinationName: itinerary.destinationName,
    state: destination?.state || 'India',
    region: destination?.region || 'India',
    heroImage: destination?.heroImage || '',
    daysCount: itinerary.daysCount,
    budgetTier: itinerary.budgetTier,
    totalStops,
    visitedStops,
    skippedStops,
    upcomingStops,
    completionPct,
    totalPlannedCost,
    budgetCap: itinerary.budgetCap,
    underBudgetDelta,
    datesLabel,
    statusLabel,
    topCategories,
    highlights: uniqueHighlights,
    shareText,
  };
}
