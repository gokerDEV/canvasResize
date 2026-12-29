<a href="https://goker.dev">
  <img align="right" src="https://raw.githubusercontent.com/gokerDEV/canvasResize/master/assets/logo-animation.svg" width="44" alt="goker" />
</a>

[![License: MIT](https://img.shields.io/badge/license-MIT-111113.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-111113.svg)](#)
[![Registry: ui.goker.dev](https://img.shields.io/badge/registry-ui.goker.dev-111113.svg)](https://ui.goker.dev)
[![Series: The Return of the Living Dead](https://img.shields.io/badge/series-living%20dead-111113.svg)](https://goker.me/the-return-of-the-living-dead)

# canvasResize

Zero-dependency client-side image resize, crop, rotate, and format conversion powered by modern `OffscreenCanvas`, `createImageBitmap`, and Canvas 2D — plus `<canvas-resize>` Web Component and copy-paste React components for **coss ui**, **shadcn/ui**, and **React Spectrum 2**, resurrected from a 2012 jQuery/iOS6 plugin.

**[Live Demo & Copy-Paste Docs →](https://gokerdev.github.io/canvasResize/)**

---

## 4 Ecosystems, One Clean Philosophy

| Ecosystem | Format | Install / Copy-Paste |
| :--- | :--- | :--- |
| **Native JS / HTML** (`index.html`) | ESM API + `<canvas-resize>` Web Component | `bun add @goker/canvasresize` or `bunx jsr add @goker/canvasresize` |
| **coss ui** (`coss.html`) | Base UI + Tailwind CSS (2 files) | `bunx shadcn@latest add https://ui.goker.dev/r/coss/canvas-resize.json` |
| **shadcn/ui** (`shadcn.html`) | Base UI + Tailwind CSS (2 files) | `bunx shadcn@latest add https://ui.goker.dev/r/shadcn/canvas-resize.json` |
| **React Spectrum 2** (`spectrum.html`) | `@react-spectrum/s2` (2 files) | Copy `registry/shared/use-canvas-resize.ts` + `registry/spectrum/canvas-resize.tsx` |

---

## Quick Start

```ts
import { canvasResize } from '@goker/canvasresize';

const result = await canvasResize(file, {
  width: 1200,
  height: 0,
  crop: false,
  quality: 0.82,
  rotate: 0,
  format: 'image/webp',
});

console.log(result.width, result.height, result.savedPercent);
// Upload result.file or display result.dataUrl
```

### Native `<canvas-resize>` Web Component

```html
<script type="module" src="https://unpkg.com/@goker/canvasresize/dist/element.js"></script>

<canvas-resize width="800" quality="82" format="image/webp" skin="modern"></canvas-resize>
```

---

## Bundle Size (Transparent Numbers)

| Artifact | Raw (Minified) | Gzip | Brotli |
| :--- | :---: | :---: | :---: |
| `dist/canvasresize.js` (Core ESM) | **10.85 KB** | **4.24 KB** | **3.77 KB** |
| `dist/canvasresize.iife.js` (Script tag) | **11.44 KB** | **4.54 KB** | **4.03 KB** |
| `dist/element.js` (`<canvas-resize>` Interactive Cropper + Resizer) | **36.79 KB** | **11.17 KB** | **9.84 KB** |

> **2012 vs 2026 note:** The original 2012 release required `canvasResize.js` (13.4 KB) + `exif.js` (23.3 KB) + `binaryajax.js` (9.8 KB) = 46.5 KB raw plus jQuery 1.7.2 (94.8 KB) — with no interactive cropper at all. v2.1 includes a full 60fps interactive canvas cropper (8 handles, pan, wheel/pinch zoom, aspect presets, circle mask, rotate, straighten, flip) plus progressive downscaling and native EXIF orientation with zero runtime dependencies.

---

## Development (Powered by Bun)

```bash
bun install
bun run dev        # Serves all 4 HTML pages + /r/*.json locally
bun run verify     # CSS + registry + typecheck + bun test + build + size report
bun run build:demo # Builds all 4 pages + static registry into dist-demo/
```

## Legacy 2012 Archive

The original 2012–2013 jQuery / Zepto / iOS6 megapixel implementation (`v1.2.0`) is preserved intact in the [`legacy-2012`](https://github.com/gokerDEV/canvasResize/tree/legacy-2012) branch and [`v1.2.0-legacy`](https://github.com/gokerDEV/canvasResize/releases/tag/v1.2.0-legacy) git tag.

---

This is part of my ["The Return of the Living Dead"](https://goker.me/the-return-of-the-living-dead) project — returning 10+ year-old projects back to life with vibecoding (Gemini).

If you love free and open source software, [support me on GitHub](https://github.com/sponsors/gokerDEV).

---
<p>
  <a href="https://goker.dev">
    <img src="https://raw.githubusercontent.com/gokerDEV/canvasResize/master/assets/logo.svg" height="28" alt="goker" align="right" />
  </a>
</p>
