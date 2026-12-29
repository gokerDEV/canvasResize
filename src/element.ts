/**
 * Zero-dependency `<canvas-resize>` Web Component wrapping {@link canvasResize}
 * with drag-and-drop file selection, live resize/crop/rotate/format controls,
 * before/after size comparison, and one-click download.
 *
 * @example
 * ```html
 * <script type="module" src="https://unpkg.com/canvasresize/dist/element.js"></script>
 * <canvas-resize width="800" quality="82" format="image/webp"></canvas-resize>
 * ```
 *
 * @module
 */

import { canvasResize } from './resize.js';
import { applyElementStyles } from './styles.js';
import type {
  CanvasResizeFormat,
  CanvasResizeResult,
  CanvasResizeRotation,
  CanvasResizeSkin,
  CanvasResizeSource,
} from './types.js';
import { formatBytes, normalizeQuality, normalizeRotation } from './utils.js';

const BaseHTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);

/**
 * Interactive `<canvas-resize>` Custom Element for client-side image resizing
 * and compression with zero external dependencies.
 */
export class CanvasResizeElement extends BaseHTMLElement {
  /** HTML attributes observed by the custom element lifecycle. */
  static readonly observedAttributes = [
    'width',
    'height',
    'quality',
    'format',
    'crop',
    'rotate',
    'skin',
  ] as const;

  #source: CanvasResizeSource | null = null;
  #result: CanvasResizeResult | null = null;
  #abort: AbortController | null = null;
  #processing = false;

  #dropzone!: HTMLDivElement;
  #fileInput!: HTMLInputElement;
  #previewImg!: HTMLImageElement;
  #emptyEl!: HTMLDivElement;
  #statsEl!: HTMLDivElement;
  #widthInput!: HTMLInputElement;
  #heightInput!: HTMLInputElement;
  #formatSelect!: HTMLSelectElement;
  #qualityInput!: HTMLInputElement;
  #qualityVal!: HTMLSpanElement;
  #cropBtn!: HTMLButtonElement;
  #rotateBtn!: HTMLButtonElement;
  #downloadBtn!: HTMLButtonElement;
  #errorEl!: HTMLDivElement;

  /** Creates the Shadow DOM, applies styles, and initializes UI references. */
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    applyElementStyles(root);
    root.innerHTML = `
      <div class="shell">
        <div class="dropzone" part="dropzone">
          <img class="preview-img" alt="Resized preview" hidden />
          <div class="empty">
            <strong>Drop an image or click to choose</strong>
            <span>PNG, JPEG, WebP, or AVIF — processed 100% locally</span>
          </div>
          <input class="file-input" type="file" accept="image/*" aria-label="Choose image" />
        </div>
        <div class="stats" part="stats" hidden></div>
        <div class="controls" part="controls">
          <div class="field">
            <label for="cr-w">Width (px)</label>
            <input id="cr-w" class="in-w" type="number" min="0" max="8192" step="10" value="800" />
          </div>
          <div class="field">
            <label for="cr-h">Height (px)</label>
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
        <div class="actions" part="actions">
          <div class="action-group">
            <button type="button" class="btn btn-crop field-crop">Crop</button>
            <button type="button" class="btn btn-rotate">Rotate 90°</button>
          </div>
          <div class="action-group">
            <button type="button" class="btn is-primary btn-download" disabled>Download</button>
          </div>
        </div>
        <div class="error" hidden></div>
      </div>
    `;

