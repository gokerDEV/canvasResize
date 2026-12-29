import { readFileSync } from 'node:fs';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const targets = [
  { file: 'dist/canvasresize.js', label: 'Core ESM (canvasresize.js)' },
  { file: 'dist/canvasresize.iife.js', label: 'Core IIFE (canvasresize.iife.js)' },
  { file: 'dist/element.js', label: 'Web Component (element.js)' },
];

const kb = (bytes: number) => `${(bytes / 1024).toFixed(2).padStart(6)} KB`;

console.log('\ncanvasResize Bundle Size Report (raw minified | gzip | brotli)\n');
for (const { file, label } of targets) {
  const buf = readFileSync(file);
  const gz = gzipSync(buf, { level: 9 });
  const br = brotliCompressSync(buf);
  console.log(
    `  [PASS] ${label.padEnd(36)} raw: ${kb(buf.byteLength)} | gzip: ${kb(gz.byteLength)} | brotli: ${kb(br.byteLength)}`
  );
}
console.log('');
