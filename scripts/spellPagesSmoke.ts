// The runebook held open on the spells you cast lately: what is listed and how much, finger and rows, the book's move, the drawing shown, and every spell at work in miniature
import { BOOK_MAP, BOOK_MAP_HOLD, CONTENT, PAGES, pageRow, pagesRoom, recentSpells, spellDemo, spellKey } from '../src/content';
import { RUNE_SHOW } from '../src/content/runeShow';
import { MapHold } from '../src/input/mapHold';
import { BookMap, mapView, type MapPose } from '../src/render/bookMap';
import { SpellPages } from '../src/input/spellPages';
import type { Mouse } from '../src/input/mouse';
import { RuneShow } from '../src/render/entities/runeShow';
import { ViewModel } from '../src/render/entities/viewModel';
import { demoCircle } from '../src/render/entities/viewPages';
import { LightMap, computeEnv } from '../src/render/lighting';
import { SpellMini } from '../src/render/vfx/spellMini';
import type { InputSnapshot, RuneDrawView, RuneId, SimEvent, SpellPagesView } from '../src/types';
import { Tile, bagOf } from '../src/types';
import { CUBE, STONE, check, failures, flatten, gz, openSpot, run, world } from './matterKit';
import { sheetOf } from './smokeKit';

const { sim, me } = world(5151);
const at = openSpot(sim, me.pos.x, me.pos.y);
const [X, Y] = [Math.floor(at.x), Math.floor(at.y)];
sheetOf(me).runes = [...CONTENT.runeOrder];
let seq = 100;
const go = (ticks: number, f?: (i: number) => Partial<InputSnapshot>): SimEvent[] => run(sim, ticks, (i) => ({ ...(f ? f(i) : {}), seq: ++seq }));
const castOf = (runes: RuneId[]): void => {
  const sh = sheetOf(me);
  sh.mana = sh.maxMana = 999;
  me.hp = me.maxHp;
  me.status = {};
  go(1, () => ({ prepare: runes }));
  go(1, () => ({ cast: true }));
  for (let i = 0; i < 200 && sh.channel; i++) go(1);
  go(8);
};

for (const onCell of [false, true]) {
  const where = onCell ? 'on a 3D floor' : 'on the ground';
  flatten(sim, X, Y, 12, Tile.Flagstone as 0);
  const g = gz(sim, X, Y);
  for (let k = g - 2; k < g + 10; k++) for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) sim.state.volume.set(X + i, Y + j, k, 0, 0);
  let z = sim.tiles.ground(X + 0.5, Y + 0.5);
  if (onCell) {
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) sim.state.volume.set(X + i, Y + j, g + 2, CUBE, STONE);
    z = g + 3;
  }
  Object.assign(me.pos, { x: X + 0.5, y: Y + 0.5 });
  Object.assign(me.prev, me.pos);
  me.z = me.prevZ = z;
  me.vel.x = me.vel.y = me.vz = 0;
  const sh = sheetOf(me);
  delete sh.recent;
  delete sh.channel;
  sh.skills.evocation = { ...sh.skills.evocation, level: 1, xp: 0 };
  if (!bagOf(me).some((s) => s.id === 'runebook')) bagOf(me).push({ id: 'runebook', count: 1 });
  go(1, () => ({ prepare: ['frost', 'nova'] }));
  check(`${where}: a spell only readied is not listed`, recentSpells(CONTENT, sh).length === 0);
  const cast: RuneId[][] = [['life', 'aura'], ['life', 'brand'], ['frost', 'nova'], ['air', 'nova'], ['life', 'aura']];
  for (const r of cast) castOf(r);
  const keys = (): string => recentSpells(CONTENT, sh).map((r) => spellKey(r)).join(' ');
  check(`${where}: spells let go are listed, the latest first, each once`, keys() === 'life+aura air+nova frost+nova', keys());
  sh.skills.evocation.level = 4;
  check(`${where}: a better evoker finds older ones too`, keys() === 'life+aura air+nova frost+nova life+brand', keys());
  const ev = go(3, () => ({ drawing: [] }));
  check(`${where}: the book held open is seen and heard by all`, !!sh.drawing && ev.filter((e) => e.type === 'bookRaised').length === 1);
  const shut = go(1, () => ({ drawing: null, prepare: ['frost', 'nova'] }));
  check(`${where}: choosing one shuts the book and readies it at once`, shut.some((e) => e.type === 'bookShut') && spellKey(sh.prepared) === 'frost+nova' && !sh.drawing);
}
check('the list grows with evocation, never past eight', pagesRoom(CONTENT, 1) >= 2 && pagesRoom(CONTENT, 3) > pagesRoom(CONTENT, 1) && pagesRoom(CONTENT, 60) === 8);
const again = JSON.parse(JSON.stringify(sheetOf(me))) as ReturnType<typeof sheetOf>;
check('it is kept with the traveller', recentSpells(CONTENT, again).length === 4);

