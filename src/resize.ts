import { getRotatedBoundingBox } from './crop.js';
import type {
  CanvasCropArea,
  CanvasResizeOptions,
  CanvasResizeResult,
  CanvasResizeSource,
} from './types.js';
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
    const urlName = source.startsWith('data:')
      ? 'image'
      : (source.split('/').pop()?.split('?')[0] ?? 'image');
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

function stepDownCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
  smoothingQuality: ImageSmoothingQuality
): CanvasImageSource {
  let cur: CanvasImageSource = source;
  let curW = srcW;
  let curH = srcH;
  while (curW * 0.5 > targetW && curH * 0.5 > targetH) {
    const nextW = Math.max(targetW, Math.round(curW * 0.5));
    const nextH = Math.max(targetH, Math.round(curH * 0.5));
    const stepCanvas = createCanvas(nextW, nextH);
    const stepCtx = stepCanvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!stepCtx) break;
    stepCtx.imageSmoothingEnabled = true;
    stepCtx.imageSmoothingQuality = smoothingQuality;
    stepCtx.drawImage(cur, 0, 0, nextW, nextH);
    cur = stepCanvas;
    curW = nextW;
    curH = nextH;
  }
  return cur;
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
    return await tryEncode('image/jpeg');
  } catch {
    return tryEncode('image/jpeg');
  }
}

