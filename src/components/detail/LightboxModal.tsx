import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { SpotPhoto } from '../../types/spot';
import { SpotImage } from '../shared/SpotImage';

interface LightboxModalProps {
  photos: SpotPhoto[];
  activeIndex: number | null;
  spotName: string;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
}

export function LightboxModal({
  photos,
  activeIndex,
  spotName,
  onChangeIndex,
  onClose,
}: LightboxModalProps) {
  const isOpen = activeIndex !== null && photos[activeIndex] !== undefined;

  useEffect(() => {
    if (!isOpen || activeIndex === null) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight' && photos.length > 1) {
        onChangeIndex((activeIndex + 1) % photos.length);
      }
      if (event.key === 'ArrowLeft' && photos.length > 1) {
        onChangeIndex((activeIndex - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, activeIndex, photos.length, onChangeIndex, onClose]);

  if (!isOpen || activeIndex === null) return null;
  const photo = photos[activeIndex];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${spotName} photo viewer`}
      className="fixed inset-0 z-50 flex flex-col bg-[#0B0D0E]/96 backdrop-blur-md"
    >
      <div className="flex items-center justify-between border-b border-[#23282E] px-4 py-3 sm:px-6">
        <p className="text-sm font-medium text-[#F3F5F7] truncate">
          {spotName} · <span className="font-mono-tabular text-[#848E9A]">{activeIndex + 1}/{photos.length}</span>
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photo viewer"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#23282E] bg-[#15181B] text-[#F3F5F7] hover:border-[#B8FF2C] cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="relative flex flex-1 items-center justify-center p-4 sm:p-8 overflow-hidden">
        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((activeIndex - 1 + photos.length) % photos.length)}
            aria-label="Previous photo"
            className="absolute left-3 sm:left-6 z-10 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#15181B]/90 text-[#F3F5F7] border border-[#23282E] hover:border-[#B8FF2C] cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        <div className="max-h-full max-w-5xl w-full flex items-center justify-center">
          <SpotImage
            src={photo.url}
            alt={photo.alt}
            title={spotName}
            loading="eager"
            className="max-h-[75vh] w-auto max-w-full rounded-xl object-contain"
          />
        </div>

        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex((activeIndex + 1) % photos.length)}
            aria-label="Next photo"
            className="absolute right-3 sm:right-6 z-10 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#15181B]/90 text-[#F3F5F7] border border-[#23282E] hover:border-[#B8FF2C] cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="border-t border-[#23282E] px-4 py-3 sm:px-6 text-center text-xs text-[#A8B1BC]">
        {photo.caption ?? photo.alt} · <span className="text-[#848E9A]">{photo.creditLabel}</span>
      </div>
    </div>
  );
}