// The finger over the rows.
const rows: RuneId[][] = [['fire'], ['frost', 'nova'], ['lightning', 'beam'], ['earth', 'glyph'], ['life', 'aura'], ['air', 'wave'], ['fire', 'grand', 'sprite'], ['water', 'brand']];
{
  const mouse = { yaw: 1, pitch: 0, pen: null } as unknown as Mouse;
  const pages = new SpellPages();
  pages.open(mouse, rows, CONTENT.runeOrder, 0);
  check('it opens on the latest, nothing touched yet', pages.shown()?.shown === 0 && pages.shown()?.over === null && pages.pick() === null);
  let right = 0;
  rows.forEach((_, i) => {
    const p = pageRow(i, rows.length);
    if (mouse.pen) Object.assign(mouse.pen, { x: p.x, y: -p.y });
    pages.step(mouse, 1000 + i * 500);
    pages.step(mouse, 1100 + i * 500);
    const v = pages.shown();
    if (v?.over === i && v.shown === i && Math.abs(v.since - (i ? 0.1 : 1.1)) < 1e-6) right++;
  });
  check('every row can be touched, and touching it shows it from the start', right === rows.length, `${right}`);
  if (mouse.pen) mouse.pen.x = -0.3;
  pages.step(mouse, 9000);
  check('off the list the last one stays shown', pages.shown()?.shown === 7 && pages.shown()?.over === null && pages.pick() === null);
  if (mouse.pen) Object.assign(mouse.pen, { x: 9, y: 9 });
  pages.step(mouse, 9000);
  check('the finger stays in the view and the view holds still', Math.abs(mouse.pen?.x ?? 9) < 0.8 && Math.abs(mouse.pen?.y ?? 9) < 0.5 && mouse.yaw === 1);
}

// The book's move, at any frame rate; its close is the drawing book's own.
const draw: RuneDrawView = { yaw: 0, pitch: 0, spots: [{ rune: 'fire', x: 0, y: 0.3 }], radius: 0.3, pen: { x: 0, y: 0 }, links: [], over: null };
for (const fps of [30, 60, 144]) {
  const dt = 1 / fps;
  const s = new RuneShow();
  for (let t = 0; t < 0.1; t += dt) s.step(draw, dt, false);
  let there = 0;
  let past = 0;
  let jump = 0;
  let was = s.out(0, 1, 'fire').k;
  for (let t = 0; t < 1; t += dt) {
    s.step(null, dt, false, 'read');
    const k = s.out(0, 1, 'fire').k;
    jump = Math.max(jump, k - was);
    was = k;
    past = Math.max(past, s.reading);
    if (!there && s.reading > 0.95 && s.lifted(PAGES.out.rows + 7 * PAGES.out.step, 0) > 0.95) there = s.t;
  }
  check(`${fps} fps: tapped, the book comes under your eyes and every line is out in under 0.7 s, swinging a little past`, there > 0.2 && there < 0.7 && past > 1.004 && past < 1.1, `${there.toFixed(2)} s, past ${past.toFixed(3)}`);
  check(`${fps} fps: runes on their way out sink back without springing up`, jump < 0.02, jump.toFixed(3));
  let clap = 0;
  let left = 1;
  let away = 0;
  for (let t = dt; t < 1 && !away; t += dt) {
    s.step(null, dt, false);
    if (!clap && s.slammed >= 0) [clap, left] = [t, Math.max(s.lifted(PAGES.out.rows, 1), s.lifted(PAGES.out.circle, 0.8))];
    if (!s.busy) away = t;
  }
  check(`${fps} fps: closed, everything is home as the covers clap, and the hand is free in under half a second`, clap > 0 && clap < 0.25 && left < 0.01 && away > 0 && away < 0.5, `${clap.toFixed(2)} s, left ${left.toFixed(2)}, away ${away.toFixed(2)} s`);
}

