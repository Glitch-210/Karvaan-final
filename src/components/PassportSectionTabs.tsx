import { motion, useReducedMotion } from 'motion/react';
import { Award, BookOpen, Globe2 } from 'lucide-react';
import React from 'react';

export type PassportSectionTab = 'booklet' | 'badges' | 'globe';

export interface PassportTabItem {
  id: PassportSectionTab;
  label: string;
  count?: number;
}

interface PassportSectionTabsProps {
  activeTab: PassportSectionTab;
  tabs: PassportTabItem[];
  onChange: (tab: PassportSectionTab) => void;
  layoutId?: string;
}

const TAB_ICON: Record<PassportSectionTab, React.ReactNode> = {
  booklet: <BookOpen size={16} />,
  badges: <Award size={16} />,
  globe: <Globe2 size={16} />,
};

export const PassportSectionTabs: React.FC<PassportSectionTabsProps> = ({
  activeTab,
  tabs,
  onChange,
  layoutId = 'passport-section-active-tab',
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      role="tablist"
      aria-label="Travel Passport views"
      className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-2xl bg-[#F3EDE9] border border-[#E0C0B1]/50 w-full sm:w-auto"
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`passport-tab-${tab.id}`}
            aria-selected={isActive}
            aria-controls={`passport-panel-${tab.id}`}
            onClick={() => onChange(tab.id)}
            className={`relative min-h-[44px] px-3 sm:px-5 rounded-xl text-[13px] sm:text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] ${
              isActive
                ? 'text-[#1D1B19]'
                : 'text-[#584236] hover:text-[#1D1B19]'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 420, damping: 34 }
                }
                aria-hidden="true"
                className="absolute inset-0 rounded-xl bg-white shadow-[0_2px_10px_rgba(29,27,25,0.08)]"
              />
            )}
            <span
              className={`relative z-10 inline-flex items-center shrink-0 ${
                isActive ? 'text-[#FF7A1A]' : 'text-[#8C7264]'
              }`}
              aria-hidden="true"
            >
              {TAB_ICON[tab.id]}
            </span>
            <span className="relative z-10">{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`relative z-10 text-[11px] font-bold tabular-nums hidden sm:inline ${
                  isActive ? 'text-[#9C4500]' : 'text-[#8C7264]'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
