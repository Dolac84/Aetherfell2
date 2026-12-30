/**
 * Boots the BUNDLED game in a real browser (run `npm run build:vite` first, or use `npm run check:boot`):
 * no page errors on load, a new journey stays covered (its world standing still) until it is drawn, and swapping the world
 * (save, then load, which makes a fresh Renderer like joining a friend does) keeps the one canvas and builds no shader again.
 * No sprite shows through something nearer (a wall right before the eye). Without WebGL2 the player is told so.
 */
import { execSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';

// Playwright is not a project dependency: use a local install or the global one (the cloud sessions have it).
const req = createRequire(import.meta.url);
const { chromium } = req(req.resolve('playwright', { paths: [process.cwd(), execSync('npm root -g').toString().trim()] }));

const PORT = Number(process.env.PORT ?? 4179);
// The same world every run, so a pull request never fails by the luck of its world; the nightly run passes a new SEED each time.
const SEED = Number(process.env.SEED ?? 4242);
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
// A page that hangs answers nothing, so no wait inside it ends: say where it stood instead of running into the job's limit.
let at = 'the menu';
setTimeout(() => { console.log('FAIL stuck at:', at, `(SEED=${SEED})`); server.kill(); process.exit(1); }, 12 * 60000).unref();
const fail = async (msg, b) => {
  console.log('FAIL', msg, `(SEED=${SEED})`);
  await Promise.race([b?.close(), new Promise((r) => setTimeout(r, 5000))]);
  server.kill();
  process.exit(1);
};
try {
  // a fixed sleep raced the preview server on slow CI runners: wait until it answers
  for (let i = 0; i < 120; i++) { if (await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }
  // the full browser, not the headless shell: the shell's memory climbs by GBs while the page is busy, which killed CI runners
  const b = await chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 400, height: 225 } });
  p.setDefaultTimeout(300000); // the CI runner builds the world on a slow software GPU: the page can be busy for a while
  const frames = (n) => p.evaluate((k) => new Promise((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errs.push(m.text()); }); // a caught failure (a shader that will not build) still shows a black screen
  await p.addInitScript((seed) => {
    let s = seed;
    Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    localStorage.setItem('no-grave-but-the-road.settings', JSON.stringify({}));
    const G = WebGL2RenderingContext.prototype;
    const link = G.linkProgram;
    window.links = 0;
    G.linkProgram = function (x) { window.links++; return link.call(this, x); };
    // While `wall` is set, the next frame's sprites are drawn behind a wall that fills the view, and what still shows is
    // counted: 'solid' as the game draws them, 'glass' with the depth test off (proves sprites were there to be seen).
    window.wall = null;
    window.shown = {};
    const draw = G.drawArraysInstanced;
    G.drawArraysInstanced = function (...a) {
      const kind = window.wall;
      const p = kind && this.getParameter(this.CURRENT_PROGRAM);
      if (!p || this.getAttribLocation(p, 'aLean') < 0) return draw.apply(this, a);
      window.wall = null;
      // Drawn once more, unseen: the frame's own depth is set aside and put back, so the rest of the frame is as ever.
      const g = this;
      const [scene, from] = [g.getParameter(g.DRAW_FRAMEBUFFER_BINDING), g.getParameter(g.READ_FRAMEBUFFER_BINDING)];
      const [w, h, tex, aside] = [g.drawingBufferWidth, g.drawingBufferHeight, g.createRenderbuffer(), g.createFramebuffer()];
      const copy = (a, b) => { g.bindFramebuffer(g.READ_FRAMEBUFFER, a); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, b); g.blitFramebuffer(0, 0, w, h, 0, 0, w, h, g.DEPTH_BUFFER_BIT, g.NEAREST); };
      g.bindRenderbuffer(g.RENDERBUFFER, tex);
      g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT24, w, h);
      g.bindFramebuffer(g.FRAMEBUFFER, aside);
      g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, tex);
      copy(scene, aside);
      g.bindFramebuffer(g.DRAW_FRAMEBUFFER, scene);
      const [tested, writes] = [g.isEnabled(g.DEPTH_TEST), g.getParameter(g.DEPTH_WRITEMASK)];
      g.depthMask(true);
      g.clearBufferfv(g.DEPTH, 0, [0]);
      g.depthMask(writes);
      if (kind === 'glass') g.disable(g.DEPTH_TEST);
      g.colorMask(false, false, false, false);
      const q = g.createQuery();
      g.beginQuery(g.ANY_SAMPLES_PASSED, q);
      draw.apply(g, a);
      g.endQuery(g.ANY_SAMPLES_PASSED);
      g.colorMask(true, true, true, true);
      if (tested) g.enable(g.DEPTH_TEST);
      copy(aside, scene);
      g.bindFramebuffer(g.READ_FRAMEBUFFER, from);
      g.deleteFramebuffer(aside);
      g.deleteRenderbuffer(tex);
      draw.apply(g, a);
      const read = () => { if (g.getQueryParameter(q, g.QUERY_RESULT_AVAILABLE)) window.shown[kind] = g.getQueryParameter(q, g.QUERY_RESULT) > 0; else setTimeout(read, 20); };
      setTimeout(read, 20);
    };
  }, SEED);
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForSelector('[data-a=solo]', { timeout: 90000 }).catch(() => fail('menu did not appear', b));
  const now = () => p.evaluate(() => ({ awaits: (document.querySelector('.cover-line')?.textContent ?? '').includes('Press any key'), tick: window.noGrave.sim().state.tick, links: window.links, canvases: document.querySelectorAll('canvas').length }));
  await p.evaluate(() => {
    const ui = document.getElementById('ui');
    window.lifted = []; // the world's step each time the cover lifted
    let up = false;
    new MutationObserver(() => {
      const now = ui.classList.contains('covered');
      if (up && !now) window.lifted.push(window.noGrave.sim().state.tick);
      up = now;
    }).observe(ui, { attributes: true, attributeFilter: ['class'] });
  });
  /** Waits until the cover has gone up and lifted `n` times (a key goes in when it asks for one); the world's step as it last did. */
  const goneIn = async (n) => {
    for (const end = Date.now() + 240000; Date.now() < end; await p.waitForTimeout(200)) {
      const l = await p.evaluate(() => window.lifted);
      if (l.length >= n) return l[n - 1];
      if ((await now()).awaits) await p.keyboard.press('Shift');
    }
    return fail(`the cover did not go up and lift (${n})`, b);
  };
  await p.click('[data-a=solo]', { noWaitAfter: true });
  await p.click('[data-m=go]', { noWaitAfter: true });
  at = 'the first world';
  p.evaluate(() => window.noGrave.sim().state.seed).then((s) => { at = at.replace(/^the first world$/, `the first world, seed ${s}`); }, () => {});
  const seen = await goneIn(1);
  if (seen > 25) await fail(`the world ran ${seen} steps unseen`, b);
  await frames(3); // shaders are checked on the first drawn frames; more frames only cost minutes on CI's software GPU
  const before = await now();
  if (before.tick <= seen) await fail('the world does not run once the cover has lifted', b);
  at = 'the wall before the eye';
  // A crate two steps ahead, so there is a sprite in view; then the wall before the eye, seen through and solid.
  await p.evaluate(() => { const s = window.noGrave.sim(); s.enqueue({ type: 'cheat', playerId: Object.keys(s.state.players)[0], cheat: 'placeThing', value: 'crate' }); });
  await frames(3);
  const behindWall = async (kind) => {
    await p.evaluate((k) => { window.wall = k; }, kind);
    return p.waitForFunction((k) => window.shown[k] !== undefined, kind, { timeout: 60000 }).then(() => p.evaluate((k) => window.shown[k], kind), () => fail(`no sprites were drawn to look for behind a wall (${kind})`, b));
  };
  if (!(await behindWall('glass'))) await fail('no sprite was in view, so the wall check proves nothing', b);
  if (await behindWall('solid')) await fail('sprites show through a wall right before the eye', b);
  at = 'save and load';
  await p.keyboard.press('F5');
  await p.waitForTimeout(500);
  await p.keyboard.press('F9');
  await goneIn(2);
  await frames(3);
  const after = await now();
  if (errs.length) await fail(`page errors: ${errs[0]}`, b);
  if (after.canvases !== before.canvases) await fail(`canvas count changed ${before.canvases} -> ${after.canvases} (a world swap left an old view behind)`, b);
  if (after.links !== before.links) await fail(`a world swap built ${after.links - before.links} shader programs again`, b);
  await p.close(); // it keeps the software GPU busy, starving the next page
  at = 'no graphics';
  // Without WebGL2 the player is told, and the world does not run.
  const q = await b.newPage({ viewport: { width: 400, height: 225 } });
  await q.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : get.call(this, k, ...a); }; });
  await q.goto(`http://localhost:${PORT}/`);
  await q.click('[data-a=solo]');
  await q.click('[data-m=go]');
  await q.waitForFunction(() => (document.querySelector('.cover-line')?.textContent ?? '').includes('WebGL2'), null, { timeout: 60000 }).catch(() => undefined);
  await q.waitForTimeout(500);
  const told = await q.evaluate(() => ({ line: document.querySelector('.cover-line')?.textContent ?? '', covered: document.getElementById('ui').classList.contains('covered'), tick: window.noGrave.sim().state.tick }));
  if (!told.covered || !told.line.includes('WebGL2') || told.tick > 0) await fail(`no graphics: ${JSON.stringify(told)}`, b);
  console.log('PASS boot: bundle loads, journey starts once seen, no sprite shows through a wall, world swap builds nothing again, no graphics is said');
  await b.close();
} finally {
  server.kill();
}
