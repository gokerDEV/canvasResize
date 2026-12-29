'use client';

import * as React from 'react';
import { ActionButton, Button, NumberField, Picker, PickerItem, Slider } from '@react-spectrum/s2';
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

export function CanvasResize({
  defaultWidth = 800,
  defaultHeight = 0,
  defaultQuality = 82,
  defaultFormat = 'image/webp',
  theme = 'modern',
  onResize,
}: CanvasResizeProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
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
        onClick={() => inputRef.current?.click()}
        className={style({
          display: 'grid',
          placeItems: 'center',
          minHeight: 240,
          padding: 20,
          cursor: 'pointer',
        })}
      >
        {result ? (
          <img
            src={result.dataUrl}
            alt="Resized preview"
            style={{ maxWidth: '100%', maxHeight: 280, borderRadius: 8, objectFit: 'contain' }}
          />
        ) : (
          <span>Click or drop an image to resize locally</span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) setSource(file);
          }}
        />
      </div>

      {result && (
        <div
          className={style({
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 8,
            paddingX: 16,
            paddingY: 10,
            font: 'code-xs',
          })}
        >
          <span>
            {result.originalWidth}×{result.originalHeight} → {result.width}×{result.height} ·{' '}
            {formatBytes(result.originalSize)} → {formatBytes(result.size)} ({result.savedPercent}%)
          </span>
          <span>{result.file.name}</span>
        </div>
      )}

      <div
        className={style({
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          padding: 16,
          alignItems: 'end',
        })}
      >
        <NumberField
          label="Width"
          minValue={0}
          maxValue={8192}
          value={config.width}
          onChange={(width) => updateConfig({ width: Number.isFinite(width) ? width : 0 })}
        />
        <NumberField
          label="Height"
          minValue={0}
          maxValue={8192}
          value={config.height}
          onChange={(height) => updateConfig({ height: Number.isFinite(height) ? height : 0 })}
        />
        <Picker
          label="Format"
          selectedKey={config.format}
          onSelectionChange={(k) => updateConfig({ format: String(k) as ResizeFormat })}
        >
          <PickerItem id="image/webp">WebP</PickerItem>
          <PickerItem id="image/jpeg">JPEG</PickerItem>
          <PickerItem id="image/png">PNG</PickerItem>
          <PickerItem id="image/avif">AVIF</PickerItem>
        </Picker>
        <Slider
          label="Quality"
          minValue={10}
          maxValue={100}
          value={config.quality}
          onChange={(quality) => updateConfig({ quality })}
        />
      </div>

      <div
        className={style({
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingX: 16,
          paddingY: 12,
          gap: 8,
        })}
      >
        {theme === 'modern' ? (
          <div className={style({ display: 'flex', gap: 8 })}>
            <ActionButton
              onPress={() =>
                updateConfig({
                  crop: !config.crop,
                  height: !config.crop && config.height === 0 ? config.width || 600 : config.height,
                })
              }
            >
              {config.crop ? 'Crop: On' : 'Crop'}
            </ActionButton>
            <ActionButton onPress={rotateNext}>
              {config.rotate ? `Rotate ${config.rotate}°` : 'Rotate 90°'}
            </ActionButton>
          </div>
        ) : (
          <span />
        )}
        <Button variant="premium" isDisabled={!result} onPress={download}>
          Download
        </Button>
      </div>

      {error && <p className={style({ paddingX: 16, paddingBottom: 12 })}>{error}</p>}
    </div>
  );
}
