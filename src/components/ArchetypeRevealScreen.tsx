import React, { useMemo } from 'react';
import { resolveCardPalette } from '../data/archetypeThemes';
import {
  ArchetypeDistributionStats,
  ArchetypeName,
  AxisScores,
} from '../types/karvaan';
import { ArchetypeShareControls } from './archetype/ArchetypeShareControls';
import { CollectibleArchetypeCard } from './archetype/CollectibleArchetypeCard';
import { InteractiveVibeRadar } from './archetype/InteractiveVibeRadar';

interface ArchetypeRevealScreenProps {
  primaryArchetype: ArchetypeName;
  primaryScores: AxisScores;
  rarityStats?: ArchetypeDistributionStats | null;
  rarityLoading?: boolean;
  userName?: string;
  userPhotoURL?: string;
  userId?: string;
  firstRevealTrigger?: number;
  onRetakeQuiz: () => void;
  onExploreMatches: () => void;
}

export const ArchetypeRevealScreen: React.FC<ArchetypeRevealScreenProps> = ({
  primaryArchetype,
  primaryScores,
  rarityStats = null,
  rarityLoading = false,
  userName,
  userPhotoURL,
  userId,
  firstRevealTrigger = 0,
  onRetakeQuiz,
  onExploreMatches,
}) => {
  const palette = useMemo(
    () => resolveCardPalette(primaryArchetype, primaryArchetype),
    [primaryArchetype]
  );

  return (
    <div className="min-h-screen bg-[#fef8f4] pb-[108px]">
      <main className="w-full max-w-[430px] md:max-w-5xl mx-auto px-5 md:px-8 pt-6 md:pt-8 flex flex-col gap-6">
        {/* Responsive 2-Column Layout (Mobile: Card -> Radar & Actions) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-7 md:gap-8 items-start">
          {/* Left Column: Collectible 3:4 Trading Card Stage */}
          <div className="md:col-span-6 flex flex-col items-center">
            <div className="w-full max-w-[385px]">
              <CollectibleArchetypeCard
                primaryArchetype={primaryArchetype}
                secondaryArchetype={primaryArchetype}
                blendedScores={primaryScores}
                rarityStats={rarityStats}
                rarityLoading={rarityLoading}
                userName={userName}
                userId={userId}
                firstRevealTrigger={firstRevealTrigger}
                interactive
                idSuffix="live"
              />
            </div>
          </div>

          {/* Right Column: Interactive Radar, Share & Vibe Quiz Card */}
          <div className="md:col-span-6 flex flex-col gap-5">
            {/* Enhanced Interactive SVG Radar Chart */}
            <InteractiveVibeRadar
              scores={primaryScores}
              primaryHex={palette.primaryHex}
              secondaryHex={palette.secondaryHex}
              highlightHex={palette.highlightHex}
              blendBadge={primaryArchetype}
              primaryArchetype={primaryArchetype}
              rarityStats={rarityStats}
              defaultCompareMode="community"
            />

            {/* Share PNG (1080x1350), Copy Link, & Explore Matches */}
            <ArchetypeShareControls
              primaryArchetype={primaryArchetype}
              secondaryArchetype={primaryArchetype}
              blendedScores={primaryScores}
              rarityStats={rarityStats}
              rarityLoading={rarityLoading}
              userName={userName}
              userPhotoURL={userPhotoURL}
              userId={userId}
              onExploreMatches={onExploreMatches}
            />

            {/* Vibe Quiz Card (moved from top nav) */}
            <section className="rounded-3xl bg-white p-5 border border-[#e0c0b1]/35 ambient-shadow flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-[#1d1b19]">
                  Travel Vibe Quiz
                </h2>
                <p className="text-xs text-[#584236] mt-0.5 leading-relaxed">
                  Recalibrate your 5 vibe dimensions and refresh your travel
                  archetype card anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={onRetakeQuiz}
                className="spring-tap shrink-0 inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca]/70 text-[#9c4500] font-semibold text-xs border border-[#e0c0b1]/50 cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-base">
                  refresh
                </span>
                <span>Vibe Quiz</span>
              </button>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
};
