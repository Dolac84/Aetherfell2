// The runebook's show, by numbers: how fast it thrusts open and claps shut, the runes' flight and weight, letters readable at any resolution, the circle at a caster's feet
import { CONTENT, runeRing } from '../src/content';
import { runeCuts } from '../src/content/runeArt';
import { RUNE_SHOW } from '../src/content/runeShow';
import { RuneShow } from '../src/render/entities/runeShow';
import { ViewModel } from '../src/render/entities/viewModel';
import type { RuneLayout } from '../src/render/entities/viewRunes';
import { LightMap, computeEnv } from '../src/render/lighting';
import { RuneCircles } from '../src/render/vfx/runeCircles';
import { legible, lightness, runeColour } from '../src/render/vfx/runeColour';
import { nameBoxes } from '../src/render/vfx/runeSheet';
import { sheetSize } from '../src/render/vfx/viewSheet';
import type { RuneDrawView, RuneId } from '../src/types';
import { check, failures, world } from './matterKit';

const known = [...CONTENT.runeOrder];
const ring = runeRing(CONTENT, known);
const spot = (id: RuneId): { x: number; y: number } => ring.spots.find((s) => s.rune === id) ?? { x: 0, y: 0 };
const viewOf = (links: RuneId[], pen = { x: 0, y: 0 }): RuneDrawView => ({ yaw: 0, pitch: 0, spots: ring.spots, radius: ring.radius, pen, links, over: null });

for (const fps of [30, 60, 144]) {
  const dt = 1 / fps;
  const s = new RuneShow();
  let held = 0;
  let most = 0;
  let out = 0;
  for (let t = 0; t < 0.8; t += dt) {
    s.step(viewOf([]), dt, false);
    if (!held && s.up > 0.95 && s.open > 0.95) held = s.t;
    if (!out && known.every((r, i) => s.out(i, known.length, r).k > 0.97)) out = s.t;
    most = Math.max(most, s.up);
  }
  check(`${fps} fps: the book thrusts out and is open within a quarter second, going a little past`, held > 0 && held < 0.27 && most > 1.02 && most < 1.12, `${held.toFixed(2)} s, past ${most.toFixed(3)}`);
  check(`${fps} fps: every rune has flown to its place within half a second`, out > 0.15 && out < 0.5, `${out.toFixed(2)} s`);
  s.step(viewOf(['fire', 'nova', 'grand']), dt, false);
  check(`${fps} fps: a rune linked beats at once`, s.pulse > 0.9 && s.joined.length === 3);
  for (let t = 0; t < 0.4; t += dt) s.step(viewOf(['fire', 'nova', 'grand']), dt, false);
  let clap = 0;
  let kick = 0;
  let away = 0;
  let astray = 0;
  for (let t = dt; t < 1 && !away; t += dt) {
    s.step(null, dt, true);
    if (!clap && s.slammed >= 0) {
      clap = t;
      astray = Math.max(...known.map((r, i) => s.out(i, known.length, r).k));
    }
    kick = Math.max(kick, s.recoil);
    if (!s.busy) away = t;
  }
  check(`${fps} fps: let go, the runes are all home as the covers clap together, within a quarter second`, clap > 0 && clap < 0.25 && astray < 0.01, `${clap.toFixed(2)} s, farthest ${astray.toFixed(2)}`);
  check(`${fps} fps: the clap kicks the hand back`, kick > 0.012 && kick < 0.06, `${(kick * 100).toFixed(1)} cm`);
  check(`${fps} fps: a spell being cast has the hand again in under 0.4 s`, away > 0 && away < 0.4, `${away.toFixed(2)} s`);
}
{
  const s = new RuneShow();
  for (let i = 0; i < 30; i++) s.step(viewOf(['fire']), 1 / 60, false);
  for (let i = 0; i < 6; i++) s.step(null, 1 / 60, false);
  const up = s.up;
  s.step(viewOf([]), 1 / 60, false);
  check('raised again while shutting, it opens from where it is with nothing linked', s.phase === 'open' && s.joined.length === 0 && Math.abs(s.up - up) < 0.1);
}

