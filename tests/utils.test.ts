import { describe, expect, test } from 'bun:test';
import {
  blobToDataUrl,
  computeTargetDimensions,
  dataUrlToBlob,
  formatBytes,
  getOutputFileName,
  normalizeQuality,
  normalizeRotation,
  resolveOutputFormat,
} from '../src/utils.js';

describe('canvasResize utils', () => {
  test('normalizes both 0..1 and legacy 1..100 quality values', () => {
    expect(normalizeQuality(0.8)).toBe(0.8);
    expect(normalizeQuality(80)).toBe(0.8);
    expect(normalizeQuality(100)).toBe(1);
    expect(normalizeQuality(0)).toBe(0.82);
    expect(normalizeQuality(Number.NaN)).toBe(0.82);
  });

  test('snaps rotation angles to 0/90/180/270', () => {
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(90)).toBe(90);
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
  });

  test('computes aspect-preserving downscale without upscaling by default', () => {
    const down = computeTargetDimensions(1920, 1080, { width: 960 });
    expect(down.canvasWidth).toBe(960);
    expect(down.canvasHeight).toBe(540);

    const noUp = computeTargetDimensions(400, 300, { width: 1200 });
    expect(noUp.canvasWidth).toBe(400);
    expect(noUp.canvasHeight).toBe(300);

    const allowUp = computeTargetDimensions(400, 300, { width: 800, allowUpscale: true });
    expect(allowUp.canvasWidth).toBe(800);
    expect(allowUp.canvasHeight).toBe(600);
  });

  test('handles center crop (fit: cover) and 90-degree rotation axis swap', () => {
    const cropped = computeTargetDimensions(1920, 1080, { width: 500, height: 500, crop: true });
    expect(cropped.canvasWidth).toBe(500);
    expect(cropped.canvasHeight).toBe(500);
    expect(cropped.drawWidth).toBeGreaterThan(500);
    expect(cropped.offsetX).toBeLessThan(0);

    const rotated = computeTargetDimensions(1600, 900, { width: 450, rotate: 90 });
    expect(rotated.canvasWidth).toBe(450);
    expect(rotated.canvasHeight).toBe(800);
  });

  test('resolves output format and filenames cleanly', () => {
    expect(resolveOutputFormat('auto', 'image/png')).toBe('image/png');
    expect(resolveOutputFormat('auto', 'image/jpeg')).toBe('image/webp');
    expect(resolveOutputFormat('image/jpeg', 'image/png')).toBe('image/jpeg');
    expect(getOutputFileName('photo.HEIC', 'image/webp')).toBe('photo.webp');
    expect(getOutputFileName('avatar.png', 'image/jpeg')).toBe('avatar.jpg');
  });

  test('formats byte sizes and round-trips data URLs and Blobs', async () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(1024 * 1024 * 2.5)).toBe('2.50 MB');

    const dataUrl = 'data:text/plain;base64,SGVsbG8=';
    const blob = dataUrlToBlob(dataUrl);
    expect(blob.type).toBe('text/plain');
    expect(await blob.text()).toBe('Hello');
    expect(await blobToDataUrl(blob)).toBe(dataUrl);
  });
});
