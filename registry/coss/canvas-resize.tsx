'use client';

import * as React from 'react';
import { Crop, Download, ImagePlus, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  formatBytes,
  useCanvasResize,
  type ResizeFormat,
  type ResizeOutput,
} from '@/hooks/use-canvas-resize';
import { cn } from '@/lib/utils';

export type CanvasResizeTheme = 'modern' | 'minimal';

export interface CanvasResizeProps {
  defaultWidth?: number;
  defaultHeight?: number;
  defaultQuality?: number;
  defaultFormat?: ResizeFormat;
  theme?: CanvasResizeTheme;
  onResize?: (output: ResizeOutput) => void;
  className?: string;
}

const FORMATS: { value: ResizeFormat; label: string }[] = [
  { value: 'image/webp', label: 'WebP' },
  { value: 'image/jpeg', label: 'JPEG' },
  { value: 'image/png', label: 'PNG' },
  { value: 'image/avif', label: 'AVIF' },
];

export function CanvasResize({
  defaultWidth = 800,
  defaultHeight = 0,
  defaultQuality = 82,
  defaultFormat = 'image/webp',
  theme = 'modern',
  onResize,
  className,
}: CanvasResizeProps) {
  const { setSource, config, updateConfig, rotateNext, result, error, download } = useCanvasResize({
    width: defaultWidth,
    height: defaultHeight,
    quality: defaultQuality,
    format: defaultFormat,
  });

  React.useEffect(() => {
    if (result) onResize?.(result);
  }, [result, onResize]);

  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-background text-foreground', className)}>
      <label className="relative grid min-h-64 cursor-pointer place-items-center bg-muted/40 p-5 transition-colors hover:bg-muted/60">
        {result ? (
          <img
            src={result.dataUrl}
            alt="Resized preview"
            className="max-h-72 rounded-lg object-contain"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-center text-sm text-muted-foreground">
            <ImagePlus className="size-6 text-foreground" />
            <span className="font-medium text-foreground">Drop an image or click to browse</span>
            <span className="text-xs">PNG, JPEG, WebP, or AVIF — processed locally in your browser</span>
          </div>
        )}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) setSource(file);
          }}
        />
      </label>

      {result && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 font-mono text-xs text-muted-foreground">
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full border border-border px-2.5 py-0.5 text-foreground">
              {result.originalWidth}×{result.originalHeight} → {result.width}×{result.height}
            </span>
            <span className="rounded-full border border-border px-2.5 py-0.5 text-foreground">
              {formatBytes(result.originalSize)} → {formatBytes(result.size)}
            </span>
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-primary-foreground">
              {result.savedPercent >= 0 ? `-${result.savedPercent}%` : `+${Math.abs(result.savedPercent)}%`}
            </span>
          </div>
          <span>{result.file.name}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 border-t border-border p-4 sm:grid-cols-4">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Width (px)
          <input
            type="number"
            min={0}
            max={8192}
            value={config.width}
            onChange={(e) => updateConfig({ width: Number(e.target.value) || 0 })}
            className="h-8 rounded-full border border-border bg-background px-3 text-sm text-foreground"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Height (px)
          <input
            type="number"
            min={0}
            max={8192}
            value={config.height}
            onChange={(e) => updateConfig({ height: Number(e.target.value) || 0 })}
            className="h-8 rounded-full border border-border bg-background px-3 text-sm text-foreground"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Format
          <select
            value={config.format}
            onChange={(e) => updateConfig({ format: e.target.value as ResizeFormat })}
            className="h-8 rounded-full border border-border bg-background px-3 text-sm text-foreground"
          >
            {FORMATS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col justify-between gap-1 text-xs text-muted-foreground">
          <div className="flex justify-between">
            <span>Quality</span>
            <span className="font-mono text-foreground">{config.quality}%</span>
          </div>
          <Slider
            min={10}
            max={100}
            step={1}
            value={config.quality}
            onValueChange={(v) => updateConfig({ quality: Array.isArray(v) ? (v[0] ?? 82) : v })}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
        {theme === 'modern' ? (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={config.crop ? 'default' : 'outline'}
              className="rounded-full"
              onClick={() =>
                updateConfig({
                  crop: !config.crop,
                  height: !config.crop && config.height === 0 ? config.width || 600 : config.height,
                })
              }
            >
              <Crop className="size-3.5" />
              Crop
            </Button>
            <Button size="sm" variant="outline" className="rounded-full" onClick={rotateNext}>
              <RotateCw className="size-3.5" />
              {config.rotate ? `${config.rotate}°` : 'Rotate'}
            </Button>
          </div>
        ) : (
          <span className="font-mono text-xs text-muted-foreground">Local Canvas API</span>
        )}
        <Button size="sm" className="rounded-full" disabled={!result} onClick={download}>
          <Download className="size-3.5" />
          Download
        </Button>
      </div>

      {error && <p className="border-t border-border px-4 py-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}
