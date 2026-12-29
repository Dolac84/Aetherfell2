// See the real game without writing a browser script: starts a world, does the steps given, and lays every picture out on one sheet
/**
 * `npm run look <sheet.png> <step> ...` (builds first; NOBUILD=1 keeps the last build). Steps, in order:
 *   cheat:<id>[=value]   any cheat of src/content/cheats.ts, e.g. cheat:time=22 cheat:toCoords=81,95 cheat:giveItem=torch cheat:placeThing=crate
 *   go:<kind>[/<district>]  stand in the middle of the nearest village, city, ruin ... or in a street of one of its districts, e.g. go:megacity/tenements
 *   turn:<yaw>,<pitch>   look this way (radians)          key:<Code>[,secs]   tap or hold a key, e.g. key:KeyB,1.5
 *   click[:secs]         left button (rclick: right)       wait:<secs>         let the world run
 *   point:<x>,<y>       move the freed pointer there (0..1 across and down the page); `down:click` first drags
 *   shot[:label]         one picture                       film:<count>,<secs> that many pictures, spread over the seconds
 *   js:<code>            run in the page (window.noGrave: sim(), view(), input), e.g. to hold a moment still for its picture
 *   sleep                everyone near lies down, two in the nearest bed (cheat:stopAi first, or they get up again)
 *   tell:<js>            prints a value of the running game, given `sim`, `view` (the renderer), `me` (no commas needed around it)
 * `before[:commit]` among them: the same pictures of the game before this branch too, in a row above, and how much of each changed.
 * Without a browser the software card draws them (scripts/soft): the same steps, but only keys that move the body, no windows, bars or words on the screen, and eyes already used to the light.
 * A `down:`/`up:` before a key or `click` holds it through later steps. Env SEED (4242), SIZE (640x360), SETTINGS (json), PORT.
 */
