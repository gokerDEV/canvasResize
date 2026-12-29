import type { CanvasResizeOptions, CanvasResizeResult, CanvasResizeSource } from './types.js';
import {
  blobToDataUrl,
  computeTargetDimensions,
  getOutputFileName,
  normalizeQuality,
  normalizeRotation,
  resolveOutputFormat,
} from './utils.js';

interface DecodedImage {
  drawable: CanvasImageSource;
  width: number;
  height: number;
  sourceType: string;
  sourceSize: number;
  sourceName: string;
  cleanup: () => void;
}

async function decodeImage(source: CanvasResizeSource): Promise<DecodedImage> {
  if (typeof source === 'string') {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`Failed to fetch image (${response.status}): ${source}`);
    }
    const blob = await response.blob();
    const urlName = source.startsWith('data:') ? 'image' : source.split('/').pop()?.split('?')[0] ?? 'image';
    return decodeBlob(blob, urlName);
  }

  if (source instanceof Blob) {
    const name = source instanceof File ? source.name : 'image';
    return decodeBlob(source, name);
  }

  if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
    return {
      drawable: source,
      width: source.width,
      height: source.height,
      sourceType: '',
      sourceSize: 0,
      sourceName: 'image',
      cleanup: () => {},
    };
  }

  // HTMLImageElement
  const img = source as HTMLImageElement;
  if (!img.complete) {
    await new Promise<void>((resolve, reject) => {
      img.addEventListener('load', () => resolve(), { once: true });
      img.addEventListener('error', () => reject(new Error('Image failed to load.')), { once: true });
    });
  }
  return {
    drawable: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    sourceType: '',
    sourceSize: 0,
    sourceName: 'image',
    cleanup: () => {},
  };
}

async function decodeBlob(blob: Blob, name: string): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return {
        drawable: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        sourceType: blob.type,
        sourceSize: blob.size,
        sourceName: name,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  if (typeof Image === 'undefined') {
    throw new Error('Image decoding requires createImageBitmap or HTMLImageElement in this environment.');
  }

  const objectUrl = URL.createObjectURL(blob);
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Unable to decode image file.'));
      img.src = objectUrl;
    });
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }

  return {
    drawable: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    sourceType: blob.type,
    sourceSize: blob.size,
    sourceName: name,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

function createCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  throw new Error('Canvas rendering requires OffscreenCanvas or document.createElement("canvas").');
}

async function encodeCanvas(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  const tryEncode = async (type: string): Promise<Blob> => {
    if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
      return canvas.convertToBlob({ type, quality });
    }
    const htmlCanvas = canvas as HTMLCanvasElement;
    return new Promise<Blob>((resolve, reject) => {
      htmlCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error(`Failed to encode image as ${type}.`))),
        type,
        quality
      );
    });
  };

  try {
    const blob = await tryEncode(mimeType);
    if (blob.type === mimeType || mimeType === 'image/png') {
      return blob;
    }
    // Browser silently fell back (e.g. unsupported AVIF/WebP) — return JPEG cleanly
    return await tryEncode('image/jpeg');
  } catch {
    return tryEncode('image/jpeg');
  }
}

/**
 * Resizes, crops, rotates, flips, and re-encodes an image completely on the
 * client using native `createImageBitmap`, `OffscreenCanvas`, and Canvas 2D.
 *
 * Automatically respects EXIF orientation in modern browsers without requiring
 * external EXIF libraries or Flash/jQuery plugins.
 *
 * @example
 * ```ts
 * import { canvasResize } from "@goker/canvasresize";
 *
 * const result = await canvasResize(file, {
 *   width: 1200,
 *   quality: 0.82,
 *   format: "image/webp",
 * });
 * console.log(result.width, result.height, result.savedPercent);
 * ```
 */
export async function canvasResize(
  source: CanvasResizeSource,
  options: CanvasResizeOptions = {}
): Promise<CanvasResizeResult> {
  const decoded = await decodeImage(source);

  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error('Decoded image has invalid zero dimensions.');
    }

    const rotation = normalizeRotation(options.rotate);
    const quality = normalizeQuality(options.quality);
    const targetFormat = resolveOutputFormat(options.format, decoded.sourceType);
    const dims = computeTargetDimensions(decoded.width, decoded.height, options);
    const smoothingQuality: ImageSmoothingQuality = options.smoothingQuality ?? 'high';
    const rotated = rotation === 90 || rotation === 270;
    const orientedDrawW = rotated ? dims.drawHeight : dims.drawWidth;
    const orientedDrawH = rotated ? dims.drawWidth : dims.drawHeight;

    // Progressive 0.5x step-down resampling prevents aliasing/moire on >2x downscales (#2, #18)
    let sourceDrawable: CanvasImageSource = decoded.drawable;
    let curW = decoded.width;
    let curH = decoded.height;
    if (options.stepDown !== false && curW > orientedDrawW * 2 && curH > orientedDrawH * 2) {
      while (curW * 0.5 > orientedDrawW && curH * 0.5 > orientedDrawH) {
        const nextW = Math.max(orientedDrawW, Math.round(curW * 0.5));
        const nextH = Math.max(orientedDrawH, Math.round(curH * 0.5));
        const stepCanvas = createCanvas(nextW, nextH);
        const stepCtx = stepCanvas.getContext('2d') as
          | CanvasRenderingContext2D
          | OffscreenCanvasRenderingContext2D
          | null;
        if (!stepCtx) break;
        stepCtx.imageSmoothingEnabled = true;
        stepCtx.imageSmoothingQuality = smoothingQuality;
        stepCtx.drawImage(sourceDrawable, 0, 0, nextW, nextH);
        sourceDrawable = stepCanvas;
        curW = nextW;
        curH = nextH;
      }
    }

    const canvas = createCanvas(dims.canvasWidth, dims.canvasHeight);
    const ctx = canvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) {
      throw new Error('Could not acquire 2D rendering context.');
    }

    const bg = options.background ?? (targetFormat === 'image/jpeg' ? '#ffffff' : undefined);
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, dims.canvasWidth, dims.canvasHeight);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = smoothingQuality;

    ctx.save();
    ctx.translate(dims.canvasWidth / 2, dims.canvasHeight / 2);
    if (rotation !== 0) {
      ctx.rotate((rotation * Math.PI) / 180);
    }
    if (options.flipX || options.flipY) {
      ctx.scale(options.flipX ? -1 : 1, options.flipY ? -1 : 1);
    }

    ctx.drawImage(
      sourceDrawable,
      -orientedDrawW / 2,
      -orientedDrawH / 2,
      orientedDrawW,
      orientedDrawH
    );
    ctx.restore();

    const blob = await encodeCanvas(canvas, targetFormat, quality);
    const actualFormat = blob.type || targetFormat;
    const outName = options.fileName ?? getOutputFileName(decoded.sourceName, actualFormat);
    const file =
      typeof File !== 'undefined'
        ? new File([blob], outName, { type: actualFormat, lastModified: Date.now() })
        : (blob as File);

    const dataUrl = await blobToDataUrl(blob);
    const savedBytes = decoded.sourceSize > 0 ? decoded.sourceSize - blob.size : 0;
    const savedPercent =
      decoded.sourceSize > 0 ? Math.round((savedBytes / decoded.sourceSize) * 100) : 0;

    return {
      blob,
      file,
      dataUrl,
      width: dims.canvasWidth,
      height: dims.canvasHeight,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
      size: blob.size,
      originalSize: decoded.sourceSize,
      savedBytes,
      savedPercent,
      format: actualFormat,
    };
  } finally {
    decoded.cleanup();
  }
}
