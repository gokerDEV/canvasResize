'use client';

import * as React from 'react';
import { ActionButton, Button, Slider } from '@react-spectrum/s2';
import { style } from '@react-spectrum/s2/style' with { type: 'macro' };
import {
  formatBytes,
  useCanvasResize,
  type ResizeFormat,
  type ResizeOutput,
} from '@/hooks/use-canvas-resize';

export type CanvasResizeTheme = 'modern' | 'minimal';

export interface CanvasResizeProps {
  defaultWidth?: number;
  defaultHeight?: number;
  defaultQuality?: number;
  defaultFormat?: ResizeFormat;
  theme?: CanvasResizeTheme;
  onResize?: (output: ResizeOutput) => void;
}

const ASPECTS = ['free', '1:1', '16:9', '4:3', 'circle'] as const;

export function CanvasResize({
  defaultWidth = 800,
  defaultHeight = 0,
  defaultQuality = 82,
  defaultFormat = 'image/webp',
  theme = 'modern',
  onResize,
}: CanvasResizeProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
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
    <div
      className={style({
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 'lg',
        backgroundColor: 'layer-2',
        color: 'neutral',
        overflow: 'hidden',
      })}
    >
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
          if (!cr.hasImage) inputRef.current?.click();
        }}
        style={{
          position: 'relative',
          height: theme === 'minimal' ? 220 : 320,
          background: cr.hasImage ? '#0e0e10' : undefined,
          touchAction: 'none',
          overflow: 'hidden',
          display: cr.hasImage ? 'block' : 'grid',
          placeItems: 'center',
          cursor: cr.hasImage ? 'grab' : 'pointer',
        }}
      >
        <canvas ref={cr.canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
        {cr.hasImage ? (
          <div
            style={{
              position: 'absolute',
              left: cr.cropBox.x,
              top: cr.cropBox.y,
              width: cr.cropBox.width,
              height: cr.cropBox.height,
              border: '1.5px solid rgba(255,255,255,0.9)',
              borderRadius: cr.config.cropShape === 'circle' ? 9999 : 0,
              boxShadow: '0 0 0 9999px rgba(0,0,0,0.56)',
              pointerEvents: 'none',
            }}
          />
        ) : (
          <span>Drop or click an image to crop, zoom &amp; resize locally</span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) cr.setSource(file);
          }}
        />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, padding: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ASPECTS.map((a) => (
            <ActionButton
              key={a}
              onPress={() =>
                cr.updateConfig(
                  a === 'circle'
                    ? { cropShape: 'circle', aspect: '1:1' }
                    : { cropShape: 'rect', aspect: a }
                )
              }
            >
              {a === 'circle' ? 'Circle' : a.toUpperCase()}
            </ActionButton>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <ActionButton onPress={() => cr.rotateNext(90)}>Rotate 90°</ActionButton>
          <ActionButton onPress={() => cr.updateConfig({ flipX: !cr.config.flipX })}>Flip</ActionButton>
          <ActionButton onPress={cr.resetView}>Reset</ActionButton>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: theme === 'minimal' ? '1fr' : '1fr 1fr', gap: 12, padding: '0 12px 12px' }}>
        <Slider label="Zoom" minValue={1} maxValue={5} step={0.05} value={cr.config.zoom} onChange={cr.setZoom} />
        {theme !== 'minimal' && (
          <Slider
            label="Straighten"
            minValue={-45}
            maxValue={45}
            step={1}
            value={cr.config.straighten}
            onChange={(v) => cr.updateConfig({ straighten: v })}
          />
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px 12px' }}>
        <span style={{ fontSize: 12, opacity: 0.78 }}>
          {cr.result ? `${cr.result.width}×${cr.result.height} · ${formatBytes(cr.result.size)}` : 'No image loaded'}
        </span>
        <Button variant="premium" isDisabled={!cr.result} onPress={cr.download}>
          Download
        </Button>
      </div>
    </div>
  );
}
