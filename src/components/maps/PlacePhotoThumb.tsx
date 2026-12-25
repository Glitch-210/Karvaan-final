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

export const PlacePhotoThumb: React.FC<PlacePhotoThumbProps> = ({
  localSrc,
  alt,
  attribution,
  className = 'w-20 h-20 rounded-xl object-cover shrink-0',
}) => {
  if (!localSrc) return null;

  return (
    <div className="relative shrink-0">
      <SafeImage
        src={localSrc}
        alt={alt}
        fallbackLabel={alt}
        className={className}
      />
      {attribution?.displayName && (
        <span className="block max-w-[80px] truncate text-[9px] text-[#8c7264] mt-0.5">
          {attribution.uri ? (
            <a
              href={attribution.uri}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#584236]"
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