// Readable: the letters, their size in real pixels in any window, their light on the dark behind them, their names apart.
check('every rune has its own cut letter', known.every((r) => runeCuts(CONTENT.runes[r]?.glyph ?? '').length > 0));
for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440], [3840, 2160]] as const) {
  const s = sheetSize(w, h);
  const share = (n: number): number => (n * s.px) / h;
  check(`${w}x${h}: words are at least 13 screen pixels and 1/60 of the view, runes twice the words`, RUNE_SHOW.sheet.text * s.px >= 13 && share(RUNE_SHOW.sheet.text) > 1 / 60 && share(RUNE_SHOW.sheet.rune) > 1 / 36, `text ${RUNE_SHOW.sheet.text * s.px} px`);
}
for (const r of known) {
  const c = legible(runeColour(r));
  const contrast = (lightness(c) + 0.05) / 0.053;
  if (contrast < 7) check(`${r} reads against its dark disc`, false, contrast.toFixed(1));
}

const { sim, me } = world(5151);
const vm = new ViewModel();
const lm = new LightMap();
/** The drawing in the air with the game set to `h` lines. */
function filmed(h: number, links: RuneId[], pen: { x: number; y: number }, frames = 60): { l: RuneLayout; painted: number } {
  const w = Math.round((h * 16) / 9);
  const vp = { width: w, height: h, pixels: new Uint32Array(w * h), clear: true };
  for (let i = 0; i < frames; i++) {
    vp.pixels.fill(0);
    vm.draw(vp, me, computeEnv(sim.state, 0, me.pos.x, me.pos.y), lm, { yaw: 0, pitch: 0, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: 0, dt: 1 / 60, time: i / 60, wind: { x: 0, y: 0 }, runes: { view: viewOf(links, pen), fov: 60, aspect: 16 / 9 } });
  }
  let near = 0;
  const l = vm.runeLayout as RuneLayout;
  // The finger: solid cells just under the pen.
  const [px, py] = [w / 2 + (l.pen?.x ?? 0) * h, h / 2 + (l.pen?.y ?? 0) * h];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((vp.pixels[y * w + x] as number) >>> 24 > 200 && Math.hypot(x - px, y - py) < h * 0.06) near++;
  return { l, painted: near };
}
const low = filmed(100, ['fire', 'nova'], spot('nova'));
const high = filmed(400, ['fire', 'nova'], spot('nova'));
check('the runes hang in the same places whatever the resolution', low.l.runes.every((r, i) => Math.hypot(r.x - (high.l.runes[i]?.x ?? 9), r.y - (high.l.runes[i]?.y ?? 9)) < 1e-6));
for (const to of [{ x: 0, y: 0 }, spot('fire'), spot('nova'), spot('grand')]) check('the hand has its finger on the pen wherever it draws', filmed(270, ['fire'], to, 40).painted > 20);
const H = 600;
const boxes = [...nameBoxes(high.l.runes, high.l.ring, H, (t) => t.length * 7.4).values()];
check('with every rune known, nearly every name is written, none over another', boxes.length >= known.length - 2, `${boxes.length} of ${known.length}`);
const rim = high.l.ring.r * RUNE_SHOW.ring.rim;
check('the whole circle fits in the view', rim < 0.49 && rim > 0.3, rim.toFixed(2));
check('what the runes make is spelt out', high.l.title.length > 0 && /aether/.test(high.l.note), `${high.l.title}: ${high.l.note}`);

// The circle on the ground, for yourself and for a friend whose drawing the world tells you of.
for (const own of [true, false]) {
  const c = new RuneCircles();
  const sheet = me.actor?.sheet;
  if (!sheet) throw new Error('nobody to draw');
  const links: RuneId[] = ['frost', 'wave'];
  if (!own) sheet.drawing = links;
  const step = (on: boolean, n: number): void => {
    for (let i = 0; i < n; i++) c.collect(sim.state, own ? me.id : null, own && on ? links : null, me.pos, (e) => ({ x: e.pos.x, y: e.pos.y, z: e.z }), 1 / 60);
  };
  step(true, 30);
  const g = c.list[0];
  check(`a circle lies at the feet of ${own ? 'you' : 'a friend'} while drawing, written with the runes linked`, c.list.length === 1 && g?.grown === 1 && g.x === me.pos.x && g.z === me.z && g.links.join() === 'frost,wave');
  delete sheet.drawing;
  step(false, 30);
  check('and is drawn in and gone as the book shuts', c.list.length === 0);
}
const bad = failures();
if (bad) throw new Error(`${bad} runebook show check(s) failed`);
console.log('all runebook show checks passed');
