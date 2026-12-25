import {
  Crown,
  Landmark,
  Mountain,
  PlaneLanding,
  Sparkles,
  Trees,
  Utensils,
} from 'lucide-react';
import React, { useId } from 'react';
import {
  StampCategory,
  StampRarity,
  StampShape,
} from '../types/karvaan';
import { STAMP_CATEGORY_META } from '../utils/passportUtils';

export interface StampTextPayload {
  placeName: string;
  city: string;
  date: string;
  rarityTitle?: string;
  verified?: boolean;
}

export interface StampProps {
  shape: StampShape;
  color: StampCategory | string;
  rarity: StampRarity;
  text: StampTextPayload;
  category?: StampCategory;
  rotation?: number;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  onClick?: () => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  Food: STAMP_CATEGORY_META.Food.inkHex,
  Nature: STAMP_CATEGORY_META.Nature.inkHex,
  Culture: STAMP_CATEGORY_META.Culture.inkHex,
  Adventure: STAMP_CATEGORY_META.Adventure.inkHex,
  Nightlife: STAMP_CATEGORY_META.Nightlife.inkHex,
};

function resolveCategory(
  color: StampCategory | string,
  category?: StampCategory
): StampCategory {
  if (category) return category;
  if (
    color === 'Food' ||
    color === 'Nature' ||
    color === 'Culture' ||
    color === 'Adventure' ||
    color === 'Nightlife'
  ) {
    return color;
  }
  return 'Culture';
}

function resolveInkColor(color: StampCategory | string): string {
  return CATEGORY_COLORS[color] || color || STAMP_CATEGORY_META.Culture.inkHex;
}

const CategoryIcon: React.FC<{
  category: StampCategory;
  size: number;
  color: string;
}> = ({ category, size, color }) => {
  switch (category) {
    case 'Food':
      return <Utensils size={size} strokeWidth={2.2} style={{ color }} />;
    case 'Nature':
      return <Trees size={size} strokeWidth={2.2} style={{ color }} />;
    case 'Adventure':
      return <Mountain size={size} strokeWidth={2.2} style={{ color }} />;
    case 'Nightlife':
      return <Sparkles size={size} strokeWidth={2.2} style={{ color }} />;
    case 'Culture':
    default:
      return <Landmark size={size} strokeWidth={2.2} style={{ color }} />;
  }
};

