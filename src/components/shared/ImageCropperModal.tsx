import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { Crop, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  compressImageToWebP,
  exportCroppedImageToWebP,
  type CompressedImageResult,
} from '../../utils/imageCompress';
import {
  CROP_ASPECT_PRESETS,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  clampCropOffset,
  clampZoom,
  computeSourceCropRect,
  getAspectRatioValue,
  getCoverScale,
  type CropAspectRatioKey,
  type CropOffset,
} from '../../utils/imageCrop';

interface ImageCropperModalProps {
  file: File;
  queueLabel?: string;
  initialAspect?: CropAspectRatioKey;
  onApply: (result: CompressedImageResult) => void | Promise<void>;
  onSkip?: (result: CompressedImageResult) => void | Promise<void>;
  onCancel: () => void;
}

export function ImageCropperModal({
  file,
  queueLabel,
  initialAspect = '16:9',
  onApply,
  onSkip,
  onCancel,
}: ImageCropperModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [aspectKey, setAspectKey] = useState<CropAspectRatioKey>(initialAspect);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<CropOffset>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState<'crop' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frameSize, setFrameSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const frameRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const aspectRatio = getAspectRatioValue(aspectKey);
  const activePreset = CROP_ASPECT_PRESETS.find((p) => p.key === aspectKey) ?? CROP_ASPECT_PRESETS[0];

  // Create and revoke object URL cleanly per selected file
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    setNaturalSize(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setAspectKey(initialAspect);
    setError(null);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file, initialAspect]);

  // Track exact rendered frame pixel dimensions for 1:1 preview-to-canvas mapping
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setFrameSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [aspectKey]);

  // Re-clamp offset whenever zoom, frame size, or image size changes
  useEffect(() => {
    if (!naturalSize || frameSize.width <= 0 || frameSize.height <= 0) return;
    setOffset((prev) =>
      clampCropOffset(prev, naturalSize.width, naturalSize.height, frameSize.width, frameSize.height, zoom),
    );
  }, [naturalSize, frameSize.width, frameSize.height, zoom, aspectKey]);

  // Escape cancels when idle
  useEffect(() => {
    function handleKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape' && !processing) {
        event.stopPropagation();
        onCancel();
      }
    }
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [onCancel, processing]);

  const renderedImageDimensions = useMemo(() => {
    if (!naturalSize || frameSize.width <= 0 || frameSize.height <= 0) {
      return null;
    }
    const scale = getCoverScale(naturalSize.width, naturalSize.height, frameSize.width, frameSize.height) * zoom;
    return {
      width: naturalSize.width * scale,
      height: naturalSize.height * scale,
    };
  }, [naturalSize, frameSize.width, frameSize.height, zoom]);

  const updateOffsetClamped = useCallback(
    (next: CropOffset) => {
      if (!naturalSize || frameSize.width <= 0 || frameSize.height <= 0) return;
      setOffset(
        clampCropOffset(next, naturalSize.width, naturalSize.height, frameSize.width, frameSize.height, zoom),
      );
    },
    [naturalSize, frameSize.width, frameSize.height, zoom],
  );

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!naturalSize || processing) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
    setIsDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    event.preventDefault();
    updateOffsetClamped({
      x: start.originX + (event.clientX - start.startX),
      y: start.originY + (event.clientY - start.startY),
    });
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragStartRef.current = null;
    setIsDragging(false);
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    if (!naturalSize || processing) return;
    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.12 : -0.12;
    setZoom((prev) => clampZoom(Math.round((prev + delta) * 100) / 100));
  }

  function handleFrameKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!naturalSize || processing) return;
    const step = event.shiftKey ? 28 : 12;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      updateOffsetClamped({ x: offset.x - step, y: offset.y });
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      updateOffsetClamped({ x: offset.x + step, y: offset.y });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      updateOffsetClamped({ x: offset.x, y: offset.y - step });
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      updateOffsetClamped({ x: offset.x, y: offset.y + step });
    }
  }

  async function handleApplyCrop() {
    const image = imgRef.current;
    if (!image || !naturalSize || frameSize.width <= 0 || frameSize.height <= 0) {
      setError('Image is still loading. Try again in a moment.');
      return;
    }
    setError(null);
    setProcessing('crop');
    try {
      const rect = computeSourceCropRect({
        imgW: naturalSize.width,
        imgH: naturalSize.height,
        frameW: frameSize.width,
        frameH: frameSize.height,
        zoom,
        offset,
        maxDimension: 1200,
      });
      const result = exportCroppedImageToWebP(image, rect, file.size);
      await onApply(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not crop this photo.');
    } finally {
      setProcessing(null);
    }
  }

  async function handleSkipCrop() {
    setError(null);
    setProcessing('skip');
    try {
      const result = await compressImageToWebP(file);
      if (onSkip) {
        await onSkip(result);
      } else {
        await onApply(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process this photo.');
    } finally {
      setProcessing(null);
    }
  }

  const maxFrameWidthClass =
    aspectKey === '1:1'
      ? 'max-w-[340px] sm:max-w-[380px]'
      : aspectKey === '4:3'
        ? 'max-w-[460px] sm:max-w-[500px]'
        : 'max-w-[640px]';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0B0D0E]/90 p-3 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cropper-modal-title"
      onClick={(e) => {
        e.stopPropagation();
        if (!processing) onCancel();
      }}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#23282E] bg-[#15181B] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#23282E] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B8FF2C]">
                <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                Frame Cover Photo
              </span>
              {queueLabel && (
                <span className="rounded bg-[#0B0D0E] border border-[#23282E] px-2 py-0.5 font-mono-tabular text-[10px] font-medium text-[#A8B1BC]">
                  {queueLabel}
                </span>
              )}
            </div>
            <h2
              id="cropper-modal-title"
              className="mt-1 truncate font-display text-lg font-bold text-[#F3F5F7] sm:text-xl"
            >
              {file.name}
            </h2>
          </div>
          <button
            type="button"
            disabled={processing !== null}
            onClick={onCancel}
            aria-label="Close photo cropper"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#23282E] text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Interactive Stage + Controls */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4">
          {/* Darkroom Stage */}
          <div className="flex items-center justify-center rounded-xl border border-[#23282E] bg-[#0B0D0E] p-3 sm:p-5">
            <div
              ref={frameRef}
              tabIndex={0}
              role="application"
              aria-label="Crop viewport. Drag to reposition photo, scroll or use zoom slider to zoom, or use arrow keys to nudge."
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              onKeyDown={handleFrameKeyDown}
              style={{ aspectRatio: String(aspectRatio) }}
              className={`relative w-full ${maxFrameWidthClass} overflow-hidden rounded-lg border ${
                isDragging ? 'border-[#B8FF2C]' : 'border-[#323942]'
              } bg-[#0B0D0E] touch-none select-none cursor-grab active:cursor-grabbing focus:outline-none focus:ring-2 focus:ring-[#B8FF2C]/50`}
            >
              {objectUrl && (
                <img
                  ref={imgRef}
                  src={objectUrl}
                  alt="Photo crop preview"
                  draggable={false}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                      setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
                    }
                  }}
                  style={
                    renderedImageDimensions
                      ? {
                          width: `${renderedImageDimensions.width}px`,
                          height: `${renderedImageDimensions.height}px`,
                          left: '50%',
                          top: '50%',
                          transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
                        }
                      : { opacity: 0 }
                  }
                  className="pointer-events-none absolute max-w-none select-none"
                />
              )}

              {/* Subtle rule-of-thirds overlay (prominent while dragging) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                  isDragging ? 'opacity-100' : 'opacity-20'
                }`}
              >
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/45" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/45" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/45" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/45" />
              </div>

              {/* Crisp editorial corner ticks */}
              <span aria-hidden="true" className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 border-l-2 border-t-2 border-[#B8FF2C]/90" />
              <span aria-hidden="true" className="pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 border-r-2 border-t-2 border-[#B8FF2C]/90" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 h-3.5 w-3.5 border-b-2 border-l-2 border-[#B8FF2C]/90" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 h-3.5 w-3.5 border-b-2 border-r-2 border-[#B8FF2C]/90" />

              {!isDragging && naturalSize && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-md bg-[#0B0D0E]/75 px-2.5 py-1 text-[10px] font-medium text-[#D4DAE2] backdrop-blur-sm whitespace-nowrap"
                >
                  <Move className="h-3 w-3 text-[#B8FF2C]" />
                  Drag to reposition
                </div>
              )}

              {!naturalSize && (
                <div className="flex h-full w-full items-center justify-center text-xs text-[#848E9A]">
                  Loading photo...
                </div>
              )}
            </div>
          </div>

          {/* Aspect Ratio Toggle & Zoom Slider */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#23282E] bg-[#0B0D0E] p-3.5 sm:grid-cols-2 sm:items-center sm:p-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#A8B1BC]">Frame Ratio</span>
                <span className="text-[11px] text-[#6E7884]">{activePreset.hint}</span>
              </div>
              <div
                role="group"
                aria-label="Choose crop aspect ratio"
                className="grid grid-cols-3 gap-1.5"
              >
                {CROP_ASPECT_PRESETS.map((preset) => {
                  const active = aspectKey === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      aria-pressed={active}
                      disabled={processing !== null}
                      onClick={() => setAspectKey(preset.key)}
                      className={`min-h-[36px] rounded-lg px-2 text-xs font-semibold font-mono-tabular transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                          : 'border border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:text-[#F3F5F7]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="crop-zoom-slider" className="text-xs font-medium text-[#A8B1BC]">
                  Zoom
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-xs font-semibold text-[#B8FF2C]">
                    {zoom.toFixed(2)}×
                  </span>
                  <button
                    type="button"
                    disabled={processing !== null || (zoom === 1 && offset.x === 0 && offset.y === 0)}
                    onClick={() => {
                      setZoom(1);
                      setOffset({ x: 0, y: 0 });
                    }}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#848E9A] hover:text-[#F3F5F7] disabled:opacity-40 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Reset
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Zoom out"
                  disabled={processing !== null || zoom <= MIN_CROP_ZOOM}
                  onClick={() => setZoom((z) => clampZoom(Math.round((z - 0.15) * 100) / 100))}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-40 cursor-pointer"
                >
                  <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <input
                  id="crop-zoom-slider"
                  type="range"
                  min={MIN_CROP_ZOOM}
                  max={MAX_CROP_ZOOM}
                  step="0.01"
                  value={zoom}
                  onChange={(e) => setZoom(clampZoom(Number(e.target.value)))}
                  className="h-2 w-full accent-[#B8FF2C] cursor-pointer"
                />
                <button
                  type="button"
                  aria-label="Zoom in"
                  disabled={processing !== null || zoom >= MAX_CROP_ZOOM}
                  onClick={() => setZoom((z) => clampZoom(Math.round((z + 0.15) * 100) / 100))}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-40 cursor-pointer"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-[#FF5E3A]/40 bg-[#FF5E3A]/10 px-3.5 py-2.5 text-xs font-medium text-[#FF5E3A]"
            >
              {error}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#23282E] bg-[#15181B] px-4 py-3.5 sm:px-6 sm:py-4">
          <button
            type="button"
            disabled={processing !== null}
            onClick={onCancel}
            className="min-h-[40px] rounded-lg border border-[#323942] px-3.5 text-xs font-medium text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={processing !== null}
              onClick={() => void handleSkipCrop()}
              className="min-h-[40px] rounded-lg border border-[#323942] bg-[#0B0D0E] px-3.5 text-xs font-semibold text-[#D4DAE2] hover:border-[#FF5E3A]/70 hover:text-[#FF5E3A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {processing === 'skip' ? 'Processing...' : 'Skip Crop'}
            </button>
            <button
              type="button"
              disabled={processing !== null || !naturalSize}
              onClick={() => void handleApplyCrop()}
              className="min-h-[40px] rounded-lg bg-[#B8FF2C] px-4 text-xs font-bold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {processing === 'crop' ? 'Applying Crop...' : 'Apply Crop'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
