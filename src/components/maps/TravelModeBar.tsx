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
    <div className="space-y-1">
      <div
        className="inline-flex items-center gap-1 p-1 rounded-full bg-[#f9f2ef] border border-[#e0c0b1]/40"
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
              className={`flex items-center gap-1 rounded-full font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-[12px]'
              } ${
                active
                  ? 'bg-[#ff7a1a] text-white shadow-sm'
                  : 'text-[#584236] hover:text-[#1d1b19]'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                {m.icon}
              </span>
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {isOffline && (
        <p className="text-[11px] text-[#8c7264] leading-snug">
          Offline: live routing paused, showing straight-line estimates.
        </p>
      )}
    </div>
  );
};
