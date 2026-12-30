import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { auth, formatAuthError, googleProvider } from '../firebase';

interface AuthModalProps {
  open: boolean;
  reason?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  reason,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onSuccess?.();
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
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
    if (mode === 'signup' && !name.trim()) {
      setErrorMsg('Please enter your name to create an account.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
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
        await sendEmailVerification(cred.user).catch(() => undefined);
      }
      onSuccess?.();
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to Karvaan"
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl border border-[#e0c0b1]/35 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-full bg-[#ff7a1a] flex items-center justify-center text-white">
                <span className="material-symbols-outlined material-symbols-filled text-[16px]">
                  explore
                </span>
              </span>
              <h2 className="font-display text-xl font-bold text-[#1d1b19]">
                {mode === 'signin' ? 'Sign in to Karvaan' : 'Join Karvaan'}
              </h2>
            </div>
            <p className="text-xs text-[#584236] mt-1 leading-relaxed">
              {reason ||
                'Save destinations, sync live itineraries across devices, and join travel tribes.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="w-10 h-10 min-w-[40px] rounded-full bg-[#f9f2ef] hover:bg-[#f3ede9] flex items-center justify-center text-[#584236] cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {/* Google Sign-In */}
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            void handleGoogleSignIn();
          }}
          className="spring-tap w-full h-12 rounded-full bg-white text-[#1d1b19] border border-[#e0c0b1]/70 font-semibold text-sm flex items-center justify-center gap-2.5 shadow-sm hover:bg-[#f9f2ef] disabled:opacity-60 cursor-pointer"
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
          <span>Continue with Google</span>
        </button>

        <div className="flex items-center gap-3 text-xs text-[#8c7264]">
          <div className="flex-1 h-px bg-[#e0c0b1]/40" />
          <span>or with email</span>
          <div className="flex-1 h-px bg-[#e0c0b1]/40" />
        </div>

        {/* Mode Switcher */}
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#f9f2ef]"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => {
              setMode('signin');
              setErrorMsg('');
            }}
            className={`py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'signin'
                ? 'bg-white text-[#9c4500] shadow-sm'
                : 'text-[#584236] hover:text-[#1d1b19]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              setErrorMsg('');
            }}
            className={`py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'signup'
                ? 'bg-white text-[#9c4500] shadow-sm'
                : 'text-[#584236] hover:text-[#1d1b19]'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-3">
          {mode === 'signup' && (
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name (e.g. Kabir Sharma)"
              maxLength={80}
              className="w-full h-11 px-4 rounded-2xl bg-[#f9f2ef] text-sm text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
            />
          )}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            maxLength={160}
            required
            className="w-full h-11 px-4 rounded-2xl bg-[#f9f2ef] text-sm text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 6 characters)"
            minLength={6}
            required
            className="w-full h-11 px-4 rounded-2xl bg-[#f9f2ef] text-sm text-[#1d1b19] placeholder:text-[#8c7264] border border-[#e0c0b1]/40 focus:outline-none focus:ring-2 focus:ring-[#ff7a1a]"
          />

          {errorMsg && (
            <p
              role="alert"
              className="text-xs font-medium text-[#ba1a1a] bg-[#ffdad6]/50 px-3 py-2 rounded-xl"
            >
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="spring-tap w-full h-12 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            {loading ? (
              <>
                <span className="material-symbols-outlined text-lg animate-spin">
                  progress_activity
                </span>
                <span>
                  {mode === 'signin' ? 'Signing in...' : 'Creating account...'}
                </span>
              </>
            ) : (
              <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
