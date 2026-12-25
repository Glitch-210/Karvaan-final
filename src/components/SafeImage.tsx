import React, { useEffect, useState } from 'react';

interface SafeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackSrc?: string;
  fallbackLabel?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  fallbackSrc,
  fallbackLabel,
  alt,
  className = '',
  ...props
}) => {
  const [errored, setErrored] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);

  useEffect(() => {
    setErrored(false);
    setUsedFallback(false);
  }, [src, fallbackSrc]);

  const activeSrc = errored && fallbackSrc && !usedFallback ? fallbackSrc : src;

  if (errored && (!fallbackSrc || usedFallback)) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#ffdbca] via-[#f9f2ef] to-[#eee0d5] text-[#584236] p-4 text-center ${className}`}
        role="img"
        aria-label={alt || fallbackLabel || 'Destination visual'}
      >
        <span className="material-symbols-outlined text-3xl text-[#9c4500] mb-1">
          landscape
        </span>
        {fallbackLabel && (
          <span className="text-xs font-semibold text-[#1d1b19] line-clamp-2">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (fallbackSrc && !usedFallback) {
          setUsedFallback(true);
          setErrored(true);
        } else {
          setErrored(true);
        }
      }}
      {...props}
    />
  );
};
