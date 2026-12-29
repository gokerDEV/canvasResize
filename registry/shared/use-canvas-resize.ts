import { useCallback, useEffect, useState } from 'react';

export type ResizeFormat = 'image/webp' | 'image/jpeg' | 'image/png' | 'image/avif';
export type ResizeRotation = 0 | 90 | 180 | 270;

export interface ResizeConfig {
  width: number;
  height: number;
  quality: number; // 10..100
  format: ResizeFormat;
  crop: boolean;
  rotate: ResizeRotation;
}

export interface ResizeOutput {
  blob: Blob;
  file: File;
  dataUrl: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  size: number;
  originalSize: number;
  savedPercent: number;
  format: string;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function outputName(original: string, mime: string): string {
  const map: Record<string, string> = {
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/avif': 'avif',
  };
  const base = (original.trim() || 'resized-image').replace(/\.[^.]+$/, '');
  return `${base}.${map[mime] ?? 'webp'}`;
}

async function runCanvasResize(source: File | Blob, cfg: ResizeConfig): Promise<ResizeOutput> {
  const bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  try {
    const rotated = cfg.rotate === 90 || cfg.rotate === 270;
    const effW = rotated ? bitmap.height : bitmap.width;
    const effH = rotated ? bitmap.width : bitmap.height;

    const targetW = cfg.width > 0 ? Math.round(cfg.width) : 0;
    const targetH = cfg.height > 0 ? Math.round(cfg.height) : 0;

    let canvasW = effW;
    let canvasH = effH;
    let drawW = effW;
    let drawH = effH;

    if (targetW && targetH && cfg.crop) {
      const scale = Math.max(targetW / effW, targetH / effH);
      canvasW = targetW;
      canvasH = targetH;
      drawW = Math.max(1, Math.round(effW * scale));
      drawH = Math.max(1, Math.round(effH * scale));
    } else if (targetW || targetH) {
      const scaleW = targetW ? targetW / effW : Infinity;
      const scaleH = targetH ? targetH / effH : Infinity;
      const scale = Math.min(1, scaleW, scaleH);
      canvasW = drawW = Math.max(1, Math.round(effW * scale));
      canvasH = drawH = Math.max(1, Math.round(effH * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to acquire 2D canvas context.');

    if (cfg.format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasW, canvasH);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(canvasW / 2, canvasH / 2);
    if (cfg.rotate) ctx.rotate((cfg.rotate * Math.PI) / 180);

    const orientedW = rotated ? drawH : drawW;
    const orientedH = rotated ? drawW : drawH;
    ctx.drawImage(bitmap, -orientedW / 2, -orientedH / 2, orientedW, orientedH);

    const q = Math.min(1, Math.max(0.01, cfg.quality / 100));
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode resized image.'))),
        cfg.format,
        q
      );
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error ?? new Error('Failed to read resized image.'));
      reader.readAsDataURL(blob);
    });

    const actualFormat = blob.type || cfg.format;
    const name = outputName(source instanceof File ? source.name : 'image', actualFormat);
    const file = new File([blob], name, { type: actualFormat, lastModified: Date.now() });
    const savedPercent =
      source.size > 0 ? Math.round(((source.size - blob.size) / source.size) * 100) : 0;

    return {
      blob,
      file,
      dataUrl,
      width: canvasW,
      height: canvasH,
      originalWidth: bitmap.width,
      originalHeight: bitmap.height,
      size: blob.size,
      originalSize: source.size,
      savedPercent,
      format: actualFormat,
    };
  } finally {
    bitmap.close();
  }
}

export function useCanvasResize(initial?: Partial<ResizeConfig>) {
  const [source, setSource] = useState<File | Blob | null>(null);
  const [config, setConfig] = useState<ResizeConfig>({
    width: initial?.width ?? 800,
    height: initial?.height ?? 0,
    quality: initial?.quality ?? 82,
    format: initial?.format ?? 'image/webp',
    crop: initial?.crop ?? false,
    rotate: initial?.rotate ?? 0,
  });
  const [result, setResult] = useState<ResizeOutput | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    setProcessing(true);
    setError(null);

    runCanvasResize(source, config)
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Resize failed.');
      })
      .finally(() => {
        if (!cancelled) setProcessing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [source, config]);

  const updateConfig = useCallback((patch: Partial<ResizeConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const rotateNext = useCallback(() => {
    setConfig((prev) => ({ ...prev, rotate: (((prev.rotate + 90) % 360) as ResizeRotation) }));
  }, []);

  const download = useCallback(() => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [result]);

  return {
    source,
    setSource,
    config,
    updateConfig,
    rotateNext,
    result,
    processing,
    error,
    download,
  };
}