/**
 * Resizes, interactively crops, rotates, straightens, flips, masks, and
 * re-encodes an image completely on the client using native
 * `createImageBitmap`, `OffscreenCanvas`, and Canvas 2D.
 *
 * Automatically respects EXIF orientation in modern browsers without requiring
 * external EXIF libraries or Flash/jQuery plugins.
 *
 * @example
 * ```ts
 * import { canvasResize } from "@goker/canvasresize";
 *
 * const result = await canvasResize(file, {
 *   cropArea: { x: 120, y: 80, width: 640, height: 640 },
 *   width: 512,
 *   quality: 0.85,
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
    const straighten = Number.isFinite(options.straighten) ? Number(options.straighten) : 0;
    const totalAngle = rotation + straighten;
    const quality = normalizeQuality(options.quality);
    const targetFormat = resolveOutputFormat(options.format, decoded.sourceType);
    const smoothingQuality: ImageSmoothingQuality = options.smoothingQuality ?? 'high';
    const bg = options.background ?? (targetFormat === 'image/jpeg' ? '#ffffff' : undefined);
    const useCropPipeline =
      Boolean(options.cropArea) || straighten !== 0 || options.cropShape === 'circle';

    let canvas: OffscreenCanvas | HTMLCanvasElement;
    let outW: number;
    let outH: number;
    let appliedCrop: CanvasCropArea | undefined;

    if (useCropPipeline) {
      // 1. Render oriented/straightened/flipped source into its axis-aligned bounding box
      const bbox = getRotatedBoundingBox(decoded.width, decoded.height, totalAngle);
      let orientedSource: CanvasImageSource = decoded.drawable;

      if (totalAngle !== 0 || options.flipX || options.flipY) {
        const orientedCanvas = createCanvas(bbox.width, bbox.height);
        const oCtx = orientedCanvas.getContext('2d') as
          | CanvasRenderingContext2D
          | OffscreenCanvasRenderingContext2D
          | null;
        if (!oCtx) throw new Error('Could not acquire 2D rendering context.');
        oCtx.imageSmoothingEnabled = true;
        oCtx.imageSmoothingQuality = smoothingQuality;
        oCtx.save();
        oCtx.translate(bbox.width / 2, bbox.height / 2);
        if (totalAngle !== 0) oCtx.rotate((totalAngle * Math.PI) / 180);
        if (options.flipX || options.flipY) {
          oCtx.scale(options.flipX ? -1 : 1, options.flipY ? -1 : 1);
        }
        oCtx.drawImage(
          decoded.drawable,
          -decoded.width / 2,
          -decoded.height / 2,
          decoded.width,
          decoded.height
        );
        oCtx.restore();
        orientedSource = orientedCanvas;
      }

      // 2. Clamp crop rectangle within the oriented bounding box
      const rawCrop = options.cropArea ?? { x: 0, y: 0, width: bbox.width, height: bbox.height };
      const sx = Math.max(0, Math.min(bbox.width - 1, Math.round(rawCrop.x)));
      const sy = Math.max(0, Math.min(bbox.height - 1, Math.round(rawCrop.y)));
      const sw = Math.max(1, Math.min(bbox.width - sx, Math.round(rawCrop.width)));
      const sh = Math.max(1, Math.min(bbox.height - sy, Math.round(rawCrop.height)));
      appliedCrop = { x: sx, y: sy, width: sw, height: sh };

      // 3. Slice crop into a dedicated source canvas so progressive step-down stays crisp
      const cropCanvas = createCanvas(sw, sh);
      const cropCtx = cropCanvas.getContext('2d') as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null;
      if (!cropCtx) throw new Error('Could not acquire 2D rendering context.');
      cropCtx.imageSmoothingEnabled = true;
      cropCtx.imageSmoothingQuality = smoothingQuality;
      cropCtx.drawImage(orientedSource, sx, sy, sw, sh, 0, 0, sw, sh);

      // 4. Compute final output dimensions from the cropped region
      const dims = computeTargetDimensions(sw, sh, {
        width: options.width,
        height: options.height,
        fit: options.crop ? 'cover' : (options.fit ?? 'inside'),
        allowUpscale: options.allowUpscale,
        rotate: 0,
      });
      outW = dims.canvasWidth;
      outH = dims.canvasHeight;

      let drawSource: CanvasImageSource = cropCanvas;
      if (options.stepDown !== false && sw > dims.drawWidth * 2 && sh > dims.drawHeight * 2) {
        drawSource = stepDownCanvas(
          cropCanvas,
          sw,
          sh,
          dims.drawWidth,
          dims.drawHeight,
          smoothingQuality
        );
      }

      canvas = createCanvas(outW, outH);
      const ctx = canvas.getContext('2d') as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null;
      if (!ctx) throw new Error('Could not acquire 2D rendering context.');

      if (bg) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, outW, outH);
      }

      ctx.save();
      if (options.cropShape === 'circle') {
        const radius = Math.min(outW, outH) / 2;
        ctx.beginPath();
        ctx.arc(outW / 2, outH / 2, radius, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = smoothingQuality;
      ctx.drawImage(drawSource, dims.offsetX, dims.offsetY, dims.drawWidth, dims.drawHeight);
      ctx.restore();
    } else {
      // Fast legacy path (0/90/180/270 without explicit cropArea or circle mask)
      const dims = computeTargetDimensions(decoded.width, decoded.height, options);
      outW = dims.canvasWidth;
      outH = dims.canvasHeight;
      const rotated = rotation === 90 || rotation === 270;
      const orientedDrawW = rotated ? dims.drawHeight : dims.drawWidth;
      const orientedDrawH = rotated ? dims.drawWidth : dims.drawHeight;

      let sourceDrawable: CanvasImageSource = decoded.drawable;
      if (
        options.stepDown !== false &&
        decoded.width > orientedDrawW * 2 &&
        decoded.height > orientedDrawH * 2
      ) {
        sourceDrawable = stepDownCanvas(
          decoded.drawable,
          decoded.width,
          decoded.height,
          orientedDrawW,
          orientedDrawH,
          smoothingQuality
        );
      }

      canvas = createCanvas(outW, outH);
      const ctx = canvas.getContext('2d') as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null;
      if (!ctx) throw new Error('Could not acquire 2D rendering context.');

      if (bg) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, outW, outH);
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = smoothingQuality;

      ctx.save();
      ctx.translate(outW / 2, outH / 2);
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
    }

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
      width: outW,
      height: outH,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
      size: blob.size,
      originalSize: decoded.sourceSize,
      savedBytes,
      savedPercent,
      format: actualFormat,
      ...(appliedCrop ? { cropArea: appliedCrop } : {}),
    };
  } finally {
    decoded.cleanup();
  }
}
