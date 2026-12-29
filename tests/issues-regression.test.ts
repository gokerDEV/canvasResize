import { describe, expect, test } from 'bun:test';
import { CanvasResizeElement, registerCanvasResize } from '../src/element.js';
import { canvasResize } from '../src/resize.js';
import { computeTargetDimensions, dataUrlToBlob } from '../src/utils.js';

interface RecordedCanvas {
  width: number;
  height: number;
  fillStyle: string;
  filledRects: Array<[number, number, number, number]>;
  rotations: number[];
  smoothingEnabled: boolean;
  smoothingQuality: ImageSmoothingQuality;
  drawCalls: Array<{ dx: number; dy: number; dw: number; dh: number }>;
  encodedMime?: string;
  encodedQuality?: number;
}

function withMockGraphics(
  bitmapFactory: (source: Blob, opts?: ImageBitmapOptions) => { width: number; height: number; onClose?: () => void },
  fn: (state: {
    canvases: RecordedCanvas[];
    bitmapOptions: Array<ImageBitmapOptions | undefined>;
    closedCount: () => number;
  }) => Promise<void>
): Promise<void> {
  const origBitmap = globalThis.createImageBitmap;
  const origOffscreen = globalThis.OffscreenCanvas;
  const canvases: RecordedCanvas[] = [];
  const bitmapOptions: Array<ImageBitmapOptions | undefined> = [];
  let closed = 0;

  globalThis.createImageBitmap = (async (source: ImageBitmapSource, opts?: ImageBitmapOptions) => {
    bitmapOptions.push(opts);
    const spec = bitmapFactory(source as Blob, opts);
    return {
      width: spec.width,
      height: spec.height,
      close() {
        closed++;
        spec.onClose?.();
      },
    } as unknown as ImageBitmap;
  }) as typeof createImageBitmap;

  class MockOffscreenCanvas {
    width: number;
    height: number;
    #rec: RecordedCanvas;

    constructor(w: number, h: number) {
      this.width = w;
      this.height = h;
      this.#rec = {
        width: w,
        height: h,
        fillStyle: '',
        filledRects: [],
        rotations: [],
        smoothingEnabled: false,
        smoothingQuality: 'low',
        drawCalls: [],
      };
      canvases.push(this.#rec);
    }

    getContext() {
      const rec = this.#rec;
      return {
        set fillStyle(v: string) {
          rec.fillStyle = v;
        },
        get fillStyle() {
          return rec.fillStyle;
        },
        set imageSmoothingEnabled(v: boolean) {
          rec.smoothingEnabled = v;
        },
        set imageSmoothingQuality(v: ImageSmoothingQuality) {
          rec.smoothingQuality = v;
        },
        fillRect(x: number, y: number, w: number, h: number) {
          rec.filledRects.push([x, y, w, h]);
        },
        save() {},
        restore() {},
        translate() {},
        rotate(rad: number) {
          rec.rotations.push(rad);
        },
        scale() {},
        drawImage(_img: unknown, dx: number, dy: number, dw: number, dh: number) {
          rec.drawCalls.push({ dx, dy, dw, dh });
        },
      };
    }

    async convertToBlob(opts?: { type?: string; quality?: number }) {
      const type = opts?.type ?? 'image/png';
      this.#rec.encodedMime = type;
      this.#rec.encodedQuality = opts?.quality;
      const bytes = type === 'image/png' ? 600 : 120;
      return new Blob([new Uint8Array(bytes)], { type });
    }
  }

  globalThis.OffscreenCanvas = MockOffscreenCanvas as unknown as typeof OffscreenCanvas;

  return fn({ canvases, bitmapOptions, closedCount: () => closed }).finally(() => {
    globalThis.createImageBitmap = origBitmap;
    globalThis.OffscreenCanvas = origOffscreen;
  });
}

