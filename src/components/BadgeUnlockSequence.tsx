import {
  BookOpen,
  Check,
  Gift,
  Lock,
  RotateCw,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeBackStats,
  getMilestoneConfigByTier,
  getMilestoneConfigForBadge,
  MilestoneTier,
  sampleSpinRotation,
} from '../config/milestoneBadges';
import { DistanceUnit, PassportBadge } from '../types/karvaan';
import {
  badgeSoundEngine,
  triggerAnticipationHaptics,
  triggerBurstHaptics,
} from '../utils/badgeAudioHaptics';
import { checkWebGLSupport } from '../utils/surpriseGlobeUtils';
import { BadgeCard } from './BadgeCard';

const LazyBadgeCard3DCanvas = React.lazy(() => import('./BadgeCard3DCanvas'));

interface BadgeUnlockSequenceProps {
  badge: PassportBadge | null;
  isReplay?: boolean;
  isCatchUp?: boolean;
  userName: string;
  totalStamps: number;
  stats: BadgeBackStats;
  soundEnabled: boolean;
  hapticsEnabled?: boolean;
  captionsEnabled?: boolean;
  distanceUnit?: DistanceUnit;
  onToggleSound: () => void;
  reducedMotionOverride?: boolean;
  onFirstUnlockSeen?: (tier: MilestoneTier) => void;
  onShareBadge: (badge: PassportBadge) => void;
  onViewInPassport: () => void;
  onClose: () => void;
}

type SequenceStage = 1 | 2 | 3 | 4 | 5;

const STAGE_LABELS: Record<SequenceStage, string> = {
  1: 'Anticipating milestone...',
  2: 'Breaking the seal...',
  3: 'Milestone unlocked!',
  4: 'Inscribing Passport...',
  5: 'Ready to share',
};

