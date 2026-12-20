import { useState, useEffect } from 'react';
import { getAvatarImageUrl, getAvatarMeta, resolveAvatarId } from '../../utils/avatars';

interface SpotterAvatarProps {
  avatarId: string | null | undefined;
  fallbackSeed?: string;
  size?: number;
  className?: string;
  alt?: string;
  rounded?: 'full' | 'xl' | '2xl';
}

const ROUNDED_CLASSES: Record<'full' | 'xl' | '2xl', string> = {
  full: 'rounded-full',
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
};

export function SpotterAvatar({
  avatarId,
  fallbackSeed = 'spotter',
  size = 40,
  className = '',
  alt = '',
  rounded = 'full',
}: SpotterAvatarProps) {
  const resolved = resolveAvatarId(avatarId, fallbackSeed);
  const meta = getAvatarMeta(resolved);
  const src = getAvatarImageUrl(resolved, fallbackSeed);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const initial = (alt.trim() || meta.label || 'S').charAt(0).toUpperCase();

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${ROUNDED_CLASSES[rounded]} border border-[#2A3038] bg-[#15181B] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${className}`}
      style={{ width: size, height: size }}
      aria-hidden={alt ? undefined : true}
    >
      {!failed ? (
        <img
          src={src}
          alt={alt}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-center select-none"
        />
      ) : (
        <span
          className="font-mono font-bold select-none"
          style={{
            color: meta.accent,
            fontSize: Math.max(11, Math.round(size * 0.38)),
          }}
        >
          {initial}
        </span>
      )}
    </span>
  );
}
