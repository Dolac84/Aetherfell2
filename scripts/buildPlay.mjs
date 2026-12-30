// One command -> single-file play.html (all JS inlined). Run: npm run build
import { build } from 'vite';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const out = await build({
  configFile: false,
  logLevel: 'warn',
  base: './',
  build: {
    target: 'es2022', sourcemap: false, modulePreload: false, write: false,
    assetsInlineLimit: 1 << 30,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const files = (Array.isArray(out) ? out[0] : out).output;
const js = files.find((f) => f.type === 'chunk' && f.isEntry);
const html = files.find((f) => f.fileName === 'index.html');
if (!js || !html) throw new Error('build produced no entry chunk or index.html');
// The build id (src/net/build.ts) is a hash of the code itself: friends on the same code match whenever it was built.
const buildId = createHash('sha256').update(js.code).digest('hex').slice(0, 8);
if (!js.code.includes('no-grave-build-unset')) throw new Error('build id stand-in not found in the code');
const code = js.code.replaceAll('no-grave-build-unset', buildId).replace(/<\/script/gi, '<\\/script');
const page = html.source.toString()
  .replace(/<script[^>]*src="[^"]*"[^>]*><\/script>\s*/g, '')
  .replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
writeFileSync('play.html', page);
console.log(`play.html written (${Math.round(page.length / 1024)} KB, build ${buildId})`);
