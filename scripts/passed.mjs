// Bundles checks and remembers which passed: a check whose bundled code is byte for byte what already passed need not run again
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { prune } from './prune.mjs';

/** The game's off-thread squeezing, done on the checks' own clock (scripts/fflateKit.ts says why). */
export const FFLATE_KIT = {
  name: 'fflate-kit',
  setup(b) {
    b.onResolve({ filter: /^fflate$/ }, () => ({ path: `${process.cwd()}/scripts/fflateKit.ts` }));
  },
};
/**
 * Every check rolls the same dice each run: the sim has its own (ctx.rng), but particles, party codes and ids use
 * Math.random, and a check that passed or failed by luck could not be run again to see why.
 */
export const SAME_DICE = 'Math.random=(()=>{let a=0x9e3779b9;return()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};})();';

/** Smokes with checks on how many ms a step takes. */
export const TIMED = new Set(['citySmoke', 'heartSmoke', 'simSmoke', 'crowdSmoke', 'sessionSmoke', 'coopFeelSmoke', 'realmPackSmoke', 'splitSmoke', 'travelSmoke', 'failSmoke', 'causticsSmoke']);

export const OUTDIR = 'node_modules/.cache/check';
export const print = (...parts) => {
  const h = createHash('sha256');
  for (const p of parts) h.update(p).update('\0');
  return h.digest('hex').slice(0, 20);
};

/** Bundles the checks and gives each one's fingerprint: all the game code it reaches, comments aside. `whole` runs the bundle unpruned. */
export async function bundleChecks(names, { write = true, whole = false } = {}) {
  const prints = {};
  // In lots: all of them at once hold every bundle in memory together.
  for (let i = 0; i < names.length; i += 40) {
    const { outputFiles } = await build({
      entryPoints: names.slice(i, i + 40).map((s) => `scripts/${s}.ts`),
      bundle: true, platform: 'node', format: 'esm', outdir: OUTDIR, logLevel: 'warning', write: false,
      plugins: [FFLATE_KIT],
      banner: { js: SAME_DICE },
    });
    if (write) mkdirSync(OUTDIR, { recursive: true });
    for (const f of outputFiles) {
      const name = f.path.replaceAll('\\', '/').split('/').pop().slice(0, -3);
      const pruned = prune(f.text);
      prints[name] = print(process.version.split('.')[0], pruned);
      if (write) writeFileSync(f.path, whole ? f.contents : pruned);
    }
  }
  return prints;
}

// Each line: fingerprint, check, day it passed, seconds it took.
const KEEP_DAYS = 14;
const SHARED = 'https://raw.githubusercontent.com/SogMuncher/Aetherfell2/checks/passed.txt';
export const MINE = `${OUTDIR}/passed.txt`;
const parse = (text) => text.split('\n').map((l) => l.split(' ')).filter((l) => l.length === 4);
export const today = () => new Date().toISOString().slice(0, 10);

/** Passes by fingerprint and the last known seconds of each check, from the files given and from what GitHub's runs have shared. */
export async function loadPassed(files, shared = true) {
  const texts = files.map((f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } });
  if (shared) texts.unshift(await fetch(SHARED, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.text() : ''), () => ''));
  const oldest = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  const passed = new Map();
  const secs = new Map();
  for (const l of texts.flatMap(parse)) {
    secs.set(l[1], Number(l[3]));
    if (l[2] >= oldest) passed.set(l[0], l);
  }
  return { passed, secs };
}

export function savePassed(file, passed) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${[...passed.values()].sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)).map((l) => l.join(' ')).join('\n')}\n`);
}
