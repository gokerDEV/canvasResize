import { describe, expect, test } from 'bun:test';
import { CanvasResizeElement, registerCanvasResize } from '../src/element.js';
import { canvasResize } from '../src/resize.js';

describe('canvasResize pipeline & <canvas-resize> element', () => {
  test('registers <canvas-resize> with open shadow root and reflects attributes', () => {
    registerCanvasResize();
    const el = document.createElement('canvas-resize') as CanvasResizeElement;
    el.setAttribute('width', '640');
    el.setAttribute('height', '480');
    el.setAttribute('quality', '75');
    el.setAttribute('rotate', '90');
    el.setAttribute('crop', '');
    el.setAttribute('skin', 'minimal');
    document.body.appendChild(el);

    expect(el.shadowRoot).not.toBeNull();
    expect(el.width).toBe(640);
    expect(el.height).toBe(480);
    expect(el.quality).toBe(0.75);
    expect(el.rotate).toBe(90);
    expect(el.crop).toBe(true);
    expect(el.skin).toBe('minimal');

    el.remove();
  });

  test('executes canvasResize end-to-end with mocked OffscreenCanvas and createImageBitmap', async () => {
    const origBitmap = globalThis.createImageBitmap;
    const origOffscreen = globalThis.OffscreenCanvas;

    let drawnW = 0;
    let drawnH = 0;
    let createdW = 0;
    let createdH = 0;

    globalThis.createImageBitmap = (async () =>
      ({
        width: 2000,
        height: 1000,
        close() {},
      }) as unknown as ImageBitmap) as typeof createImageBitmap;

    class MockOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
        createdW = w;
        createdH = h;
      }
      getContext() {
        return {
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
          fillStyle: '',
          fillRect() {},
          save() {},
          restore() {},
          translate() {},
          rotate() {},
          scale() {},
          drawImage(_img: unknown, _x: number, _y: number, w: number, h: number) {
            drawnW = w;
            drawnH = h;
          },
        };
      }
      async convertToBlob(opts?: { type?: string }) {
        return new Blob([new Uint8Array(128)], { type: opts?.type ?? 'image/webp' });
      }
    }

    globalThis.OffscreenCanvas = MockOffscreenCanvas as unknown as typeof OffscreenCanvas;

    try {
      const input = new File([new Uint8Array(1024)], 'hero.jpg', { type: 'image/jpeg' });
      const res = await canvasResize(input, { width: 1000, quality: 80, format: 'image/webp' });

      expect(createdW).toBe(1000);
      expect(createdH).toBe(500);
      expect(drawnW).toBe(1000);
      expect(drawnH).toBe(500);
      expect(res.width).toBe(1000);
      expect(res.height).toBe(500);
      expect(res.originalWidth).toBe(2000);
      expect(res.originalHeight).toBe(1000);
      expect(res.format).toBe('image/webp');
      expect(res.file.name).toBe('hero.webp');
      expect(res.savedBytes).toBe(1024 - 128);
      expect(res.savedPercent).toBe(88);
      expect(res.dataUrl.startsWith('data:image/webp;base64,')).toBe(true);
    } finally {
      globalThis.createImageBitmap = origBitmap;
      globalThis.OffscreenCanvas = origOffscreen;
    }
  });
});