export const BadgeUnlockSequence: React.FC<BadgeUnlockSequenceProps> = ({
  badge,
  isReplay = false,
  isCatchUp = false,
  userName,
  totalStamps,
  stats,
  soundEnabled,
  hapticsEnabled = true,
  captionsEnabled = false,
  distanceUnit = 'km',
  onToggleSound,
  reducedMotionOverride = false,
  onFirstUnlockSeen,
  onShareBadge,
  onViewInPassport,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion || reducedMotionOverride);

  const tierConfig = useMemo(
    () => getMilestoneConfigForBadge(badge),
    [badge?.badge_type, badge?.tier]
  );

  const [webglOk] = useState(() => checkWebGLSupport());
  const [use3DFallback, setUse3DFallback] = useState(false);

  const [stage, setStage] = useState<SequenceStage>(1);
  const [inFreezeFrame, setInFreezeFrame] = useState(false);
  const [showSoftFlash, setShowSoftFlash] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const [displayedCount, setDisplayedCount] = useState(0);
  const [nameStamped, setNameStamped] = useState(false);
  const [slottedInPassport, setSlottedInPassport] = useState(false);
  const [legendBonusPop, setLegendBonusPop] = useState(false);
  const [cardSide, setCardSide] = useState<'front' | 'back'>('front');
  const [soundCaption, setSoundCaption] = useState<string>('');
  const [motionBlurPx, setMotionBlurPx] = useState(0);
  const [cssSpinTransform, setCssSpinTransform] = useState({
    rotY: 0,
    rotX: 0,
    scale: 1,
  });
  const [gyroTilt, setGyroTilt] = useState({ x: 0, y: 0 });

  const soundRef = useRef(soundEnabled);
  const hapticsRef = useRef(hapticsEnabled);
  const captionsRef = useRef(captionsEnabled);
  soundRef.current = soundEnabled;
  hapticsRef.current = hapticsEnabled;
  captionsRef.current = captionsEnabled;

  const onFirstUnlockSeenRef = useRef(onFirstUnlockSeen);
  onFirstUnlockSeenRef.current = onFirstUnlockSeen;

  // Randomized ray angles & burst particles per unlock so no two reveals repeat identically
  const revealSeed = useMemo(() => {
    const baseAngle = Math.round(Math.random() * 44 - 22);
    const tierVal = tierConfig?.tier || 1;
    const confettiCount = tierVal === 3 ? 44 : tierVal === 2 ? 30 : 20;
    const palette =
      tierVal === 3
        ? ['#FFD36B', '#FFB300', '#EC4899', '#06B6D4', '#A855F7', '#FFF3C4']
        : tierVal === 2
          ? ['#FFFFFF', '#9FB6CD', '#2358B8', '#60A5FA', '#DCE8F8']
          : ['#F0C28A', '#C98B4B', '#8C5A2B', '#FFE8C8'];

    const particles = Array.from({ length: confettiCount }).map((_, idx) => {
      const angle = (360 / confettiCount) * idx + (Math.random() * 18 - 9);
      const distance = 115 + Math.random() * (tierVal === 3 ? 210 : 145);
      const rad = (angle * Math.PI) / 180;
      return {
        id: idx,
        tx: Math.round(Math.cos(rad) * distance),
        ty: Math.round(Math.sin(rad) * distance),
        color: palette[idx % palette.length],
        size: idx % 3 === 0 ? 9 : 6,
        rotate: Math.round(Math.random() * 360),
        delay: Math.random() * 0.16,
      };
    });

    const rayCount = tierVal === 3 ? 12 : tierVal === 2 ? 6 : 4;
    const rayAngles = Array.from({ length: rayCount }).map(
      (_, idx) => baseAngle + idx * (360 / rayCount)
    );
    return { particles, rayAngles };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badge?.id, tierConfig?.tier]);

  // Device tilt parallax for Stages 4–5
  useEffect(() => {
    if (!badge || !tierConfig || reduceMotion) return;
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return;
    }
    const handleOrientation = (ev: DeviceOrientationEvent) => {
      const beta = typeof ev.beta === 'number' ? ev.beta : 0;
      const gamma = typeof ev.gamma === 'number' ? ev.gamma : 0;
      setGyroTilt({
        x: Math.max(-8, Math.min(8, (beta - 45) * 0.16)),
        y: Math.max(-8, Math.min(8, gamma * 0.18)),
      });
    };
    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [badge, tierConfig, reduceMotion]);

  // Master Stage Timeline (Stages 1 -> 5) synced to cue sheet timestamps
  useEffect(() => {
    if (!badge || !tierConfig) return;
    const { timings, tier, soundBrief } = tierConfig;

    setCardSide('front');
    setUse3DFallback(false);
    setMotionBlurPx(0);
    setSoundCaption('');

    if (reduceMotion) {
      setStage(5);
      setInFreezeFrame(false);
      setShowSoftFlash(false);
      setCanSkip(true);
      setDisplayedCount(tierConfig.threshold);
      setNameStamped(true);
      setSlottedInPassport(true);
      setLegendBonusPop(tier === 3);
      if (captionsRef.current) {
        setSoundCaption(`Unlocked ${tierConfig.name}`);
      }
      triggerBurstHaptics(tier, true, hapticsRef.current);
      if (!isReplay) onFirstUnlockSeenRef.current?.(tier);
      return;
    }

    setStage(1);
    setInFreezeFrame(false);
    setShowSoftFlash(false);
    setCanSkip(false);
    setDisplayedCount(0);
    setNameStamped(false);
    setSlottedInPassport(false);
    setLegendBonusPop(false);

    const timers: number[] = [];
    let counterTimer: number | undefined;
    let cssSpinRaf: number | undefined;

    // Schedule accessibility sound captions synced to exact cue markers
    if (captionsRef.current) {
      soundBrief.cueSheet.forEach((cue) => {
        if (!cue.caption) return;
        timers.push(
          window.setTimeout(() => setSoundCaption(cue.caption || ''), cue.atMs)
        );
      });
    }

    // Stage 1: Anticipation (sub-bass swell + heartbeat haptics)
    triggerAnticipationHaptics(tier, false, hapticsRef.current);
    badgeSoundEngine.playSwell(tier, timings.freezeStartMs, soundRef.current);

    if (isReplay) {
      timers.push(window.setTimeout(() => setCanSkip(true), 1500));
    }

    // Stage 2: Tension
    timers.push(
      window.setTimeout(() => setStage(2), timings.stage1EndMs)
    );

    // 200ms near-silence freeze frame before reveal
    timers.push(
      window.setTimeout(() => setInFreezeFrame(true), timings.freezeStartMs)
    );

    // Stage 3: Burst + 360-degree spin + Doppler whoosh + shockwaves
    timers.push(
      window.setTimeout(() => {
        setInFreezeFrame(false);
        setStage(3);
        setShowSoftFlash(true);
        triggerBurstHaptics(tier, false, hapticsRef.current);
        badgeSoundEngine.playImpactAndChime(tier, soundRef.current);
        badgeSoundEngine.playConfettiSparkle(tier, soundRef.current);
        badgeSoundEngine.startSpinWhoosh(soundRef.current);

        // Photosensitivity-safe soft single flash (<= 140ms)
        timers.push(window.setTimeout(() => setShowSoftFlash(false), 120));

        // Additional shockwave booms per tier
        if (tier >= 2) {
          timers.push(
            window.setTimeout(
              () => badgeSoundEngine.playShockwave(tier, 1, soundRef.current),
              520
            )
          );
        }
        if (tier === 3) {
          timers.push(
            window.setTimeout(
              () => badgeSoundEngine.playShockwave(tier, 2, soundRef.current),
              1120
            )
          );
        }

        // CSS fallback spin driver if WebGL is unavailable
        if (!webglOk) {
          const spinStart = performance.now();
          const stepCss = (now: number) => {
            const elapsed = now - spinStart;
            const sample = sampleSpinRotation(tier, elapsed);
            setCssSpinTransform({
              rotY: (sample.rotYRad * 180) / Math.PI,
              rotX: (sample.rotXRad * 180) / Math.PI,
              scale: sample.dollyFactor,
            });
            setMotionBlurPx(sample.motionBlurPx);
            badgeSoundEngine.updateSpinWhoosh(
              sample.rotYRad,
              sample.angularVelocityRadSec,
              sample.edgeGlintIntensity,
              soundRef.current
            );
            if (elapsed < timings.spinDurationMs) {
              cssSpinRaf = window.requestAnimationFrame(stepCss);
            } else {
              setMotionBlurPx(0);
              badgeSoundEngine.stopSpinWhoosh();
            }
          };
          cssSpinRaf = window.requestAnimationFrame(stepCss);
        }
      }, timings.stage2EndMs)
    );

    // Stage 4: Reward (skip unlocked on first view, ink-press name, ticking stamp counter, ambient bed)
    timers.push(
      window.setTimeout(() => {
        badgeSoundEngine.stopSpinWhoosh();
        setMotionBlurPx(0);
        setStage(4);
        setCanSkip(true);
        setNameStamped(true);
        badgeSoundEngine.playInkPress(soundRef.current);
        badgeSoundEngine.startAmbientBed(tier, soundRef.current);

        const totalSteps = tier === 3 ? 28 : tier === 2 ? 22 : 16;
        const stepMs = Math.max(36, Math.floor(timings.counterDurationMs / totalSteps));
        let step = 0;
        counterTimer = window.setInterval(() => {
          step += 1;
          const ratio = Math.min(1, step / totalSteps);
          setDisplayedCount(Math.round(ratio * tierConfig.threshold));
          badgeSoundEngine.playCounterTick(tier, ratio, soundRef.current);
          if (step >= totalSteps && counterTimer !== undefined) {
            window.clearInterval(counterTimer);
          }
        }, stepMs);

        timers.push(
          window.setTimeout(
            () => setSlottedInPassport(true),
            Math.max(420, timings.stage4EndMs - timings.stage3EndMs - 600)
          )
        );
        if (tier === 3) {
          timers.push(
            window.setTimeout(
              () => setLegendBonusPop(true),
              Math.max(650, timings.stage4EndMs - timings.stage3EndMs - 340)
            )
          );
        }
      }, timings.stage3EndMs)
    );

    // Stage 5: Pride & Share
    timers.push(
      window.setTimeout(() => {
        setStage(5);
        setDisplayedCount(tierConfig.threshold);
        if (!isReplay) onFirstUnlockSeenRef.current?.(tier);
      }, timings.stage4EndMs)
    );

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      if (counterTimer !== undefined) window.clearInterval(counterTimer);
      if (cssSpinRaf !== undefined) window.cancelAnimationFrame(cssSpinRaf);
      badgeSoundEngine.stopAllRevealAudio();
    };
  }, [badge?.id, tierConfig, reduceMotion, isReplay, webglOk]);

  const handleClose = () => {
    badgeSoundEngine.stopAllRevealAudio();
    onClose();
  };

  const handleSkipToEnd = () => {
    if (!canSkip || !tierConfig) return;
    badgeSoundEngine.stopSpinWhoosh();
    setInFreezeFrame(false);
    setShowSoftFlash(false);
    setMotionBlurPx(0);
    setDisplayedCount(tierConfig.threshold);
    setNameStamped(true);
    setSlottedInPassport(true);
    setLegendBonusPop(tierConfig.tier === 3);
    setStage(5);
    if (!isReplay) onFirstUnlockSeenRef.current?.(tierConfig.tier);
  };

  const { tier, name, subtitle, threshold, palette } =
    tierConfig ?? getMilestoneConfigByTier(1);

  const show3DSpinNow =
    stage === 3 && !reduceMotion && webglOk && !use3DFallback;

  return (
    <AnimatePresence>
      {badge && tierConfig && (
        <motion.div
          key={badge.id}
          role="dialog"
          aria-modal="true"
          aria-label={`Badge unlocked: ${name}, ${threshold} stamps`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[65] flex flex-col items-center justify-center p-4 overflow-hidden select-none"
          style={{
            background:
              tier === 3
                ? 'radial-gradient(circle at 50% 42%, rgba(88, 36, 158, 0.42), rgba(4, 4, 10, 0.98) 65%)'
                : tier === 2
                  ? 'radial-gradient(circle at 50% 42%, rgba(35, 88, 184, 0.36), rgba(4, 10, 24, 0.97) 65%)'
                  : 'radial-gradient(circle at 50% 42%, rgba(140, 90, 43, 0.34), rgba(16, 9, 5, 0.97) 65%)',
          }}
        >
          {/* Screen Reader Live Announcement */}
          <div className="sr-only" aria-live="assertive">
            {stage >= 3
              ? `Badge unlocked: ${name}, ${threshold} stamps.`
              : STAGE_LABELS[stage]}
          </div>

          {/* 200ms Near-Silence Freeze Frame Dimmer */}
          {inFreezeFrame && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-black/55 z-40 transition-opacity duration-100"
            />
          )}

          {/* Photosensitivity-safe soft single flash */}
          {showSoftFlash && !reduceMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-50"
              style={{
                background:
                  tier === 3
                    ? 'radial-gradient(circle, rgba(255,243,196,0.58), rgba(255,211,107,0.18), transparent 72%)'
                    : tier === 2
                      ? 'radial-gradient(circle, rgba(255,255,255,0.52), rgba(96,165,250,0.18), transparent 72%)'
                      : 'radial-gradient(circle, rgba(255,232,200,0.48), transparent 72%)',
              }}
            />
          )}

          {/* Expanding Light Rays & Shockwave Rings (Stage 3+) */}
          {stage >= 3 && !reduceMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
            >
              {revealSeed.rayAngles.map((deg, idx) => (
                <div
                  key={idx}
                  className="absolute w-[3px] h-[95vh] opacity-25"
                  style={{
                    transform: `rotate(${deg}deg)`,
                    background: `linear-gradient(to bottom, transparent, ${palette.highlight}, transparent)`,
                  }}
                />
              ))}
              {Array.from({ length: tierConfig.timings.shockwaves }).map((_, idx) => (
                <motion.div
                  key={idx}
                  initial={{ scale: 0.25, opacity: 0.85 }}
                  animate={{ scale: 3.1 + idx * 0.45, opacity: 0 }}
                  transition={{
                    duration: 1.05 + idx * 0.24,
                    delay: idx * 0.22,
                    ease: 'easeOut',
                  }}
                  className="absolute w-44 h-44 rounded-full border-2"
                  style={{ borderColor: palette.primary }}
                />
              ))}
              {revealSeed.particles.map((p) => (
                <motion.span
                  key={p.id}
                  initial={{ x: 0, y: 0, opacity: 1, scale: 0.5, rotate: 0 }}
                  animate={{
                    x: p.tx,
                    y: p.ty,
                    opacity: 0,
                    scale: 1.15,
                    rotate: p.rotate,
                  }}
                  transition={{
                    duration: tier === 3 ? 1.7 : 1.25,
                    delay: p.delay,
                    ease: 'easeOut',
                  }}
                  className="absolute rounded-xs"
                  style={{
                    width: p.size,
                    height: p.size,
                    backgroundColor: p.color,
                    boxShadow: `0 0 8px ${p.color}`,
                  }}
                />
              ))}
            </div>
          )}

          {/* Top Controls: Sound Toggle + Skip */}
          <div className="absolute top-4 inset-x-4 flex items-center justify-between z-50">
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute reveal sound' : 'Unmute reveal sound'}
              className="h-10 px-3.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>

            {canSkip && stage < 5 && (
              <button
                type="button"
                onClick={handleSkipToEnd}
                className="h-9 px-4 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold cursor-pointer"
              >
                Tap to skip
              </button>
            )}
          </div>

          {/* Center Hero Stage */}
          <div className="relative z-20 flex flex-col items-center gap-4 max-w-md w-full">
            {isCatchUp && stage >= 4 && (
              <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-amber-200/90">
                Milestone Catch-Up Reward
              </p>
            )}

            {/* Stage 1 & 2: Sealed Silhouette + Progress Ring */}
            {stage <= 2 && (
              <motion.div
                initial={{ y: 46, opacity: 0 }}
                animate={
                  stage === 2 && !inFreezeFrame
                    ? { y: 0, opacity: 1, x: [0, -3, 3, -2, 2, 0] }
                    : { y: 0, opacity: 1, x: 0 }
                }
                transition={
                  stage === 2
                    ? { duration: 0.45, repeat: Infinity }
                    : { duration: 0.65, ease: 'easeOut' }
                }
                className="relative w-[260px] h-[370px] rounded-[26px] p-[10px] overflow-hidden"
                style={{
                  background: `linear-gradient(145deg, ${palette.highlight}66, ${palette.deep})`,
                  boxShadow:
                    stage === 2
                      ? `0 0 60px ${palette.glow}, 0 24px 50px rgba(0,0,0,0.85)`
                      : '0 20px 44px rgba(0,0,0,0.8)',
                }}
              >
                <div className="relative h-full w-full rounded-[16px] bg-[#0B0B10] flex flex-col items-center justify-center gap-4 overflow-hidden">
                  {/* Light cracks spreading in Stage 2 */}
                  {stage === 2 && (
                    <svg
                      viewBox="0 0 200 280"
                      className="absolute inset-0 w-full h-full opacity-90 pointer-events-none"
                      aria-hidden="true"
                    >
                      <polyline
                        points="100,12 92,78 124,132 82,196 112,268"
                        fill="none"
                        stroke={palette.highlight}
                        strokeWidth="2.5"
                        style={{ filter: `drop-shadow(0 0 8px ${palette.primary})` }}
                      />
                      <polyline
                        points="124,132 168,108"
                        fill="none"
                        stroke={palette.highlight}
                        strokeWidth="1.6"
                      />
                      <polyline
                        points="92,78 44,104"
                        fill="none"
                        stroke={palette.highlight}
                        strokeWidth="1.6"
                      />
                    </svg>
                  )}

                  <Lock size={34} style={{ color: palette.highlight }} />
                  <p
                    className="font-cinzel text-lg tracking-[0.2em] font-bold"
                    style={{ color: palette.highlight }}
                  >
                    {name}
                  </p>
                  <p className="text-xs text-white/75 tabular-nums">
                    {totalStamps} / {threshold} stamps
                  </p>
                </div>
              </motion.div>
            )}

            {/* Stage 3: Real Three.js PBR 360-degree Card Spin (with CSS 3D fallback) */}
            {stage === 3 && (
              <div
                className="flex items-center justify-center"
                style={{
                  filter:
                    motionBlurPx > 0.2
                      ? `blur(${motionBlurPx.toFixed(2)}px)`
                      : undefined,
                }}
              >
                {show3DSpinNow ? (
                  <Suspense
                    fallback={
                      <div className="w-[270px] sm:w-[300px]">
                        <BadgeCard
                          tier={tier}
                          count={threshold}
                          unlockedAt={badge.unlocked_at}
                          serial={badge.serial_number}
                          state="unlocked"
                          userName={userName}
                          stats={stats}
                          flippable={false}
                          reducedMotion={reduceMotion}
                        />
                      </div>
                    }
                  >
                    <LazyBadgeCard3DCanvas
                      tier={tier}
                      userName={userName}
                      unlockedAt={badge.unlocked_at}
                      serial={badge.serial_number || 'No. 000000'}
                      stats={stats}
                      onSpinTelemetry={(s) => {
                        setMotionBlurPx(s.motionBlurPx);
                        badgeSoundEngine.updateSpinWhoosh(
                          s.rotYRad,
                          s.angularVelocityRadSec,
                          s.edgeGlintIntensity,
                          soundRef.current
                        );
                      }}
                      onSpinComplete={() => {
                        badgeSoundEngine.stopSpinWhoosh();
                        setMotionBlurPx(0);
                      }}
                      onWebGLFallback={() => setUse3DFallback(true)}
                    />
                  </Suspense>
                ) : (
                  <div
                    className="w-[270px] sm:w-[300px]"
                    style={{
                      perspective: '1200px',
                      transform: `scale(${cssSpinTransform.scale}) rotateY(${cssSpinTransform.rotY}deg) rotateX(${cssSpinTransform.rotX}deg)`,
                      transformStyle: 'preserve-3d',
                    }}
                  >
                    <BadgeCard
                      tier={tier}
                      count={threshold}
                      unlockedAt={badge.unlocked_at}
                      serial={badge.serial_number}
                      state="unlocked"
                      userName={userName}
                      stats={stats}
                      distanceUnit={distanceUnit}
                      flippable={false}
                      reducedMotion={reduceMotion}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Stages 4 & 5: Razor-Sharp Interactive Collectible Card */}
            {stage >= 4 && (
              <motion.div
                initial={reduceMotion ? { opacity: 0 } : { scale: 0.94, opacity: 0.9 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="w-[274px] sm:w-[306px]"
              >
                <BadgeCard
                  tier={tier}
                  count={displayedCount || threshold}
                  unlockedAt={badge.unlocked_at}
                  serial={badge.serial_number}
                  state="unlocked"
                  side={cardSide}
                  onSideChange={setCardSide}
                  userName={userName}
                  stats={stats}
                  distanceUnit={distanceUnit}
                  flippable
                  reducedMotion={reduceMotion}
                  gyroTilt={gyroTilt}
                  showNewRibbon={!isReplay}
                  onShareBadge={() => onShareBadge(badge)}
                />
              </motion.div>
            )}

            {/* Stage 4/5 Reward Metadata & Ink-Press Title */}
            {stage >= 4 && (
              <div className="text-center space-y-1">
                <h2
                  className={`font-cinzel text-2xl font-extrabold tracking-[0.2em] ${
                    nameStamped && !reduceMotion ? 'karvaan-badge-ink-press' : ''
                  }`}
                  style={{ color: palette.highlight }}
                >
                  {name}
                </h2>
                <p className="text-xs font-semibold tracking-[0.18em] text-white/85 tabular-nums">
                  {displayedCount} / {threshold} STAMPS · {subtitle}
                </p>
                {slottedInPassport && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300">
                    <Check size={13} />
                    <span>Slotted into your Karvaan Passport</span>
                  </p>
                )}
              </div>
            )}

            {/* Legend Tier Bonus Surprise */}
            {tier === 3 && legendBonusPop && (
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className="rounded-2xl border border-[#FFD36B]/55 bg-[#1B1303]/85 px-4 py-2.5 text-center shadow-[0_0_28px_rgba(255,200,72,0.3)]"
              >
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FFE48B]">
                  <Gift size={14} />
                  <span>Bonus Unlocked: Legendary Gold Seal &amp; Frame</span>
                </p>
              </motion.div>
            )}

            {/* Stage 5 CTAs */}
            {stage >= 5 && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onShareBadge(badge)}
                  className="spring-tap h-10 px-5 rounded-full bg-[#FF7A1A] hover:bg-[#E5680D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 size={14} />
                  <span>Share my card</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCardSide((prev) => (prev === 'front' ? 'back' : 'front'))
                  }
                  className="spring-tap h-10 px-4 rounded-full bg-white/12 hover:bg-white/22 border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCw size={13} />
                  <span>{cardSide === 'front' ? 'See my stats' : 'Show front'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    badgeSoundEngine.stopAllRevealAudio();
                    onViewInPassport();
                  }}
                  className="spring-tap h-10 px-4 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen size={13} />
                  <span>View in Passport</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="spring-tap h-10 px-4 rounded-full text-white/75 hover:text-white text-xs font-semibold cursor-pointer"
                >
                  Continue
                </button>
              </div>
            )}

            {/* Accessibility Live Sound Caption */}
            {captionsEnabled && soundCaption && (
              <p
                className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-white/75 italic"
                aria-live="polite"
              >
                <Sparkles size={12} style={{ color: palette.highlight }} />
                <span>[{soundCaption}]</span>
              </p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