// The drawing shown: the runes in order, the pen on each as it is touched, never jumping.
for (const id of ['fire', 'frost+nova', 'fire+fire+grand+nova', 'life+earth+twin+wide+glyph']) {
  const d = spellDemo(CONTENT, id);
  const runes = id.split('+');
  if (!d) { check(`${id} can be shown`, false); continue; }
  let hop = 0;
  let order = '';
  let last: { x: number; y: number } | null = null;
  let miss = 0;
  for (let t = 0; t < d.loop; t += 1 / 60) {
    const l = demoCircle(runes, CONTENT.runeOrder, d, t, 0, 0, 1 / 60);
    if (l.pen && last) hop = Math.max(hop, Math.hypot(l.pen.x - last.x, l.pen.y - last.y));
    if (l.line.length > order.split('+').filter(Boolean).length) {
      order = runes.slice(0, l.line.length).join('+');
      const p = l.line[l.line.length - 1];
      if (last && p) miss = Math.max(miss, Math.hypot(last.x - p.x, last.y - p.y));
    }
    last = l.pen;
  }
  check(`${id}: every rune is touched in the order laid, the pen gliding from one to the next`, order === id && hop < 0.09 && miss < 0.03, `${order}, hop ${hop.toFixed(3)}, off ${miss.toFixed(3)}`);
}

// The spell in miniature: seen soon, big enough, in the middle, alive for most of the loop, and turned round by the eye.
const forms = CONTENT.runeOrder.filter((r) => CONTENT.runes[r]?.form);
const elements = CONTENT.runeOrder.filter((r) => CONTENT.runes[r]?.essence);
const shown = [...elements, ...forms.map((f, i) => `${elements[i % elements.length]}+${f}`), 'fire+twin', 'fire+linger+nova', 'frost+wide+grand+wave'];
for (const id of shown) {
  const d = spellDemo(CONTENT, id);
  if (!d) { check(`${id} can be shown`, false); continue; }
  const m = new SpellMini();
  const dt = 1 / 60;
  let [seen, frames, soon, ink, off, most] = [0, 0, 0, 0, 0, 0];
  for (let t = 0; t < d.loop * 2; t += dt) {
    m.step(d, t % d.loop, dt);
    let [w, x, y, n] = [0, 0, 0, 0];
    m.each((px, py, s, _r, _g, _b, a) => {
      if (Math.hypot(px, py) > 1) return;
      const k = s * s * a;
      w += k;
      x += px * k;
      y += py * k;
      n++;
    });
    frames++;
    most = Math.max(most, n);
    if (n > 2) {
      seen++;
      if (!soon) soon = t + dt;
      off += Math.hypot(x, y) / w;
      ink += w;
    }
  }
  check(`${id}: the spell is seen at work in the circle`, soon > 0 && soon < 0.3 && seen / frames > 0.5 && ink / seen > 0.004 && off / seen < 0.55 && most > 12 && m.motes.count < 2900, `from ${soon.toFixed(2)} s, ${((100 * seen) / frames).toFixed(0)}% of ${d.loop.toFixed(1)} s, ink ${(ink / Math.max(1, seen)).toFixed(3)}, off the middle ${(off / Math.max(1, seen)).toFixed(2)}, ${most} motes`);
}

