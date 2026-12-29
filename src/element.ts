/**
 * Zero-dependency interactive `<canvas-resize>` Web Component with WYSIWYG
 * crop selection (8 corner/edge handles), mouse/touch pan & pinch-to-zoom,
 * aspect ratio presets (`Free`, `1:1`, `16:9`, `4:3`, `3:4`, `Circle`),
 * 90° rotation, fine straighten slider, horizontal/vertical flip, live
 * compression stats, and one-click WebP/JPEG/PNG/AVIF download.
 *
 * @example
 * ```html
 * <script type="module" src="https://unpkg.com/@goker/canvasresize/dist/element.js"></script>
 * <canvas-resize width="800" aspect="1:1" quality="82" format="image/webp"></canvas-resize>
 * ```
 *
 * @module
 */

import {
  clampPanToCropBox,
  fitCropBoxInRect,
  getRotatedBoundingBox,
  parseAspectRatio,
  resizeCropBoxByHandle,
  viewportToSourceCropArea,
} from './crop.js';
import { canvasResize } from './resize.js';
import { applyElementStyles } from './styles.js';
import type {
  CanvasAspectPreset,
  CanvasCropArea,
  CanvasCropHandle,
  CanvasCropShape,
  CanvasResizeFormat,
  CanvasResizeResult,
  CanvasResizeRotation,
  CanvasResizeSkin,
  CanvasResizeSource,
} from './types.js';
import { formatBytes, normalizeQuality, normalizeRotation } from './utils.js';

const BaseHTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);

interface LoadedMedia {
  drawable: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

/**
 * Interactive `<canvas-resize>` Custom Element for client-side image cropping,
 * pan/zoom, rotation, flipping, resizing, and compression with zero dependencies.
 */
export class CanvasResizeElement extends BaseHTMLElement {
  /** HTML attributes observed by the custom element lifecycle. */
  static readonly observedAttributes = [
    'width',
    'height',
    'quality',
    'format',
    'crop',
    'aspect',
    'shape',
    'rotate',
    'straighten',
    'skin',
    'src',
    'demo',
  ] as const;

  #source: CanvasResizeSource | null = null;
  #media: LoadedMedia | null = null;
  #result: CanvasResizeResult | null = null;
  #abort: AbortController | null = null;
  #resizeObserver: ResizeObserver | null = null;
  #processing = false;
  #exportTimer: ReturnType<typeof setTimeout> | null = null;
  #rafId = 0;

  // Interactive viewport state
  #stageW = 560;
  #stageH = 340;
  #zoom = 1;
  #panX = 0;
  #panY = 0;
  #flipX = false;
  #flipY = false;
  #straighten = 0;
  #cropShape: CanvasCropShape = 'rect';
  #aspect: number | null = null;
  #aspectPreset: CanvasAspectPreset = 'free';
  #cropBox: CanvasCropArea = { x: 40, y: 24, width: 200, height: 160 };
  #cropInitialized = false;

  // Pointer & pinch tracking
  #pointers = new Map<number, { x: number; y: number }>();
  #activeHandle: CanvasCropHandle | null = null;
  #dragStart = { x: 0, y: 0, panX: 0, panY: 0 };
  #handleStartBox: CanvasCropArea = { x: 0, y: 0, width: 0, height: 0 };
  #pinchStart: { dist: number; zoom: number; midX: number; midY: number; panX: number; panY: number } | null =
    null;

  // Shadow DOM refs
  #stage!: HTMLDivElement;
  #canvas!: HTMLCanvasElement;
  #cropLayer!: HTMLDivElement;
  #cropFrame!: HTMLDivElement;
  #stageBadge!: HTMLDivElement;
  #stageHint!: HTMLDivElement;
  #emptyEl!: HTMLDivElement;
  #fileInput!: HTMLInputElement;
  #aspectBtns!: HTMLButtonElement[];
  #rotLeftBtn!: HTMLButtonElement;
  #rotRightBtn!: HTMLButtonElement;
  #flipXBtn!: HTMLButtonElement;
  #flipYBtn!: HTMLButtonElement;
  #resetBtn!: HTMLButtonElement;
  #replaceBtn!: HTMLButtonElement;
  #zoomInput!: HTMLInputElement;
  #zoomVal!: HTMLSpanElement;
  #straightenInput!: HTMLInputElement;
  #straightenVal!: HTMLSpanElement;
  #widthInput!: HTMLInputElement;
  #heightInput!: HTMLInputElement;
  #formatSelect!: HTMLSelectElement;
  #qualityInput!: HTMLInputElement;
  #qualityVal!: HTMLSpanElement;
  #statsEl!: HTMLDivElement;
  #downloadBtn!: HTMLButtonElement;
  #errorEl!: HTMLDivElement;

