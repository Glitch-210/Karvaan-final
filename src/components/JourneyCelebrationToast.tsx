import { CheckCircle2, Compass, PackageCheck, RefreshCw, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useEffect, useMemo } from 'react';
import { badgeSoundEngine } from '../utils/badgeAudioHaptics';

export type JourneyCelebrationKind =
  | 'trip_built'
  | 'first_stamp'
  | 'day_complete'
  | 'trip_complete'
  | 'checklist_ready'
  | 'route_rescued';

export interface JourneyCelebrationEvent {
  id: string;
  kind: JourneyCelebrationKind;
  title: string;
  subtitle: string;
  accentText?: string;
}

interface JourneyCelebrationToastProps {
  event: JourneyCelebrationEvent | null;
  soundEnabled?: boolean;
  reducedMotionOverride?: boolean;
  onDismiss: () => void;
}

const CONFETTI_COLORS = ['#FF7A1A', '#FBBF24', '#34D399', '#60A5FA', '#F472B6'];

export const JourneyCelebrationToast: React.FC<
  JourneyCelebrationToastProps
> = ({
  event,
  soundEnabled = true,
  reducedMotionOverride = false,
  onDismiss,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion || reducedMotionOverride);

  const particles = useMemo(
    () =>
      Array.from({ length: 14 }).map((_, idx) => {
        const angle = ((360 / 14) * idx * Math.PI) / 180;
        const dist = 42 + (idx % 3) * 18;
        return {
          id: idx,
          tx: Math.round(Math.cos(angle) * dist),
          ty: Math.round(Math.sin(angle) * dist),
          color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
        };
      }),
    []
  );

  useEffect(() => {
    if (!event) return;
    badgeSoundEngine.playMilestoneChime(soundEnabled);
    try {
      if (!reduceMotion && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([18, 30, 24]);
      }
    } catch {
      // Ignore unsupported vibration hardware
    }
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [event, soundEnabled, reduceMotion, onDismiss]);

  const Icon = useMemo(() => {
    switch (event?.kind) {
      case 'trip_built':
        return Compass;
      case 'checklist_ready':
        return PackageCheck;
      case 'route_rescued':
        return RefreshCw;
      case 'day_complete':
      case 'trip_complete':
        return CheckCircle2;
      default:
        return Sparkles;
    }
  }, [event?.kind]);

  return (
    <AnimatePresence>
      {event && (
        <div
          aria-live="polite"
          className="fixed top-16 left-0 right-0 z-[60] flex justify-center px-4 pointer-events-none"
        >
          <motion.div
            key={event.id}
            initial={
              reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -26, scale: 0.92 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -18, scale: 0.95 }
            }
            transition={
              reduceMotion
                ? { duration: 0.14 }
                : { type: 'spring', stiffness: 380, damping: 24 }
            }
            className="pointer-events-auto relative w-full max-w-md rounded-2xl bg-[#1D1B19] text-white px-4 py-3.5 shadow-2xl border border-[#ff7a1a]/40 overflow-hidden"
          >
            {/* Burst particles */}
            {!reduceMotion && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-9 top-1/2 -translate-y-1/2"
              >
                {particles.map((p) => (
                  <motion.span
                    key={p.id}
                    initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
                    animate={{
                      x: p.tx,
                      y: p.ty,
                      scale: [1, 0.85, 0.2],
                      opacity: [1, 1, 0],
                    }}
                    transition={{
                      duration: 0.85,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="absolute w-2 h-2 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                ))}
              </div>
            )}

            <div className="relative flex items-center gap-3.5">
              <motion.div
                initial={reduceMotion ? undefined : { scale: 0.6, rotate: -18 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                className="w-10 h-10 rounded-full bg-gradient-to-br from-[#ff7a1a] to-[#f59e0b] text-white flex items-center justify-center shrink-0 shadow-md"
              >
                <Icon size={20} />
              </motion.div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="font-display text-sm font-extrabold text-white truncate">
                    {event.title}
                  </p>
                  {event.accentText && (
                    <span className="shrink-0 text-[10px] font-bold text-[#ffb68e]">
                      {event.accentText}
                    </span>
                  )}
                </div>
                <p className="text-xs text-white/80 truncate mt-0.5">
                  {event.subtitle}
                </p>
              </div>

              <button
                type="button"
                aria-label="Dismiss milestone notification"
                onClick={onDismiss}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 shrink-0 spring-tap cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {!reduceMotion && (
              <motion.div
                aria-hidden="true"
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 4.4, ease: 'linear' }}
                className="absolute bottom-0 left-0 right-0 h-[3px] origin-left bg-gradient-to-r from-[#ff7a1a] to-[#fbbf24]"
              />
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
