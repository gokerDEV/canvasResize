import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });

await import('./build-css.js');

const results = await Promise.all([
  Bun.build({
    entrypoints: ['src/index.ts'],
    outdir: 'dist',
    naming: 'canvasresize.js',
    format: 'esm',
    target: 'browser',
    minify: true,
    sourcemap: 'linked',
  }),
  Bun.build({
    entrypoints: ['src/index.ts'],
    outdir: 'dist',
    naming: 'canvasresize.iife.js',
    format: 'iife',
    target: 'browser',
    minify: true,
    sourcemap: 'linked',
  }),
  Bun.build({
    entrypoints: ['src/element.ts'],
    outdir: 'dist',
    naming: 'element.js',
    format: 'esm',
    target: 'browser',
    minify: true,
    sourcemap: 'linked',
  }),
]);

for (const res of results) {
  if (!res.success) {
    for (const log of res.logs) console.error(log);
    process.exit(1);
  }
}

console.log('Built dist/ bundles with Bun.');
