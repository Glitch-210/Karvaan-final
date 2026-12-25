import React, { useMemo, useRef, useState } from 'react';
import {
  ARCHETYPE_CARD_THEMES,
  computeCardSerial,
  formatRarityFromStats,
  resolveCardPalette,
} from '../../data/archetypeThemes';
import {
  ArchetypeDistributionStats,
  ArchetypeName,
  AxisScores,
} from '../../types/karvaan';
import { exportElementToPng } from '../../utils/safeExportPng';
import { CollectibleArchetypeCard } from './CollectibleArchetypeCard';

interface ArchetypeShareControlsProps {
  primaryArchetype: ArchetypeName;
  secondaryArchetype: ArchetypeName;
  blendedScores: AxisScores;
  rarityStats?: ArchetypeDistributionStats | null;
  rarityLoading?: boolean;
  userName?: string;
  userPhotoURL?: string;
  userId?: string;
  onExploreMatches: () => void;
}

export const ArchetypeShareControls: React.FC<ArchetypeShareControlsProps> = ({
  primaryArchetype,
  secondaryArchetype,
  blendedScores,
  rarityStats = null,
  rarityLoading = false,
  userName,
  userPhotoURL,
  userId,
  onExploreMatches,
}) => {
  const exportStageRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [copyToast, setCopyToast] = useState(false);
  const [avatarSafeFallback, setAvatarSafeFallback] = useState(false);

  const palette = useMemo(
    () => resolveCardPalette(primaryArchetype, secondaryArchetype),
    [primaryArchetype, secondaryArchetype]
  );
  const theme = ARCHETYPE_CARD_THEMES[primaryArchetype];
  const rarity = useMemo(
    () => formatRarityFromStats(primaryArchetype, rarityStats, rarityLoading),
    [primaryArchetype, rarityStats, rarityLoading]
  );
  const serial = useMemo(
    () => computeCardSerial(userId, userName, primaryArchetype),
    [userId, userName, primaryArchetype]
  );

  const resolvedName = userName?.trim() || 'Karvaan Explorer';
  const initialLetter = resolvedName.charAt(0).toUpperCase() || 'K';

  const showToast = (msg: string) => {
    setShareToast(msg);
    window.setTimeout(() => setShareToast(null), 3000);
  };

  const triggerPngDownload = (dataUrl: string) => {
    const link = document.createElement('a');
    link.download = `karvaan-${serial.toLowerCase()}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSharePng = async () => {
    if (!exportStageRef.current || exporting) return;
    setExporting(true);

    try {
      let dataUrl: string;
      try {
        dataUrl = await exportElementToPng(exportStageRef.current, {
          width: 1080,
          height: 1350,
          pixelRatio: 1,
          cacheBust: true,
        });
      } catch {
        // Retry with initials avatar if remote profile image blocks CORS canvas export
        setAvatarSafeFallback(true);
        await new Promise((r) => window.setTimeout(r, 60));
        dataUrl = await exportElementToPng(exportStageRef.current, {
          width: 1080,
          height: 1350,
          pixelRatio: 1,
          cacheBust: true,
        });
      }

      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], `karvaan-${serial.toLowerCase()}.png`, {
        type: 'image/png',
      });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            title: `My Karvaan Archetype: ${primaryArchetype}`,
            text: `I matched as a ${primaryArchetype} (${serial}) on Karvaan!`,
            files: [file],
          });
          showToast('Shared Archetype Card!');
          return;
        } catch (shareErr) {
          if (
            shareErr instanceof Error &&
            shareErr.name === 'AbortError'
          ) {
            return;
          }
          // Fall through to PNG download
        }
      }

      triggerPngDownload(dataUrl);
      showToast('Saved 1080×1350 Archetype PNG!');
    } catch (err) {
      console.error('Archetype PNG export failed:', err);
      showToast('Could not export image. Try copying your link!');
    } finally {
      setExporting(false);
    }
  };

  const handleCopyLink = async () => {
    const shareUrl = new URL(window.location.origin);
    shareUrl.searchParams.set('archetype', primaryArchetype);
    if (secondaryArchetype !== primaryArchetype) {
      shareUrl.searchParams.set('blend', secondaryArchetype);
    }

    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl.toString());
      }
    } catch {
      // Clipboard may be restricted in iframe
    }
    setCopyToast(true);
    window.setTimeout(() => setCopyToast(false), 2400);
  };

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => {
              void handleSharePng();
            }}
            className="spring-tap flex-1 min-h-[48px] px-5 rounded-full bg-[#ffdbca]/85 hover:bg-[#ffdbca] disabled:opacity-60 text-[#9c4500] font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <span
              className={`material-symbols-outlined text-xl ${
                exporting ? 'animate-spin' : ''
              }`}
            >
              {exporting ? 'progress_activity' : 'ios_share'}
            </span>
            <span>
              {exporting
                ? 'Rendering 1080×1350...'
                : shareToast || 'Share Archetype Card'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              void handleCopyLink();
            }}
            aria-label="Copy shareable archetype link"
            className="spring-tap min-h-[48px] px-5 rounded-full bg-white hover:bg-[#f9f2ef] border border-[#e0c0b1]/60 text-[#1d1b19] font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[19px] text-[#9c4500]">
              {copyToast ? 'check' : 'link'}
            </span>
            <span>{copyToast ? 'Link Copied!' : 'Copy Link'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onExploreMatches}
          className="spring-tap w-full h-[52px] rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-sm cursor-pointer"
        >
          <span>Explore Matches</span>
          <span className="material-symbols-outlined text-xl">
            arrow_forward
          </span>
        </button>
      </div>

      {/* Off-screen 1080x1350 Cream Collector Frame for html-to-image PNG Export */}
      <div
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 pointer-events-none select-none"
      >
        <div
          ref={exportStageRef}
          style={{
            width: '1080px',
            height: '1350px',
            background: `radial-gradient(circle at 18% 12%, ${palette.primaryHex}1c 0%, transparent 45%), radial-gradient(circle at 86% 86%, ${palette.secondaryHex}1a 0%, transparent 48%), #fef8f4`,
          }}
          className="relative flex flex-col justify-between p-14 text-[#1d1b19] font-sans overflow-hidden"
        >
          {/* Subtle Collector Border Frame */}
          <div className="absolute inset-6 rounded-[40px] border border-[#e0c0b1]/65 pointer-events-none" />

          {/* Top Brand & Collector Edition Header */}
          <div className="relative z-10 flex items-center justify-between px-4 pt-2">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full bg-[#ff7a1a] flex items-center justify-center text-white shadow-md">
                <svg viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
                  <path d="M12 2a10 10 0 1 0 10 10A10.011 10.011 0 0 0 12 2Zm3.93 6.07-1.94 5.83a1 1 0 0 1-.63.63l-5.83 1.94a.5.5 0 0 1-.63-.63l1.94-5.83a1 1 0 0 1 .63-.63l5.83-1.94a.5.5 0 0 1 .63.63Z" />
                </svg>
              </div>
              <div>
                <div className="font-display text-3xl font-extrabold tracking-tight text-[#1d1b19]">
                  Karvaan
                </div>
                <div className="text-base text-[#584236] font-medium">
                  The Travel App That Knows You
                </div>
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs font-display font-bold tracking-[0.22em] uppercase text-[#9c4500]">
                COLLECTIBLE CARD
              </div>
              <div className="font-mono text-lg font-bold text-[#1d1b19] tabular-nums mt-0.5">
                {serial}
              </div>
            </div>
          </div>

          {/* Center Collectible Card Stage */}
          <div className="relative z-10 flex-1 flex items-center justify-center">
            <div style={{ width: '640px' }}>
              <CollectibleArchetypeCard
                primaryArchetype={primaryArchetype}
                secondaryArchetype={secondaryArchetype}
                blendedScores={blendedScores}
                rarityStats={rarityStats}
                rarityLoading={rarityLoading}
                userName={userName}
                userId={userId}
                interactive={false}
                idSuffix="export"
              />
            </div>
          </div>

          {/* Bottom User Attribution Strip */}
          <div className="relative z-10 flex items-center justify-between px-6 py-5 rounded-3xl bg-white/85 border border-[#e0c0b1]/55 shadow-sm mx-2 mb-1">
            <div className="flex items-center gap-4">
              {userPhotoURL && !avatarSafeFallback ? (
                <img
                  src={userPhotoURL}
                  alt={resolvedName}
                  crossOrigin="anonymous"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarSafeFallback(true)}
                  className="w-16 h-16 rounded-full object-cover border-2 border-[#ffdbca]"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-[#ffdbca] text-[#9c4500] font-display text-2xl font-bold flex items-center justify-center">
                  {initialLetter}
                </div>
              )}
              <div>
                <div className="text-sm uppercase tracking-wider font-semibold text-[#584236]">
                  Traveler Identity
                </div>
                <div className="font-display text-2xl font-bold text-[#1d1b19]">
                  {resolvedName}
                </div>
              </div>
            </div>

            <div className="text-right">
              <div className="text-sm font-semibold text-[#9c4500]">
                {theme.signatureDestination}
              </div>
              <div className="text-sm text-[#584236] font-medium tabular-nums">
                {rarity.badgeText}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
