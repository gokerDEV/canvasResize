/**
 * Resize fit strategy controlling how the image maps into target dimensions.
 *
 * - `'inside'` *(default)* — Fits within `width × height` preserving aspect ratio without upscaling (unless `allowUpscale` is `true`).
 * - `'contain'` — Fits within `width × height` preserving aspect ratio, scaling up if smaller.
 * - `'cover'` — Fills `width × height` completely, center-cropping overflow (equivalent to `crop: true`).
 * - `'fill'` — Stretches to exact `width × height`.
 */
export type CanvasResizeFit = 'inside' | 'contain' | 'cover' | 'fill';

/**
 * Output image MIME type, or `'auto'` to preserve PNG transparency and use WebP/JPEG otherwise.
 */
export type CanvasResizeFormat =
  | 'auto'
  | 'image/webp'
  | 'image/jpeg'
  | 'image/png'
  | 'image/avif';

/**
 * Clockwise 90-degree rotation angle in degrees.
 */
export type CanvasResizeRotation = 0 | 90 | 180 | 270;

/**
 * Crop mask shape for interactive selection and exported output.
 */
export type CanvasCropShape = 'rect' | 'circle';

/**
 * Interactive crop handle identifier for corner and edge dragging.
 */
export type CanvasCropHandle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

/**
 * Built-in aspect ratio preset string (or custom `'W:H'` ratio).
 */
export type CanvasAspectPreset = 'free' | '1:1' | '16:9' | '4:3' | '3:4' | (string & {});

/**
 * Pixel crop rectangle in the oriented source image coordinate space.
 */
export interface CanvasCropArea {
  /** Left origin in pixels (`>= 0`). */
  x: number;
  /** Top origin in pixels (`>= 0`). */
  y: number;
  /** Selected region width in pixels (`>= 1`). */
  width: number;
  /** Selected region height in pixels (`>= 1`). */
  height: number;
}

/**
 * Accepted input image sources for {@link canvasResize}.
 */
export type CanvasResizeSource = File | Blob | HTMLImageElement | ImageBitmap | string;

/**
 * Built-in visual skin names for `<canvas-resize>`.
 */
export type CanvasResizeSkin = 'modern' | 'minimal' | (string & {});

/**
 * Configuration options accepted by {@link canvasResize}.
 */
export interface CanvasResizeOptions {
  /** Target width in pixels (`0` or omitted keeps width flexible based on height). */
  width?: number;
  /** Target height in pixels (`0` or omitted keeps height flexible based on width). */
  height?: number;
  /** Resize fit strategy. Defaults to `'inside'` (or `'cover'` when `crop` is `true`). */
  fit?: CanvasResizeFit;
  /** Shorthand for `fit: 'cover'` (center-crop), preserved from the 2012 API. */
  crop?: boolean;
  /** Explicit pixel crop region in the oriented source image (WYSIWYG interactive crop). */
  cropArea?: CanvasCropArea;
  /** Crop mask shape (`'rect'` or `'circle'`). Circular mask clips corners transparently on PNG/WebP/AVIF. */
  cropShape?: CanvasCropShape;
  /** Allow scaling images up beyond their intrinsic size when `fit` is `'inside'`. Defaults to `false`. */
  allowUpscale?: boolean;
  /** Clockwise 90-degree rotation step (`0`, `90`, `180`, or `270`). Defaults to `0`. */
  rotate?: number;
  /** Fine straighten angle in degrees (typically `-45` to `+45`), applied in addition to `rotate`. Defaults to `0`. */
  straighten?: number;
  /** Mirror the image horizontally. Defaults to `false`. */
  flipX?: boolean;
  /** Mirror the image vertically. Defaults to `false`. */
  flipY?: boolean;
  /** Output MIME type (`'auto'`, `'image/webp'`, `'image/jpeg'`, `'image/png'`, or `'image/avif'`). Defaults to `'auto'`. */
  format?: CanvasResizeFormat;
  /** Compression quality in `[0, 1]` or legacy `[1, 100]` scale (e.g. `0.82` or `82`). Defaults to `0.82`. */
  quality?: number;
  /** Optional canvas background fill color (defaults to `'#ffffff'` when exporting opaque JPEG). */
  background?: string;
  /** Canvas 2D downscaling interpolation quality (`'low'`, `'medium'`, `'high'`). Defaults to `'high'`. */
  smoothingQuality?: ImageSmoothingQuality;
  /** Use progressive 0.5× step-down passes when downscaling more than 2× to prevent aliasing. Defaults to `true`. */
  stepDown?: boolean;
  /** Custom output filename for the returned `File` instance. */
  fileName?: string;
}

/**
 * Computed output canvas size and draw placement rectangle.
 */
export interface CanvasResizeDimensions {
  /** Final output canvas width in pixels. */
  readonly canvasWidth: number;
  /** Final output canvas height in pixels. */
  readonly canvasHeight: number;
  /** Drawn image width before clipping in pixels. */
  readonly drawWidth: number;
  /** Drawn image height before clipping in pixels. */
  readonly drawHeight: number;
  /** Horizontal draw offset on the output canvas in pixels. */
  readonly offsetX: number;
  /** Vertical draw offset on the output canvas in pixels. */
  readonly offsetY: number;
}

/**
 * Output payload returned by {@link canvasResize}.
 */
export interface CanvasResizeResult {
  /** Resized image binary data as a `Blob`. */
  readonly blob: Blob;
  /** Resized image wrapped as a `File` with an updated extension. */
  readonly file: File;
  /** Base64 `data:` URL encoding of the resized image. */
  readonly dataUrl: string;
  /** Resized output width in pixels. */
  readonly width: number;
  /** Resized output height in pixels. */
  readonly height: number;
  /** Original input width in pixels (before resize/rotation). */
  readonly originalWidth: number;
  /** Original input height in pixels (before resize/rotation). */
  readonly originalHeight: number;
  /** Output byte size. */
  readonly size: number;
  /** Original input byte size (`0` when input was an `ImageBitmap` or element without blob size). */
  readonly originalSize: number;
  /** Bytes saved compared to `originalSize` (can be negative if output grew). */
  readonly savedBytes: number;
  /** Percentage size reduction (`0`–`100`, or negative if output grew). */
  readonly savedPercent: number;
  /** Actual MIME type of the encoded output image. */
  readonly format: string;
  /** Applied pixel crop rectangle in the oriented source image, if cropped. */
  readonly cropArea?: CanvasCropArea;
}
