// Starts the art and sound judge (judge.ts): bundles it and its browser page, and hands it the names of every sim event
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';

const events = [...new Set([...readFileSync('src/types/events.ts', 'utf8').matchAll(/\| \{ type: '(\w+)'/g)].map((m) => m[1]))].join(',');
// Its own folder each run: two at once must not overwrite each other's bundle.
const outdir = `node_modules/.cache/sense/${process.pid}`;
// Thrown afresh for each effect (`reseed`), so one more event in the game never changes how another is judged.
const dice = 'Math.random=(()=>{let a=0x9e3779b9;globalThis.reseed=()=>{a=0x9e3779b9;};return()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};})();';
const opts = { bundle: true, outdir, logLevel: 'warning' };
await Promise.all([
  build({ ...opts, entryPoints: ['scripts/sense/judge.ts'], platform: 'node', format: 'esm', banner: { js: dice } }),
  build({ ...opts, entryPoints: ['scripts/sense/hearPage.ts'], platform: 'browser', format: 'iife' }),
]);
const r = spawnSync('node', [`${outdir}/judge.js`, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, EVENTS: events, PAGE: `${outdir}/hearPage.js` } });
rmSync(outdir, { recursive: true, force: true });
process.exit(r.status ?? 1);