    const q = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
    this.#dropzone = q('.dropzone');
    this.#fileInput = q('.file-input');
    this.#previewImg = q('.preview-img');
    this.#emptyEl = q('.empty');
    this.#statsEl = q('.stats');
    this.#widthInput = q('.in-w');
    this.#heightInput = q('.in-h');
    this.#formatSelect = q('.in-f');
    this.#qualityInput = q('.in-q');
    this.#qualityVal = q('.q-val');
    this.#cropBtn = q('.btn-crop');
    this.#rotateBtn = q('.btn-rotate');
    this.#downloadBtn = q('.btn-download');
    this.#errorEl = q('.error');
  }

  /** Connects DOM event listeners and syncs initial attributes. */
  connectedCallback(): void {
    if (this.#abort) return;
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    this.#syncInputsFromAttrs();

    this.#fileInput.addEventListener(
      'change',
      () => {
        const file = this.#fileInput.files?.[0];
        if (file) void this.loadSource(file);
      },
      { signal }
    );

    this.#dropzone.addEventListener(
      'dragover',
      (e) => {
        e.preventDefault();
        this.#dropzone.classList.add('is-dragover');
      },
      { signal }
    );

    this.#dropzone.addEventListener(
      'dragleave',
      () => this.#dropzone.classList.remove('is-dragover'),
      { signal }
    );

    this.#dropzone.addEventListener(
      'drop',
      (e) => {
        e.preventDefault();
        this.#dropzone.classList.remove('is-dragover');
        const file = e.dataTransfer?.files?.[0];
        if (file) void this.loadSource(file);
      },
      { signal }
    );

    this.#widthInput.addEventListener(
      'change',
      () => {
        this.width = Number(this.#widthInput.value) || 0;
        void this.process();
      },
      { signal }
    );

    this.#heightInput.addEventListener(
      'change',
      () => {
        this.height = Number(this.#heightInput.value) || 0;
        void this.process();
      },
      { signal }
    );

    this.#formatSelect.addEventListener(
      'change',
      () => {
        this.format = this.#formatSelect.value as CanvasResizeFormat;
        void this.process();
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
        void this.process();
      },
      { signal }
    );

    this.#cropBtn.addEventListener(
      'click',
      () => {
        this.crop = !this.crop;
        if (this.crop && this.height === 0) {
          this.height = this.width || 600;
        }
        void this.process();
      },
      { signal }
    );

    this.#rotateBtn.addEventListener(
      'click',
      () => {
        this.rotate = (((this.rotate + 90) % 360) as CanvasResizeRotation);
        void this.process();
      },
      { signal }
    );

    this.#downloadBtn.addEventListener(
      'click',
      () => {
        if (!this.#result) return;
        const url = URL.createObjectURL(this.#result.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = this.#result.file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      { signal }
    );
  }

  /** Tears down event listeners when removed from the DOM. */
  disconnectedCallback(): void {
    this.#abort?.abort();
    this.#abort = null;
  }

  /** Syncs inputs and re-processes when an observed attribute changes. */
  attributeChangedCallback(_name: string, oldVal: string | null, newVal: string | null): void {
    if (oldVal === newVal) return;
    this.#syncInputsFromAttrs();
    if (this.isConnected && this.#source) {
      void this.process();
    }
  }

  /** Target width in pixels (`0` keeps width flexible). */
  get width(): number {
    return Number(this.getAttribute('width') ?? 800) || 0;
  }
  set width(val: number) {
    this.setAttribute('width', String(Math.max(0, Math.round(val))));
  }

  /** Target height in pixels (`0` keeps height flexible). */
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

  /** Whether center-crop (`fit: 'cover'`) is enabled. */
  get crop(): boolean {
    return this.hasAttribute('crop');
  }
  set crop(on: boolean) {
    this.toggleAttribute('crop', Boolean(on));
  }

  /** Clockwise rotation angle (`0`, `90`, `180`, or `270`). */
  get rotate(): CanvasResizeRotation {
    return normalizeRotation(Number(this.getAttribute('rotate') ?? 0));
  }
  set rotate(val: CanvasResizeRotation) {
    this.setAttribute('rotate', String(normalizeRotation(val)));
  }

  /** Visual skin name (`modern` or `minimal`). */
  get skin(): CanvasResizeSkin {
    return (this.getAttribute('skin') as CanvasResizeSkin) || 'modern';
  }
  set skin(val: CanvasResizeSkin) {
    this.setAttribute('skin', val);
  }

  /** Most recent resize output, or `null` if no image has been processed yet. */
  get result(): CanvasResizeResult | null {
    return this.#result;
  }

  /** Loads a new image source (`File`, `Blob`, URL, or element) and resizes it immediately. */
  async loadSource(source: CanvasResizeSource): Promise<CanvasResizeResult | null> {
    this.#source = source;
    return this.process();
  }

  /** Runs {@link canvasResize} on the currently loaded image with the element's current options. */
  async process(): Promise<CanvasResizeResult | null> {
    if (!this.#source || this.#processing) return this.#result;
    this.#processing = true;
    this.#errorEl.hidden = true;

    try {
      const res = await canvasResize(this.#source, {
        width: this.width,
        height: this.height,
        crop: this.crop,
        rotate: this.rotate,
        format: this.format,
        quality: this.quality,
      });

      this.#result = res;
      this.#previewImg.src = res.dataUrl;
      this.#previewImg.hidden = false;
      this.#emptyEl.hidden = true;
      this.#downloadBtn.disabled = false;

      const deltaLabel =
        res.originalSize > 0
          ? res.savedPercent >= 0
            ? `-${res.savedPercent}%`
            : `+${Math.abs(res.savedPercent)}%`
          : res.format.replace('image/', '').toUpperCase();

      this.#statsEl.hidden = false;
      this.#statsEl.innerHTML = `
        <div class="stat-pills">
          <span class="pill">${res.originalWidth}×${res.originalHeight} → ${res.width}×${res.height}</span>
          <span class="pill">${res.originalSize > 0 ? `${formatBytes(res.originalSize)} → ` : ''}${formatBytes(res.size)}</span>
          <span class="pill is-good">${deltaLabel}</span>
        </div>
        <span>${res.file.name}</span>
      `;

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

  #syncInputsFromAttrs(): void {
    this.#widthInput.value = String(this.width);
    this.#heightInput.value = String(this.height);
    const fmt = this.format === 'auto' ? 'image/webp' : this.format;
    this.#formatSelect.value = fmt;
    const pct = Math.round(this.quality * 100);
    this.#qualityInput.value = String(pct);
    this.#qualityVal.textContent = `${pct}%`;
    this.#cropBtn.classList.toggle('is-active', this.crop);
    this.#rotateBtn.textContent = this.rotate ? `Rotate ${this.rotate}°` : 'Rotate 90°';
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
