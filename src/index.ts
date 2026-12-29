/**
 * Zero-dependency client-side image resizing, cropping, rotation, and format
 * conversion powered by modern `OffscreenCanvas`, Canvas 2D, and
 * `createImageBitmap` — resurrected from the 2012 jQuery/iOS6 `canvasResize`
 * plugin.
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
 * ```
 *
 * @module
 */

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
  CanvasResizeDimensions,
  CanvasResizeFit,
  CanvasResizeFormat,
  CanvasResizeOptions,
  CanvasResizeResult,
  CanvasResizeRotation,
  CanvasResizeSkin,
  CanvasResizeSource,
} from './types.js';
