/**
 * Zero-dependency client-side interactive image cropper, resizer, rotator,
 * and WebP/JPEG/PNG/AVIF converter — resurrected from a 2012 HTML5 Canvas
 * library using modern `createImageBitmap`, `OffscreenCanvas`, and Pointer
 * Events APIs.
 *
 * @example
 * ```ts
 * import { canvasResize } from "@goker/canvasresize";
 *
 * const result = await canvasResize(file, {
 *   cropArea: { x: 100, y: 60, width: 800, height: 800 },
 *   width: 512,
 *   quality: 0.85,
 *   format: "image/webp",
 * });
 * console.log(result.width, result.height, result.savedPercent);
 * ```
 *
 * @module
 */

export {
  clampPanToCropBox,
  fitCropBoxInRect,
  getRotatedBoundingBox,
  parseAspectRatio,
  resizeCropBoxByHandle,
  viewportToSourceCropArea,
} from './crop.js';
export { canvasResize } from './resize.js';
export {
  blobToDataUrl,
  computeTargetDimensions,
  dataUrlToBlob,
  formatBytes,
  getOutputFileName,
  normalizeQuality,
  normalizeRotation,
  resolveOutputFormat,
} from './utils.js';
export type {
  CanvasAspectPreset,
  CanvasCropArea,
  CanvasCropHandle,
  CanvasCropShape,
  CanvasResizeDimensions,
  CanvasResizeFit,
  CanvasResizeFormat,
  CanvasResizeOptions,
  CanvasResizeResult,
  CanvasResizeRotation,
  CanvasResizeSkin,
  CanvasResizeSource,
} from './types.js';