import { execFile, execSync, spawn, spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { before } from './mainTree.mjs';
import { softLook } from './soft/run.mjs';

/** Where the places asked for lie, as the steps that take you there: the middle of the nearest of a kind, or an open street of one of its districts. */
const PLACE = `
const [, , seed, asked] = process.argv;
const [kind, ward] = asked.split('/');
if (!ward) {
  const s = find(world(Number(seed)).sim, kind);
  console.log(s ? \`cheat:toCoords=\${Math.round(s.cx)},\${Math.round(s.cy)} wait:1\` : 'none');
} else {
  const r = new Rig(kind, Number(seed));
  const folk = r.go(ward);
  const { x, y } = r.spot;
  const eye = (px, py) => r.sim.tiles.ground(px, py) + 1.5;
  const clear = (px, py) => r.ctx.matter.clearLine(x, y, eye(x, y), px, py, eye(px, py));
  const met = folk.filter((e) => Math.hypot(e.pos.x - x, e.pos.y - y) < 40 && clear(e.pos.x, e.pos.y));
  let best = [-1, 0];
  for (let a = -3.1; a < 3.1; a += 0.2) {
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    let n = 2;
    while (n < 60 && clear(x + dx * n, y + dy * n)) n += 2;
    const ahead = met.filter((e) => ((e.pos.x - x) * dx + (e.pos.y - y) * dy) / Math.hypot(e.pos.x - x, e.pos.y - y) > 0.8).length;
    if (n / 20 + ahead > best[0]) best = [n / 20 + ahead, a];
  }
  console.log(\`cheat:toCoords=\${x.toFixed(1)},\${y.toFixed(1)} wait:12 turn:\${best[1].toFixed(1)}\`);
}`;
const place = (asked) => new Promise((ok, no) => {
  const p = execFile('node', ['scripts/try.mjs', '-', process.env.SEED ?? '4242', asked], (e, out) => (e ? no(e) : out.trim() === 'none' ? no(new Error(`go:${asked}: no such place near the start`)) : ok(out.trim().split(' '))));
  p.stdin.end(PLACE);
});
const compare = process.argv.find((a) => /^before(:|$)/.test(a));
const [sheet, ...asked] = process.argv.slice(2).filter((a) => a !== compare);
const pictured = (s) => /^(shot|film|tell)(:|$)/.test(s);
if (!sheet?.endsWith('.png') || !asked.some(pictured)) {
  console.error('usage: npm run look <sheet.png> <step> ... [before], with a shot or film among the steps (all of them: top of scripts/look.mjs)');
  process.exit(2);
}
const steps = (await Promise.all(asked.map((s) => (s.startsWith('go:') ? place(s.slice(3)) : [s])))).flat();
const tree = compare && before(compare.split(':')[1]);
let b;
try {
  const req = createRequire(import.meta.url);
  const { chromium } = req(req.resolve('playwright', { paths: [process.cwd(), execSync('npm root -g').toString().trim()] }));
  b = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
} catch {
  process.exit(await softLook(sheet, steps, tree ? [['before', tree], ['now', process.cwd()]] : [['', process.cwd()]]));
}
if (!process.env.NOBUILD || process.env.SHOTS) execSync('npx vite build --logLevel error', { stdio: 'inherit' });
// The old game's pictures: this same script run in its folder, handing back its shots.
let old = [];
if (tree) {
  const file = resolve(`node_modules/.cache/shots-${process.pid}.json`);
  const r = spawnSync('node', [resolve(process.argv[1]), sheet, ...steps], { cwd: tree, stdio: 'inherit', env: { ...process.env, SHOTS: file, PORT: String(Number(process.env.PORT ?? 4191) + 1) } });
  if (r.status) process.exit(r.status);
  old = JSON.parse(readFileSync(file, 'utf8')).map((s) => ({ ...s, label: `before ${s.label}` }));
  rmSync(file);
}
const PORT = Number(process.env.PORT ?? 4191);
const [width, height] = (process.env.SIZE ?? '640x360').split('x').map(Number);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
let at = 'the menu';
const quit = (code) => { server.kill(); process.exit(code); };
setTimeout(() => { console.log('stuck at', at); quit(1); }, 8 * 60000).unref();
try {
  for (let i = 0; i < 120; i++) { if (await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 250)); }
  const p = await b.newPage({ viewport: { width, height } });
  p.setDefaultTimeout(240000);
  const errs = new Set();
  p.on('pageerror', (e) => errs.add(String(e)));
  p.on('console', (m) => { if (m.type() === 'error' && !m.location().url.endsWith('favicon.ico')) errs.add(m.text().slice(0, 300)); });
  await p.addInitScript(([seed, settings]) => {
    localStorage.setItem('no-grave-but-the-road.settings', settings);
    let s = seed;
    Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, [Number(process.env.SEED ?? 4242), process.env.SETTINGS ?? '{}']);
  await p.goto(`http://localhost:${PORT}/`);
  await p.click('[data-a=solo]', { noWaitAfter: true });
  await p.click('[data-m=go]', { noWaitAfter: true });
  /** The world's step; goes in through the cover whenever it is up and asks for a key. */
  const inWorld = async () => {
    for (;;) {
      const s = await p.evaluate(() => ({ line: document.querySelector('.cover-line')?.textContent ?? '', tick: window.noGrave.sim().state.tick, up: document.getElementById('ui').classList.contains('covered') }));
      if (s.line.includes('Press any key')) await p.keyboard.press('Shift');
      else if (!s.up && s.tick > 2) return s.tick;
      await p.waitForTimeout(150);
    }
  };
  // By the world's own clock: a software-drawn page runs slower than real time.
  const run = async (secs) => {
    const end = (await inWorld()) + Math.round(secs * 20);
    while ((await inWorld()) < end) await p.waitForTimeout(20);
  };
  const shots = [];
  const shoot = async (label) => { await inWorld(); shots.push({ label, data: (await p.screenshot({ type: 'png' })).toString('base64') }); };
  await run(1);
  for (const step of steps) {
    at = step;
    let [, hold, kind, arg = ''] = /^(down:|up:)?(\w+)(?::([^]*))?$/.exec(step) ?? [];
    const nums = arg.split(',').map(Number);
    if (kind === 'cheat') {
      const [id, ...v] = arg.split('=');
      const text = v.join('=');
      const value = text === '' || text === 'true' ? true : text === 'false' ? false : Number.isFinite(Number(text)) ? Number(text) : text;
      await p.evaluate(([cheat, value]) => { const s = window.noGrave.sim(); s.enqueue({ type: 'cheat', playerId: Object.keys(s.state.players)[0], cheat, value }); }, [id, value]);
      await run(0.2);
    } else if (kind === 'turn') await p.evaluate(([yaw, pitch]) => Object.assign(window.noGrave.input.mouse, { yaw, pitch }), [nums[0], nums[1] ?? 0]);
    else if (kind === 'key' || kind === 'click' || kind === 'rclick') {
      const button = kind === 'rclick' ? 'right' : 'left';
      const [code, secs = 0.1] = kind === 'key' ? [arg.split(',')[0], nums[1]] : [null, arg ? nums[0] : undefined];
      if (hold !== 'up:') await (code ? p.keyboard.down(code) : p.mouse.down({ button }));
      if (!hold) await run(secs);
      if (hold !== 'down:') await (code ? p.keyboard.up(code) : p.mouse.up({ button }));
    } else if (kind === 'js') await p.evaluate(arg);
    else if (kind === 'point') await p.mouse.move(nums[0] * width, nums[1] * height, { steps: 4 });
    else if (kind === 'wait') await run(nums[0]);
    else if (kind === 'sleep') await p.evaluate(() => {
      const s = window.noGrave.sim().state;
      const me = s.entities.get(Object.values(s.players)[0]);
      const near = [...s.entities.values()].filter((e) => e !== me && Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 9);
      const bed = near.find((e) => e.def === 'bed' || e.def === 'hammock');
      near.filter((e) => e.ai).forEach((e, i) => { e.ai.asleep = { bed: bed && i < 2 ? bed.id : null, since: s.tick, hour: s.tick + 1e6, ...(i === 1 ? { over: true } : {}) }; });
    });
    else if (kind === 'shot') await shoot(arg || String(shots.length + 1));
    else if (kind === 'film') for (let i = 0; i < nums[0]; i++) { if (i) await run((nums[1] ?? 1) / (nums[0] - 1)); await shoot(String(shots.length + 1)); }
    else if (kind === 'tell') console.log(arg, '=', await p.evaluate((js) => { const g = window.noGrave, sim = g.sim(); return JSON.stringify(new Function('sim', 'view', 'me', `return (${js})`)(sim, g.view(), sim.state.entities.get(Object.values(sim.state.players)[0]))); }, arg));
    else { console.log(`unknown step "${step}"`); quit(2); }
  }
  at = 'the sheet';
  if (process.env.SHOTS) {
    writeFileSync(process.env.SHOTS, JSON.stringify(shots));
    await b.close();
    quit(0);
  }
  const said = await p.evaluate(() => { const s = window.noGrave.sim().state; const e = s.entities.get(Object.values(s.players)[0]); return `seed ${s.seed}, at ${e.pos.x.toFixed(0)},${e.pos.y.toFixed(0)} height ${e.z.toFixed(1)}, step ${s.tick}`; });
  const page = await b.newPage();
  const url = await page.evaluate(async ([shots, w, h, row]) => {
    const cols = row || Math.ceil(Math.sqrt(shots.length));
    const c = document.createElement('canvas');
    c.width = cols * w; c.height = Math.ceil(shots.length / cols) * h;
    const g = c.getContext('2d');
    g.font = '16px monospace';
    for (const [i, s] of shots.entries()) {
      const img = new Image();
      img.src = `data:image/png;base64,${s.data}`;
      await img.decode();
      const [x, y] = [(i % cols) * w, Math.floor(i / cols) * h];
      g.drawImage(img, x, y);
      g.lineWidth = 4;
      g.strokeText(s.label, x + 6, y + 18);
      g.fillStyle = '#fff';
      g.fillText(s.label, x + 6, y + 18);
    }
    return c.toDataURL('image/png');
  }, [[...old, ...shots], width, height, old.length]);
  writeFileSync(sheet, Buffer.from(url.split(',')[1], 'base64'));
  console.log(`${sheet}: ${shots.length} pictures; ${said}${errs.size ? `\npage errors:\n${[...errs].slice(0, 5).join('\n')}` : ''}`);
  await b.close();
} finally {
  server.kill();
}
process.exit(0);
