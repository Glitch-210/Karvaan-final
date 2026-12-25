import { Check } from 'lucide-react';
import React from 'react';
import { MILESTONE_BADGE_CONFIGS } from '../config/milestoneBadges';
import { BadgeTierFilter } from '../utils/badgeFilterUtils';

interface BadgeTierFilterBarProps {
  selectedTier: BadgeTierFilter;
  onSelectTier: (tier: BadgeTierFilter) => void;
  unlockedByTier?: Record<'wanderer' | 'ranger' | 'legend', boolean>;
  unlockedOnly?: boolean;
  totalUnlocked?: number;
  onToggleUnlockedOnly?: () => void;
  showUnlockedToggle?: boolean;
}

export const BadgeTierFilterBar: React.FC<BadgeTierFilterBarProps> = ({
  selectedTier,
  onSelectTier,
  unlockedByTier,
  unlockedOnly = false,
  totalUnlocked = 0,
  onToggleUnlockedOnly,
  showUnlockedToggle = false,
}) => {
  const tierOptions: { id: BadgeTierFilter; label: string; isUnlocked?: boolean }[] = [
    { id: 'all', label: 'All tiers' },
    ...MILESTONE_BADGE_CONFIGS.map((cfg) => ({
      id: cfg.badgeType as BadgeTierFilter,
      label:
        cfg.name.charAt(0) + cfg.name.slice(1).toLowerCase(),
      isUnlocked: unlockedByTier ? unlockedByTier[cfg.badgeType] : undefined,
    })),
  ];

  return (
    <div
      role="toolbar"
      aria-label="Filter milestone badges by tier"
      className="flex flex-wrap items-center justify-between gap-2.5"
    >
      {/* Tier Quick-Filter Buttons */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full pb-0.5">
        {tierOptions.map((opt) => {
          const active = selectedTier === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectTier(opt.id)}
              className={`spring-tap h-10 px-3.5 sm:px-4 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] ${
                active
                  ? 'bg-[#1D1B19] text-white border-[#1D1B19] shadow-sm'
                  : 'bg-white text-[#584236] border-[#E0C0B1]/75 hover:bg-[#F9F2EF] hover:text-[#1D1B19]'
              }`}
            >
              <span>{opt.label}</span>
              {opt.isUnlocked && (
                <Check
                  size={13}
                  strokeWidth={2.5}
                  aria-label="Unlocked"
                  className={active ? 'text-[#FFB68E]' : 'text-[#9C4500]'}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Optional Unlocked-Only Quick Filter */}
      {showUnlockedToggle && onToggleUnlockedOnly && (
        <button
          type="button"
          aria-pressed={unlockedOnly}
          onClick={onToggleUnlockedOnly}
          className={`spring-tap h-10 px-4 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] tabular-nums ${
            unlockedOnly
              ? 'bg-[#FF7A1A] text-white border-[#FF7A1A] shadow-sm'
              : 'bg-[#F3EDE9] text-[#584236] border-transparent hover:bg-[#E7E1DE] hover:text-[#1D1B19]'
          }`}
        >
          <span>Unlocked only</span>
          <span
            className={`text-[11px] font-bold ${
              unlockedOnly ? 'text-white/90' : 'text-[#9C4500]'
            }`}
          >
            {totalUnlocked}
          </span>
        </button>
      )}
    </div>
  );
};
