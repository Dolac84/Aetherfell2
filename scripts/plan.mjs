// What GitHub has to run for a change: the checks whose code has not passed before, shared out over machines by how long each takes
/**
 * `node scripts/plan.mjs [--fresh]` writes `shards`, `boot` and `judge` to $GITHUB_OUTPUT (--fresh, the nightly run: everything).
 * `node scripts/plan.mjs share <folder> <out>` adds the passes the machines recorded to the list all later runs read.
 */
import { build } from 'esbuild';
import { execSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { bundleChecks, loadPassed, print, savePassed, TIMED, today } from './passed.mjs';

const CORES = 4;
const SHARD_SECS = 150;
const MAX_SHARDS = 8;

if (process.argv[2] === 'share') {
  const [from, out] = process.argv.slice(3);
  const files = readdirSync(from, { recursive: true }).map((f) => `${from}/${f}`).filter((f) => f.endsWith('.txt'));
  const { passed } = await loadPassed(files);
  savePassed(out, passed);
  console.log(`${passed.size} passes remembered`);
  process.exit(0);
}

const fresh = process.argv.includes('--fresh');
const all = readdirSync('scripts').filter((f) => f.endsWith('Smoke.ts')).map((f) => f.slice(0, -3)).sort();
const { passed, secs } = await loadPassed([]);
const known = (p) => !fresh && passed.has(p);
const prints = await bundleChecks(all, { write: false });
const todo = all.filter((s) => !known(prints[s]));

// A check that times itself has its machine to itself, so it costs as much as one on every core.
const cost = (s) => (secs.get(s) ?? 30) * (TIMED.has(s) ? CORES : 1);
const total = todo.reduce((n, s) => n + cost(s), 0);
const shards = Array.from({ length: Math.min(MAX_SHARDS, Math.ceil(total / CORES / SHARD_SECS)) }, () => ({ names: [], cost: 0 }));
for (const s of [...todo].sort((a, b) => cost(b) - cost(a))) {
  const least = shards.reduce((a, b) => (b.cost < a.cost ? b : a));
  least.names.push(s);
  least.cost += cost(s);
}

// The page is drawn by nearly everything in src, so any change there boots it again.
const tree = execSync('git ls-tree -r HEAD src index.html vite.config.ts package-lock.json scripts/bootSmoke.mjs .github/workflows/check.yml').toString();
const boot = print('boot', tree);
const sense = await build({ entryPoints: ['scripts/sense/judge.ts', 'scripts/sense/hearPage.ts'], bundle: true, write: false, outdir: 'x', platform: 'node', format: 'esm', logLevel: 'warning' });
const judge = print('judge', ...sense.outputFiles.map((f) => f.contents), ...['scripts/sense/known.txt', 'scripts/sense/run.mjs', 'src/types/events.ts'].map((f) => readFileSync(f)));

const line = (p, name) => (known(p) ? '' : [p, name, today(), 0].join(' '));
const out = { shards: JSON.stringify(shards.map((s, i) => ({ n: i + 1, names: s.names.join(' ') }))), boot: line(boot, 'boot'), judge: line(judge, 'judge') };
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(out).map(([k, v]) => `${k}=${v}\n`).join(''));
console.log(`${todo.length} of ${all.length} checks to run on ${shards.length} machines (about ${Math.round(Math.max(0, ...shards.map((s) => s.cost)) / CORES)} s each); boot ${out.boot ? 'yes' : 'no'}, judge ${out.judge ? 'yes' : 'no'}`);
