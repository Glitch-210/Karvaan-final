import { ChevronRight, Lock } from 'lucide-react';
import React from 'react';

export interface PassportCoverStat {
  label: string;
  value: string | number;
}

export interface PassportCoverCardProps {
  holderName: string;
  topTag: string;
  editionLabel?: string;
  eyebrowLabel?: string;
  stats: [PassportCoverStat, PassportCoverStat, PassportCoverStat];
  statusLine?: string;
  isGuest?: boolean;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
}

/**
 * Bespoke luxury travel passport folio cover shared by both signed-in and guest views.
 * Crafted with recessed leather spine crease, stitched seam, subtle gold-foil border,
 * engraved brass compass seal, and calm monochrome champagne-ivory typography.
 */
export const PassportCoverCard: React.FC<PassportCoverCardProps> = ({
  holderName,
  topTag,
  editionLabel = 'INDIA EDITION',
  eyebrowLabel = 'TRAVELER PASSPORT',
  stats,
  statusLine,
  isGuest = false,
  secondaryActionLabel,
  onSecondaryAction,
  primaryActionLabel,
  onPrimaryAction,
}) => {
  return (
    <div
      className="relative overflow-hidden text-[#FCF7F0] min-h-[410px] sm:min-h-[430px] flex flex-col justify-between"
      style={{
        background:
          'radial-gradient(120% 95% at 14% 12%, rgba(122, 66, 33, 0.42) 0%, rgba(42, 23, 13, 0.2) 48%, rgba(15, 8, 5, 0) 78%), linear-gradient(145deg, #2b180e 0%, #1d1009 48%, #130a06 100%)',
      }}
    >
      {/* Subtle diagonal woven leather texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(135deg, rgba(235,204,158,0.5) 0px, rgba(235,204,158,0.5) 1px, transparent 1px, transparent 6px)',
        }}
      />

      {/* Left Book-Binding Spine Crease & Stitched Seam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-5 sm:w-7"
        style={{
          background:
            'linear-gradient(90deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.18) 58%, rgba(255,220,175,0.06) 80%, rgba(0,0,0,0.32) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-5 bottom-5 left-5 sm:left-7 w-px border-l border-dashed border-[#D8B077]/25"
      />

      {/* Inset Gold-Foil Folio Frame */}
      <div className="relative z-10 flex-1 flex flex-col justify-between m-3 sm:m-4 ml-7 sm:ml-10 rounded-[18px] border border-[#D8B077]/22 bg-black/[0.08] p-5 sm:p-7 md:p-8 gap-6">
        {/* Top Masthead */}
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#D8B077]/16">
          <div className="flex items-center gap-2.5 min-w-0">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0 text-[#E5C18A]"
            >
              <circle
                cx="12"
                cy="12"
                r="9.25"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeOpacity="0.85"
              />
              <path
                d="M12 5L14.2 10L19 12L14.2 14L12 19L9.8 14L5 12L9.8 10L12 5Z"
                stroke="currentColor"
                strokeWidth="1.15"
                fill="currentColor"
                fillOpacity="0.16"
              />
              <circle cx="12" cy="12" r="1.4" fill="currentColor" />
            </svg>
            <span
              className="text-[10.5px] sm:text-[12px] font-semibold tracking-[0.14em] sm:tracking-[0.24em] uppercase text-[#E7C798] whitespace-nowrap"
              style={{ fontFamily: '"Cinzel", Georgia, serif' }}
            >
              Republic of Karvaan
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Minimal embossed e-passport emblem */}
            <svg
              width="22"
              height="14"
              viewBox="0 0 22 14"
              fill="none"
              aria-hidden="true"
              className="hidden sm:block text-[#D8B077]/60"
            >
              <rect
                x="0.75"
                y="0.75"
                width="20.5"
                height="12.5"
                rx="1.75"
                stroke="currentColor"
                strokeWidth="1.1"
              />
              <line
                x1="1"
                y1="7"
                x2="7.2"
                y2="7"
                stroke="currentColor"
                strokeWidth="1.1"
              />
              <line
                x1="14.8"
                y1="7"
                x2="21"
                y2="7"
                stroke="currentColor"
                strokeWidth="1.1"
              />
              <circle
                cx="11"
                cy="7"
                r="3.2"
                stroke="currentColor"
                strokeWidth="1.1"
              />
            </svg>
            <span className="hidden sm:inline text-[11px] font-mono tracking-[0.18em] text-[#D8B077]/75 whitespace-nowrap">
              {editionLabel}
            </span>
            <span className="sm:hidden text-[10px] font-mono tracking-[0.16em] text-[#D8B077]/75 whitespace-nowrap">
              IND
            </span>
          </div>
        </div>

        {/* Main Asymmetric Editorial Folio Body */}
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_224px] gap-6 md:gap-8 items-center my-auto py-2">
          {/* Left: Holder Identity */}
          <div className="space-y-4 min-w-0">
            {/* Engraved Brass Compass Crest */}
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-[#E5C18A]/40 bg-[#D8B077]/[0.06] flex items-center justify-center shrink-0">
                <svg
                  width="30"
                  height="30"
                  viewBox="0 0 32 32"
                  fill="none"
                  aria-hidden="true"
                  className="text-[#E7C798]"
                >
                  <circle
                    cx="16"
                    cy="16"
                    r="12.5"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeOpacity="0.45"
                  />
                  <circle
                    cx="16"
                    cy="16"
                    r="9.25"
                    stroke="currentColor"
                    strokeWidth="0.9"
                    strokeDasharray="1.5 2.5"
                    strokeOpacity="0.7"
                  />
                  <path
                    d="M16 4.5L18.4 13.6L27.5 16L18.4 18.4L16 27.5L13.6 18.4L4.5 16L13.6 13.6L16 4.5Z"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    fill="currentColor"
                    fillOpacity="0.16"
                  />
                  <circle cx="16" cy="16" r="1.6" fill="currentColor" />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.22em] text-[#D8B077]/80">
                  {eyebrowLabel}
                </p>
                <p className="text-[12px] text-[#E4C392] truncate mt-0.5">
                  Top Tag · {topTag}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-[30px] sm:text-[36px] md:text-[40px] leading-[1.06] font-bold tracking-tight text-[#FCF7F0] text-balance break-words">
                {holderName}
              </h2>
              {statusLine && (
                <p className="text-[13px] text-[#D6BFA1]/80 leading-relaxed max-w-md">
                  {statusLine}
                </p>
              )}
            </div>
          </div>

          {/* Right: Monochrome Champagne-Ivory Foil Stats Ledger */}
          <div className="grid grid-cols-3 md:grid-cols-1 gap-3 md:gap-0 border-t md:border-t-0 md:border-l border-[#D8B077]/16 pt-4 md:pt-0 md:pl-7 tabular-nums">
            {stats.map((item, idx) => (
              <div
                key={item.label}
                className={`flex flex-col md:flex-row md:items-baseline md:justify-between md:py-2.5 ${
                  idx > 0 ? 'md:border-t md:border-[#D8B077]/12' : ''
                }`}
              >
                <span className="font-display text-[22px] sm:text-[26px] font-bold text-[#FCF7F0] leading-none md:order-2">
                  {item.value}
                </span>
                <span className="text-[10px] sm:text-[11px] uppercase tracking-[0.1em] sm:tracking-[0.16em] text-[#D6BFA1]/72 mt-1.5 md:mt-0 md:order-1 whitespace-nowrap">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Folio Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#D8B077]/16">
          {isGuest ? (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[#E4C392]/85">
              <Lock size={14} className="text-[#E5C18A]" />
              <span>Sign in to stamp real check-ins</span>
            </span>
          ) : secondaryActionLabel && onSecondaryAction ? (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="spring-tap h-11 px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-[#D8B077]/22 text-[#FCF7F0] text-[13px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A]"
            >
              {secondaryActionLabel}
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onPrimaryAction}
            className="spring-tap h-11 px-5 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white text-[13px] font-bold inline-flex items-center gap-1.5 shadow-[0_8px_22px_rgba(255,122,26,0.28)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFB68E]"
          >
            <span>{primaryActionLabel}</span>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};
