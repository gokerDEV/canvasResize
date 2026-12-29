import '../src/element.js';
import type { CanvasResizeElement } from '../src/element.js';
import cossReg from '../r/coss/canvas-resize.json';
import shadcnReg from '../r/shadcn/canvas-resize.json';
import spectrumReg from '../r/spectrum/canvas-resize.json';

const SUN_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
const MOON_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/></svg>`;

function initThemeToggle(): void {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;

  const isDark = () => {
    const explicit = document.documentElement.dataset.theme;
    if (explicit) return explicit === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  };

  const render = () => {
    const dark = isDark();
    btn.innerHTML = dark ? SUN_ICON : MOON_ICON;
    btn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  };

  const saved = localStorage.getItem('goker-ui-theme');
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.dataset.theme = saved;
  }
  render();

  btn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('goker-ui-theme', next);
    render();
  });
}

async function createSampleFile(kind: 'landscape' | 'portrait' | 'square' | 'alpha'): Promise<File> {
  const specs = {
    landscape: { w: 1920, h: 1080, name: 'landscape-1920x1080.png', mime: 'image/png', alpha: false },
    portrait: { w: 1200, h: 1600, name: 'portrait-1200x1600.png', mime: 'image/png', alpha: false },
    square: { w: 1400, h: 1400, name: 'square-1400x1400.png', mime: 'image/png', alpha: false },
    alpha: { w: 1200, h: 1200, name: 'transparent-badge.png', mime: 'image/png', alpha: true },
  } as const;

  const s = specs[kind];
  const canvas = document.createElement('canvas');
  canvas.width = s.w;
  canvas.height = s.h;
  const ctx = canvas.getContext('2d')!;

  if (!s.alpha) {
    ctx.fillStyle = kind === 'landscape' ? '#18181b' : kind === 'portrait' ? '#f4f4f5' : '#111113';
    ctx.fillRect(0, 0, s.w, s.h);

    // Crisp architectural grid + Swiss geometric composition for clear compression feedback
    ctx.strokeStyle = kind === 'portrait' ? 'rgba(17,17,19,0.1)' : 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 2;
    for (let x = 80; x < s.w; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, s.h);
      ctx.stroke();
    }
    for (let y = 80; y < s.h; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(s.w, y);
      ctx.stroke();
    }

    ctx.fillStyle = kind === 'landscape' ? '#e44420' : kind === 'portrait' ? '#111113' : '#7455f6';
    ctx.beginPath();
    ctx.arc(s.w * 0.62, s.h * 0.48, Math.min(s.w, s.h) * 0.26, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = kind === 'portrait' ? '#111113' : '#f4f4f5';
    ctx.lineWidth = 6;
    ctx.strokeRect(s.w * 0.12, s.h * 0.18, s.w * 0.42, s.h * 0.62);

    ctx.fillStyle = kind === 'portrait' ? '#111113' : '#f4f4f5';
    ctx.font = '600 54px Outfit, system-ui, sans-serif';
    ctx.fillText(`canvasResize ${s.w}×${s.h}`, s.w * 0.12, s.h * 0.88);
  } else {
    // Transparent PNG specimen
    ctx.fillStyle = '#111113';
    ctx.beginPath();
    ctx.arc(s.w / 2, s.h / 2, s.w * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 72px Outfit, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PNG ALPHA', s.w / 2, s.h / 2);
  }

  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), s.mime));
  return new File([blob], s.name, { type: s.mime });
}

function initShowcase(): void {
  const widget = document.getElementById('preview-resizer') as CanvasResizeElement | null;
  if (!widget) return;

  const sampleButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-sample]'));
  const themeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-skin]'));

  const loadKind = async (kind: 'landscape' | 'portrait' | 'square' | 'alpha') => {
    sampleButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.sample === kind));
    const file = await createSampleFile(kind);
    await widget.loadSource(file);
  };

  sampleButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.sample as 'landscape' | 'portrait' | 'square' | 'alpha';
      void loadKind(kind);
    });
  });

  themeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const skin = btn.dataset.skin || 'modern';
      widget.skin = skin;
      themeButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
    });
  });

  void loadKind('landscape');
}

function hydrateRegistryPanels(): void {
  const eco = document.body.dataset.eco;
  const reg = eco === 'coss' ? cossReg : eco === 'shadcn' ? shadcnReg : eco === 'spectrum' ? spectrumReg : null;
  if (!reg) return;

  const hookEl = document.querySelector<HTMLElement>('[data-panel="hook"] code');
  const compEl = document.querySelector<HTMLElement>('[data-panel="component"] code');
  const hookFile = reg.files.find((f) => f.path.includes('use-canvas-resize'));
  const compFile = reg.files.find((f) => f.path.includes('canvas-resize.tsx'));
  if (hookEl && hookFile) hookEl.textContent = hookFile.content;
  if (compEl && compFile) compEl.textContent = compFile.content;
}

function initCodePanels(): void {
  document.querySelectorAll<HTMLElement>('[data-code-panel]').forEach((panel) => {
    const tabs = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-tab]'));
    const views = Array.from(panel.querySelectorAll<HTMLElement>('[data-panel]'));
    const copyBtn = panel.querySelector<HTMLButtonElement>('[data-copy]');

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const key = tab.dataset.tab;
        tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
        views.forEach((v) => {
          v.hidden = v.dataset.panel !== key;
        });
      });
    });

    copyBtn?.addEventListener('click', async () => {
      const active = views.find((v) => !v.hidden);
      if (!active) return;
      await navigator.clipboard.writeText(active.textContent ?? '');
      const prev = copyBtn.textContent;
      copyBtn.textContent = 'Copied';
      setTimeout(() => {
        copyBtn.textContent = prev;
      }, 1400);
    });
  });
}

function initGokerLogo(): void {
  const pupils = Array.from(document.querySelectorAll<SVGCircleElement>('.goker-logo .pupil'));
  if (pupils.length === 0) return;

  let raf = 0;
  let mx = 0;
  let my = 0;

  const update = () => {
    raf = 0;
    for (const pupil of pupils) {
      const rect = pupil.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = mx - cx;
      const dy = my - cy;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, 20);
      const ang = Math.atan2(dy, dx);
      const tx = clamped * Math.cos(ang);
      const ty = clamped * Math.sin(ang);
      const scale = Math.min(Math.max(0.75 + (1 - Math.min(dist / 1600, 1)) * 0.75, 0.75), 1.5);
      pupil.style.transformOrigin = 'center';
      pupil.style.transformBox = 'fill-box';
      pupil.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    }
  };

  document.addEventListener(
    'mousemove',
    (e) => {
      mx = e.clientX;
      my = e.clientY;
      if (!raf) raf = requestAnimationFrame(update);
    },
    { passive: true }
  );
}

initThemeToggle();
hydrateRegistryPanels();
initCodePanels();
initShowcase();
initGokerLogo();
