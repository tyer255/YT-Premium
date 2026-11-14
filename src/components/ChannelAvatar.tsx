import React, { useEffect, useState } from 'react';
import type { Channel } from '../types/youtube';

interface ChannelAvatarProps {
  channel: Pick<Channel, 'name' | 'avatarBg' | 'avatarText' | 'avatarAccent' | 'avatarUrl'>;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-9 h-9 text-xs',
  lg: 'w-10 h-10 text-sm',
  xl: 'w-28 h-28 sm:w-36 sm:h-36 text-3xl sm:text-5xl',
};

export function ChannelAvatar({ channel, size = 'md', className = '' }: ChannelAvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [channel.avatarUrl]);

  return (
    <div
      className={`relative rounded-full flex items-center justify-center font-semibold text-white shrink-0 select-none overflow-hidden ${SIZE_MAP[size]} ${className}`}
      style={{
        background: `linear-gradient(135deg, ${channel.avatarBg} 0%, ${channel.avatarAccent} 160%)`,
      }}
      aria-hidden="true"
    >
      {channel.avatarUrl && !imgError ? (
        <img
          src={channel.avatarUrl}
          alt={channel.name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="tracking-tight">{channel.avatarText}</span>
      )}
    </div>
  );
}
