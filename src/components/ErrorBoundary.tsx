import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#fef8f4] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl p-6 shadow-xl border border-[#e0c0b1]/40 space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-[#ffdad6] text-[#93000a] flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined">error_outline</span>
            </div>
            <h1 className="font-display text-xl font-bold text-[#1d1b19]">
              Something went off-trail
            </h1>
            <p className="text-sm text-[#584236] leading-relaxed">
              We hit a snag loading this view. Reloading usually clears it right
              up.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-11 rounded-full bg-[#ff7a1a] hover:bg-[#9c4500] text-white text-sm font-semibold cursor-pointer"
            >
              Reload Karvaan
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
