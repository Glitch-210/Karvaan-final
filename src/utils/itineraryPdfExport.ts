import { jsPDF } from 'jspdf';
import { DESTINATIONS } from '../data/karvaanData';
import { SavedItinerary } from '../types/karvaan';

/**
 * Normalizes text for standard PDF Type1 WinAnsi fonts so symbols like ₹,
 * em-dashes, curly quotes, or emojis never render as garbled glyphs.
 */
function sanitizePdfText(input: string): string {
  return (input || '')
    .replace(/₹/g, 'INR ')
    .replace(/[•·]/g, ' - ')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/→/g, '->')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatInr(amount: number): string {
  if (!amount || amount <= 0) return 'Free';
  return `INR ${Math.round(amount).toLocaleString('en-IN')}`;
}

function buildFileName(itinerary: SavedItinerary): string {
  const base = (
    itinerary.title ||
    `${itinerary.destinationName}-${itinerary.daysCount}-days`
  )
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `karvaan-${base || 'itinerary'}.pdf`;
}

export function exportItineraryToPdf(itinerary: SavedItinerary): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 42;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 52;

  const destination = DESTINATIONS.find((d) => d.id === itinerary.destinationId);
  const titleText = sanitizePdfText(
    itinerary.title || `${itinerary.destinationName} - ${itinerary.daysCount} Days`
  );
  const subtitleText = sanitizePdfText(
    [
      destination ? `${destination.name}, ${destination.state}` : itinerary.destinationName,
      `${itinerary.daysCount} ${itinerary.daysCount === 1 ? 'Day' : 'Days'}`,
      `${itinerary.budgetTier} Pace`,
      itinerary.isPublic ? 'Public Route' : 'Private Route',
    ].join('  |  ')
  );

  const totalStops = itinerary.days.reduce((sum, d) => sum + d.stops.length, 0);
  const activityCost = itinerary.days.reduce(
    (sum, d) => sum + d.stops.reduce((s, st) => s + (st.cost || 0), 0),
    0
  );

  let y = 44;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = 46;
    }
  };

  // Top Accent Bar
  doc.setFillColor(234, 88, 12);
  doc.rect(marginX, y, 44, 4, 'F');
  y += 18;

  // Brand Eyebrow
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(156, 69, 0);
  doc.text('KARVAAN  -  DAILY TRAVEL STOPS SUMMARY', marginX, y);
  y += 22;

  // Itinerary Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(29, 27, 25);
  const titleLines = doc.splitTextToSize(titleText, contentWidth) as string[];
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 25;

  // Subtitle Metadata
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(88, 66, 54);
  const subLines = doc.splitTextToSize(subtitleText, contentWidth) as string[];
  doc.text(subLines, marginX, y);
  y += subLines.length * 14 + 10;

  // Overview Summary Card
  const boxHeight = 54;
  doc.setFillColor(254, 248, 244);
  doc.setDrawColor(224, 192, 177);
  doc.setLineWidth(0.75);
  doc.roundedRect(marginX, y, contentWidth, boxHeight, 8, 8, 'FD');

  const stats = [
    { label: 'DURATION', value: `${itinerary.daysCount} Days` },
    { label: 'TOTAL STOPS', value: `${totalStops} Stops` },
    { label: 'ACTIVITIES EST.', value: formatInr(activityCost) },
    { label: 'BUDGET CAP', value: formatInr(itinerary.budgetCap) },
  ];
  const colWidth = contentWidth / stats.length;

  stats.forEach((stat, idx) => {
    const sx = marginX + idx * colWidth + 14;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(140, 114, 100);
    doc.text(stat.label, sx, y + 20);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(29, 27, 25);
    doc.text(stat.value, sx, y + 38);
  });

  y += boxHeight + 22;

  // Daily Stops Breakdown
  itinerary.days.forEach((day) => {
    const dayHours = day.stops.reduce((sum, st) => {
      const parsed = parseFloat(st.duration);
      return sum + (Number.isFinite(parsed) ? parsed : 1.5);
    }, 0);

    const dayHeaderLabel = sanitizePdfText(
      `Day ${day.dayNumber}: ${day.title || itinerary.destinationName}`
    );
    const dayMetaLabel = `${day.stops.length} ${
      day.stops.length === 1 ? 'stop' : 'stops'
    }  -  ${Number.isInteger(dayHours) ? dayHours : dayHours.toFixed(1)}h`;

    // Ensure day header + at least first stop stay together
    ensureSpace(88);

    // Day Header Band
    doc.setFillColor(29, 27, 25);
    doc.roundedRect(marginX, y, contentWidth, 28, 6, 6, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    const maxDayTitleWidth = contentWidth - 130;
    const clippedDayTitle =
      (doc.splitTextToSize(dayHeaderLabel, maxDayTitleWidth) as string[])[0] ||
      dayHeaderLabel;
    doc.text(clippedDayTitle, marginX + 12, y + 18);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(255, 182, 142);
    doc.text(dayMetaLabel, pageWidth - marginX - 12, y + 18, {
      align: 'right',
    });

    y += 38;

    if (day.stops.length === 0) {
      ensureSpace(32);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.5);
      doc.setTextColor(140, 114, 100);
      doc.text('No stops scheduled for this day.', marginX + 10, y + 8);
      y += 26;
      return;
    }

    day.stops.forEach((stop, stopIdx) => {
      const stopTitle = sanitizePdfText(stop.title);
      const stopTags = sanitizePdfText(
        [
          ...(stop.tags || []),
          stop.indoor ? 'Indoor' : 'Outdoor',
          stop.completed ? 'Completed' : '',
        ]
          .filter(Boolean)
          .join('  -  ')
      );
      const rescuedNote = stop.rescuedFrom
        ? sanitizePdfText(`Swapped from: ${stop.rescuedFrom}`)
        : '';

      const middleColX = marginX + 94;
      const middleColWidth = contentWidth - 178;
      const stopTitleLines = doc.splitTextToSize(
        stopTitle,
        middleColWidth
      ) as string[];
      const tagLines = stopTags
        ? (doc.splitTextToSize(stopTags, middleColWidth) as string[])
        : [];
      const rescueLines = rescuedNote
        ? (doc.splitTextToSize(rescuedNote, middleColWidth) as string[])
        : [];

      const rowHeight = Math.max(
        40,
        14 +
          stopTitleLines.length * 13 +
          tagLines.length * 11 +
          rescueLines.length * 11 +
          8
      );

      ensureSpace(rowHeight + 6);

      // Left Column: Time & Duration
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(156, 69, 0);
      doc.text(sanitizePdfText(stop.time || '--:--'), marginX + 6, y + 12);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(140, 114, 100);
      doc.text(
        sanitizePdfText(stop.duration || '1.5h'),
        marginX + 6,
        y + 25
      );

      // Middle Column: Title + Rescued note + Tags
      let textY = y + 12;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(29, 27, 25);
      doc.text(stopTitleLines, middleColX, textY);
      textY += stopTitleLines.length * 13;

      if (rescueLines.length > 0) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(0, 100, 145);
        doc.text(rescueLines, middleColX, textY);
        textY += rescueLines.length * 11;
      }

      if (tagLines.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(88, 66, 54);
        doc.text(tagLines, middleColX, textY);
      }

      // Right Column: Cost
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(29, 27, 25);
      doc.text(formatInr(stop.cost), pageWidth - marginX - 6, y + 12, {
        align: 'right',
      });

      y += rowHeight;

      if (stopIdx < day.stops.length - 1) {
        doc.setDrawColor(231, 225, 222);
        doc.setLineWidth(0.5);
        doc.line(marginX + 6, y - 4, pageWidth - marginX - 6, y - 4);
      }
    });

    y += 14;
  });

  // Page Footers
  const totalPages = doc.getNumberOfPages();
  const generatedLabel = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(231, 225, 222);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 36, pageWidth - marginX, pageHeight - 36);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(140, 114, 100);
    doc.text(
      sanitizePdfText(`Karvaan Travel Summary  -  Generated ${generatedLabel}`),
      marginX,
      pageHeight - 22
    );
    doc.text(
      `Page ${p} of ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 22,
      { align: 'right' }
    );
  }

  const fileName = buildFileName(itinerary);
  doc.save(fileName);
  return fileName;
}
