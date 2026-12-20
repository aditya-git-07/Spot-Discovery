import { useState } from 'react';
import { Mountain } from 'lucide-react';

interface SpotImageProps {
  src?: string;
  alt: string;
  title: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

/**
 * Zero-broken-image resilient photo slot.
 * Shows a subtle dark editorial gradient fallback with title if the asset fails or is missing.
 */
export function SpotImage({
  src,
  alt,
  title,
  className = 'w-full h-full object-cover',
  loading = 'lazy',
}: SpotImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1C2126] via-[#15181B] to-[#0E1012] p-6 text-center ${className}`}
      >
        <Mountain className="h-6 w-6 text-[#64707D]" aria-hidden="true" />
        <span className="max-w-[24ch] text-xs font-medium text-[#A8B1BC]">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
