// Runs a few lines against the real game without a build step of your own, and side by side with the game before your change
/**
 * `npm run try <file.ts> [args]`, or lines from stdin: `npm run try - <<'E'` ... `E`
 *   Ready without imports: world(seed) -> {sim, me}, run(sim, ticks), find(sim, 'village'), visit(sim, me, site),
 *   new Rig('city') (a city up and peopled: .sim .me .ctx .hold(ticks)), CONTENT, clock(name, fn, times) (scripts/tryKit.ts).
 *   Import more as '../src/...' or './someKit' as if the file stood in scripts/.
 * `before[:commit]` among the words: runs it on the game before this branch too, by turns, and prints each line as before -> now, or before ~ now where
 *   the runs overlap and the difference proves nothing (3 runs each; runs:n).
 * A bench is just such a script: `npm run try scripts/cityBench.ts village city before`.
 */
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { before, takeFrom } from './mainTree.mjs';
import { FFLATE_KIT, SAME_DICE } from './passed.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.find((a) => a === n || a.startsWith(`${n}:`));
const compare = flag('before');
const runs = Number(flag('runs')?.split(':')[1] ?? 3);
const [file, ...rest] = args.filter((a) => !/^(before|runs)(:|$)/.test(a));
if (!file) {
  console.error('usage: npm run try <file.ts | -> [args] [before[:commit]]   (what is ready to use: top of scripts/try.mjs)');
  process.exit(2);
}
const out = `node_modules/.cache/try/${process.pid}`;
mkdirSync(out, { recursive: true });
const here = resolve('.');
async function bundle(tree, name) {
  await build({
    stdin: { contents: readFileSync(file === '-' ? 0 : file, 'utf8'), resolveDir: resolve('scripts'), sourcefile: 'try.ts', loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', outfile: `${out}/${name}.mjs`, logLevel: 'error', loader: { '.png': 'dataurl' },
    inject: ['scripts/tryKit.ts'], plugins: [takeFrom(tree), FFLATE_KIT], banner: { js: SAME_DICE },
  });
}
const go = (name, pipe) => spawnSync('node', ['--max-old-space-size=8000', `${out}/${name}.mjs`, ...rest], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', pipe ? 'pipe' : 'inherit', 'inherit'] });
let status = 0;
try {
  if (!compare) {
    await bundle(here, 'now');
    status = go('now').status ?? 1;
  } else {
    if (file === '-') throw new Error('before needs a file: it is read twice');
    await Promise.all([bundle(before(compare.split(':')[1]), 'before'), bundle(here, 'now')]);
    const said = { before: [], now: [] };
    for (let i = 0; i < runs; i++) for (const n of i % 2 ? ['now', 'before'] : ['before', 'now']) {
      const r = go(n, true);
      if (r.status) throw new Error(`the ${n} run stopped (exit ${r.status}); its last lines:\n${r.stdout.split('\n').slice(-6).join('\n')}`);
      said[n].push(r.stdout.trim().split('\n'));
    }
    const NUM = /-?\d+(?:\.\d+)?/g;
    const plain = (l) => l.replace(NUM, '#');
    /** Each line with its numbers over the runs, sorted. */
    const gather = (all) => all[0].map((l) => {
      const alike = all.map((r) => r.find((o) => plain(o) === plain(l))).filter(Boolean).map((o) => o.match(NUM)?.map(Number) ?? []);
      return { text: l, nums: (l.match(NUM) ?? []).map((_, k) => alike.map((n) => n[k]).sort((a, b) => a - b)) };
    });
    const mid = (v) => v[v.length >> 1];
    const [old, now] = [gather(said.before), gather(said.now)];
    let luck = false;
    for (const l of now) {
      const o = old.find((x) => plain(x.text) === plain(l.text));
      let k = 0;
      if (o) old.splice(old.indexOf(o), 1);
      console.log(l.text.replace(NUM, () => {
        const [a, b] = [o?.nums[k], l.nums[k++]];
        if (!a || (mid(a) === mid(b) && a.length === b.length)) return mid(b);
        // Runs that overlap are as likely the machine's mood as the change.
        if (a[0] <= b.at(-1) && b[0] <= a.at(-1)) { luck = true; return `${mid(a)} ~ ${mid(b)}`; }
        return `${mid(a)} -> ${mid(b)}${mid(a) ? ` (${mid(b) > mid(a) ? '+' : ''}${(((mid(b) - mid(a)) / Math.abs(mid(a))) * 100).toFixed(0)}%)` : ''}`;
      }) + (o ? '' : '   [only now]'));
    }
    for (const o of old) console.log(`${o.text}   [only before]`);
    console.log(`before -> now: a real difference${luck ? '; before ~ now: within what the same code varies by here' : ''} (${runs} runs each)`);
  }
} catch (e) {
  console.log(String(e.message ?? e).split('\n').slice(0, 12).join('\n'));
  status = 1;
}
rmSync(out, { recursive: true, force: true });
process.exit(status);