export const Stamp: React.FC<StampProps> = ({
  shape,
  color,
  rarity,
  text,
  category,
  rotation = 0,
  size = 'md',
  disabled = false,
  className = '',
  ariaLabel,
  onClick,
}) => {
  const uid = useId().replace(/:/g, '');
  const resolvedCategory = resolveCategory(color, category);
  const baseInk = disabled ? '#78716C' : resolveInkColor(color);
  const isRare = rarity === 'rare' && !disabled;
  const ink = isRare ? '#92400E' : baseInk;
  const foilBorder = isRare ? '#D97706' : baseInk;

  const dimensions =
    size === 'lg'
      ? 'w-56 h-56'
      : size === 'sm'
        ? 'w-28 h-28'
        : 'w-36 h-36';

  const iconSize = size === 'lg' ? 24 : size === 'sm' ? 14 : 18;
  const cityTextSize =
    size === 'lg' ? 'text-[11px]' : size === 'sm' ? 'text-[8px]' : 'text-[9px]';
  const placeTextSize =
    size === 'lg'
      ? 'text-[15px]'
      : size === 'sm'
        ? 'text-[10px]'
        : 'text-[12px]';
  const dateTextSize =
    size === 'lg' ? 'text-[10px]' : size === 'sm' ? 'text-[7px]' : 'text-[8px]';

  const computedLabel =
    ariaLabel ||
    `${text.placeName} in ${text.city} stamped on ${text.date}${
      isRare && text.rarityTitle ? `, rare ${text.rarityTitle}` : ''
    }${disabled ? ', skipped stop' : text.verified ? ', GPS verified' : ', unverified check-in'}`;

  const interactiveProps = onClick
    ? {
        role: 'button' as const,
        tabIndex: 0,
        onClick,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        },
      }
    : {};

  return (
    <div
      {...interactiveProps}
      aria-label={computedLabel}
      className={`relative inline-flex items-center justify-center select-none ${dimensions} ${
        onClick
          ? 'cursor-pointer transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C] rounded-2xl'
          : ''
      } ${disabled ? 'opacity-55 grayscale' : ''} ${className}`}
      style={{
        transform: `rotate(${rotation}deg)`,
      }}
    >
      {/* Ink texture SVG layer */}
      <svg
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        <defs>
          <filter id={`ink-${uid}`} x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.65"
              numOctaves="2"
              result="noise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="2.1"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
          <linearGradient id={`foil-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#B45309" />
            <stop offset="35%" stopColor="#F59E0B" />
            <stop offset="55%" stopColor="#FEF08A" />
            <stop offset="80%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
        </defs>

        {isRare && (
          <circle
            cx="100"
            cy="100"
            r="92"
            fill="url(#foil-bg)"
            opacity="0.14"
            style={{ fill: `url(#foil-${uid})` }}
          />
        )}

        {shape === 'postmark' && (
          <g filter={`url(#ink-${uid})`}>
            <circle
              cx="100"
              cy="100"
              r="88"
              fill={isRare ? 'rgba(253, 230, 138, 0.24)' : 'rgba(255, 252, 246, 0.72)'}
              stroke={isRare ? `url(#foil-${uid})` : foilBorder}
              strokeWidth="4.5"
              strokeDasharray="6 2"
            />
            <circle
              cx="100"
              cy="100"
              r="76"
              fill="none"
              stroke={isRare ? `url(#foil-${uid})` : foilBorder}
              strokeWidth="1.8"
            />
            {/* Wavy postal cancellation lines */}
            <path
              d="M12 88 Q20 82 28 88 T44 88"
              fill="none"
              stroke={foilBorder}
              strokeWidth="2"
              opacity="0.55"
            />
            <path
              d="M12 100 Q20 94 28 100 T44 100"
              fill="none"
              stroke={foilBorder}
              strokeWidth="2"
              opacity="0.55"
            />
            <path
              d="M156 100 Q164 94 172 100 T188 100"
              fill="none"
              stroke={foilBorder}
              strokeWidth="2"
              opacity="0.55"
            />
            <path
              d="M156 112 Q164 106 172 112 T188 112"
              fill="none"
              stroke={foilBorder}
              strokeWidth="2"
              opacity="0.55"
            />
          </g>
        )}

        {shape === 'immigration' && (
          <g filter={`url(#ink-${uid})`}>
            <rect
              x="14"
              y="26"
              width="172"
              height="148"
              rx="14"
              fill={isRare ? 'rgba(253, 230, 138, 0.26)' : 'rgba(255, 252, 246, 0.76)'}
              stroke={isRare ? `url(#foil-${uid})` : foilBorder}
              strokeWidth="4.5"
            />
            <rect
              x="23"
              y="35"
              width="154"
              height="130"
              rx="9"
              fill="none"
              stroke={isRare ? `url(#foil-${uid})` : foilBorder}
              strokeWidth="1.8"
              strokeDasharray="5 3"
            />
            <line
              x1="28"
              y1="68"
              x2="172"
              y2="68"
              stroke={foilBorder}
              strokeWidth="1.2"
              opacity="0.5"
            />
            <line
              x1="28"
              y1="134"
              x2="172"
              y2="134"
              stroke={foilBorder}
              strokeWidth="1.2"
              opacity="0.5"
            />
          </g>
        )}

        {shape === 'retro' && (
          <g filter={`url(#ink-${uid})`}>
            <polygon
              points="100,10 124,20 152,16 168,38 188,54 184,82 192,106 180,130 182,156 156,168 136,186 108,184 82,190 58,176 32,172 22,146 10,122 18,96 12,68 28,46 46,24 74,22"
              fill={isRare ? 'rgba(253, 230, 138, 0.26)' : 'rgba(255, 252, 246, 0.76)'}
              stroke={isRare ? `url(#foil-${uid})` : foilBorder}
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <circle
              cx="100"
              cy="100"
              r="68"
              fill="none"
              stroke={isRare ? `url(#foil-${uid})` : foilBorder}
              strokeWidth="1.8"
              strokeDasharray="3 3"
            />
          </g>
        )}
      </svg>

      {/* Stamp Typography & Icon Interior */}
      <div
        className={`relative z-10 flex flex-col items-center justify-center text-center w-full h-full ${
          shape === 'immigration' ? 'px-4 py-6' : 'px-5 py-4'
        }`}
        style={{ color: ink }}
      >
        <div className="flex items-center gap-1 uppercase tracking-[0.14em] font-bold">
          {shape === 'immigration' && (
            <PlaneLanding size={Math.max(10, iconSize - 4)} strokeWidth={2.2} />
          )}
          <span className={`${cityTextSize} truncate max-w-[100px]`}>
            {text.city}
          </span>
        </div>

        <div className="my-1 flex items-center justify-center gap-1">
          <CategoryIcon
            category={resolvedCategory}
            size={iconSize}
            color={ink}
          />
          {isRare && (
            <Crown
              size={Math.max(11, iconSize - 3)}
              strokeWidth={2.3}
              className="text-amber-600"
            />
          )}
        </div>

        <p
          className={`font-display font-extrabold leading-tight line-clamp-2 max-w-[92%] ${placeTextSize}`}
        >
          {text.placeName}
        </p>

        <p
          className={`mt-1 font-mono tabular-nums font-semibold tracking-wider opacity-90 ${dateTextSize}`}
        >
          {disabled
            ? 'SKIPPED'
            : `${text.date}${text.verified === false ? ' · MANUAL' : ''}`}
        </p>

        {isRare && text.rarityTitle && (
          <span
            className="mt-1 px-1.5 py-0.5 rounded text-[7.5px] font-extrabold uppercase tracking-wider text-amber-950 shadow-xs max-w-[92%] truncate"
            style={{
              background:
                'linear-gradient(135deg, #FDE68A 0%, #F59E0B 60%, #FBBF24 100%)',
            }}
          >
            {text.rarityTitle}
          </span>
        )}
      </div>
    </div>
  );
};
