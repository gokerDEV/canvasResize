import indexHtml from '../index.html';
import cossHtml from '../coss.html';
import shadcnHtml from '../shadcn.html';
import spectrumHtml from '../spectrum.html';

const port = Number(process.env.PORT) || 3001;

Bun.serve({
  port,
  routes: {
    '/': indexHtml,
    '/index.html': indexHtml,
    '/coss.html': cossHtml,
    '/shadcn.html': shadcnHtml,
    '/spectrum.html': spectrumHtml,
    '/r/:file': (req) => new Response(Bun.file(`r/${req.params.file}`)),
    '/r/:eco/:file': (req) => new Response(Bun.file(`r/${req.params.eco}/${req.params.file}`)),
  },
  development: {
    hmr: true,
    console: true,
  },
});

console.log(`canvasResize dev server running at http://localhost:${port}`);