// Seen: the book fills the middle of the view with the finger over it, and the rows lie on its right page.
{
  const vm = new ViewModel();
  const lm = new LightMap();
  const [w, h] = [480, 270];
  const vp = { width: w, height: h, pixels: new Uint32Array(w * h), clear: true };
  const p = pageRow(1, rows.length);
  const v: SpellPagesView = { rows, known: CONTENT.runeOrder, pen: p, over: 1, shown: 1, since: 0.6, picked: false };
  for (let i = 0; i < 20; i++) {
    vp.pixels.fill(0);
    vm.draw(vp, me, computeEnv(sim.state, 0, me.pos.x, me.pos.y), lm, { yaw: 0, pitch: 0, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: 0, dt: 0.05, time: i * 0.05, wind: { x: 0, y: 0 }, runes: { view: null, pages: { ...v, since: i * 0.05 }, fov: 60, aspect: 16 / 9 } });
  }
  const solid = (x: number, y: number): boolean => (vp.pixels[Math.round(h / 2 + y * h) * w + Math.round(w / 2 + x * h)] as number) >>> 24 > 200;
  const l = vm.runeLayout;
  const on = [-1, 1].map((s) => { let n = 0; for (let j = -2; j <= 2; j++) for (let i = 1; i <= 4; i++) if (solid(s * i * 0.09, j * 0.12)) n++; return n; });
  check('the open book lies across the middle of the view, a page on either side', on.every((n) => n >= 19), on.join(' and '));
  check('the rows float over its right page and the circle over its left', !!l?.pages && l.pages.rows.every((r) => r.k > 0.98 && r.x > 0.1 && solid(r.x, r.y)) && l.pages.circle.x < -0.15);
  check('the finger is on the row touched', !!l?.pen && Math.hypot(l.pen.x - p.x, l.pen.y - p.y) < 1e-6 && l.pages?.rows[1]?.over === true);
  check('and only the row touched is lit rune by rune', l?.pages?.rows[1]?.lit === 2 && RUNE_SHOW.sheet.text > 0);
}
// The small map: a tap of the key is the full map, held it is the book's; the book faces you as you look down and lies back, low, as you look up.
{
  const T = BOOK_MAP_HOLD.tap * 1000;
  const hold = new MapHold();
  let asked = 0;
  const has = (): boolean => (asked++, true);
  hold.press(0);
  check('a quick press of the map key is the full map', !hold.step(true, T * 0.5, has) && hold.step(false, T * 0.6, has) && !hold.up && asked === 0);
  hold.press(1000);
  check('held, the small one comes up, and goes as it is let go', !hold.step(true, 1000 + T, has) && hold.up && asked === 1 && !hold.step(false, 3000, has) && !hold.up);
  hold.press(5000);
  hold.step(true, 5000 + T, has);
  hold.drop();
  check('the book wanted for something else, it stays away until pressed again', !hold.step(true, 9000, has) && !hold.up && !hold.step(false, 9100, has));
  hold.press(0);
  check('nothing comes up without a book', !hold.step(true, T, () => false) && !hold.up);

  for (const fps of [30, 60, 144]) {
    const dt = 1 / fps;
    const s = new RuneShow();
    let there = 0;
    let past = 0;
    for (let t = 0; t < 1.2; t += dt) {
      s.step(null, dt, false, 'map');
      past = Math.max(past, s.risen);
      if (!there && s.risen > 0.97) there = s.t;
    }
    let clap = 0;
    let left = 1;
    for (let t = 0; t < 0.5 && !clap; t += dt) {
      s.step(null, dt, false);
      if (s.slammed >= 0) [clap, left] = [t, s.risen];
    }
    check(`${fps} fps: the land climbs out of the page and seats, and is back in it as the covers clap`, there > 0.2 && there < 0.7 && past > 1.004 && past < 1.12 && clap > 0 && clap < 0.25 && left < 0.02, `${there.toFixed(2)} ${past.toFixed(3)} ${clap.toFixed(2)} ${left.toFixed(3)}`);
    s.step(null, dt, false, 'map');
    for (let t = 0; t < 1; t += dt) s.step(null, dt, false, 'map');
    for (let t = 0; t < 0.2; t += dt) s.step(draw, dt, false);
    check(`${fps} fps: drawing a spell folds it at once`, s.phase === 'open' && s.risen === 0);
  }

  const [w, h] = [480, 270];
  const vp = { width: w, height: h, pixels: new Uint32Array(w * h), clear: true };
  const vm = new ViewModel();
  const lm = new LightMap();
  const seen = (pitch: number, yaw: number): NonNullable<NonNullable<typeof vm.runeLayout>['map']> => {
    for (let i = 0; i < 24; i++) {
      vp.pixels.fill(0);
      vm.draw(vp, me, computeEnv(sim.state, 0, me.pos.x, me.pos.y), lm, { yaw, pitch, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: 0, dt: 0.05, time: i * 0.05, wind: { x: 0, y: 0 }, runes: { view: null, map: true, fov: 60, aspect: w / h } });
    }
    const m = vm.runeLayout?.map;
    if (!m) throw new Error('no map over the book');
    return m;
  };
  const paper = (m: MapPose, ox: number, oy: number): boolean => (vp.pixels[Math.round(h / 2 + (m.y + oy) * h) * w + Math.round(w / 2 + (m.x + ox) * h)] ?? 0) >>> 24 > 200;
  const looks = [-1.2, -0.5, 0, 0.5].map((p) => {
    const m = seen(p, -Math.PI / 2);
    return { ...m, under: [[-0.8, 0], [0.8, 0], [0, 0.6], [0, -0.6]].every(([x, y]) => paper(m, (x as number) * m.r, (y as number) * m.r * Math.sin(m.tilt))) };
  });
  const [down, , , up] = looks as [typeof looks[0], typeof looks[0], typeof looks[0], typeof looks[0]];
  check('looking down, the land is seen from above in the middle of the view', down.tilt > 1.2 && Math.abs(down.y) < 0.1 && Math.abs(down.x) < 0.05);
  check('looking up, it is seen from the side, out of the way below', up.tilt < 0.4 && up.y > 0.3);
  check('and it goes smoothly from one to the other', looks.every((m, i) => !i || (m.tilt < (looks[i - 1] as MapPose).tilt && m.y > (looks[i - 1] as MapPose).y)));
  check('the land always stands on the pages', looks.slice(0, 3).every((m) => m.under), looks.map((m) => Number(m.under)).join(''));
  const R = BOOK_MAP.radius;
  for (const yaw of [0, 1, 2.5, -2]) {
    const m = seen(-1.2, yaw);
    const v = mapView(m, yaw, m.lens);
    const [mid, on, right] = [v.at([0, 0, 0]), v.at([Math.cos(yaw) * R, Math.sin(yaw) * R, 0]), v.at([-Math.sin(yaw) * R, Math.cos(yaw) * R, 0])];
    check(`turned ${yaw}: what lies ahead is up the page, what lies right is to its right`, Math.abs(mid.x - m.x) + Math.abs(mid.y - m.y) < 1e-6 && Math.abs(on.x - mid.x) < 0.01 && on.y < mid.y - m.r * 0.6 && right.x > mid.x + m.r * 0.9 && Math.abs(right.y - mid.y) < 0.01);
  }
  const m = seen(-1.2, -Math.PI / 2);
  check("facing north, north's letter is at the top", Math.abs(m.north.x - m.x) < 0.01 && m.north.y < m.y - m.r);
  const held = new BookMap().step(1 / 60, sim.state, me, me.pos.x, me.pos.y, me.z, 0.7, m);
  check('it is the land round you, with you in its middle facing your way', !!held && held.frame.x === me.pos.x && held.frame.angle === 0.7 && held.frame.def === BOOK_MAP && held.frame.front > BOOK_MAP.radius);
}
const bad = failures();
if (bad) throw new Error(`${bad} spell page check(s) failed`);
console.log('all spell page checks passed');
