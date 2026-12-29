// `npm run look` where no browser can start: the real renderer on a pretend page (page.ts), drawn by the software card through Python (draw.py)
import { build } from 'esbuild';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { takeFrom } from '../mainTree.mjs';
import { FFLATE_KIT } from '../passed.mjs';

const NEEDS = 'apt: libegl1, libgl1-mesa-dri; pip: PyOpenGL, numpy, pillow';
/** `rows`: [[name, folder of the code], ...]: the same steps on each. Answers the exit code. */
export async function softLook(sheet, steps, rows) {
  const kit = spawnSync('python3', ['scripts/soft/draw.py', '--ready'], { encoding: 'utf8' });
  if (kit.status !== 0) {
    console.log(`no pictures here: no browser, and its stand-in lacks something (${NEEDS}): ${(kit.stderr ?? String(kit.error)).trim().split('\n').at(-1)}`);
    return 1;
  }
  const out = `node_modules/.cache/soft/${process.pid}`;
  mkdirSync(out, { recursive: true });
  const names = {};
  for (const m of readFileSync('node_modules/typescript/lib/lib.dom.d.ts', 'utf8').matchAll(/readonly ([A-Z][A-Z_0-9]+): (0x[0-9A-F]+|\d+);/g)) names[m[1]] = Number(m[2]);
  const said = await Promise.all(rows.map(async ([name, tree], i) => {
    await build({ entryPoints: ['scripts/soft/page.ts'], bundle: true, platform: 'node', format: 'esm', outfile: `${out}/${i}.mjs`, logLevel: 'error', loader: { '.png': 'dataurl' }, plugins: [takeFrom(tree), FFLATE_KIT] });
    return new Promise((ok) => {
      const p = spawn('node', ['--max-old-space-size=6000', `${out}/${i}.mjs`, `${out}/${i}`, ...steps], { env: { ...process.env, GL_NAMES: JSON.stringify(names) } });
      let text = '';
      for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (text += d));
      p.on('close', (code) => ok({ name, code, text: text.trim() }));
    });
  }));
  for (const s of said) console.log(`${s.name ? `${s.name}: ` : ''}${s.text.slice(0, 2000)}`);
  let code = said.find((s) => s.code)?.code ?? 0;
  if (!code && !steps.some((x) => /^(shot|film)/.test(x))) return 0;
  if (!code) code = spawnSync('python3', ['scripts/soft/draw.py', sheet, ...rows.map(([name], i) => `${out}/${i}=${name}`)], { stdio: 'inherit' }).status ?? 1;
  if (!code) console.log(`${sheet}: drawn without a browser (no windows, bars or words on the screen)`);
  if (!process.env.KEEP) rmSync(out, { recursive: true, force: true });
  return code;
}
