import {
  Camera,
  Check,
  MapPin,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PassportStamp } from '../types/karvaan';
import { formatStampDate, triggerStampHaptic } from '../utils/passportUtils';
import { Stamp } from './Stamp';

interface StampCheckInOverlayProps {
  open: boolean;
  stamp: PassportStamp | null;
  reducedMotionOverride?: boolean;
  onSaveToPassport: (
    stamp: PassportStamp,
    extra: { note: string; photo_url?: string }
  ) => void;
  onShare: (stamp: PassportStamp, note: string) => void;
  onClose: () => void;
}

interface ConfettiParticle {
  id: number;
  dx: number;
  dy: number;
  endY: number;
  rotateStart: number;
  rotateEnd: number;
  width: number;
  height: number;
  color: string;
  shape: 'ribbon' | 'circle' | 'diamond';
  delay: number;
  duration: number;
}

export const StampCheckInOverlay: React.FC<StampCheckInOverlayProps> = ({
  open,
  stamp,
  reducedMotionOverride = false,
  onSaveToPassport,
  onShare,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion || reducedMotionOverride);
  const [note, setNote] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | undefined>(
    undefined
  );
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [burstKey, setBurstKey] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && stamp) {
      setNote(stamp.note || '');
      setPhotoPreview(stamp.photo_url);
      setShareFeedback(null);
      setPhotoError(null);
      setBurstKey((prev) => prev + 1);
      triggerStampHaptic(reduceMotion);
    }
  }, [open, stamp, reduceMotion]);

  const confettiParticles = useMemo<ConfettiParticle[]>(() => {
    if (!open || !stamp || reduceMotion) return [];
    const palette =
      stamp.rarity === 'rare'
        ? ['#F59E0B', '#FFD36B', '#EA580C', '#D97706', '#16A34A', '#FFF3C4']
        : ['#EA580C', '#F59E0B', '#16A34A', '#2563EB', '#E11D48', '#FBBF24'];
    const count = stamp.rarity === 'rare' ? 32 : 26;
    const shapes: ConfettiParticle['shape'][] = ['ribbon', 'circle', 'diamond'];

    return Array.from({ length: count }).map((_, idx) => {
      const baseAngle = (360 / count) * idx;
      const jitter = ((idx * 37) % 19) - 9;
      const angleRad = ((baseAngle + jitter) * Math.PI) / 180;
      const distance = 86 + ((idx * 53) % 88);
      const dx = Math.round(Math.cos(angleRad) * distance);
      const dy = Math.round(Math.sin(angleRad) * distance);
      const gravityDrop = 28 + ((idx * 23) % 34);
      const shape = shapes[idx % shapes.length];

      return {
        id: idx,
        dx,
        dy,
        endY: dy + gravityDrop,
        rotateStart: (idx * 41) % 180,
        rotateEnd: ((idx * 97) % 540) + 180,
        width: shape === 'ribbon' ? 9 : 7,
        height: shape === 'ribbon' ? 5 : 7,
        color: palette[idx % palette.length],
        shape,
        delay: 0.14 + (idx % 6) * 0.02,
        duration: 0.85 + (idx % 5) * 0.09,
      };
    });
  }, [open, stamp, reduceMotion, burstKey]);

  const handlePhotoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose a valid image file.');
      return;
    }
    setPhotoError(null);
    const reader = new FileReader();
    reader.onerror = () => {
      setPhotoError('Could not read the selected image.');
    };
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setPhotoError('Could not read the selected image.');
        return;
      }
      const img = new Image();
      img.onerror = () => {
        setPhotoError('Unsupported or corrupted image file.');
      };
      img.onload = () => {
        try {
          const maxSide = 480;
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const w = Math.max(120, Math.round(img.width * scale));
          const h = Math.max(120, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setPhotoError('Unable to process image in this browser.');
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          setPhotoPreview(canvas.toDataURL('image/jpeg', 0.78));
        } catch {
          setPhotoError('Could not process this image.');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  return (
    <AnimatePresence>
      {open && stamp && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Passport stamp earned for ${stamp.place_name}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.22 }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
        >
          <motion.div
            initial={
              reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.88, y: 20 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.94, y: 12 }
            }
            transition={
              reduceMotion
                ? { duration: 0.14 }
                : {
                    type: 'spring',
                    stiffness: 320,
                    damping: 26,
                    mass: 0.9,
                  }
            }
            className="relative w-full max-w-md rounded-3xl bg-[#FBF5E9] text-[#1D1B19] border border-[#E0C0B1] shadow-2xl p-6 space-y-5 my-auto"
          >
            <button
              type="button"
              aria-label="Close check-in overlay"
              onClick={onClose}
              className="absolute top-4 right-4 z-20 w-11 h-11 rounded-full bg-white/80 hover:bg-white flex items-center justify-center text-[#584236] cursor-pointer transition-colors"
            >
              <X size={18} />
            </button>

            <div className="text-center space-y-1 pt-1">
              <p className="text-[12px] font-semibold text-[#9C4500] tracking-wide">
                {stamp.rarity === 'rare'
                  ? `Rare Stamp Unlocked · ${stamp.rarity_title}`
                  : 'Checked In · Stamp Earned'}
              </p>
              <h2 className="font-display text-2xl font-extrabold text-[#1D1B19] leading-tight">
                {stamp.place_name}
              </h2>
              <p className="text-[13px] text-[#584236] flex items-center justify-center gap-1.5">
                <MapPin size={14} className="text-[#EA580C]" />
                <span>{stamp.city}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatStampDate(stamp.timestamp)}
                </span>
              </p>
            </div>

            {/* Animated Ink Stamp Drop + Celebratory Confetti Particle Burst */}
            <div className="relative flex flex-col items-center justify-center py-2 overflow-visible">
              <div className="relative flex items-center justify-center overflow-visible">
                {/* Soft radial shockwave ring on stamp impact */}
                {!reduceMotion && (
                  <motion.span
                    key={`halo-${burstKey}`}
                    aria-hidden="true"
                    initial={{ scale: 0.65, opacity: 0 }}
                    animate={{
                      scale: [0.65, 1.35, 1.65],
                      opacity: [0, 0.5, 0],
                    }}
                    transition={{
                      duration: 0.65,
                      delay: 0.16,
                      ease: 'easeOut',
                    }}
                    className="pointer-events-none absolute w-32 h-32 rounded-full border-2"
                    style={{
                      borderColor:
                        stamp.rarity === 'rare' ? '#F59E0B' : '#EA580C',
                    }}
                  />
                )}

                {/* Celebratory confetti particle burst */}
                {!reduceMotion && confettiParticles.length > 0 && (
                  <div
                    key={`confetti-${burstKey}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible z-10"
                  >
                    {confettiParticles.map((p) => (
                      <motion.span
                        key={p.id}
                        initial={{
                          x: 0,
                          y: 0,
                          scale: 0.3,
                          opacity: 0,
                          rotate: p.rotateStart,
                        }}
                        animate={{
                          x: [0, p.dx * 0.85, p.dx],
                          y: [0, p.dy, p.endY],
                          scale: [0.3, 1.15, 0.75],
                          opacity: [0, 1, 1, 0],
                          rotate: p.rotateEnd,
                        }}
                        transition={{
                          duration: p.duration,
                          delay: p.delay,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="absolute will-change-transform"
                        style={{
                          width: `${p.width}px`,
                          height: `${p.height}px`,
                          backgroundColor: p.color,
                          borderRadius:
                            p.shape === 'circle'
                              ? '9999px'
                              : p.shape === 'ribbon'
                                ? '2px'
                                : '1px',
                          clipPath:
                            p.shape === 'diamond'
                              ? 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)'
                              : undefined,
                        }}
                      />
                    ))}
                  </div>
                )}

                <motion.div
                  key={`stamp-drop-${burstKey}`}
                  initial={
                    reduceMotion
                      ? { opacity: 0 }
                      : { scale: 1.55, opacity: 0, y: -32, rotate: -6 }
                  }
                  animate={{ scale: 1, opacity: 1, y: 0, rotate: 0 }}
                  transition={
                    reduceMotion
                      ? { duration: 0.15 }
                      : {
                          type: 'spring',
                          stiffness: 360,
                          damping: 20,
                          mass: 0.85,
                          delay: 0.08,
                        }
                  }
                  className="relative z-10"
                >
                  <Stamp
                    shape={stamp.stamp_type}
                    color={stamp.category}
                    rarity={stamp.rarity}
                    category={stamp.category}
                    rotation={stamp.rotation}
                    size="lg"
                    text={{
                      placeName: stamp.place_name,
                      city: stamp.city,
                      date: formatStampDate(stamp.timestamp),
                      rarityTitle: stamp.rarity_title,
                      verified: stamp.verified,
                    }}
                  />
                </motion.div>
              </div>

              <div className="mt-2 flex items-center gap-1.5 text-[12px] font-semibold">
                {stamp.verified ? (
                  <span className="inline-flex items-center gap-1 text-[#15803D]">
                    <ShieldCheck size={15} />
                    <span>GPS Verified (within 150m)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#78716C]">
                    <ShieldAlert size={15} />
                    <span>Manual Check-in · Unverified</span>
                  </span>
                )}
                {stamp.rarity === 'rare' && (
                  <span className="inline-flex items-center gap-1 text-[#B45309] ml-2">
                    <Sparkles size={14} />
                    <span>Gold Foil</span>
                  </span>
                )}
              </div>
            </div>

            {/* Quick Note & Optional Photo Attachment */}
            <div className="space-y-2.5 bg-white/80 rounded-2xl p-3.5 border border-[#E0C0B1]/55">
              <label
                htmlFor="stamp-memory-note"
                className="block text-[12px] font-semibold text-[#584236]"
              >
                Memory Note (optional)
              </label>
              <textarea
                id="stamp-memory-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Favorite dish, sunrise view, or quick memory..."
                className="w-full rounded-xl bg-[#FEF8F4] px-3 py-2 text-[13px] text-[#1D1B19] placeholder:text-[#8C7264] border border-[#E0C0B1]/60 focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
              />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full bg-[#FEF8F4] hover:bg-[#F3EDE9] border border-[#E0C0B1]/70 text-[12px] font-semibold text-[#584236] cursor-pointer"
                >
                  <Camera size={14} className="text-[#EA580C]" />
                  <span>{photoPreview ? 'Change Photo' : 'Add Photo'}</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoPick}
                  className="hidden"
                />
                {photoPreview && (
                  <img
                    src={photoPreview}
                    alt="Memory attachment preview"
                    className="w-10 h-10 rounded-lg object-cover border border-[#E0C0B1]"
                  />
                )}
              </div>
              {photoError && (
                <p role="alert" className="text-[11px] font-medium text-[#93000a]">
                  {photoError}
                </p>
              )}
            </div>

            {shareFeedback && (
              <p
                role="status"
                className="text-center text-[12px] font-semibold text-[#15803D]"
              >
                {shareFeedback}
              </p>
            )}

            {/* Action Buttons: Add to Passport & Share */}
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  onShare(stamp, note);
                  setShareFeedback('Stamp summary ready to share!');
                }}
                className="h-12 px-5 rounded-full bg-white hover:bg-[#F3EDE9] border border-[#E0C0B1] text-[#1D1B19] text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.97]"
              >
                <Share2 size={16} />
                <span>Share</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onSaveToPassport(stamp, {
                    note: note.trim(),
                    photo_url: photoPreview,
                  })
                }
                className="flex-1 h-12 px-5 rounded-full bg-[#EA580C] hover:bg-[#C2410C] text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 shadow-md cursor-pointer transition-transform active:scale-[0.97]"
              >
                <Check size={17} strokeWidth={2.5} />
                <span>Add to Passport</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