describe('GitHub Issues Regression Suite (#2 – #30)', () => {
  test('#30: rejects cleanly on corrupt/fake image files and emits cr:error on <canvas-resize>', async () => {
    const origBitmap = globalThis.createImageBitmap;
    const origImage = globalThis.Image;

    globalThis.createImageBitmap = (async () => {
      throw new DOMException('Invalid image data', 'EncodingError');
    }) as typeof createImageBitmap;

    class FailingImage {
      onerror: ((ev: Event) => void) | null = null;
      onload: ((ev: Event) => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onerror?.(new Event('error')));
      }
    }
    globalThis.Image = FailingImage as unknown as typeof Image;

    try {
      const fake = new File(['not an image at all'], 'fake.jpg', { type: 'image/jpeg' });
      await expect(canvasResize(fake, { width: 400 })).rejects.toThrow(/Unable to decode image/i);

      registerCanvasResize();
      const el = document.createElement('canvas-resize') as CanvasResizeElement;
      document.body.appendChild(el);
      let errorMessage = '';
      el.addEventListener('cr:error', (e) => {
        errorMessage = (e as CustomEvent<{ message?: string }>).detail?.message ?? '';
      });
      const res = await el.loadSource(fake);
      expect(res).toBeNull();
      expect(errorMessage).toMatch(/Unable to decode image/i);
      el.remove();
    } finally {
      globalThis.createImageBitmap = origBitmap;
      globalThis.Image = origImage;
    }
  });

  test('#30: rejects when decoded image has 0x0 dimensions', async () => {
    await withMockGraphics(
      () => ({ width: 0, height: 0 }),
      async ({ closedCount }) => {
        const file = new File([new Uint8Array(16)], 'zero.jpg', { type: 'image/jpeg' });
        await expect(canvasResize(file, { width: 300 })).rejects.toThrow(/zero dimensions/i);
        expect(closedCount()).toBe(1);
      }
    );
  });

  test('#29 & #7: requests native EXIF orientation from-image and rotates 90/180/270 accurately', async () => {
    await withMockGraphics(
      () => ({ width: 1600, height: 900 }),
      async ({ canvases, bitmapOptions }) => {
        const file = new File([new Uint8Array(512)], 'exif.jpg', { type: 'image/jpeg' });

        // Orientation 3 (180°) via rotate: 180 keeps 16:9 canvas with Math.PI rotation
        const r180 = await canvasResize(file, { width: 800, rotate: 180 });
        expect(bitmapOptions[0]).toEqual({ imageOrientation: 'from-image' });
        expect(r180.width).toBe(800);
        expect(r180.height).toBe(450);
        expect(canvases.at(-1)?.rotations).toEqual([Math.PI]);

        // Orientation 6 (90° CW) swaps axes cleanly
        const r90 = await canvasResize(file, { width: 450, rotate: 90 });
        expect(r90.width).toBe(450);
        expect(r90.height).toBe(800);
        expect(canvases.at(-1)?.rotations).toEqual([Math.PI / 2]);

        // Orientation 8 (270° CW / 90° CCW) swaps axes cleanly
        const r270 = await canvasResize(file, { width: 450, rotate: 270 });
        expect(r270.width).toBe(450);
        expect(r270.height).toBe(800);
        expect(canvases.at(-1)?.rotations).toEqual([(270 * Math.PI) / 180]);
      }
    );
  });

  test('#28: preserves exact MIME type (never application/octet-stream) and rejects malformed/empty data URLs', async () => {
    const jpegUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const blob = dataUrlToBlob(jpegUrl);
    expect(blob.type).toBe('image/jpeg');
    expect(blob.size).toBeGreaterThan(0);

    const pngUrl = 'data:image/png;charset=utf-8;base64,iVBORw0KGgo=';
    const pngBlob = dataUrlToBlob(pngUrl);
    expect(pngBlob.type).toBe('image/png');
    expect(pngBlob.size).toBeGreaterThan(0);

    expect(() => dataUrlToBlob('')).toThrow(/Invalid data URL/i);
    expect(() => dataUrlToBlob('data:image/jpeg;base64,')).toThrow(/empty payload/i);
    expect(() => dataUrlToBlob('data:;base64,SGVsbG8=')).toThrow(/missing MIME type/i);

    await withMockGraphics(
      () => ({ width: 800, height: 600 }),
      async () => {
        const file = new File([new Uint8Array(500)], 'photo.jpg', { type: 'image/jpeg' });
        const res = await canvasResize(file, { width: 400, format: 'image/jpeg' });
        expect(res.blob.type).toBe('image/jpeg');
        expect(res.file.type).toBe('image/jpeg');
        expect(res.size).toBeGreaterThan(0);
      }
    );
  });

  test('#26 & #13: converts PNG to compressed JPEG/WebP on demand while keeping auto PNG lossless', async () => {
    await withMockGraphics(
      () => ({ width: 2000, height: 1500 }),
      async ({ canvases }) => {
        const bigPng = new File([new Uint8Array(2_700)], 'huge.png', { type: 'image/png' });

        // Explicit JPEG conversion (#13)
        const asJpeg = await canvasResize(bigPng, { width: 800, format: 'image/jpeg', quality: 80 });
        expect(asJpeg.format).toBe('image/jpeg');
        expect(asJpeg.file.name).toBe('huge.jpg');
        expect(canvases.at(-1)?.encodedMime).toBe('image/jpeg');
        expect(canvases.at(-1)?.encodedQuality).toBe(0.8);
        expect(asJpeg.size).toBeLessThan(bigPng.size);

        // Explicit WebP compression (#26)
        const asWebp = await canvasResize(bigPng, { width: 800, format: 'image/webp', quality: 0.75 });
        expect(asWebp.format).toBe('image/webp');
        expect(asWebp.file.name).toBe('huge.webp');
        expect(asWebp.savedPercent).toBeGreaterThan(0);

        // Default auto preserves PNG transparency
        const autoPng = await canvasResize(bigPng, { width: 800 });
        expect(autoPng.format).toBe('image/png');
        expect(autoPng.file.name).toBe('huge.png');
      }
    );
  });

  test('#24, #23 & #11: transparent PNGs and GIFs are never cropped when crop=false and fill background on JPEG export', async () => {
    // Dimension math with crop: false must never crop either axis
    const dimsPng = computeTargetDimensions(1024, 1024, { width: 512, height: 512, crop: false });
    expect(dimsPng).toEqual({
      canvasWidth: 512,
      canvasHeight: 512,
      drawWidth: 512,
      drawHeight: 512,
      offsetX: 0,
      offsetY: 0,
    });

    const dimsGif = computeTargetDimensions(240, 480, { width: 300, height: 300, crop: false });
    expect(dimsGif.canvasWidth).toBe(150);
    expect(dimsGif.canvasHeight).toBe(300);
    expect(dimsGif.drawWidth).toBe(150);
    expect(dimsGif.drawHeight).toBe(300);

    await withMockGraphics(
      () => ({ width: 1024, height: 768 }),
      async ({ canvases }) => {
        const transparentPng = new File([new Uint8Array(1000)], 'alpha.png', { type: 'image/png' });

        // PNG -> PNG keeps full frame and does not paint opaque background
        const keptPng = await canvasResize(transparentPng, { width: 512, crop: false, format: 'image/png' });
        expect(keptPng.width).toBe(512);
        expect(keptPng.height).toBe(384);
        expect(canvases.at(-1)?.filledRects).toHaveLength(0);

        // PNG -> JPEG paints #ffffff background cleanly without bottom cropping
        const toJpeg = await canvasResize(transparentPng, { width: 512, crop: false, format: 'image/jpeg' });
        expect(toJpeg.width).toBe(512);
        expect(toJpeg.height).toBe(384);
        expect(canvases.at(-1)?.fillStyle).toBe('#ffffff');
        expect(canvases.at(-1)?.filledRects).toEqual([[0, 0, 512, 384]]);
      }
    );
  });

  test('#2 & #18: uses progressive 0.5x step-down resampling + high smoothing quality for >2x downscales', async () => {
    await withMockGraphics(
      () => ({ width: 4000, height: 3000 }),
      async ({ canvases }) => {
        const photo = new File([new Uint8Array(4000)], 'camera.jpg', { type: 'image/jpeg' });
        const res = await canvasResize(photo, { width: 400, format: 'image/webp' });

        expect(res.width).toBe(400);
        expect(res.height).toBe(300);
        // Progressive steps: 2000x1500 -> 1000x750 -> 500x375 -> final 400x300
        expect(canvases.length).toBeGreaterThanOrEqual(4);
        for (const c of canvases) {
          expect(c.smoothingEnabled).toBe(true);
          expect(c.smoothingQuality).toBe('high');
        }
        expect(canvases.at(-1)?.width).toBe(400);
        expect(canvases.at(-1)?.height).toBe(300);
      }
    );
  });

  test('#12, #8, #20 & #22: handles very large 24MP images cleanly in one pipeline and always releases ImageBitmap', async () => {
    await withMockGraphics(
      () => ({ width: 6000, height: 4000 }),
      async ({ closedCount }) => {
        const huge = new File([new Uint8Array(8192)], '24mp.jpg', { type: 'image/jpeg' });
        const res = await canvasResize(huge, { width: 1600, format: 'image/webp' });
        expect(res.width).toBe(1600);
        expect(res.height).toBe(1067);
        expect(closedCount()).toBe(1);
      }
    );
  });

  test('#16, #17, #25, #14 & #15: supports concurrent multi-file batch resize and dual thumbnail + full upload outputs with FormData-ready File', async () => {
    await withMockGraphics(
      (blob) => (blob.size > 1500 ? { width: 3000, height: 2000 } : { width: 1200, height: 800 }),
      async ({ closedCount }) => {
        const fileA = new File([new Uint8Array(2000)], 'a.jpg', { type: 'image/jpeg' });
        const fileB = new File([new Uint8Array(1000)], 'b.jpg', { type: 'image/jpeg' });

        // #16: thumbnail + larger server copy from the same File in parallel
        const [thumb, upload] = await Promise.all([
          canvasResize(fileA, { width: 200, quality: 75, format: 'image/webp' }),
          canvasResize(fileA, { width: 1600, quality: 85, format: 'image/jpeg' }),
        ]);
        expect(thumb.width).toBe(200);
        expect(upload.width).toBe(1600);
        expect(upload.file).toBeInstanceOf(File);
        expect(upload.file.name).toBe('a.jpg');

        // #17: multi-file concurrent batch resize
        const batch = await Promise.all([fileA, fileB].map((f) => canvasResize(f, { width: 600 })));
        expect(batch).toHaveLength(2);
        expect(batch[0]?.file.name).toBe('a.webp');
        expect(batch[1]?.file.name).toBe('b.webp');
        expect(closedCount()).toBe(4);
      }
    );
  });
});
