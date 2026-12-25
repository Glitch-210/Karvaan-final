import React, { useEffect, useState } from 'react';

interface UserAvatarProps {
  name?: string;
  photoURL?: string;
  sizeClass?: string;
  textClass?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name = 'Explorer',
  photoURL,
  sizeClass = 'w-8 h-8',
  textClass = 'text-xs',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoURL]);

  const initial = (name.trim().charAt(0) || 'E').toUpperCase();

  if (photoURL && !imgFailed) {
    return (
      <img
        src={photoURL}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-[#e0c0b1]/60 shrink-0`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} ${textClass} rounded-full bg-[#ffdbca] text-[#9c4500] font-bold flex items-center justify-center shrink-0`}
    >
      {initial}
    </span>
  );
};
