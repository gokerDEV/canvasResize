'use client';

import * as React from 'react';
import { Download, FlipHorizontal2, ImagePlus, RotateCcw, RotateCw } from 'lucide-react';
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

const ASPECTS = [
  { key: 'free', label: 'Free' },
  { key: '1:1', label: '1:1' },
  { key: '16:9', label: '16:9' },
  { key: '4:3', label: '4:3' },
  { key: 'circle', label: 'Circle' },
] as const;

const HANDLES = ['nw', 'ne', 'sw', 'se'] as const;

export function CanvasResize({
  defaultWidth = 800,
  defaultHeight = 0,
  defaultQuality = 82,
  defaultFormat = 'image/webp',
  theme = 'modern',
  onResize,
  className,
}: CanvasResizeProps) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const cr = useCanvasResize({
    width: defaultWidth,
    height: defaultHeight,
    quality: defaultQuality,
    format: defaultFormat,
  });

  React.useEffect(() => {
    if (cr.result) onResize?.(cr.result);
  }, [cr.result, onResize]);

  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-background text-foreground', className)}>
      <div
        ref={cr.stageRef}
        onPointerDown={cr.onPointerDown}
        onPointerMove={cr.onPointerMove}
        onPointerUp={cr.onPointerUp}
        onPointerCancel={cr.onPointerUp}
        onWheel={(e) => {
          if (!cr.hasImage) return;
          e.preventDefault();
          cr.setZoom(cr.config.zoom * (e.deltaY < 0 ? 1.08 : 0.925));
        }}
        onClick={() => {
          if (!cr.hasImage) fileRef.current?.click();
        }}
        className={cn(
          'relative w-full select-none overflow-hidden touch-none',
          theme === 'minimal' ? 'h-56' : 'h-80',
          cr.hasImage ? 'cursor-grab bg-zinc-950 active:cursor-grabbing' : 'grid cursor-pointer place-items-center bg-muted/40'
        )}
      >
        <canvas ref={cr.canvasRef} className="absolute inset-0 size-full" />

        {cr.hasImage ? (
          <div
            style={{
              left: cr.cropBox.x,
              top: cr.cropBox.y,
              width: cr.cropBox.width,
              height: cr.cropBox.height,
              boxShadow: '0 0 0 9999px rgba(0,0,0,0.56)',
            }}
            className={cn(
              'pointer-events-none absolute border border-white/90',
              cr.config.cropShape === 'circle' && 'rounded-full'
            )}
          >
            {HANDLES.map((h) => (
              <span
                key={h}
                data-handle={h}
                className={cn(
                  'pointer-events-auto absolute size-4 border-white touch-none',
                  h === 'nw' && '-top-1.5 -left-1.5 cursor-nwse-resize border-t-2 border-l-2',
                  h === 'ne' && '-top-1.5 -right-1.5 cursor-nesw-resize border-t-2 border-r-2',
                  h === 'sw' && '-bottom-1.5 -left-1.5 cursor-nesw-resize border-b-2 border-l-2',
                  h === 'se' && '-bottom-1.5 -right-1.5 cursor-nwse-resize border-b-2 border-r-2'
                )}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 p-5 text-center text-sm text-muted-foreground">
            <ImagePlus className="size-6 text-foreground" />
            <span className="font-medium text-foreground">Drop an image or click to crop &amp; resize</span>
            <span className="text-xs">Drag to pan · Wheel / pinch to zoom · Drag corners to crop</span>
          </div>
        )}

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) cr.setSource(file);
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border p-3">
        <div className="flex flex-wrap gap-1">
          {ASPECTS.map((a) => {
            const active =
              a.key === 'circle'
                ? cr.config.cropShape === 'circle'
                : cr.config.cropShape === 'rect' && cr.config.aspect === a.key;
            return (
              <Button
                key={a.key}
                type="button"
                size="sm"
                variant={active ? 'default' : 'outline'}
                className="h-7 rounded-full px-2.5 text-xs"
                onClick={() =>
                  cr.updateConfig(
                    a.key === 'circle'
                      ? { cropShape: 'circle', aspect: '1:1' }
                      : { cropShape: 'rect', aspect: a.key }
                  )
                }
              >
                {a.label}
              </Button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1">
          <Button type="button" size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-xs" onClick={() => cr.rotateNext(90)}>
            <RotateCw className="size-3.5" /> 90°
          </Button>
          <Button
            type="button"
            size="sm"
            variant={cr.config.flipX ? 'default' : 'outline'}
            className="h-7 rounded-full px-2.5 text-xs"
            onClick={() => cr.updateConfig({ flipX: !cr.config.flipX })}
          >
            <FlipHorizontal2 className="size-3.5" /> Flip
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-xs" onClick={cr.resetView}>
            <RotateCcw className="size-3.5" /> Reset
          </Button>
        </div>
      </div>

      <div className="grid gap-3 border-t border-border bg-muted/30 px-3 py-2.5 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
            <span>Zoom</span>
            <span>{cr.config.zoom.toFixed(2)}×</span>
          </div>
          <Slider
            min={1}
            max={5}
            step={0.05}
            value={[cr.config.zoom]}
            onValueChange={(v) => cr.setZoom(Array.isArray(v) ? (v[0] ?? 1) : v)}
          />
        </div>
        {theme !== 'minimal' && (
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
              <span>Straighten</span>
              <span>{cr.config.straighten}°</span>
            </div>
            <Slider
              min={-45}
              max={45}
              step={1}
              value={[cr.config.straighten]}
              onValueChange={(v) => cr.updateConfig({ straighten: Array.isArray(v) ? (v[0] ?? 0) : v })}
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2.5">
        <div className="flex flex-wrap gap-1.5 font-mono text-xs text-muted-foreground">
          {cr.result ? (
            <>
              <span className="rounded-full border border-border px-2.5 py-0.5 text-foreground">
                {cr.result.width}×{cr.result.height}
              </span>
              <span className="rounded-full border border-border px-2.5 py-0.5 text-foreground">
                {formatBytes(cr.result.size)}
              </span>
            </>
          ) : (
            <span>No image loaded</span>
          )}
        </div>
        <Button type="button" size="sm" className="rounded-full" disabled={!cr.result} onClick={cr.download}>
          <Download className="size-3.5" /> Download
        </Button>
      </div>

      {cr.error && <p className="border-t border-border px-3 py-2 text-xs text-destructive">{cr.error}</p>}
    </div>
  );
}