  /** Creates the open Shadow DOM, interactive canvas stage, crop handles, and toolbars. */
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    applyElementStyles(root);
    root.innerHTML = `
      <div class="shell">
        <div class="stage is-empty" part="stage" tabindex="0" aria-label="Interactive image crop and zoom canvas">
          <canvas class="viewport-canvas"></canvas>
          <div class="crop-layer" hidden>
            <div class="crop-frame" part="crop-frame">
              <div class="crop-grid" aria-hidden="true"></div>
              <div class="handle handle-nw" data-handle="nw"></div>
              <div class="handle handle-ne" data-handle="ne"></div>
              <div class="handle handle-sw" data-handle="sw"></div>
              <div class="handle handle-se" data-handle="se"></div>
              <div class="handle handle-n" data-handle="n"></div>
              <div class="handle handle-s" data-handle="s"></div>
              <div class="handle handle-e" data-handle="e"></div>
              <div class="handle handle-w" data-handle="w"></div>
            </div>
          </div>
          <div class="stage-badge" hidden></div>
          <div class="stage-hint" hidden>Drag to pan · Wheel / Pinch to zoom · Drag corners to crop</div>
          <div class="empty">
            <strong>Drop an image or click to edit</strong>
            <span>Interactive crop, pan, zoom, rotate &amp; WebP/JPEG/PNG/AVIF export — 100% local</span>
          </div>
          <input class="file-input" type="file" accept="image/*" aria-label="Choose image" />
        </div>

        <div class="toolbar" part="toolbar">
          <div class="pill-group" role="group" aria-label="Aspect ratio">
            <button type="button" class="btn is-active" data-aspect="free">Free</button>
            <button type="button" class="btn" data-aspect="1:1">1:1</button>
            <button type="button" class="btn" data-aspect="16:9">16:9</button>
            <button type="button" class="btn" data-aspect="4:3">4:3</button>
            <button type="button" class="btn" data-aspect="circle">Circle</button>
          </div>
          <div class="pill-group" role="group" aria-label="Transform">
            <button type="button" class="btn btn-rot-l" title="Rotate -90°">↺ -90°</button>
            <button type="button" class="btn btn-rot-r" title="Rotate +90°">↻ 90°</button>
            <button type="button" class="btn btn-flip-x" title="Flip horizontal">Flip H</button>
            <button type="button" class="btn btn-flip-y" title="Flip vertical">Flip V</button>
            <button type="button" class="btn btn-reset" title="Reset view">Reset</button>
            <button type="button" class="btn btn-replace" title="Choose another image">Open</button>
          </div>
        </div>

        <div class="sliders-bar" part="sliders">
          <div class="field">
            <label for="cr-zoom"><span>Zoom</span><span class="zoom-val">1.00×</span></label>
            <input id="cr-zoom" class="in-zoom" type="range" min="1" max="5" step="0.02" value="1" />
          </div>
          <div class="field field-straighten">
            <label for="cr-str"><span>Straighten</span><span class="str-val">0°</span></label>
            <input id="cr-str" class="in-str" type="range" min="-45" max="45" step="1" value="0" />
          </div>
        </div>

        <div class="controls" part="controls">
          <div class="field">
            <label for="cr-w">Max Width (px)</label>
            <input id="cr-w" class="in-w" type="number" min="0" max="8192" step="10" value="800" />
          </div>
          <div class="field">
            <label for="cr-h">Max Height (px)</label>
            <input id="cr-h" class="in-h" type="number" min="0" max="8192" step="10" value="0" />
          </div>
          <div class="field">
            <label for="cr-f">Format</label>
            <select id="cr-f" class="in-f">
              <option value="image/webp">WebP</option>
              <option value="image/jpeg">JPEG</option>
              <option value="image/png">PNG</option>
              <option value="image/avif">AVIF</option>
            </select>
          </div>
          <div class="field">
            <label for="cr-q"><span>Quality</span><span class="q-val">82%</span></label>
            <input id="cr-q" class="in-q" type="range" min="10" max="100" step="1" value="82" />
          </div>
        </div>

        <div class="stats" part="stats">
          <div class="stat-pills"><span class="pill">No image loaded</span></div>
          <button type="button" class="btn is-primary btn-download" disabled>Download</button>
        </div>

        <div class="error" hidden></div>
      </div>
    `;

    const q = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
    this.#stage = q('.stage');
    this.#canvas = q('.viewport-canvas');
    this.#cropLayer = q('.crop-layer');
    this.#cropFrame = q('.crop-frame');
    this.#stageBadge = q('.stage-badge');
    this.#stageHint = q('.stage-hint');
    this.#emptyEl = q('.empty');
    this.#fileInput = q('.file-input');
    this.#aspectBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-aspect]'));
    this.#rotLeftBtn = q('.btn-rot-l');
    this.#rotRightBtn = q('.btn-rot-r');
    this.#flipXBtn = q('.btn-flip-x');
    this.#flipYBtn = q('.btn-flip-y');
    this.#resetBtn = q('.btn-reset');
    this.#replaceBtn = q('.btn-replace');
    this.#zoomInput = q('.in-zoom');
    this.#zoomVal = q('.zoom-val');
    this.#straightenInput = q('.in-str');
    this.#straightenVal = q('.str-val');
    this.#widthInput = q('.in-w');
    this.#heightInput = q('.in-h');
    this.#formatSelect = q('.in-f');
    this.#qualityInput = q('.in-q');
    this.#qualityVal = q('.q-val');
    this.#statsEl = q('.stats');
    this.#downloadBtn = q('.btn-download');
    this.#errorEl = q('.error');
  }

