import { Check, Compass, Copy, Download, Share2, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DESTINATIONS } from '../data/karvaanData';
import { SavedItinerary } from '../types/karvaan';
import { STAMP_CATEGORY_META } from '../utils/passportUtils';
import { exportElementToPng } from '../utils/safeExportPng';
import {
  buildTripSummaryFilename,
  computeTripSummary,
  TripSummaryFormat,
} from '../utils/tripSummaryUtils';

interface TripSummaryShareModalProps {
  itinerary: SavedItinerary | null;
  travelerName?: string;
  archetypeLabel?: string;
  onClose: () => void;
}

export const TripSummaryShareModal: React.FC<TripSummaryShareModalProps> = ({
  itinerary,
  travelerName = 'Karvaan Traveler',
  archetypeLabel,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [format, setFormat] = useState<TripSummaryFormat>('4:5');
  const [downloading, setDownloading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [usePhotoBg, setUsePhotoBg] = useState(true);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setUsePhotoBg(true);
    setStatusMsg(null);
  }, [itinerary?.id]);

  useEffect(() => {
    if (!itinerary) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [itinerary, onClose]);

  const destination = useMemo(() => {
    if (!itinerary) return undefined;
    return DESTINATIONS.find((d) => d.id === itinerary.destinationId);
  }, [itinerary]);

  const summary = useMemo(() => {
    if (!itinerary) return null;
    return computeTripSummary(itinerary, destination);
  }, [itinerary, destination]);

  const handleSaveImage = async () => {
    if (!cardRef.current || !summary || downloading) return;
    setDownloading(true);
    setStatusMsg(null);

    const filename = buildTripSummaryFilename(summary.destinationName, format);

    try {
      const dataUrl = await exportElementToPng(cardRef.current, {
        pixelRatio: 2,
        cacheBust: true,
      });
      const link = document.createElement('a');
      link.download = filename;
      link.href = dataUrl;
      link.click();
      setStatusMsg(`Saved ${format} trip card PNG`);
    } catch {
      // Fallback: temporarily switch off remote photo if CORS taints canvas
      if (usePhotoBg) {
        setUsePhotoBg(false);
        await new Promise((resolve) => window.setTimeout(resolve, 60));
        try {
          if (cardRef.current) {
            const fallbackUrl = await exportElementToPng(cardRef.current, {
              pixelRatio: 2,
              skipFonts: true,
            });
            const link = document.createElement('a');
            link.download = filename;
            link.href = fallbackUrl;
            link.click();
            setStatusMsg(`Saved ${format} editorial card PNG`);
            return;
          }
        } catch {
          // Fall through to status message
        }
      }
      setStatusMsg('Could not render PNG — copy summary text instead');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopySummary = async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary.shareText);
      setStatusMsg('Trip summary copied to clipboard');
    } catch {
      setStatusMsg('Clipboard unavailable on this browser');
    }
  };

  const handleNativeShare = async () => {
    if (!summary) return;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Karvaan · ${summary.title}`,
          text: summary.shareText,
        });
        setStatusMsg('Trip summary shared');
        return;
      }
      await handleCopySummary();
    } catch {
      setStatusMsg('Share canceled');
    }
  };

  return (
    <AnimatePresence>
      {itinerary && summary && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Share trip summary for ${summary.destinationName}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { scale: 0.95, opacity: 0, y: 8 }
            }
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#161618] border border-white/10 text-white p-4 shadow-2xl space-y-3 my-auto"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-[20px] leading-[1.25] font-extrabold text-white">
                  Share Trip Summary Card
                </h2>
                <p className="text-[12px] leading-[1.4] text-white/80 mt-1">
                  Export a clean 4:5 post or 1:1 square itinerary poster
                </p>
              </div>
              <button
                type="button"
                aria-label="Close trip summary share dialog"
                onClick={onClose}
                className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            {/* Format Switcher */}
            <div
              role="tablist"
              aria-label="Trip summary card format"
              className="grid grid-cols-2 gap-2 p-1 rounded-full bg-[#0B0B0C]"
            >
              {(['4:5', '1:1'] as TripSummaryFormat[]).map((fmt) => {
                const active = format === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFormat(fmt)}
                    className={`min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] rounded-full text-[13px] leading-[1.45] font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-[#1d1b19]'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {fmt === '4:5' ? '4:5 Post' : '1:1 Square'}
                  </button>
                );
              })}
            </div>

            {/* Poster Capture Target (QR-free Editorial Travel Poster) */}
            <div className="flex justify-center">
              <div
                ref={cardRef}
                className={`relative overflow-hidden rounded-[24px] border border-[#f0c28a]/25 text-white flex flex-col justify-between p-4 ${
                  format === '4:5'
                    ? 'w-[320px] max-w-full aspect-[4/5]'
                    : 'w-[344px] max-w-full aspect-square'
                }`}
                style={{
                  background:
                    'radial-gradient(circle at 80% 15%, rgba(255, 122, 26, 0.28), transparent 48%), linear-gradient(160deg, #27170e 0%, #17100c 58%, #0f0a08 100%)',
                }}
              >
                {/* Optional Destination Hero Image Scrim */}
                {usePhotoBg && summary.heroImage && (
                  <>
                    <img
                      src={summary.heroImage}
                      alt=""
                      crossOrigin="anonymous"
                      onError={() => setUsePhotoBg(false)}
                      className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-38"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(18,11,7,0.72) 0%, rgba(18,11,7,0.48) 38%, rgba(15,10,8,0.92) 78%, rgba(12,8,6,0.97) 100%)',
                      }}
                    />
                  </>
                )}

                {/* Subtle Foil Inset Border */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-2 rounded-[18px] border border-[#f0c28a]/20"
                />

                {/* Top Brand Lockup */}
                <div className="relative z-10 flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <Compass size={14} className="text-[#f0c28a]" />
                    <span className="font-display text-[13px] leading-[1.45] font-extrabold text-[#fef3e2]">
                      Karvaan
                    </span>
                  </div>
                  <span className="text-[12px] leading-[1.4] font-bold text-[#ffb68e]">
                    {summary.statusLabel}
                  </span>
                </div>

                {/* Main Destination Headline & Stats */}
                <div
                  className={`relative z-10 flex-1 flex flex-col justify-center ${
                    format === '4:5' ? 'gap-3 py-3' : 'gap-2 py-2'
                  }`}
                >
                  <div className="space-y-1">
                    <p className="text-[12px] leading-[1.4] font-semibold text-[#f0c28a]">
                      {summary.state} · {summary.datesLabel}
                    </p>
                    <h3 className="font-display font-extrabold text-[20px] leading-[1.25] text-white break-words">
                      {summary.destinationName}
                    </h3>
                    <p className="text-[12px] leading-[1.4] text-white/85 break-words">
                      {itinerary.subtitle} · {summary.budgetTier}
                    </p>
                  </div>

                  {/* Clean Monochrome Stats Ledger */}
                  <div className="grid grid-cols-3 gap-2 border-y border-white/15 tabular-nums py-3">
                    <div>
                      <p className="font-display text-[15px] leading-[1.3] font-extrabold text-white">
                        {summary.visitedStops}/{summary.totalStops}
                      </p>
                      <p className="text-[12px] leading-[1.4] text-white/80">
                        Stops
                      </p>
                    </div>
                    <div>
                      <p className="font-display text-[15px] leading-[1.3] font-extrabold text-[#ffb68e]">
                        {summary.completionPct}%
                      </p>
                      <p className="text-[12px] leading-[1.4] text-white/80">
                        Complete
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-[15px] leading-[1.3] font-extrabold text-white">
                        ₹{summary.totalPlannedCost.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[12px] leading-[1.4] text-white/80">
                        Est. Cost
                      </p>
                    </div>
                  </div>

                  {/* Highlights & Top Categories */}
                  {summary.highlights.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[12px] leading-[1.4] font-bold text-[#f0c28a]">
                        Route Highlights
                      </p>
                      <ul className="space-y-1">
                        {summary.highlights
                          .slice(0, format === '4:5' ? 3 : 2)
                          .map((stopTitle) => (
                            <li
                              key={stopTitle}
                              className="text-[13px] leading-[1.45] font-medium text-white/90 flex items-center gap-2"
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[#ff7a1a] shrink-0"
                                aria-hidden="true"
                              />
                              <span className="break-words">{stopTitle}</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}

                  {summary.topCategories.length > 0 && (
                    <div className="flex items-center gap-3 text-[12px] leading-[1.4] font-semibold text-white/85 flex-wrap">
                      {summary.topCategories.map(({ category, count }) => (
                        <span
                          key={category}
                          className="inline-flex items-center gap-2"
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{
                              backgroundColor: STAMP_CATEGORY_META[category].hex,
                            }}
                            aria-hidden="true"
                          />
                          {category} ({count})
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Footer Lockup */}
                <div className="relative z-10 pt-3 border-t border-white/15 flex items-end justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <p className="font-display text-[14px] leading-[1.35] font-bold text-white break-words">
                      {travelerName}
                    </p>
                    <p className="text-[12px] leading-[1.4] text-white/80 break-words">
                      {archetypeLabel || `${summary.daysCount}-day itinerary`}
                    </p>
                  </div>
                  <span className="text-[12px] leading-[1.4] font-semibold text-[#f0c28a] shrink-0">
                    karvaan.app
                  </span>
                </div>
              </div>
            </div>

            {statusMsg && (
              <p
                role="status"
                className="text-center text-[12px] leading-[1.4] font-medium text-amber-300 flex items-center justify-center gap-2"
              >
                <Check size={14} />
                <span>{statusMsg}</span>
              </p>
            )}

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void handleSaveImage();
                }}
                disabled={downloading}
                className="flex-1 min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-4 rounded-full bg-white text-[#1d1b19] hover:bg-white/90 text-[13px] leading-[1.45] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Download size={14} />
                <span>{downloading ? 'Rendering...' : `Save ${format}`}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleCopySummary();
                }}
                aria-label="Copy trip summary text"
                className="w-11 h-11 min-[900px]:w-[30px] min-[900px]:h-[30px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Copy size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleNativeShare();
                }}
                className="flex-1 min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] px-4 rounded-full bg-[#ff7a1a] hover:bg-[#e56a10] text-white text-[13px] leading-[1.45] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 size={14} />
                <span>Share</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
