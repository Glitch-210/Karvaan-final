import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import React, { useEffect, useRef, useState } from 'react';
import { DESTINATIONS } from '../data/karvaanData';
import { auth, formatAuthError, googleProvider } from '../firebase';
import { SafeImage } from './SafeImage';

interface WelcomeAuthScreenProps {
  onSkipToDiscover: () => void;
  onStartQuizGuest: () => void;
}

const CAROUSEL_SLIDES = [
  DESTINATIONS.find((d) => d.id === 'spiti')!,
  DESTINATIONS.find((d) => d.id === 'hampi')!,
  DESTINATIONS.find((d) => d.id === 'kerala')!,
];

export const WelcomeAuthScreen: React.FC<WelcomeAuthScreenProps> = ({
  onSkipToDiscover,
  onStartQuizGuest,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [authMode, setAuthMode] = useState<'menu' | 'email'>('menu');
  const [emailAction, setEmailAction] = useState<'signin' | 'signup'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => {
        const next = (prev + 1) % CAROUSEL_SLIDES.length;
        if (trackRef.current) {
          trackRef.current.scrollTo({
            left: next * trackRef.current.clientWidth,
            behavior: 'smooth',
          });
        }
        return next;
      });
    }, 5200);
    return () => window.clearInterval(timer);
  }, []);

  const goToSlide = (idx: number) => {
    setSlideIndex(idx);
    if (trackRef.current) {
      trackRef.current.scrollTo({
        left: idx * trackRef.current.clientWidth,
        behavior: 'smooth',
      });
    }
  };

  const handleTrackScroll = () => {
    if (!trackRef.current) return;
    const width = trackRef.current.clientWidth;
    if (width > 0) {
      const idx = Math.round(trackRef.current.scrollLeft / width);
      if (idx !== slideIndex && idx >= 0 && idx < CAROUSEL_SLIDES.length) {
        setSlideIndex(idx);
      }
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (emailAction === 'signup' && !name.trim()) {
      setErrorMsg('Please enter your name to create an account.');
      return;
    }

    setLoading(true);
    try {
      if (emailAction === 'signin') {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      } else {
        const cred = await createUserWithEmailAndPassword(
          auth,
          trimmedEmail,
          password
        );
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
        }
      }
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f9f2ef] flex items-center justify-center md:p-8">
      <main className="relative w-full max-w-[430px] md:max-w-5xl min-h-screen md:min-h-[680px] bg-white overflow-hidden flex flex-col md:grid md:grid-cols-12 shadow-2xl md:rounded-[32px]">
        {/* Left / Top Brand + Carousel Showcase */}
        <div className="md:col-span-7 flex flex-col justify-between bg-[#fef8f4] md:p-8 flex-1 min-h-0">
          {/* Top Brand Header */}
          <header className="px-5 md:px-0 pt-10 md:pt-2 pb-4 flex flex-col items-center md:items-start text-center md:text-left z-10">
            <div className="flex items-center gap-2.5 mb-1">
              <span className="w-8 h-8 rounded-full bg-[#ff7a1a] flex items-center justify-center text-white shadow-sm">
                <span className="material-symbols-outlined material-symbols-filled text-lg">
                  explore
                </span>
              </span>
              <h1 className="font-display text-[32px] leading-[38px] font-extrabold tracking-tight text-[#1d1b19]">
                Karvaan
              </h1>
            </div>
            <p className="text-[15px] text-[#584236]">
              The Travel App That Knows You
            </p>
          </header>

          {/* Full-Bleed Rounded-3xl Welcome Carousel */}
          <section
            aria-label="Featured India Destinations"
            className="relative flex-1 px-5 md:px-0 pb-4 md:pb-0 flex flex-col min-h-[360px] md:min-h-[480px]"
          >
            <div className="relative w-full h-full flex-1 rounded-3xl overflow-hidden shadow-lg bg-[#f9f2ef] group">
              <div
                ref={trackRef}
                onScroll={handleTrackScroll}
                className="flex w-full h-full overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar"
              >
                {CAROUSEL_SLIDES.map((slide) => (
                  <div
                    key={slide.id}
                    className="w-full h-full min-h-[360px] flex-shrink-0 snap-center relative"
                  >
                    <SafeImage
                      src={slide.heroImage}
                      alt={`${slide.name}, ${slide.state}`}
                      fallbackLabel={slide.name}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1d1b19]/85 via-[#1d1b19]/15 to-transparent" />
                    <div className="absolute bottom-9 left-5 right-5 text-white">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#ffdbca] mb-1.5">
                        <span className="material-symbols-outlined material-symbols-filled text-sm">
                          {slide.carouselIcon}
                        </span>
                        {slide.state}
                      </span>
                      <h2 className="font-display text-2xl font-bold leading-tight">
                        {slide.name}
                      </h2>
                      <p className="text-[13px] text-white/90 mt-1">
                        {slide.carouselTagline}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop prev/next controls */}
              <button
                type="button"
                aria-label="Previous destination"
                onClick={() =>
                  goToSlide(
                    (slideIndex - 1 + CAROUSEL_SLIDES.length) %
                      CAROUSEL_SLIDES.length
                  )
                }
                className="hidden md:flex opacity-0 group-hover:opacity-100 transition-opacity absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/85 backdrop-blur-md items-center justify-center text-[#1d1b19] shadow cursor-pointer"
              >
                <span className="material-symbols-outlined">chevron_left</span>
              </button>
              <button
                type="button"
                aria-label="Next destination"
                onClick={() =>
                  goToSlide((slideIndex + 1) % CAROUSEL_SLIDES.length)
                }
                className="hidden md:flex opacity-0 group-hover:opacity-100 transition-opacity absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/85 backdrop-blur-md items-center justify-center text-[#1d1b19] shadow cursor-pointer"
              >
                <span className="material-symbols-outlined">chevron_right</span>
              </button>

              {/* Pagination Dots */}
              <div
                aria-label="Carousel pagination"
                role="tablist"
                className="absolute bottom-3.5 left-0 right-0 flex justify-center items-center gap-2 z-10"
              >
                {CAROUSEL_SLIDES.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={`Slide ${idx + 1}: ${slide.name}`}
                    onClick={() => goToSlide(idx)}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      slideIndex === idx
                        ? 'w-6 bg-[#ff7a1a]'
                        : 'w-1.5 bg-white/60 hover:bg-white/90'
                    }`}
                  />
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Right / Bottom Frosted-Glass Auth Sheet */}
        <section className="md:col-span-5 relative z-20 bg-white/90 backdrop-blur-xl rounded-t-3xl md:rounded-none px-5 md:px-10 pt-6 pb-8 md:py-12 shadow-[0_-12px_32px_rgba(29,27,25,0.06)] md:shadow-none md:border-l md:border-[#e0c0b1]/30 flex flex-col justify-center">
          {/* Subtle Drag Handle (Mobile) */}
          <div className="w-9 h-1 rounded-full bg-[#e0c0b1]/60 mx-auto mb-5 md:hidden" />

          <div className="hidden md:block mb-7">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#9c4500] mb-1">
              Begin your journey
            </p>
            <h2 className="font-display text-2xl font-bold text-[#1d1b19]">
              Find your travel archetype in 60 seconds
            </h2>
            <p className="text-sm text-[#584236] mt-2 leading-relaxed">
              10 quick questions to match you with offbeat Indian routes, live
              itineraries, and travel tribes.
            </p>
          </div>

          {authMode === 'menu' && (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  void handleGoogleLogin();
                }}
                className="spring-tap w-full h-12 rounded-full bg-white text-[#1d1b19] border border-[#e0c0b1]/60 font-semibold text-[15px] flex items-center justify-center gap-2.5 shadow-sm hover:bg-[#f9f2ef] disabled:opacity-60 cursor-pointer"
              >
                <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24">
                  <path
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    fill="#EA4335"
                  />
                </svg>
                <span>
                  {loading ? 'Connecting...' : 'Continue with Google'}
                </span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setErrorMsg('');
                  setAuthMode('email');
                }}
                className="spring-tap w-full h-12 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-60 text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <span className="material-symbols-outlined text-xl">mail</span>
                <span>Continue with Email</span>
              </button>

              <button
                type="button"
                onClick={onStartQuizGuest}
                className="spring-tap w-full h-12 rounded-full bg-[#ffdbca] hover:bg-[#ffb68e]/60 text-[#9c4500] font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-xl">
                  psychology
                </span>
                <span>Take Vibe Quiz First</span>
              </button>

              {errorMsg && (
                <p
                  role="alert"
                  className="text-xs font-medium text-[#ba1a1a] bg-[#ffdad6]/50 px-3 py-2 rounded-xl"
                >
                  {errorMsg}
                </p>
              )}

              <button
                type="button"
                onClick={onSkipToDiscover}
                className="mt-1 py-2 text-xs font-semibold text-[#584236] hover:text-[#9c4500] transition-colors cursor-pointer"
              >
                Explore destinations without signing in →
              </button>
            </div>
          )}

          {authMode === 'email' && (
            <form onSubmit={handleEmailSubmit} className="flex flex-col gap-3">
              <div className="flex items-center justify-between mb-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('menu');
                    setErrorMsg('');
                  }}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-[#584236] hover:text-[#1d1b19] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">
                    arrow_back
                  </span>
                  Back
                </button>
                <div className="flex gap-1 p-0.5 rounded-full bg-[#f9f2ef]">
                  <button
                    type="button"
                    onClick={() => {
                      setEmailAction('signup');
                      setErrorMsg('');
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                      emailAction === 'signup'
                        ? 'bg-white text-[#9c4500] shadow-sm'
                        : 'text-[#584236]'
                    }`}
                  >
                    Sign Up
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailAction('signin');
                      setErrorMsg('');
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                      emailAction === 'signin'
                        ? 'bg-white text-[#9c4500] shadow-sm'
                        : 'text-[#584236]'
                    }`}
                  >
                    Sign In
                  </button>
                </div>
              </div>

              {emailAction === 'signup' && (
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name (e.g. Rohan)"
                  maxLength={80}
                  className="w-full h-12 px-4 rounded-2xl bg-[#f9f2ef] text-[#1d1b19] placeholder:text-[#8c7264] text-sm border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
                />
              )}
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                maxLength={160}
                autoFocus
                className="w-full h-12 px-4 rounded-2xl bg-[#f9f2ef] text-[#1d1b19] placeholder:text-[#8c7264] text-sm border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 characters)"
                minLength={6}
                className="w-full h-12 px-4 rounded-2xl bg-[#f9f2ef] text-[#1d1b19] placeholder:text-[#8c7264] text-sm border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
              />
              {errorMsg && (
                <p
                  className="text-xs font-medium text-[#ba1a1a] bg-[#ffdad6]/50 px-3 py-2 rounded-xl"
                  role="alert"
                >
                  {errorMsg}
                </p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="spring-tap w-full h-12 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-60 text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <span>
                  {loading
                    ? 'Please wait...'
                    : emailAction === 'signup'
                      ? 'Create Account & Continue'
                      : 'Sign In'}
                </span>
                <span className="material-symbols-outlined text-lg">
                  arrow_forward
                </span>
              </button>
            </form>
          )}

          {/* Subtle Terms Text */}
          <p className="text-[13px] text-[#584236] text-center mt-5 px-2 leading-relaxed">
            By continuing, you agree to Karvaan&apos;s{' '}
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="font-semibold text-[#9c4500] underline underline-offset-2 cursor-pointer"
            >
              Terms of Service
            </button>{' '}
            and{' '}
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="font-semibold text-[#9c4500] underline underline-offset-2 cursor-pointer"
            >
              Privacy Policy
            </button>
            .
          </p>
        </section>
      </main>

      {legalModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-5"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#1d1b19]">
                {legalModal === 'terms'
                  ? 'Karvaan Terms of Service'
                  : 'Karvaan Privacy Policy'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="w-9 h-9 rounded-full bg-[#f9f2ef] flex items-center justify-center text-[#584236] cursor-pointer"
                aria-label="Close"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
            <p className="text-sm text-[#584236] leading-relaxed">
              {legalModal === 'terms'
                ? 'Karvaan curates personalized travel itineraries, destination estimates, and on-trip rescue suggestions across India. Weather, permit rules (such as Inner Line Permits), and temple timings can change locally—always verify before transit.'
                : 'Your profile, Vibe Quiz archetype, saved destinations, itineraries, and tribe posts are secured with Firebase Authentication and Firestore access rules. Only you can read your private trips and account profile.'}
            </p>
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              className="w-full h-11 rounded-full bg-[#ff7a1a] text-white font-semibold text-sm cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
