import { Check, Compass, Download, Share2, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useMemo, useRef, useState } from 'react';
import {
  BadgeBackStats,
  getMilestoneConfigForBadge,
  MilestoneTier,
} from '../config/milestoneBadges';
import { PassportBadge } from '../types/karvaan';
import { formatStampDate } from '../utils/passportUtils';
import { exportElementToPng } from '../utils/safeExportPng';
import { BadgeCard } from './BadgeCard';

interface BadgeShareModalProps {
  badge: PassportBadge | null;
  userName: string;
  topTag: string;
  totalStamps: number;
  stats: BadgeBackStats;
  onMarkShared?: (badgeId: string) => void;
  onClose: () => void;
}

type ShareFormat = '9:16' | '1:1';

export const BadgeShareModal: React.FC<BadgeShareModalProps> = ({
  badge,
  userName,
  topTag,
  totalStamps,
  stats,
  onMarkShared,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [format, setFormat] = useState<ShareFormat>('9:16');
  const [downloading, setDownloading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const tierConfig = useMemo(
    () => getMilestoneConfigForBadge(badge),
    [badge]
  );
  const tier: MilestoneTier = tierConfig?.tier || 1;

  const badgeTitle = tierConfig?.name || badge?.title || 'Karvaan Badge';
  const badgeThreshold =
    tierConfig?.threshold || badge?.threshold || badge?.milestone_count || totalStamps;
  const serial = badge?.serial_number || 'No. 004821';

  const bgGradient =
    tier === 3
      ? 'radial-gradient(circle at 50% 28%, rgba(255, 211, 107, 0.22), transparent 55%), linear-gradient(165deg, #07070B 0%, #171026 55%, #0A0A0F 100%)'
      : tier === 2
        ? 'radial-gradient(circle at 50% 25%, rgba(47, 111, 222, 0.3), transparent 55%), linear-gradient(165deg, #091834 0%, #0F2B5B 55%, #07132A 100%)'
        : 'radial-gradient(circle at 50% 25%, rgba(201, 139, 75, 0.25), transparent 55%), linear-gradient(165deg, #1E1108 0%, #331C0D 55%, #160C05 100%)';

  const accentColor = tierConfig?.palette.highlight || '#EA580C';

  const handleSaveImage = async () => {
    if (!cardRef.current || !badge || downloading) return;
    setDownloading(true);
    try {
      const dataUrl = await exportElementToPng(cardRef.current, {
        pixelRatio: 2,
        cacheBust: true,
      });
      const link = document.createElement('a');
      link.download = `karvaan-${badgeTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${format === '9:16' ? 'story' : 'square'}.png`;
      link.href = dataUrl;
      link.click();
      onMarkShared?.(badge.id);
      setStatusMsg(`Saved ${format} share card PNG`);
    } catch {
      setStatusMsg('Ready to screenshot and share!');
    } finally {
      setDownloading(false);
    }
  };

  const handleNativeShare = async () => {
    if (!badge) return;
    const text = `${userName} unlocked ${badgeTitle} (${badgeThreshold} Passport Stamps · ${serial}) on Karvaan!`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Karvaan Passport · ${badgeTitle}`,
          text,
          url: 'https://karvaan.app/passport',
        });
        onMarkShared?.(badge.id);
        setStatusMsg('Shared!');
        return;
      }
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${text} https://karvaan.app/passport`);
        onMarkShared?.(badge.id);
        setStatusMsg('Share summary & link copied to clipboard');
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
          aria-label={`Share ${badgeTitle} badge`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#161618] border border-white/10 text-white p-5 shadow-2xl space-y-4 my-auto"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[17px] font-extrabold text-white">
                  Share Milestone Card
                </h2>
                <p className="text-[12px] text-white/60">
                  Export a 9:16 story or 1:1 square collectible poster
                </p>
              </div>
              <button
                type="button"
                aria-label="Close share dialog"
                onClick={onClose}
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* Format Switcher */}
            <div
              role="tablist"
              aria-label="Share card format"
              className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-[#0B0B0C] border border-white/10"
            >
              {(['9:16', '1:1'] as ShareFormat[]).map((fmt) => {
                const active = format === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFormat(fmt)}
                    className={`h-9 rounded-full text-[12px] font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#EA580C] text-[#0B0B0C]'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {fmt === '9:16' ? '9:16 Story' : '1:1 Square'}
                  </button>
                );
              })}
            </div>

            {/* Live Poster Preview (Capture Target) */}
            <div className="flex justify-center">
              <div
                ref={cardRef}
                className={`relative overflow-hidden rounded-3xl border border-white/15 shadow-2xl text-white flex flex-col justify-between ${
                  format === '9:16'
                    ? 'w-[260px] max-w-full aspect-[9/16] p-4'
                    : 'w-[336px] max-w-full aspect-square p-4'
                }`}
                style={{ background: bgGradient }}
              >
                {/* Brand Lockup */}
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <Compass size={15} style={{ color: accentColor }} />
                    <span className="font-display text-[11px] font-extrabold tracking-[0.2em] uppercase text-white">
                      KARVAAN
                    </span>
                  </div>
                  <span
                    className="text-[10px] font-mono tabular-nums"
                    style={{ color: accentColor }}
                  >
                    {serial}
                  </span>
                </div>

                {/* Centered Badge Card */}
                {tierConfig ? (
                  <div className="flex-1 min-h-0 w-full flex items-center justify-center py-2">
                    <div
                      className={
                        format === '9:16' ? 'w-[176px]' : 'w-[150px]'
                      }
                    >
                      <BadgeCard
                        tier={tierConfig.tier}
                        name={tierConfig.name}
                        subtitle={tierConfig.subtitle}
                        threshold={tierConfig.threshold}
                        count={totalStamps}
                        userName={userName}
                        unlockedAt={badge.unlocked_at}
                        serial={serial}
                        state="unlocked"
                        stats={stats}
                        flippable={false}
                        reducedMotion={true}
                        compact
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center py-4 space-y-1">
                    <p className="text-[11px] uppercase tracking-widest text-amber-300">
                      City Explorer
                    </p>
                    <h3 className="font-display text-2xl font-extrabold">
                      {badge.title}
                    </h3>
                    <p className="text-[12px] text-white/75">
                      {totalStamps} total passport stamps
                    </p>
                  </div>
                )}

                {/* Footer with Traveler, Stamp Count, & Date */}
                <div className="pt-2.5 border-t border-white/15 flex items-end justify-between gap-3 shrink-0">
                  <div className="min-w-0 text-left">
                    <p className="font-display text-[13px] font-bold text-white truncate">
                      {userName}
                    </p>
                    <p className="text-[10px] text-white/75 truncate">
                      {topTag} · {totalStamps} stamps
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className="text-[10px] font-semibold tabular-nums leading-tight"
                      style={{ color: accentColor }}
                    >
                      {formatStampDate(badge.unlocked_at)}
                    </p>
                    <p className="text-[9px] text-white/55 leading-tight mt-0.5">
                      karvaan.app
                    </p>
                  </div>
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
                  void handleSaveImage();
                }}
                disabled={downloading}
                className="flex-1 h-11 rounded-full bg-white text-[#0B0B0C] hover:bg-white/90 text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download size={15} />
                <span>{downloading ? 'Rendering...' : `Save ${format}`}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleNativeShare();
                }}
                className="flex-1 h-11 rounded-full bg-[#EA580C] hover:bg-[#f97316] text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