  /** Connects pointer, wheel, pinch, keyboard, resize, and toolbar listeners. */
  connectedCallback(): void {
    if (this.#abort) return;
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    this.#syncInputsFromAttrs();
    this.#measureStage();

    if (typeof ResizeObserver !== 'undefined') {
      this.#resizeObserver = new ResizeObserver(() => {
        const prevW = this.#stageW;
        const prevH = this.#stageH;
        this.#measureStage();
        if (this.#media && (Math.abs(prevW - this.#stageW) > 1 || Math.abs(prevH - this.#stageH) > 1)) {
          this.#resetCropBoxToAspect();
          this.#scheduleRender();
        }
      });
      this.#resizeObserver.observe(this.#stage);
    }

    // Open / replace file
    this.#emptyEl.addEventListener('click', () => this.#fileInput.click(), { signal });
    this.#replaceBtn.addEventListener('click', () => this.#fileInput.click(), { signal });
    this.#fileInput.addEventListener(
      'change',
      () => {
        const file = this.#fileInput.files?.[0];
        if (file) void this.loadSource(file);
        this.#fileInput.value = '';
      },
      { signal }
    );

    // Drag & drop image file onto stage
    this.#stage.addEventListener(
      'dragover',
      (e) => {
        e.preventDefault();
        this.#stage.classList.add('is-dragover');
      },
      { signal }
    );
    this.#stage.addEventListener(
      'dragleave',
      () => this.#stage.classList.remove('is-dragover'),
      { signal }
    );
    this.#stage.addEventListener(
      'drop',
      (e) => {
        e.preventDefault();
        this.#stage.classList.remove('is-dragover');
        const file = e.dataTransfer?.files?.[0];
        if (file) void this.loadSource(file);
      },
      { signal }
    );

    // Unified mouse + touch pointer gestures (pan, pinch-to-zoom, and 8 crop handles)
    this.#stage.addEventListener('pointerdown', (e) => this.#onPointerDown(e), { signal });
    this.#stage.addEventListener('pointermove', (e) => this.#onPointerMove(e), { signal });
    this.#stage.addEventListener('pointerup', (e) => this.#onPointerUp(e), { signal });
    this.#stage.addEventListener('pointercancel', (e) => this.#onPointerUp(e), { signal });

    // Wheel / trackpad zoom
    this.#stage.addEventListener(
      'wheel',
      (e) => {
        if (!this.#media) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.08 : 0.925;
        this.setZoom(this.#zoom * factor);
      },
      { passive: false, signal }
    );

    // Double-click resets view
    this.#stage.addEventListener(
      'dblclick',
      () => {
        if (this.#media) this.resetView();
      },
      { signal }
    );

    // Keyboard accessibility (arrows pan, +/- zoom, r rotates, 0 resets)
    this.#stage.addEventListener(
      'keydown',
      (e) => {
        if (!this.#media) return;
        const step = e.shiftKey ? 16 : 4;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          this.panBy(-step, 0);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          this.panBy(step, 0);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          this.panBy(0, -step);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          this.panBy(0, step);
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          this.setZoom(this.#zoom + 0.15);
        } else if (e.key === '-') {
          e.preventDefault();
          this.setZoom(this.#zoom - 0.15);
        } else if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          this.rotate = (((this.rotate + 90) % 360) as CanvasResizeRotation);
        } else if (e.key === '0') {
          e.preventDefault();
          this.resetView();
        }
      },
      { signal }
    );

    // Aspect & Shape pills
    for (const btn of this.#aspectBtns) {
      btn.addEventListener(
        'click',
        () => {
          const val = btn.dataset.aspect || 'free';
          if (val === 'circle') {
            this.#cropShape = 'circle';
            this.#aspectPreset = '1:1';
            this.#aspect = 1;
          } else {
            this.#cropShape = 'rect';
            this.#aspectPreset = val;
            this.#aspect = parseAspectRatio(val);
          }
          this.#syncAspectButtons(val);
          this.#cropFrame.classList.toggle('is-circle', this.#cropShape === 'circle');
          if (this.#media) {
            this.#resetCropBoxToAspect();
            this.#scheduleRender();
            this.#scheduleExport();
          }
        },
        { signal }
      );
    }

    // Transform buttons
    this.#rotLeftBtn.addEventListener(
      'click',
      () => {
        this.rotate = ((((this.rotate - 90) % 360) + 360) % 360) as CanvasResizeRotation;
      },
      { signal }
    );
    this.#rotRightBtn.addEventListener(
      'click',
      () => {
        this.rotate = (((this.rotate + 90) % 360) as CanvasResizeRotation);
      },
      { signal }
    );
    this.#flipXBtn.addEventListener(
      'click',
      () => {
        this.#flipX = !this.#flipX;
        this.#flipXBtn.classList.toggle('is-active', this.#flipX);
        this.#scheduleRender();
        this.#scheduleExport();
      },
      { signal }
    );
    this.#flipYBtn.addEventListener(
      'click',
      () => {
        this.#flipY = !this.#flipY;
        this.#flipYBtn.classList.toggle('is-active', this.#flipY);
        this.#scheduleRender();
        this.#scheduleExport();
      },
      { signal }
    );
    this.#resetBtn.addEventListener('click', () => this.resetView(), { signal });

    // Sliders
    this.#zoomInput.addEventListener(
      'input',
      () => this.setZoom(Number(this.#zoomInput.value) || 1),
      { signal }
    );
    this.#straightenInput.addEventListener(
      'input',
      () => {
        this.#straighten = Number(this.#straightenInput.value) || 0;
        this.#straightenVal.textContent = `${this.#straighten}°`;
        this.#clampAndSyncViewport();
        this.#scheduleRender();
        this.#scheduleExport();
      },
      { signal }
    );

    // Output controls
    this.#widthInput.addEventListener(
      'change',
      () => {
        this.width = Number(this.#widthInput.value) || 0;
        this.#scheduleExport(0);
      },
      { signal }
    );
    this.#heightInput.addEventListener(
      'change',
      () => {
        this.height = Number(this.#heightInput.value) || 0;
        this.#scheduleExport(0);
      },
      { signal }
    );
    this.#formatSelect.addEventListener(
      'change',
      () => {
        this.format = this.#formatSelect.value as CanvasResizeFormat;
        this.#scheduleExport(0);
      },
      { signal }
    );
    this.#qualityInput.addEventListener(
      'input',
      () => {
        this.#qualityVal.textContent = `${this.#qualityInput.value}%`;
      },
      { signal }
    );
    this.#qualityInput.addEventListener(
      'change',
      () => {
        this.quality = Number(this.#qualityInput.value) / 100;
        this.#scheduleExport(0);
      },
      { signal }
    );

    this.#downloadBtn.addEventListener(
      'click',
      async () => {
        const res = await this.process();
        if (!res) return;
        const url = URL.createObjectURL(res.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      { signal }
    );

    // Auto-load initial `src` or built-in interactive `demo` canvas image
    const initialSrc = this.getAttribute('src');
    if (initialSrc) {
      void this.loadSource(initialSrc);
    } else if (this.hasAttribute('demo')) {
      void this.#loadBuiltInDemo();
    }
  }

  /** Tears down listeners, observers, timers, and decoded image bitmaps. */
  disconnectedCallback(): void {
    this.#abort?.abort();
    this.#abort = null;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    if (this.#exportTimer !== null) {
      clearTimeout(this.#exportTimer);
      this.#exportTimer = null;
    }
    if (this.#rafId) {
      cancelAnimationFrame(this.#rafId);
      this.#rafId = 0;
    }
    this.#media?.cleanup();
    this.#media = null;
  }

  /** Reacts to attribute changes on the custom element. */
  attributeChangedCallback(name: string, oldVal: string | null, newVal: string | null): void {
    if (oldVal === newVal) return;
    this.#syncInputsFromAttrs();
    if (!this.isConnected) return;
    if (name === 'src' && newVal) {
      void this.loadSource(newVal);
      return;
    }
    if (name === 'rotate' || name === 'straighten' || name === 'aspect' || name === 'shape') {
      if (this.#media) {
        this.#resetCropBoxToAspect();
        this.#scheduleRender();
        this.#scheduleExport();
      }
      return;
    }
    if (this.#source && name !== 'skin') {
      this.#scheduleExport();
    }
  }

  /** Target max width in pixels (`0` preserves cropped width or derives from height). */
  get width(): number {
    return Number(this.getAttribute('width') ?? 800) || 0;
  }
  set width(val: number) {
    this.setAttribute('width', String(Math.max(0, Math.round(val))));
  }

  /** Target max height in pixels (`0` derives automatically from crop aspect ratio). */
  get height(): number {
    return Number(this.getAttribute('height') ?? 0) || 0;
  }
  set height(val: number) {
    this.setAttribute('height', String(Math.max(0, Math.round(val))));
  }

  /** Compression quality in `[0.01, 1]`. */
  get quality(): number {
    return normalizeQuality(Number(this.getAttribute('quality') ?? 0.82));
  }
  set quality(val: number) {
    this.setAttribute('quality', String(normalizeQuality(val)));
  }

  /** Output MIME format (`image/webp`, `image/jpeg`, `image/png`, `image/avif`, or `auto`). */
  get format(): CanvasResizeFormat {
    return (this.getAttribute('format') as CanvasResizeFormat) || 'image/webp';
  }
  set format(val: CanvasResizeFormat) {
    this.setAttribute('format', val);
  }

  /** Whether center-crop mode is flagged (preserved for v2.0 compatibility). */
  get crop(): boolean {
    return this.hasAttribute('crop');
  }
  set crop(on: boolean) {
    this.toggleAttribute('crop', Boolean(on));
  }

  /** Clockwise 90-degree rotation step (`0`, `90`, `180`, or `270`). */
  get rotate(): CanvasResizeRotation {
    return normalizeRotation(Number(this.getAttribute('rotate') ?? 0));
  }
  set rotate(val: CanvasResizeRotation) {
    this.setAttribute('rotate', String(normalizeRotation(val)));
  }

  /** Current zoom multiplier (`1` to `5`). */
  get zoom(): number {
    return this.#zoom;
  }
  set zoom(val: number) {
    this.setZoom(val);
  }

  /** Active aspect ratio preset (`'free'`, `'1:1'`, `'16:9'`, `'4:3'`, `'3:4'`). */
  get aspect(): CanvasAspectPreset {
    return this.#aspectPreset;
  }
  set aspect(val: CanvasAspectPreset) {
    this.setAttribute('aspect', val);
  }

  /** Active crop shape (`'rect'` or `'circle'`). */
  get shape(): CanvasCropShape {
    return this.#cropShape;
  }
  set shape(val: CanvasCropShape) {
    this.setAttribute('shape', val);
  }

  /** Visual skin name (`modern` or `minimal`). */
  get skin(): CanvasResizeSkin {
    return (this.getAttribute('skin') as CanvasResizeSkin) || 'modern';
  }
  set skin(val: CanvasResizeSkin) {
    this.setAttribute('skin', val);
  }

  /** Most recent exported resize result, or `null` before processing. */
  get result(): CanvasResizeResult | null {
    return this.#result;
  }

  /** Returns the current WYSIWYG pixel crop rectangle in the oriented source image. */
  getCropArea(): CanvasCropArea | null {
    if (!this.#media || !this.#cropInitialized) return null;
    const bbox = this.#getSourceBbox();
    const baseScale = this.#getBaseScale(bbox.width, bbox.height);
    return viewportToSourceCropArea(
      this.#stageW,
      this.#stageH,
      baseScale,
      this.#zoom,
      this.#panX,
      this.#panY,
      this.#cropBox,
      bbox.width,
      bbox.height
    );
  }

  /** Sets the interactive zoom factor (`1`–`5`), preserving the crop center. */
  setZoom(nextZoom: number): void {
    const clamped = Math.min(5, Math.max(1, Math.round(nextZoom * 100) / 100));
    if (!this.#media) {
      this.#zoom = clamped;
      this.#zoomInput.value = String(clamped);
      this.#zoomVal.textContent = `${clamped.toFixed(2)}×`;
      return;
    }
    const ratio = clamped / this.#zoom;
    const cropCx = this.#cropBox.x + this.#cropBox.width / 2 - this.#stageW / 2;
    const cropCy = this.#cropBox.y + this.#cropBox.height / 2 - this.#stageH / 2;
    this.#panX = cropCx - (cropCx - this.#panX) * ratio;
    this.#panY = cropCy - (cropCy - this.#panY) * ratio;
    this.#zoom = clamped;
    this.#zoomInput.value = String(clamped);
    this.#zoomVal.textContent = `${clamped.toFixed(2)}×`;
    this.#clampAndSyncViewport();
    this.#scheduleRender();
    this.#emitCropChange();
    this.#scheduleExport();
  }

  /** Pans the image behind the crop selection by `(dx, dy)` viewport pixels. */
  panBy(dx: number, dy: number): void {
    if (!this.#media) return;
    this.#panX += dx;
    this.#panY += dy;
    this.#clampAndSyncViewport();
    this.#scheduleRender();
    this.#emitCropChange();
    this.#scheduleExport();
  }

  /** Resets zoom, pan, rotation, straighten, flip, and crop box to defaults. */
  resetView(): void {
    this.#zoom = 1;
    this.#panX = 0;
    this.#panY = 0;
    this.#flipX = false;
    this.#flipY = false;
    this.#straighten = 0;
    this.#flipXBtn.classList.remove('is-active');
    this.#flipYBtn.classList.remove('is-active');
    this.#zoomInput.value = '1';
    this.#zoomVal.textContent = '1.00×';
    this.#straightenInput.value = '0';
    this.#straightenVal.textContent = '0°';
    if (this.rotate !== 0) {
      this.setAttribute('rotate', '0');
    }
    if (this.#media) {
      this.#resetCropBoxToAspect();
      this.#scheduleRender();
      this.#emitCropChange();
      this.#scheduleExport(0);
    }
  }

  /** Loads an image source into the interactive cropper and runs initial export. */
  async loadSource(source: CanvasResizeSource): Promise<CanvasResizeResult | null> {
    this.#source = source;
    this.#errorEl.hidden = true;

    try {
      const media = await this.#decodeForStage(source);
      this.#media?.cleanup();
      this.#media = media;
      this.#zoom = 1;
      this.#panX = 0;
      this.#panY = 0;
      this.#zoomInput.value = '1';
      this.#zoomVal.textContent = '1.00×';
      this.#stage.classList.remove('is-empty');
      this.#emptyEl.hidden = true;
      this.#cropLayer.hidden = false;
      this.#stageBadge.hidden = false;
      this.#stageHint.hidden = false;
      this.#measureStage();
      this.#resetCropBoxToAspect();
      this.#scheduleRender();
    } catch {
      // Headless / test environments without canvas image decode still run core canvasResize
      this.#cropInitialized = false;
    }

    return this.process();
  }

  /** Exports the current cropped, rotated, flipped, and resized image via {@link canvasResize}. */
  async process(): Promise<CanvasResizeResult | null> {
    if (!this.#source || this.#processing) return this.#result;
    this.#processing = true;
    this.#errorEl.hidden = true;

    try {
      const cropArea = this.getCropArea() ?? undefined;
      const res = await canvasResize(this.#source, {
        width: this.width,
        height: this.height,
        crop: !cropArea && this.crop,
        cropArea,
        cropShape: this.#cropShape,
        rotate: this.rotate,
        straighten: this.#straighten,
        flipX: this.#flipX,
        flipY: this.#flipY,
        format: this.format,
        quality: this.quality,
      });

      this.#result = res;
      this.#downloadBtn.disabled = false;

      const deltaLabel =
        res.originalSize > 0
          ? res.savedPercent >= 0
            ? `-${res.savedPercent}%`
            : `+${Math.abs(res.savedPercent)}%`
          : res.format.replace('image/', '').toUpperCase();

      const pillsEl = this.#statsEl.querySelector('.stat-pills');
      if (pillsEl) {
        pillsEl.innerHTML = `
          <span class="pill">${res.width}×${res.height}</span>
          <span class="pill">${res.originalSize > 0 ? `${formatBytes(res.originalSize)} → ` : ''}${formatBytes(res.size)}</span>
          <span class="pill is-good">${deltaLabel}</span>
        `;
      }

      this.dispatchEvent(new CustomEvent('cr:resize', { detail: res, bubbles: true, composed: true }));
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to resize image.';
      this.#errorEl.textContent = message;
      this.#errorEl.hidden = false;
      this.dispatchEvent(new CustomEvent('cr:error', { detail: { message }, bubbles: true, composed: true }));
      return null;
    } finally {
      this.#processing = false;
    }
  }

  // ── Pointer & Pinch Handling ───────────────────────────────────────────────

  #onPointerDown(e: PointerEvent): void {
    if (!this.#media) return;
    const target = e.target as HTMLElement | null;
    const handleAttr = target?.dataset?.handle as CanvasCropHandle | undefined;

    this.#stage.setPointerCapture?.(e.pointerId);
    this.#pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.#stage.classList.add('is-interacting');

    if (this.#pointers.size === 2) {
      // Transition into 2-finger pinch-to-zoom + pan
      this.#activeHandle = null;
      const [p1, p2] = Array.from(this.#pointers.values());
      if (p1 && p2) {
        this.#pinchStart = {
          dist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
          zoom: this.#zoom,
          midX: (p1.x + p2.x) / 2,
          midY: (p1.y + p2.y) / 2,
          panX: this.#panX,
          panY: this.#panY,
        };
      }
      return;
    }

    if (handleAttr) {
      this.#activeHandle = handleAttr;
      this.#dragStart = { x: e.clientX, y: e.clientY, panX: this.#panX, panY: this.#panY };
      this.#handleStartBox = { ...this.#cropBox };
    } else {
      this.#activeHandle = null;
      this.#stage.classList.add('is-panning');
      this.#dragStart = { x: e.clientX, y: e.clientY, panX: this.#panX, panY: this.#panY };
    }
  }

  #onPointerMove(e: PointerEvent): void {
    if (!this.#media || !this.#pointers.has(e.pointerId)) return;
    this.#pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.#pointers.size === 2 && this.#pinchStart) {
      const [p1, p2] = Array.from(this.#pointers.values());
      if (p1 && p2) {
        const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const nextZoom = Math.min(5, Math.max(1, this.#pinchStart.zoom * (dist / this.#pinchStart.dist)));
        this.#zoom = Math.round(nextZoom * 100) / 100;
        this.#panX = this.#pinchStart.panX + (midX - this.#pinchStart.midX);
        this.#panY = this.#pinchStart.panY + (midY - this.#pinchStart.midY);
        this.#zoomInput.value = String(this.#zoom);
        this.#zoomVal.textContent = `${this.#zoom.toFixed(2)}×`;
        this.#clampAndSyncViewport();
        this.#scheduleRender();
        this.#emitCropChange();
      }
      return;
    }

    const dx = e.clientX - this.#dragStart.x;
    const dy = e.clientY - this.#dragStart.y;

    if (this.#activeHandle) {
      const imgRect = this.#getVisibleImageRect();
      const stageBounds: CanvasCropArea = {
        x: Math.max(8, imgRect.x),
        y: Math.max(8, imgRect.y),
        width: Math.min(this.#stageW - 8, imgRect.x + imgRect.width) - Math.max(8, imgRect.x),
        height: Math.min(this.#stageH - 8, imgRect.y + imgRect.height) - Math.max(8, imgRect.y),
      };
      this.#cropBox = resizeCropBoxByHandle(
        this.#handleStartBox,
        this.#activeHandle,
        dx,
        dy,
        stageBounds,
        this.#aspect
      );
      this.#syncCropOverlay();
      this.#emitCropChange();
    } else {
      this.#panX = this.#dragStart.panX + dx;
      this.#panY = this.#dragStart.panY + dy;
      this.#clampAndSyncViewport();
      this.#scheduleRender();
      this.#emitCropChange();
    }
  }

  #onPointerUp(e: PointerEvent): void {
    if (!this.#pointers.has(e.pointerId)) return;
    this.#pointers.delete(e.pointerId);
    if (this.#pointers.size < 2) {
      this.#pinchStart = null;
    }
    if (this.#pointers.size === 0) {
      this.#activeHandle = null;
      this.#stage.classList.remove('is-panning', 'is-interacting');
      this.#scheduleExport(120);
    }
  }

  // ── Viewport Geometry & Canvas Rendering ───────────────────────────────────

  #measureStage(): void {
    const rect = this.#stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.#stageW = rect.width;
      this.#stageH = rect.height;
    }
  }

  #getTotalAngle(): number {
    return this.rotate + this.#straighten;
  }

  #getSourceBbox(): { width: number; height: number } {
    if (!this.#media) return { width: 1, height: 1 };
    return getRotatedBoundingBox(this.#media.width, this.#media.height, this.#getTotalAngle());
  }

  #getBaseScale(bboxW: number, bboxH: number): number {
    const pad = this.skin === 'minimal' ? 14 : 24;
    return Math.min(
      Math.max(20, this.#stageW - pad * 2) / bboxW,
      Math.max(20, this.#stageH - pad * 2) / bboxH
    );
  }

  #getVisibleImageRect(): CanvasCropArea {
    const bbox = this.#getSourceBbox();
    const scale = this.#getBaseScale(bbox.width, bbox.height) * this.#zoom;
    const w = bbox.width * scale;
    const h = bbox.height * scale;
    return {
      x: this.#stageW / 2 + this.#panX - w / 2,
      y: this.#stageH / 2 + this.#panY - h / 2,
      width: w,
      height: h,
    };
  }

  #resetCropBoxToAspect(): void {
    if (!this.#media) return;
    this.#panX = 0;
    this.#panY = 0;
    const bbox = this.#getSourceBbox();
    const baseScale = this.#getBaseScale(bbox.width, bbox.height);
    const dispW = bbox.width * baseScale;
    const dispH = bbox.height * baseScale;
    const baseRect: CanvasCropArea = {
      x: (this.#stageW - dispW) / 2,
      y: (this.#stageH - dispH) / 2,
      width: dispW,
      height: dispH,
    };
    this.#cropBox = fitCropBoxInRect(baseRect, this.#aspect, 0.84);
    this.#cropInitialized = true;
    this.#clampAndSyncViewport();
  }

  #clampAndSyncViewport(): void {
    if (!this.#media) return;
    const bbox = this.#getSourceBbox();
    const scale = this.#getBaseScale(bbox.width, bbox.height) * this.#zoom;
    const imgW = bbox.width * scale;
    const imgH = bbox.height * scale;

    // Ensure cropBox never exceeds current rendered image dimensions
    if (this.#cropBox.width > imgW || this.#cropBox.height > imgH) {
      const rect: CanvasCropArea = {
        x: Math.max(8, (this.#stageW - imgW) / 2),
        y: Math.max(8, (this.#stageH - imgH) / 2),
        width: Math.min(this.#stageW - 16, imgW),
        height: Math.min(this.#stageH - 16, imgH),
      };
      this.#cropBox = fitCropBoxInRect(rect, this.#aspect, 0.92);
    }

    const clamped = clampPanToCropBox(
      this.#panX,
      this.#panY,
      this.#stageW,
      this.#stageH,
      imgW,
      imgH,
      this.#cropBox
    );
    this.#panX = clamped.panX;
    this.#panY = clamped.panY;
    this.#syncCropOverlay();
  }

  #syncCropOverlay(): void {
    this.#cropFrame.style.left = `${this.#cropBox.x}px`;
    this.#cropFrame.style.top = `${this.#cropBox.y}px`;
    this.#cropFrame.style.width = `${this.#cropBox.width}px`;
    this.#cropFrame.style.height = `${this.#cropBox.height}px`;

    const crop = this.getCropArea();
    if (crop) {
      this.#stageBadge.textContent = `${crop.width}×${crop.height} px · ${this.#zoom.toFixed(1)}×`;
    }
  }

  #scheduleRender(): void {
    if (this.#rafId) return;
    if (typeof requestAnimationFrame === 'undefined') {
      this.#renderCanvas();
      return;
    }
    this.#rafId = requestAnimationFrame(() => {
      this.#rafId = 0;
      this.#renderCanvas();
    });
  }

  #renderCanvas(): void {
    if (!this.#media) return;
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const targetW = Math.max(1, Math.round(this.#stageW * dpr));
    const targetH = Math.max(1, Math.round(this.#stageH * dpr));
    if (this.#canvas.width !== targetW || this.#canvas.height !== targetH) {
      this.#canvas.width = targetW;
      this.#canvas.height = targetH;
    }

    const ctx = this.#canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, this.#stageW, this.#stageH);

    // Subtle transparency checkerboard behind the image
    const bbox = this.#getSourceBbox();
    const scale = this.#getBaseScale(bbox.width, bbox.height) * this.#zoom;
    const cx = this.#stageW / 2 + this.#panX;
    const cy = this.#stageH / 2 + this.#panY;

    ctx.translate(cx, cy);
    const angle = this.#getTotalAngle();
    if (angle !== 0) ctx.rotate((angle * Math.PI) / 180);
    if (this.#flipX || this.#flipY) {
      ctx.scale(this.#flipX ? -1 : 1, this.#flipY ? -1 : 1);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      this.#media.drawable,
      (-this.#media.width * scale) / 2,
      (-this.#media.height * scale) / 2,
      this.#media.width * scale,
      this.#media.height * scale
    );
    ctx.restore();
    this.#syncCropOverlay();
  }

  #emitCropChange(): void {
    const cropArea = this.getCropArea();
    if (!cropArea) return;
    this.dispatchEvent(
      new CustomEvent('cr:crop', {
        detail: {
          cropArea,
          zoom: this.#zoom,
          rotate: this.rotate,
          straighten: this.#straighten,
          flipX: this.#flipX,
          flipY: this.#flipY,
          cropShape: this.#cropShape,
        },
        bubbles: true,
        composed: true,
      })
    );
  }

  #scheduleExport(delayMs = 180): void {
    if (this.#exportTimer !== null) {
      clearTimeout(this.#exportTimer);
    }
    if (delayMs <= 0) {
      this.#exportTimer = null;
      void this.process();
      return;
    }
    this.#exportTimer = setTimeout(() => {
      this.#exportTimer = null;
      void this.process();
    }, delayMs);
  }

  async #decodeForStage(source: CanvasResizeSource): Promise<LoadedMedia> {
    if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
      return { drawable: source, width: source.width, height: source.height, cleanup: () => {} };
    }
    if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
      return {
        drawable: source,
        width: source.naturalWidth || source.width,
        height: source.naturalHeight || source.height,
        cleanup: () => {},
      };
    }

    let blob: Blob;
    if (typeof source === 'string') {
      const res = await fetch(source);
      if (!res.ok) throw new Error(`Failed to fetch image (${res.status})`);
      blob = await res.blob();
    } else {
      blob = source as Blob;
    }

    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
        return {
          drawable: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      } catch {
        // Fallback below
      }
    }

    const url = URL.createObjectURL(blob);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Unable to decode image.'));
      };
      img.src = url;
    });
    return {
      drawable: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(url),
    };
  }

  async #loadBuiltInDemo(): Promise<void> {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 800;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 2;
    for (let x = 60; x < c.width; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, c.height);
      ctx.stroke();
    }
    for (let y = 60; y < c.height; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(c.width, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#e44420';
    ctx.beginPath();
    ctx.arc(760, 390, 220, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f4f4f5';
    ctx.lineWidth = 5;
    ctx.strokeRect(150, 150, 460, 480);
    ctx.fillStyle = '#f4f4f5';
    ctx.font = '600 44px Outfit, system-ui, sans-serif';
    ctx.fillText('canvasResize', 180, 580);

    const blob = await new Promise<Blob | null>((resolve) => c.toBlob((b) => resolve(b), 'image/png'));
    if (blob) {
      const file = new File([blob], 'sample-1200x800.png', { type: 'image/png' });
      await this.loadSource(file);
    }
  }

  #syncAspectButtons(activeKey: string): void {
    for (const btn of this.#aspectBtns) {
      btn.classList.toggle('is-active', btn.dataset.aspect === activeKey);
    }
  }

  #syncInputsFromAttrs(): void {
    this.#widthInput.value = String(this.width);
    this.#heightInput.value = String(this.height);
    const fmt = this.format === 'auto' ? 'image/webp' : this.format;
    this.#formatSelect.value = fmt;
    const pct = Math.round(this.quality * 100);
    this.#qualityInput.value = String(pct);
    this.#qualityVal.textContent = `${pct}%`;

    const attrShape = this.getAttribute('shape');
    if (attrShape === 'circle' || attrShape === 'rect') {
      this.#cropShape = attrShape;
      this.#cropFrame.classList.toggle('is-circle', this.#cropShape === 'circle');
    }

    const attrAspect = this.getAttribute('aspect');
    if (attrAspect !== null) {
      this.#aspectPreset = attrAspect;
      this.#aspect = parseAspectRatio(attrAspect);
      this.#syncAspectButtons(this.#cropShape === 'circle' ? 'circle' : attrAspect);
    } else if (this.#cropShape === 'circle') {
      this.#aspect = 1;
      this.#syncAspectButtons('circle');
    }

    const attrStr = this.getAttribute('straighten');
    if (attrStr !== null && Number.isFinite(Number(attrStr))) {
      this.#straighten = Math.min(45, Math.max(-45, Number(attrStr)));
      this.#straightenInput.value = String(this.#straighten);
      this.#straightenVal.textContent = `${this.#straighten}°`;
    }
  }
}

/**
 * Registers the `<canvas-resize>` custom element under `tagName` if it is not
 * already defined in the browser's `CustomElementRegistry`.
 */
export function registerCanvasResize(tagName = 'canvas-resize'): typeof CanvasResizeElement {
  if (typeof customElements !== 'undefined' && !customElements.get(tagName)) {
    customElements.define(tagName, CanvasResizeElement);
  }
  return CanvasResizeElement;
}

registerCanvasResize();
