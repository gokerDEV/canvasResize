import type { CanvasCropArea, CanvasCropHandle } from './types.js';

/**
 * Parses an aspect ratio preset (`'free'`, `'1:1'`, `'16:9'`, `'4:3'`, `'3:4'`,
 * `'16/9'`, or a positive number) into a numeric `width / height` ratio, or
 * `null` for unrestricted free-form cropping.
 */
export function parseAspectRatio(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    return Number.isFinite(input) && input > 0 ? input : null;
  }
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed === 'free' || trimmed === 'none' || trimmed === 'auto') {
    return null;
  }
  const ratioMatch = /^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (ratioMatch) {
    const w = Number(ratioMatch[1]);
    const h = Number(ratioMatch[2]);
    return w > 0 && h > 0 ? w / h : null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Computes the axis-aligned bounding box `{ width, height }` of a rectangle
 * rotated by `angleDeg` degrees clockwise.
 */
export function getRotatedBoundingBox(
  width: number,
  height: number,
  angleDeg: number
): { width: number; height: number } {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const norm = ((angleDeg % 360) + 360) % 360;
  if (norm === 0 || norm === 180) {
    return { width: Math.round(safeW), height: Math.round(safeH) };
  }
  if (norm === 90 || norm === 270) {
    return { width: Math.round(safeH), height: Math.round(safeW) };
  }
  const rad = (norm * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    width: Math.max(1, Math.round(safeW * c + safeH * s)),
    height: Math.max(1, Math.round(safeW * s + safeH * c)),
  };
}

/**
 * Computes a centered default crop selection rectangle inside `imageRect`
 * matching `aspect` (or `fillRatio` of `imageRect` in free mode).
 */
export function fitCropBoxInRect(
  imageRect: CanvasCropArea,
  aspect: number | null,
  fillRatio = 0.84
): CanvasCropArea {
  const maxW = Math.max(20, imageRect.width * fillRatio);
  const maxH = Math.max(20, imageRect.height * fillRatio);
  let w = maxW;
  let h = maxH;

  if (aspect && aspect > 0) {
    if (maxW / maxH > aspect) {
      h = maxH;
      w = h * aspect;
    } else {
      w = maxW;
      h = w / aspect;
    }
  }

  return {
    x: imageRect.x + (imageRect.width - w) / 2,
    y: imageRect.y + (imageRect.height - h) / 2,
    width: w,
    height: h,
  };
}

/**
 * Clamps image pan offsets `(panX, panY)` so the rendered image completely
 * covers `cropBox` with zero blank margin gaps.
 */
export function clampPanToCropBox(
  panX: number,
  panY: number,
  stageW: number,
  stageH: number,
  imgW: number,
  imgH: number,
  cropBox: CanvasCropArea
): { panX: number; panY: number } {
  // imgLeft = stageW/2 + panX - imgW/2 must satisfy:
  // imgLeft <= cropBox.x  AND  imgLeft + imgW >= cropBox.x + cropBox.width
  const minPanX = cropBox.x + cropBox.width - stageW / 2 - imgW / 2;
  const maxPanX = cropBox.x - stageW / 2 + imgW / 2;
  const minPanY = cropBox.y + cropBox.height - stageH / 2 - imgH / 2;
  const maxPanY = cropBox.y - stageH / 2 + imgH / 2;

  const clampedX =
    minPanX > maxPanX ? (minPanX + maxPanX) / 2 : Math.min(maxPanX, Math.max(minPanX, panX));
  const clampedY =
    minPanY > maxPanY ? (minPanY + maxPanY) / 2 : Math.min(maxPanY, Math.max(minPanY, panY));

  return { panX: clampedX, panY: clampedY };
}

/**
 * Resizes a crop selection box when dragging one of its 8 corner/edge handles,
 * strictly respecting `bounds`, `minSize`, and optional locked `aspect` ratio.
 */
export function resizeCropBoxByHandle(
  startBox: CanvasCropArea,
  handle: CanvasCropHandle,
  dx: number,
  dy: number,
  bounds: CanvasCropArea,
  aspect: number | null,
  minSize = 44
): CanvasCropArea {
  let left = startBox.x;
  let top = startBox.y;
  let right = startBox.x + startBox.width;
  let bottom = startBox.y + startBox.height;

  const bRight = bounds.x + bounds.width;
  const bBottom = bounds.y + bounds.height;
  const minW = Math.min(minSize, bounds.width);
  const minH = Math.min(minSize, bounds.height);

  if (handle.includes('w')) left = Math.min(right - minW, Math.max(bounds.x, left + dx));
  if (handle.includes('e')) right = Math.max(left + minW, Math.min(bRight, right + dx));
  if (handle.includes('n')) top = Math.min(bottom - minH, Math.max(bounds.y, top + dy));
  if (handle.includes('s')) bottom = Math.max(top + minH, Math.min(bBottom, bottom + dy));

  let width = right - left;
  let height = bottom - top;

  if (aspect && aspect > 0) {
    const isHorizontalEdge = handle === 'e' || handle === 'w';
    const isVerticalEdge = handle === 'n' || handle === 's';

    if (isVerticalEdge) {
      width = height * aspect;
      const cx = startBox.x + startBox.width / 2;
      left = cx - width / 2;
      right = cx + width / 2;
    } else if (isHorizontalEdge) {
      height = width / aspect;
      const cy = startBox.y + startBox.height / 2;
      top = cy - height / 2;
      bottom = cy + height / 2;
    } else {
      // Corner drag: anchor the opposite corner and match aspect ratio
      const targetH = width / aspect;
      if (handle.includes('n')) {
        top = bottom - targetH;
      } else {
        bottom = top + targetH;
      }
      height = bottom - top;
    }

    // Clamp to bounds while preserving exact aspect ratio
    if (left < bounds.x) {
      left = bounds.x;
      width = right - left;
      height = width / aspect;
      if (handle.includes('n')) top = bottom - height;
      else bottom = top + height;
    }
    if (right > bRight) {
      right = bRight;
      width = right - left;
      height = width / aspect;
      if (handle.includes('n')) top = bottom - height;
      else bottom = top + height;
    }
    if (top < bounds.y) {
      top = bounds.y;
      height = bottom - top;
      width = height * aspect;
      if (handle.includes('w')) left = right - width;
      else right = left + width;
    }
    if (bottom > bBottom) {
      bottom = bBottom;
      height = bottom - top;
      width = height * aspect;
      if (handle.includes('w')) left = right - width;
      else right = left + width;
    }
  }

  return {
    x: left,
    y: top,
    width: Math.max(minW, width),
    height: Math.max(minH, height),
  };
}

/**
 * Converts interactive stage coordinates (crop box + image pan & zoom) into an
 * exact pixel {@link CanvasCropArea} inside the oriented source image.
 */
export function viewportToSourceCropArea(
  stageW: number,
  stageH: number,
  baseScale: number,
  zoom: number,
  panX: number,
  panY: number,
  cropBox: CanvasCropArea,
  sourceBboxW: number,
  sourceBboxH: number
): CanvasCropArea {
  const imgW = Math.max(1, sourceBboxW * baseScale * zoom);
  const imgH = Math.max(1, sourceBboxH * baseScale * zoom);
  const imgLeft = stageW / 2 + panX - imgW / 2;
  const imgTop = stageH / 2 + panY - imgH / 2;

  const relX = (cropBox.x - imgLeft) / imgW;
  const relY = (cropBox.y - imgTop) / imgH;
  const relW = cropBox.width / imgW;
  const relH = cropBox.height / imgH;

  const x = Math.max(0, Math.min(sourceBboxW - 1, Math.round(relX * sourceBboxW)));
  const y = Math.max(0, Math.min(sourceBboxH - 1, Math.round(relY * sourceBboxH)));
  const width = Math.max(1, Math.min(sourceBboxW - x, Math.round(relW * sourceBboxW)));
  const height = Math.max(1, Math.min(sourceBboxH - y, Math.round(relH * sourceBboxH)));

  return { x, y, width, height };
}
