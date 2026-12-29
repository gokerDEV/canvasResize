import { afterEach, describe, expect, it } from 'bun:test';
import {
  clampPanToCropBox,
  fitCropBoxInRect,
  getRotatedBoundingBox,
  parseAspectRatio,
  resizeCropBoxByHandle,
  viewportToSourceCropArea,
} from '../src/crop.js';
import { CanvasResizeElement, registerCanvasResize } from '../src/element.js';

registerCanvasResize();

afterEach(() => {
  document.body.innerHTML = '';
});

describe('canvasResize interactive crop & viewport geometry', () => {
  it('parses aspect ratio presets and custom ratios cleanly', () => {
    expect(parseAspectRatio('free')).toBeNull();
    expect(parseAspectRatio('none')).toBeNull();
    expect(parseAspectRatio('')).toBeNull();
    expect(parseAspectRatio('1:1')).toBe(1);
    expect(parseAspectRatio('16:9')).toBeCloseTo(16 / 9, 5);
    expect(parseAspectRatio('4/3')).toBeCloseTo(4 / 3, 5);
    expect(parseAspectRatio(1.5)).toBe(1.5);
    expect(parseAspectRatio('invalid')).toBeNull();
  });

  it('computes rotated bounding boxes for orthogonal and arbitrary straighten angles', () => {
    expect(getRotatedBoundingBox(1920, 1080, 0)).toEqual({ width: 1920, height: 1080 });
    expect(getRotatedBoundingBox(1920, 1080, 90)).toEqual({ width: 1080, height: 1920 });
    expect(getRotatedBoundingBox(1920, 1080, 180)).toEqual({ width: 1920, height: 1080 });
    expect(getRotatedBoundingBox(1920, 1080, 270)).toEqual({ width: 1080, height: 1920 });

    const rot45 = getRotatedBoundingBox(1000, 1000, 45);
    expect(rot45.width).toBe(Math.round(1000 * Math.SQRT2));
    expect(rot45.height).toBe(Math.round(1000 * Math.SQRT2));
  });

  it('fits centered crop boxes inside an image rect respecting aspect ratios', () => {
    const imgRect = { x: 40, y: 20, width: 400, height: 200 };
    const square = fitCropBoxInRect(imgRect, 1, 0.8);
    expect(square.width).toBeCloseTo(160, 5);
    expect(square.height).toBeCloseTo(160, 5);
    expect(square.x).toBeCloseTo(40 + (400 - 160) / 2, 5);
    expect(square.y).toBeCloseTo(20 + (200 - 160) / 2, 5);

    const free = fitCropBoxInRect(imgRect, null, 0.8);
    expect(free.width).toBeCloseTo(320, 5);
    expect(free.height).toBeCloseTo(160, 5);
  });

  it('clamps pan offsets so the rendered image always covers the crop box', () => {
    const stageW = 600;
    const stageH = 400;
    const imgW = 500;
    const imgH = 300;
    const cropBox = { x: 200, y: 120, width: 200, height: 160 };

    // Pushing far right cannot move imgLeft past cropBox.x
    const tooRight = clampPanToCropBox(500, 0, stageW, stageH, imgW, imgH, cropBox);
    const imgLeftRight = stageW / 2 + tooRight.panX - imgW / 2;
    expect(imgLeftRight).toBeLessThanOrEqual(cropBox.x + 0.001);

    // Pushing far left cannot move imgRight left of cropBox.x + cropBox.width
    const tooLeft = clampPanToCropBox(-500, 0, stageW, stageH, imgW, imgH, cropBox);
    const imgRightLeft = stageW / 2 + tooLeft.panX + imgW / 2;
    expect(imgRightLeft).toBeGreaterThanOrEqual(cropBox.x + cropBox.width - 0.001);
  });

  it('resizes crop box handles cleanly in both free and locked-aspect modes', () => {
    const bounds = { x: 0, y: 0, width: 400, height: 300 };
    const start = { x: 100, y: 75, width: 200, height: 150 };

    const freeSE = resizeCropBoxByHandle(start, 'se', 50, -30, bounds, null);
    expect(freeSE).toEqual({ x: 100, y: 75, width: 250, height: 120 });

    // Locked 1:1 square handle drag maintains exact 1:1 ratio and stays within bounds
    const startSq = { x: 100, y: 50, width: 150, height: 150 };
    const lockedSE = resizeCropBoxByHandle(startSq, 'se', 80, 10, bounds, 1);
    expect(lockedSE.width).toBeCloseTo(lockedSE.height, 4);
    expect(lockedSE.x + lockedSE.width).toBeLessThanOrEqual(bounds.width + 0.001);
    expect(lockedSE.y + lockedSE.height).toBeLessThanOrEqual(bounds.height + 0.001);

    // Enforces minimum size when dragging past opposite edge
    const shrunk = resizeCropBoxByHandle(start, 'nw', 500, 500, bounds, null, 44);
    expect(shrunk.width).toBeGreaterThanOrEqual(44);
    expect(shrunk.height).toBeGreaterThanOrEqual(44);
  });

  it('maps viewport pan, zoom, and crop box into exact source image pixel coordinates', () => {
    // Source 1000x500 displayed at baseScale=0.5 (500x250) inside 600x400 stage
    // At zoom=2 -> rendered 1000x500 centered (imgLeft=-200, imgTop=-50)
    // Crop box centered 200x200 at (200, 100) => relX=0.4, relY=0.3, relW=0.2, relH=0.4 => 400,150,200,200
    const area = viewportToSourceCropArea(
      600,
      400,
      0.5,
      2,
      0,
      0,
      { x: 200, y: 100, width: 200, height: 200 },
      1000,
      500
    );
    expect(area).toEqual({ x: 400, y: 150, width: 200, height: 200 });
  });

  it('mounts <canvas-resize> with 8 interactive crop handles, aspect presets, and zoom/straighten controls', () => {
    const el = document.createElement('canvas-resize') as CanvasResizeElement;
    el.setAttribute('aspect', '1:1');
    el.setAttribute('shape', 'circle');
    document.body.appendChild(el);

    const root = el.shadowRoot!;
    expect(root.querySelectorAll('.handle').length).toBe(8);
    expect(root.querySelector('.crop-frame')?.classList.contains('is-circle')).toBe(true);
    expect(root.querySelector('.in-zoom')).not.toBeNull();
    expect(root.querySelector('.in-str')).not.toBeNull();

    el.setZoom(2.5);
    expect(el.zoom).toBe(2.5);
    el.resetView();
    expect(el.zoom).toBe(1);
  });
});
