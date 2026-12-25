import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Captions,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useEffect, useId, useRef, useState } from 'react';
import { DistanceUnit } from '../types/karvaan';

export interface PassportPreferencesMenuProps {
  soundEnabled: boolean;
  reducedMotionOverride: boolean;
  hapticsEnabled?: boolean;
  captionsEnabled?: boolean;
  distanceUnit?: DistanceUnit;
  skipRepeatAnimations?: boolean;
  onToggleSound: () => void;
  onToggleReducedMotion: () => void;
  onToggleHaptics?: () => void;
  onToggleCaptions?: () => void;
  onToggleDistanceUnit?: () => void;
  onToggleSkipRepeat?: () => void;
}

interface SwitchRowProps {
  icon: React.ReactNode;
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({
  icon,
  label,
  description,
  checked,
  onToggle,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={onToggle}
    className="w-full min-h-[48px] px-3 py-2 rounded-xl hover:bg-[#F9F2EF] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A]"
  >
    <div className="flex items-start gap-2.5 min-w-0">
      <span className="mt-0.5 text-[#9C4500] shrink-0" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-[#1D1B19] leading-tight">
          {label}
        </p>
        <p className="text-[11px] text-[#584236] leading-snug mt-0.5">
          {description}
        </p>
      </div>
    </div>

    <span
      aria-hidden="true"
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${
        checked ? 'bg-[#FF7A1A]' : 'bg-[#D9C7BB]'
      }`}
    >
      <span
        className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </span>
  </button>
);

export const PassportPreferencesMenu: React.FC<PassportPreferencesMenuProps> = ({
  soundEnabled,
  reducedMotionOverride,
  hapticsEnabled,
  captionsEnabled,
  distanceUnit,
  skipRepeatAnimations,
  onToggleSound,
  onToggleReducedMotion,
  onToggleHaptics,
  onToggleCaptions,
  onToggleDistanceUnit,
  onToggleSkipRepeat,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion || reducedMotionOverride);

  const [open, setOpen] = useState(false);
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="Passport preferences"
        onClick={() => setOpen((prev) => !prev)}
        className={`spring-tap h-11 min-w-[44px] px-3.5 rounded-full border inline-flex items-center justify-center gap-2 text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] ${
          open
            ? 'bg-[#1D1B19] text-white border-[#1D1B19]'
            : 'bg-white text-[#584236] border-[#E0C0B1]/80 hover:bg-[#F9F2EF]'
        }`}
      >
        <SlidersHorizontal size={16} />
        <span className="hidden sm:inline">Preferences</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={panelId}
            role="dialog"
            aria-label="Passport preferences menu"
            initial={
              reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }
            }
            transition={{ duration: reduceMotion ? 0.1 : 0.16 }}
            className="absolute right-0 mt-2 z-40 w-[min(310px,calc(100vw-2.5rem))] rounded-2xl bg-white border border-[#E0C0B1] shadow-[0_20px_48px_rgba(29,27,25,0.16)] p-2.5 space-y-1 origin-top-right"
          >
            <div className="px-3 pt-1.5 pb-2 border-b border-[#F0E3DA]">
              <p className="font-display text-[13px] font-bold text-[#1D1B19]">
                Passport Preferences
              </p>
              <p className="text-[11px] text-[#584236] mt-0.5">
                Applies to booklet flips, badge reveals, and the globe.
              </p>
            </div>

            <div className="space-y-0.5 pt-1">
              <SwitchRow
                icon={
                  soundEnabled ? (
                    <Volume2 size={16} />
                  ) : (
                    <VolumeX size={16} className="text-[#8C7264]" />
                  )
                }
                label="Sound"
                description="Audio ticks, chimes, and unlock cues"
                checked={soundEnabled}
                onToggle={onToggleSound}
              />

              {onToggleHaptics && typeof hapticsEnabled === 'boolean' && (
                <SwitchRow
                  icon={<Smartphone size={16} />}
                  label="Haptics"
                  description="Tactile vibration on supported devices"
                  checked={hapticsEnabled}
                  onToggle={onToggleHaptics}
                />
              )}

              {onToggleCaptions && typeof captionsEnabled === 'boolean' && (
                <SwitchRow
                  icon={<Captions size={16} />}
                  label="Audio captions"
                  description="Show sound cues during badge unlocks"
                  checked={captionsEnabled}
                  onToggle={onToggleCaptions}
                />
              )}

              <SwitchRow
                icon={<Sparkles size={16} />}
                label="Reduce motion"
                description="Calmer transitions and static card shelf"
                checked={reducedMotionOverride}
                onToggle={onToggleReducedMotion}
              />
            </div>

            {(onToggleDistanceUnit || onToggleSkipRepeat) && (
              <div className="pt-2 mt-1 border-t border-[#F0E3DA] px-3 pb-1.5 space-y-3">
                {onToggleDistanceUnit && distanceUnit && (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#1D1B19]">
                      <Ruler size={15} className="text-[#9C4500]" />
                      <span>Distance units</span>
                    </div>
                    <div
                      role="group"
                      aria-label="Distance units"
                      className="inline-flex rounded-xl bg-[#F3EDE9] p-0.5"
                    >
                      {(['km', 'mi'] as const).map((unit) => {
                        const active = distanceUnit === unit;
                        return (
                          <button
                            key={unit}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              if (!active) onToggleDistanceUnit();
                            }}
                            className={`min-h-[32px] px-3 rounded-[10px] text-[12px] font-bold uppercase transition-colors cursor-pointer ${
                              active
                                ? 'bg-white text-[#1D1B19] shadow-sm'
                                : 'text-[#584236] hover:text-[#1D1B19]'
                            }`}
                          >
                            {unit}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onToggleSkipRepeat &&
                  typeof skipRepeatAnimations === 'boolean' && (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-[13px] font-semibold text-[#1D1B19]">
                        <RotateCcw size={15} className="text-[#9C4500]" />
                        <span>Replay mode</span>
                      </div>
                      <div
                        role="group"
                        aria-label="Badge replay mode"
                        className="inline-flex rounded-xl bg-[#F3EDE9] p-0.5"
                      >
                        <button
                          type="button"
                          aria-pressed={!skipRepeatAnimations}
                          onClick={() => {
                            if (skipRepeatAnimations) onToggleSkipRepeat();
                          }}
                          className={`min-h-[32px] px-2.5 rounded-[10px] text-[12px] font-semibold transition-colors cursor-pointer ${
                            !skipRepeatAnimations
                              ? 'bg-white text-[#1D1B19] shadow-sm'
                              : 'text-[#584236] hover:text-[#1D1B19]'
                          }`}
                        >
                          Full
                        </button>
                        <button
                          type="button"
                          aria-pressed={skipRepeatAnimations}
                          onClick={() => {
                            if (!skipRepeatAnimations) onToggleSkipRepeat();
                          }}
                          className={`min-h-[32px] px-2.5 rounded-[10px] text-[12px] font-semibold transition-colors cursor-pointer ${
                            skipRepeatAnimations
                              ? 'bg-white text-[#1D1B19] shadow-sm'
                              : 'text-[#584236] hover:text-[#1D1B19]'
                          }`}
                        >
                          Fast
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
