// Fast travel bench (not a check): the built game in a browser with drawing stubbed out, a traveller carried over the land at speed; reports frame time and how near the coarse far ground, bare ground and unraised buildings come.
/** `npm run build:vite && node scripts/flyBench.mjs [m/s] [seconds] [height m] [profile.json]`. Env SEED, FROM (x,y), DIR (radians), CORES, OUT (build folder), PORT. */
import { execSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const req = createRequire(import.meta.url);
const { chromium } = req(req.resolve('playwright', { paths: [process.cwd(), execSync('npm root -g').toString().trim()] }));
const [speed = 15, secs = 60, high = 40] = process.argv.slice(2, 5).map(Number);
const prof = process.argv[5];
const PORT = Number(process.env.PORT ?? 4183);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--outDir', process.env.OUT ?? 'dist'], { stdio: 'ignore' });
const b = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (let i = 0; i < 120; i++) { if (await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }
  const p = await b.newPage({ viewport: { width: 400, height: 225 } });
  p.setDefaultTimeout(300000);
  p.on('pageerror', (e) => console.log('page error', String(e)));
  await p.addInitScript(({ seed, cores }) => {
    let s = seed;
    Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    if (cores) Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => cores });
    const G = WebGL2RenderingContext.prototype;
    window.stub = false;
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawBuffers', 'blitFramebuffer', 'clear']) { const f = G[k]; if (k !== 'drawBuffers') G[k] = function (...a) { if (!window.stub) f.apply(this, a); }; }
    const raf = window.requestAnimationFrame.bind(window);
    window.frames = [];
    window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(); f(t); window.frames.push(performance.now() - a); window.look?.(); });
  }, { seed: Number(process.env.SEED ?? 4242), cores: Number(process.env.CORES ?? 0) });
  await p.goto(`http://localhost:${PORT}/`);
  await p.click('[data-a=solo]', { noWaitAfter: true });
  await p.click('[data-m=go]', { noWaitAfter: true });
  for (;;) {
    await p.waitForTimeout(300);
    const s = await p.evaluate(() => ({ line: document.querySelector('.cover-line')?.textContent ?? '', tick: window.noGrave.sim().state.tick, up: document.getElementById('ui').classList.contains('covered') }));
    if (s.line.includes('Press any key')) await p.keyboard.press('Shift');
    if (!s.up && s.tick > 10) break;
  }
  await p.evaluate((from) => {
    window.stub = true;
    const s = window.noGrave.sim().state;
    const me = s.entities.get(s.players.local);
    if (from) (me.pos.x = from[0]), (me.pos.y = from[1]);
    window.resets = 0;
    const S = window.noGrave.view().gpu.sprites;
    const was = S.resetAtlas.bind(S);
    S.resetAtlas = () => (window.resets++, was());
  }, process.env.FROM?.split(',').map(Number));
  await p.waitForTimeout(12000);
  const cdp = prof ? await p.context().newCDPSession(p) : null;
  if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  await p.evaluate(({ speed, high, dir }) => {
    const sim = window.noGrave.sim();
    const me = sim.state.entities.get(sim.state.players.local);
    const step = sim.step.bind(sim);
    window.steps = [];
    window.seen = { land: [[], [], [], []], bare: [], houses: [], stuck: [0, 0] };
    sim.step = (...a) => {
      me.pos.x += Math.cos(dir) * speed / 20;
      me.pos.y += Math.sin(dir) * speed / 20;
      me.vel.x = me.vel.y = 0;
      const live = sim.tiles.loaded(me.pos.x, me.pos.y);
      me.z = Math.max(0, live ? sim.tiles.ground(me.pos.x, me.pos.y) : sim.terrain.rawGround(me.pos.x, me.pos.y, 3)) + high;
      if (me.actor) me.actor.hp = me.actor.maxHp ?? me.actor.hp;
      const t = performance.now();
      const r = step(...a);
      window.steps.push(performance.now() - t);
      return r;
    };
    const v = window.noGrave.view();
    const { lod } = v;
    const gap = (x0, y0, w) => Math.max(x0 - me.pos.x, me.pos.x - x0 - w, y0 - me.pos.y, me.pos.y - y0 - w, 0);
    window.frames.length = window.resets = 0;
    let n = 0;
    window.look = () => {
      if (n++ % 6) return;
      const seen = window.seen;
      const have = new Set([...lod.blocks.values()].map((b) => `${b.level},${b.ox},${b.oy}`));
      for (let L = 0; L < 4; L++) {
        const cs = 2 ** L;
        const S = cs * 64;
        let near = S; // half the level's reach: past this the next level is drawn anyway
        for (let y = Math.floor((me.pos.y - S) / S); y <= (me.pos.y + S) / S; y++) for (let x = Math.floor((me.pos.x - S) / S); x <= (me.pos.x + S) / S; x++) if (!have.has(`${L},${x * S},${y * S}`)) near = Math.min(near, gap(x * S, y * S, S));
        // what is on the card can be older still: a level left behind by the eye
        const l = v.gpu.terrain.levels[L];
        if (l.valid) near = Math.min(near, Math.max(0, me.pos.x - l.ox, 0) && Math.max(0, Math.min(me.pos.x - l.ox, l.ox + 128 * cs - me.pos.x, me.pos.y - l.oy, l.oy + 128 * cs - me.pos.y)));
        seen.land[L].push(near);
      }
      let bare = 128;
      for (let y = Math.floor((me.pos.y - 128) / 32); y <= (me.pos.y + 128) / 32; y++) for (let x = Math.floor((me.pos.x - 128) / 32); x <= (me.pos.x + 128) / 32; x++) if (!sim.tiles.peekChunk(x, y)) bare = Math.min(bare, gap(x * 32, y * 32, 32));
      seen.bare.push(bare);
      const f = v.gpu.farBuildings;
      let h = 170;
      for (let i = 0; i < f.nearCount; i++) h = Math.min(h, Math.hypot(f.near[i * 10] - me.pos.x, f.near[i * 10 + 1] - me.pos.y));
      seen.houses.push(h);
      seen.stuck[1]++;
      if (!v.gpu.structures.settled) seen.stuck[0]++;
    };
  }, { speed, high, dir: Number(process.env.DIR ?? 0) });
  await p.waitForTimeout(secs * 1000);
  const r = await p.evaluate(() => ({ frames: window.frames, steps: window.steps, seen: window.seen, resets: window.resets, at: (() => { const s = window.noGrave.sim().state; const e = s.entities.get(s.players.local); return [e.pos.x, e.pos.y].map(Math.round); })() }));
  if (cdp) writeFileSync(prof, JSON.stringify((await cdp.send('Profiler.stop')).profile));
  const q = (a, f) => { const s = [...a].sort((x, y) => x - y); return (s[Math.min(s.length - 1, Math.floor(s.length * f))] ?? 0).toFixed(1); };
  const line = (n, a) => console.log(`${n}: mean ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)} p50 ${q(a, 0.5)} p95 ${q(a, 0.95)} p99 ${q(a, 0.99)} worst ${q(a, 1)} ms; over 16 ms ${a.filter((x) => x > 16.7).length}, over 33 ms ${a.filter((x) => x > 33).length} of ${a.length}`);
  console.log(`${speed} m/s, ${secs} s, ${high} m up, ended at ${r.at}`);
  line('frame', r.frames);
  line('step', r.steps);
  const near = (n, a, want) => console.log(`${n}: nearest gap p5 ${q(a, 0.05)} p50 ${q(a, 0.5)} m of ${want}; short ${((100 * a.filter((x) => x < want * 0.75).length) / a.length).toFixed(0)}% of the time`);
  r.seen.land.forEach((a, L) => near(`${2 ** L} m land`, a, 64 * 2 ** L));
  near('real tiles', r.seen.bare, 128);
  near('houses up', r.seen.houses, 170);
  console.log(`bricks waiting ${((100 * r.seen.stuck[0]) / r.seen.stuck[1]).toFixed(0)}% of the time; picture atlas started over ${r.resets} times`);
} finally {
  await b.close();
  server.kill();
}
