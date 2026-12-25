import { Award, Check, Download, Share2, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useMemo, useRef, useState } from 'react';
import { PassportBadge } from '../types/karvaan';
import { formatStampDate } from '../utils/passportUtils';
import { exportElementToPng } from '../utils/safeExportPng';

interface BadgeMilestoneModalProps {
  badge: PassportBadge | null;
  userName: string;
  topTag: string;
  totalStamps: number;
  reducedMotionOverride?: boolean;
  onClose: () => void;
}

const CONFETTI_COLORS = [
  '#EA580C',
  '#F59E0B',
  '#16A34A',
  '#2563EB',
  '#9333EA',
  '#DC2626',
];

export const BadgeMilestoneModal: React.FC<BadgeMilestoneModalProps> = ({
  badge,
  userName,
  topTag,
  totalStamps,
  reducedMotionOverride = false,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion || reducedMotionOverride);
  const shareCardRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const confettiPieces = useMemo(
    () =>
      Array.from({ length: 28 }).map((_, idx) => ({
        id: idx,
        leftPct: (idx * 37) % 100,
        delay: (idx % 7) * 0.08,
        duration: 1.8 + (idx % 5) * 0.25,
        drift: ((idx % 2 === 0 ? 1 : -1) * (20 + (idx % 4) * 14)),
        color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
        rotate: (idx * 45) % 360,
      })),
    []
  );

  const handleDownloadCard = async () => {
    if (!shareCardRef.current || !badge || downloading) return;
    setDownloading(true);
    try {
      const dataUrl = await exportElementToPng(shareCardRef.current, {
        pixelRatio: 2,
        cacheBust: true,
      });
      const link = document.createElement('a');
      link.download = `karvaan-${badge.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      link.href = dataUrl;
      link.click();
      setStatusMsg('Share card saved as PNG');
    } catch {
      setStatusMsg('Ready to screenshot and share!');
    } finally {
      setDownloading(false);
    }
  };

  const handleNativeShare = async () => {
    if (!badge) return;
    const shareText = `${userName} just unlocked "${badge.title}" on Karvaan (${totalStamps} passport stamps)!`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Karvaan Badge: ${badge.title}`,
          text: shareText,
        });
        setStatusMsg('Shared successfully!');
        return;
      }
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareText);
        setStatusMsg('Copied milestone text to clipboard');
      }
    } catch {
      setStatusMsg('Share canceled');
    }
  };

  return (
    <AnimatePresence>
      {badge && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Unlocked badge: ${badge.title}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-hidden"
        >
          {/* Confetti Layer */}
          {!reduceMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 overflow-hidden z-10"
            >
              {confettiPieces.map((p) => (
                <motion.span
                  key={p.id}
                  initial={{
                    y: -30,
                    x: 0,
                    opacity: 1,
                    rotate: 0,
                  }}
                  animate={{
                    y: '105vh',
                    x: p.drift,
                    opacity: [1, 1, 0],
                    rotate: p.rotate + 320,
                  }}
                  transition={{
                    duration: p.duration,
                    delay: p.delay,
                    ease: 'easeOut',
                  }}
                  style={{
                    left: `${p.leftPct}%`,
                    backgroundColor: p.color,
                  }}
                  className="absolute top-0 w-2.5 h-4 rounded-xs"
                />
              ))}
            </div>
          )}

          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.12 : 0.3 }}
            className="relative z-20 w-full max-w-md rounded-3xl bg-[#1D1B19] text-white p-6 border border-amber-400/30 shadow-2xl space-y-5"
          >
            <button
              type="button"
              aria-label="Close milestone celebration"
              onClick={onClose}
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="text-center space-y-1">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-amber-300">
                <Sparkles size={14} />
                <span>
                  {badge.badge_type === 'city_explorer'
                    ? 'City Explorer Unlocked'
                    : 'Passport Milestone Reached'}
                </span>
              </p>
              <h2 className="font-display text-2xl font-extrabold text-white">
                {badge.title}
              </h2>
            </div>

            {/* Shareable Card */}
            <div
              ref={shareCardRef}
              className="rounded-2xl p-5 bg-gradient-to-br from-[#FBF5E9] via-[#FFF9EE] to-[#FFE8D1] text-[#1D1B19] border-2 border-amber-500/60 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-widest text-[#9C4500]">
                  Karvaan Passport
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#584236]">
                  {formatStampDate(badge.unlocked_at)}
                </span>
              </div>

              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-orange-600 text-white flex items-center justify-center shadow-md shrink-0">
                  <Award size={28} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-extrabold text-[#1D1B19] truncate">
                    {badge.title}
                  </h3>
                  <p className="text-[12px] text-[#584236]">
                    {badge.city
                      ? `5+ check-ins in ${badge.city}`
                      : `${badge.milestone_count || totalStamps} Passport Stamps Collected`}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E0C0B1] flex items-center justify-between text-[12px]">
                <div>
                  <p className="font-bold text-[#1D1B19]">{userName}</p>
                  <p className="text-[#584236]">{topTag}</p>
                </div>
                <div className="text-right">
                  <p className="font-display text-lg font-extrabold text-[#EA580C] tabular-nums">
                    {totalStamps}
                  </p>
                  <p className="text-[11px] text-[#584236]">Total Stamps</p>
                </div>
              </div>
            </div>

            {statusMsg && (
              <p
                role="status"
                className="text-center text-[12px] font-medium text-amber-300 flex items-center justify-center gap-1"
              >
                <Check size={14} />
                <span>{statusMsg}</span>
              </p>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void handleDownloadCard();
                }}
                disabled={downloading}
                className="flex-1 h-11 rounded-full bg-white text-[#1D1B19] hover:bg-[#FBF5E9] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download size={15} />
                <span>{downloading ? 'Saving...' : 'Save Card'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleNativeShare();
                }}
                className="flex-1 h-11 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 size={15} />
                <span>Share</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
