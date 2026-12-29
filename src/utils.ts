import type {
  CanvasResizeDimensions,
  CanvasResizeFit,
  CanvasResizeFormat,
  CanvasResizeOptions,
  CanvasResizeRotation,
} from './types.js';

/**
 * Normalizes compression quality to `[0.01, 1]`.
 * Supports both modern `[0, 1]` floats (e.g. `0.82`) and legacy 2012 `[1, 100]`
 * percentages (e.g. `80`).
 */
export function normalizeQuality(quality = 0.82): number {
  if (!Number.isFinite(quality) || quality <= 0) return 0.82;
  const normalized = quality > 1 ? quality / 100 : quality;
  return Math.min(1, Math.max(0.01, normalized));
}

/**
 * Snaps an arbitrary degree value to the nearest 90-degree clockwise step
 * (`0`, `90`, `180`, or `270`).
 */
export function normalizeRotation(rotate = 0): CanvasResizeRotation {
  if (!Number.isFinite(rotate)) return 0;
  const snapped = ((Math.round(rotate / 90) * 90) % 360 + 360) % 360;
  if (snapped === 90 || snapped === 180 || snapped === 270) return snapped;
  return 0;
}

/**
 * Resolves the target output MIME type from the requested format and input type.
 * When `format` is `'auto'`, PNG inputs stay `'image/png'` to preserve alpha
 * transparency while other inputs default to `'image/webp'`.
 */
export function resolveOutputFormat(
  format: CanvasResizeFormat = 'auto',
  sourceType = ''
): string {
  if (format !== 'auto') return format;
  if (sourceType === 'image/png') return 'image/png';
  return 'image/webp';
}

/**
 * Computes the output canvas dimensions and draw placement for a source image
 * given target size, fit mode, crop flag, rotation, and upscale settings.
 */
export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  options: Pick<CanvasResizeOptions, 'width' | 'height' | 'fit' | 'crop' | 'allowUpscale' | 'rotate'> = {}
): CanvasResizeDimensions {
  const safeSrcW = Math.max(1, Math.round(srcWidth));
  const safeSrcH = Math.max(1, Math.round(srcHeight));
  const rotation = normalizeRotation(options.rotate);
  const rotated = rotation === 90 || rotation === 270;

  // Effective oriented dimensions before scaling
  const effW = rotated ? safeSrcH : safeSrcW;
  const effH = rotated ? safeSrcW : safeSrcH;

  const targetW = options.width && options.width > 0 ? Math.round(options.width) : 0;
  const targetH = options.height && options.height > 0 ? Math.round(options.height) : 0;
  const fit: CanvasResizeFit = options.crop ? 'cover' : (options.fit ?? 'inside');
  const allowUpscale = Boolean(options.allowUpscale);

  if (!targetW && !targetH) {
    return {
      canvasWidth: effW,
      canvasHeight: effH,
      drawWidth: effW,
      drawHeight: effH,
      offsetX: 0,
      offsetY: 0,
    };
  }

  // Single-dimension resize preserves aspect ratio
  if (targetW && !targetH) {
    const scale = fit === 'inside' && !allowUpscale ? Math.min(1, targetW / effW) : targetW / effW;
    const w = Math.max(1, Math.round(effW * scale));
    const h = Math.max(1, Math.round(effH * scale));
    return { canvasWidth: w, canvasHeight: h, drawWidth: w, drawHeight: h, offsetX: 0, offsetY: 0 };
  }

  if (!targetW && targetH) {
    const scale = fit === 'inside' && !allowUpscale ? Math.min(1, targetH / effH) : targetH / effH;
    const w = Math.max(1, Math.round(effW * scale));
    const h = Math.max(1, Math.round(effH * scale));
    return { canvasWidth: w, canvasHeight: h, drawWidth: w, drawHeight: h, offsetX: 0, offsetY: 0 };
  }

  // Both targetW and targetH are set
  if (fit === 'fill') {
    return {
      canvasWidth: targetW,
      canvasHeight: targetH,
      drawWidth: targetW,
      drawHeight: targetH,
      offsetX: 0,
      offsetY: 0,
    };
  }

  if (fit === 'cover') {
    const scale = Math.max(targetW / effW, targetH / effH);
    const drawWidth = Math.max(1, Math.round(effW * scale));
    const drawHeight = Math.max(1, Math.round(effH * scale));
    return {
      canvasWidth: targetW,
      canvasHeight: targetH,
      drawWidth,
      drawHeight,
      offsetX: Math.round((targetW - drawWidth) / 2),
      offsetY: Math.round((targetH - drawHeight) / 2),
    };
  }

  // 'inside' or 'contain'
  const rawScale = Math.min(targetW / effW, targetH / effH);
  const scale = fit === 'inside' && !allowUpscale ? Math.min(1, rawScale) : rawScale;
  const w = Math.max(1, Math.round(effW * scale));
  const h = Math.max(1, Math.round(effH * scale));
  return {
    canvasWidth: w,
    canvasHeight: h,
    drawWidth: w,
    drawHeight: h,
    offsetX: 0,
    offsetY: 0,
  };
}

/**
 * Generates an output filename whose extension matches the encoded MIME type.
 */
export function getOutputFileName(originalName: string, mimeType: string): string {
  const extMap: Record<string, string> = {
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/avif': 'avif',
  };
  const ext = extMap[mimeType] ?? 'webp';
  const cleaned = originalName.trim() || 'resized-image';
  const base = cleaned.replace(/\.[^.]+$/, '');
  return `${base}.${ext}`;
}

/**
 * Formats a byte count into a human-readable string (`B`, `KB`, or `MB`).
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Converts a base64 `data:` URL into a `Blob`.
 * Modernized replacement for the 2012 `canvasResize('dataURLtoBlob', data)` helper.
 * Throws if the input is not a valid non-empty base64 `data:` URL.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:') || !dataUrl.includes(',')) {
    throw new Error('Invalid data URL: expected a "data:<mime>;base64,<data>" string.');
  }
  const commaIdx = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1).trim();
  const mimeMatch = /^data:([^;,]+)/i.exec(header);
  const mime = mimeMatch?.[1]?.trim();
  if (!mime) {
    throw new Error('Invalid data URL: missing MIME type.');
  }
  if (!payload) {
    throw new Error('Invalid data URL: empty payload.');
  }
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Encodes a `Blob` into a base64 `data:` URL.
 */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error ?? new Error('Failed to encode Blob as data URL.'));
      reader.readAsDataURL(blob);
    });
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}
