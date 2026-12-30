// Bundles and runs a long world run (scripts/soak*.ts) with its own arguments: node scripts/soakRun.mjs <script> [args...]
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
const [name, ...rest] = process.argv.slice(2);
const SAME_DICE = 'Math.random=(()=>{let a=0x9e3779b9;return()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};})();';
const FFLATE_KIT = { name: 'fflate-kit', setup(b) { b.onResolve({ filter: /^fflate$/ }, () => ({ path: `${process.cwd()}/scripts/fflateKit.ts` })); } };
const outfile = `node_modules/.cache/soak/${name}.js`;
await build({ entryPoints: [`scripts/${name}.ts`], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'warning', plugins: [FFLATE_KIT], banner: { js: SAME_DICE } });
const r = spawnSync('node', ['--max-old-space-size=6000', outfile, ...rest], { stdio: 'inherit' });
process.exit(r.status ?? 1);
