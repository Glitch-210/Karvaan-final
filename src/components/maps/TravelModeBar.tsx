import React from 'react';
import { KarvaanTravelMode } from '../../types/karvaan';

interface TravelModeBarProps {
  mode: KarvaanTravelMode;
  onChange: (mode: KarvaanTravelMode) => void;
  compact?: boolean;
  isOffline?: boolean;
}

const MODES: { id: KarvaanTravelMode; label: string; icon: string }[] = [
  { id: 'DRIVING', label: 'Drive', icon: 'directions_car' },
  { id: 'WALKING', label: 'Walk', icon: 'directions_walk' },
  { id: 'CYCLING', label: 'Cycle', icon: 'directions_bike' },
];

export const TravelModeBar: React.FC<TravelModeBarProps> = ({
  mode,
  onChange,
  compact = false,
  isOffline = false,
}) => {
  const normalizedMode: KarvaanTravelMode =
    mode === 'TWO_WHEELER' ? 'CYCLING' : mode;

  return (
    <div className="space-y-2">
      <div
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-[#f9f2ef]"
        role="group"
        aria-label="Travel mode"
      >
        {MODES.map((m) => {
          const active = normalizedMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange(m.id)}
              className={`min-h-[44px] min-[900px]:min-h-0 min-[900px]:h-[30px] flex items-center gap-2 rounded-full font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer text-[13px] leading-[1.45] ${
                compact ? 'px-3' : 'px-4'
              } ${
                active
                  ? 'bg-[#1d1b19] text-white'
                  : 'bg-white text-[#584236] hover:text-[#1d1b19]'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">
                {m.icon}
              </span>
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {isOffline && (
        <p className="text-[12px] leading-[1.4] text-[#584236]">
          Offline: live routing paused, showing straight-line estimates.
        </p>
      )}
    </div>
  );
};
