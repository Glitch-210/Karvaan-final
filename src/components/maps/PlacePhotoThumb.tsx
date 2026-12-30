import React from 'react';
import { PlaceAttribution } from '../../types/karvaan';
import { SafeImage } from '../SafeImage';

interface PlacePhotoThumbProps {
  placeId?: string;
  localSrc?: string;
  alt: string;
  attribution?: PlaceAttribution;
  className?: string;
}

function safeExternalHttpsUrl(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export const PlacePhotoThumb: React.FC<PlacePhotoThumbProps> = ({
  localSrc,
  alt,
  attribution,
  className = 'w-20 h-20 rounded-xl object-cover shrink-0',
}) => {
  if (!localSrc) return null;
  const safeHref = safeExternalHttpsUrl(attribution?.uri);

  return (
    <div className="relative shrink-0">
      <SafeImage
        src={localSrc}
        alt={alt}
        fallbackLabel={alt}
        className={className}
      />
      {attribution?.displayName && (
        <span
          title={attribution.displayName}
          className="block max-w-[160px] text-[13px] leading-[1.5] text-[#584236] mt-2 break-words"
        >
          {safeHref ? (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#1d1b19]"
            >
              {attribution.displayName}
            </a>
          ) : (
            attribution.displayName
          )}
        </span>
      )}
    </div>
  );
};
