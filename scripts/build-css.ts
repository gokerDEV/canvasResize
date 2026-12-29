import { writeFileSync } from 'node:fs';

const cssBuild = await Bun.build({
  entrypoints: ['src/element.css'],
  minify: true,
});

if (!cssBuild.success || !cssBuild.outputs[0]) {
  for (const log of cssBuild.logs) console.error(log);
  process.exit(1);
}

const minifiedCss = (await cssBuild.outputs[0].text()).trim();
const content = `// Auto-generated from src/element.css by scripts/build-css.ts — do not edit directly.\nexport const ELEMENT_CSS: string = ${JSON.stringify(minifiedCss)};\n`;

writeFileSync('src/styles.generated.ts', content);
console.log('Generated src/styles.generated.ts');
