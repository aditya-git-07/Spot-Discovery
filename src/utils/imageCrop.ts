export type CropAspectRatioKey = '16:9' | '4:3' | '1:1';

export interface CropAspectPreset {
  key: CropAspectRatioKey;
  label: string;
  ratio: number;
  hint: string;
}

export const CROP_ASPECT_PRESETS: CropAspectPreset[] = [
  { key: '16:9', label: '16:9', ratio: 16 / 9, hint: 'Discover & Spotlight' },
  { key: '4:3', label: '4:3', ratio: 4 / 3, hint: 'Classic Card' },
  { key: '1:1', label: '1:1', ratio: 1, hint: 'Square Preview' },
];

export interface CropOffset {
  x: number;
  y: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  outWidth: number;
  outHeight: number;
}

export const MIN_CROP_ZOOM = 1;
export const MAX_CROP_ZOOM = 3;

export function getAspectRatioValue(key: CropAspectRatioKey): number {
  return CROP_ASPECT_PRESETS.find((p) => p.key === key)?.ratio ?? 16 / 9;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_CROP_ZOOM;
  return Math.min(MAX_CROP_ZOOM, Math.max(MIN_CROP_ZOOM, zoom));
}

export function getCoverScale(
  imgW: number,
  imgH: number,
  frameW: number,
  frameH: number,
): number {
  if (imgW <= 0 || imgH <= 0 || frameW <= 0 || frameH <= 0) return 1;
  return Math.max(frameW / imgW, frameH / imgH);
}

/**
 * Computes maximum allowed pan offsets so the scaled image always covers the crop frame
 * with zero blank letterboxing edges.
 */
export function getMaxCropOffset(
  imgW: number,
  imgH: number,
  frameW: number,
  frameH: number,
  zoom: number,
): CropOffset {
  const safeZoom = clampZoom(zoom);
  const scale = getCoverScale(imgW, imgH, frameW, frameH) * safeZoom;
  const dispW = imgW * scale;
  const dispH = imgH * scale;
  return {
    x: Math.max(0, (dispW - frameW) / 2),
    y: Math.max(0, (dispH - frameH) / 2),
  };
}

export function clampCropOffset(
  offset: CropOffset,
  imgW: number,
  imgH: number,
  frameW: number,
  frameH: number,
  zoom: number,
): CropOffset {
  const max = getMaxCropOffset(imgW, imgH, frameW, frameH, zoom);
  return {
    x: Math.min(max.x, Math.max(-max.x, Number.isFinite(offset.x) ? offset.x : 0)),
    y: Math.min(max.y, Math.max(-max.y, Number.isFinite(offset.y) ? offset.y : 0)),
  };
}

/**
 * Maps the visible crop frame (plus pan offset and zoom) to exact source pixel coordinates
 * inside the natural image, plus bounded WebP output dimensions (max 1200px).
 */
export function computeSourceCropRect(params: {
  imgW: number;
  imgH: number;
  frameW: number;
  frameH: number;
  zoom: number;
  offset: CropOffset;
  maxDimension?: number;
}): CropRect {
  const { imgW, imgH, frameW, frameH, maxDimension = 1200 } = params;
  const safeZoom = clampZoom(params.zoom);
  const safeOffset = clampCropOffset(params.offset, imgW, imgH, frameW, frameH, safeZoom);
  const scale = getCoverScale(imgW, imgH, frameW, frameH) * safeZoom;
  const dispW = imgW * scale;
  const dispH = imgH * scale;

  const frameLeftInDisp = (dispW - frameW) / 2 - safeOffset.x;
  const frameTopInDisp = (dispH - frameH) / 2 - safeOffset.y;

  const rawSx = frameLeftInDisp / scale;
  const rawSy = frameTopInDisp / scale;
  const rawSw = frameW / scale;
  const rawSh = frameH / scale;

  const sx = Math.max(0, Math.min(imgW - 1, rawSx));
  const sy = Math.max(0, Math.min(imgH - 1, rawSy));
  const sw = Math.max(1, Math.min(imgW - sx, rawSw));
  const sh = Math.max(1, Math.min(imgH - sy, rawSh));

  const targetScale = Math.min(1, maxDimension / Math.max(sw, sh));
  const outWidth = Math.max(1, Math.round(sw * targetScale));
  const outHeight = Math.max(1, Math.round(sh * targetScale));

  return { sx, sy, sw, sh, outWidth, outHeight };
}
