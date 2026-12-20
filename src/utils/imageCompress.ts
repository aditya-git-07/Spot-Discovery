export interface CompressedImageResult {
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_DIMENSION = 1200;
const MAX_OUTPUT_BYTES = 500 * 1024; // 500 KB cap for safe storage transfer

export function isSupportedImageFile(file: File): boolean {
  return ALLOWED_TYPES.has(file.type);
}

/**
 * Encodes an HTML5 canvas to WebP (with JPEG fallback) under the 500 KB upload budget.
 */
export function encodeCanvasToWebP(
  canvas: HTMLCanvasElement,
  originalBytes: number,
): CompressedImageResult {
  let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
  let quality = 0.82;
  let dataUrl = canvas.toDataURL(mimeType, quality);

  // Some browsers fall back to PNG if WebP canvas encoding is unsupported
  if (!dataUrl.startsWith('data:image/webp')) {
    mimeType = 'image/jpeg';
    dataUrl = canvas.toDataURL(mimeType, quality);
  }

  let compressedBytes = estimateDataUrlBytes(dataUrl);
  while (compressedBytes > MAX_OUTPUT_BYTES && quality > 0.42) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL(mimeType, quality);
    compressedBytes = estimateDataUrlBytes(dataUrl);
  }

  if (compressedBytes > MAX_OUTPUT_BYTES) {
    throw new Error('Compressed image is still larger than 500 KB. Try a smaller photo.');
  }

  return {
    dataUrl,
    mimeType,
    width: canvas.width,
    height: canvas.height,
    originalBytes,
    compressedBytes,
  };
}

/**
 * Compresses an uploaded image client-side to WebP (with JPEG fallback),
 * resizing down to max 1200px so uploads stay fast and low-bandwidth.
 */
export async function compressImageToWebP(file: File): Promise<CompressedImageResult> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Choose a JPG, PNG, or WebP image.');
  }

  const bitmap = await loadImageBitmap(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image compressor.');
  }
  ctx.drawImage(bitmap, 0, 0, width, height);

  return encodeCanvasToWebP(canvas, file.size);
}

/**
 * Draws the exact selected crop region from a loaded image onto an HTML5 canvas
 * and exports it as a compressed WebP data URL (max 1200px, <= 500 KB).
 */
export function exportCroppedImageToWebP(
  image: HTMLImageElement,
  rect: { sx: number; sy: number; sw: number; sh: number; outWidth: number; outHeight: number },
  originalBytes: number,
): CompressedImageResult {
  const canvas = document.createElement('canvas');
  canvas.width = rect.outWidth;
  canvas.height = rect.outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image cropper canvas.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    image,
    rect.sx,
    rect.sy,
    rect.sw,
    rect.sh,
    0,
    0,
    rect.outWidth,
    rect.outHeight,
  );
  return encodeCanvasToWebP(canvas, originalBytes);
}

function estimateDataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] ?? '';
  return Math.floor((base64.length * 3) / 4);
}

function loadImageBitmap(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image file.'));
    };
    img.src = url;
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
