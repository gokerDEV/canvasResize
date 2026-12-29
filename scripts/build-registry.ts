import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface RegistryTarget {
  ecosystem: 'coss' | 'shadcn' | 'spectrum';
  title: string;
  description: string;
  dependencies: string[];
  registryDependencies: string[];
  componentSource: string;
}

const HOOK_PATH = 'registry/shared/use-canvas-resize.ts';
const hookContent = readFileSync(HOOK_PATH, 'utf8');

const TARGETS: RegistryTarget[] = [
  {
    ecosystem: 'coss',
    title: 'canvasResize (coss ui)',
    description:
      'Interactive client-side image cropper (pan, zoom, 8 handles, rotate, straighten, flip) and WebP/JPEG/PNG/AVIF converter for coss ui (Base UI + Tailwind CSS).',
    dependencies: ['@goker/canvasresize', 'lucide-react'],
    registryDependencies: ['button', 'slider'],
    componentSource: 'registry/coss/canvas-resize.tsx',
  },
  {
    ecosystem: 'shadcn',
    title: 'canvasResize (shadcn/ui)',
    description:
      'Interactive client-side image cropper (pan, zoom, 8 handles, rotate, straighten, flip) and WebP/JPEG/PNG/AVIF converter for shadcn/ui (Base UI + Tailwind CSS).',
    dependencies: ['@goker/canvasresize', 'lucide-react'],
    registryDependencies: ['button', 'slider'],
    componentSource: 'registry/shadcn/canvas-resize.tsx',
  },
  {
    ecosystem: 'spectrum',
    title: 'canvasResize (React Spectrum 2)',
    description:
      'Interactive client-side image cropper (pan, zoom, rotate, straighten, flip) and WebP/JPEG/PNG/AVIF converter for Adobe React Spectrum 2 (@react-spectrum/s2).',
    dependencies: ['@goker/canvasresize', '@react-spectrum/s2'],
    registryDependencies: [],
    componentSource: 'registry/spectrum/canvas-resize.tsx',
  },
];

const OUT_ROOTS = ['r', 'dist-demo/r'];

const manifestItems = TARGETS.map((target) => {
  const componentContent = readFileSync(target.componentSource, 'utf8');
  const item = {
    $schema: 'https://ui.shadcn.com/schema/registry-item.json',
    name: 'canvas-resize',
    type: 'registry:component',
    title: target.title,
    author: 'goker <https://ui.goker.dev>',
    description: target.description,
    dependencies: target.dependencies,
    registryDependencies: target.registryDependencies,
    files: [
      {
        path: 'hooks/use-canvas-resize.ts',
        type: 'registry:hook',
        target: 'hooks/use-canvas-resize.ts',
        content: hookContent,
      },
      {
        path: 'components/canvas-resize.tsx',
        type: 'registry:component',
        target: 'components/canvas-resize.tsx',
        content: componentContent,
      },
    ],
  };

  for (const root of OUT_ROOTS) {
    const dir = join(root, target.ecosystem);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'canvas-resize.json'), JSON.stringify(item, null, 2));
  }

  return {
    name: `canvas-resize-${target.ecosystem}`,
    type: 'registry:component',
    title: target.title,
    description: target.description,
    path: `r/${target.ecosystem}/canvas-resize.json`,
  };
});

const registryIndex = {
  $schema: 'https://ui.shadcn.com/schema/registry.json',
  name: 'goker-ui',
  homepage: 'https://ui.goker.dev',
  items: manifestItems,
};

for (const root of OUT_ROOTS) {
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'registry.json'), JSON.stringify(registryIndex, null, 2));
}

console.log('Generated static registry JSON files in r/ and dist-demo/r/.');
