// Films what a hand does in the world in first person (real key press, real sim, 60 drawn frames a second) and judges it: the hand meets the very thing, no jumps, wrist whole, the body leans in and settles
import { CONTENT, handTaken } from '../../src/content';
import { HAND_DEEDS } from '../../src/content/handDeeds';
import { HandLag } from '../../src/handLag';
import { computeEnv, LightMap } from '../../src/render/lighting';
import { project, type Projection } from '../../src/render/raycaster/camera';
import { loadOf, placer } from '../../src/render/handPlace';
import { handSeen } from '../../src/render/entities/viewArm';
import { ViewModel } from '../../src/render/entities/viewModel';
import type { ViewFrame } from '../../src/render/entities/viewFrame';
import type { Simulation } from '../../src/sim';
import { addItem, emptyInput, Tile, type Entity, type HandDeedId, type InputSnapshot, type SimEvent, type TileKind } from '../../src/types';
import { arena, spawner, world } from '../smokeKit';
import { png } from '../shotPng';
import type { P2 } from './viewFilm';

type Place = { x: number; y: number };
interface Scene {
  how: HandDeedId | null;
  /** Sets the stage ahead of the traveller at (x, y); what it returns is looked at (m over the ground there). */
  set: (s: { sim: Simulation; me: Entity; at: Place; spawn: (id: string, d: number, init?: object) => Entity; put: (kind: TileKind, d: number) => void }) => { d: number; z: number };
  press: Partial<InputSnapshot> | ((s: { sim: Simulation; me: Entity }) => Partial<InputSnapshot>);
  secs: number;
  then?: { at: number; press: Partial<InputSnapshot> };
}

const kindOf = (ok: (t: (typeof CONTENT.tiles)[number]) => boolean): TileKind => Number(Object.keys(CONTENT.tiles).find((k) => ok(CONTENT.tiles[Number(k)]!)) ?? 0) as TileKind;
const E = { interact: true };
const loose = (id: string): Scene => ({ how: 'take', set: (s) => (s.spawn('looseItem', 1.3, { item: { id, count: 1 } }), { d: 1.3, z: 0.1 }), press: E, secs: 1.1 });
const meal = (id: string, secs: number): Scene => ({ how: null, set: (s) => (addItem(s.me.actor!.inventory, id, 1), { d: 6, z: 1.6 }), press: { useItem: id }, secs });
const big = (id: string): Scene => ({ how: 'heft', set: (s) => (s.spawn(id, 1.3), { d: 1.3, z: 0.4 }), press: { grab: true }, secs: 2.2, then: { at: 1.3, press: { grab: true } } });

export const DEED_SCENES: Readonly<Record<string, Scene>> = {
  potion: loose('healingDraught'),
  bread: loose('bread'),
  sword: loose('gear:sword:iron:common'),
  pluck: { how: 'pluck', set: (s) => (s.put(kindOf((t) => handTaken(t) && !t.yield?.turn), 1), { d: 1, z: 0.4 }), press: E, secs: 1.2 },
  crate: big('crate'),
  door: { how: 'door', set: (s) => (s.put(Tile.Door as TileKind, 1), { d: 1, z: 1.1 }), press: E, secs: 1.8, then: { at: 0.8, press: E } },
  locked: { how: 'rattle', set: (s) => (s.put(kindOf((t) => !!t.lock), 1), { d: 1, z: 1.1 }), press: E, secs: 1.2 },
  unlock: { how: 'unlock', set: (s) => { const k = kindOf((t) => !!t.lock); addItem(s.me.actor!.inventory, CONTENT.tiles[k]!.lock!.key, 1); s.put(k, 1); return { d: 1, z: 1.1 }; }, press: E, secs: 1.5 },
  chest: { how: 'lid', set: (s) => (s.spawn('chest', 1.3), { d: 1.2, z: 0.4 }), press: E, secs: 1.2 },
  lever: { how: 'pull', set: (s) => (s.spawn('lever', 1.2), { d: 1.2, z: 0.8 }), press: E, secs: 1.2 },
  eat: meal('bread', 3.4),
  drink: meal('healingDraught', 2.4),
  // The sim asks for a place first; the reading itself is the same for every scroll.
  read: { how: null, set: (s) => (addItem(s.me.actor!.inventory, 'travelScroll', 1), { d: 6, z: 1.6 }), press: (s) => ((s.me.actor!.using = { item: 'travelScroll', t: 200, hp: s.me.hp }), {}), secs: 3 },
  craft: { how: null, set: (s) => (addItem(s.me.actor!.inventory, 'plank', 4), addItem(s.me.actor!.inventory, 'flint', 4), { d: 3, z: 0.5 }), press: { craft: 'knife' }, secs: 6.2 },
};

export interface DeedShot { t: number; hand: P2 | null; seen: ViewModel['deed']; bent: number; pic: string; ahead: number; up: number; off: number | null; solid: number }
export interface DeedFilm { how: HandDeedId | null; meets: number; shots: DeedShot[]; pictures: Uint32Array[]; events: SimEvent[]; thing: number[] }
const FULL = { w: 480, h: 270 };
const FOCAL = 0.5 / Math.tan((70 * Math.PI) / 360);
let seq = 1e6;
let stage: { sim: Simulation; me: Entity } | null = null;

export function filmDeed(name: string, o: { pictures?: boolean; weapon?: string | null; up?: number } = {}): DeedFilm {
  const sc = DEED_SCENES[name];
  if (!sc) throw new Error(`no such deed: ${name}`);
  stage ??= world();
  const { sim, me } = stage;
  arena(sim, me);
  const a = me.actor!;
  a.inventory.length = 0;
  a.weapon = o.weapon ?? null;
  if (a.weapon) addItem(a.inventory, a.weapon, 1);
  a.swing = a.charge = null;
  a.holding = null;
  delete a.using;
  delete a.act;
  delete a.working;
  (a.sheet.needs ??= {}).hunger = 0.6;
  me.hp = me.maxHp;
  a.act = undefined;
  me.status = {};
  me.angle = 0;
  const at = { x: me.pos.x, y: me.pos.y };
  const look = sc.set({ sim, me, at, spawn: (id, d, init) => spawner(sim).spawn(id, at.x + d, at.y, init), put: (k, d) => sim.tiles.setKind(Math.floor(at.x + d), Math.floor(at.y), k) });
  const pitch = Math.max(-0.95, Math.min(0.6, ((sim.tiles.ground(at.x, at.y) + 1.62 - (sim.tiles.ground(at.x + look.d, at.y) + look.z)) / look.d) * -FOCAL / 0.62));
  const [W, H] = o.pictures ? [FULL.w, FULL.h] : [FULL.w / 2, FULL.h / 2];
  const vm = new ViewModel();
  const lags = new HandLag();
  const lm = new LightMap();
  const vp = { width: W, height: H, pixels: new Uint32Array(W * H), clear: true };
  const out: DeedFilm = { how: sc.how, meets: -1, shots: [], pictures: [], events: [], thing: [] };
  const wait = 20;
  let frame = 0;
  for (let i = 0; i < wait + sc.secs * 20; i++) {
    const press = i === wait ? (typeof sc.press === 'function' ? sc.press({ sim, me }) : sc.press) : sc.then && i === wait + Math.round(sc.then.at * 20) ? sc.then.press : {};
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(seq++, 0), pitch, ...press } });
    for (const e of sim.step()) {
      const lag = lags.of(e, frame / 60);
      vm.onEvent(e, sim.state, me.id, lag);
      if (i < wait) continue;
      out.events.push(e);
      if (e.type === 'handled' && e.entity === me.id && e.how === sc.how && out.meets < 0) out.meets = frame / 60 + lag - wait / 20;
    }
    for (let q = 0; q < 3; q++, frame++) {
      vp.pixels.fill(0);
      handSeen.free = null;
      handSeen.pics = {};
      const by = vm.lunge;
      const cam = { x: me.pos.x + by.ahead, y: me.pos.y, z: me.z + 1.62 + by.up, yaw: by.yaw, pitch: pitch + by.pitch / (1.24 * Math.tan((70 * Math.PI) / 360)), roll: by.roll };
      const p: Projection = project(cam, W, H, FOCAL);
      const f: ViewFrame = { yaw: 0, pitch, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: q / 3, dt: 1 / 60, time: 1 + frame / 60, wind: { x: 0, y: 0 }, swim: false, runes: null, tick: sim.state.tick, place: placer(p), load: loadOf(sim.state, me, () => q / 3) };
      vm.draw(vp, me, computeEnv(sim.state, 0, me.pos.x, me.pos.y), lm, f);
      if (i < wait) continue;
      const free = (handSeen as { free: { x: number; y: number; bent: number } | null }).free;
      const hand = free && { x: (free.x - W / 2) / H, y: (free.y - H / 2) / H };
      const s = vm.deed;
      let solid = 0;
      for (let k = 0; k < vp.pixels.length; k += 7) if ((vp.pixels[k] as number) >>> 24 > 128) solid++;
      out.shots.push({ t: frame / 60 - wait / 20, hand: hand && Math.abs(hand.x) < 0.95 && Math.abs(hand.y) < 0.62 ? hand : null, seen: s && { ...s, hand: { ...s.hand }, spot: s.spot && { ...s.spot } }, bent: free?.bent ?? 0, pic: JSON.stringify(handSeen.pics), ahead: by.ahead, up: by.up, off: s?.spot ? Math.hypot((s.hand.x * CONTENT.viewmodel.focal) / s.hand.z - s.spot.x, (s.hand.y * CONTENT.viewmodel.focal) / s.hand.z - s.spot.y) : null, solid: (solid * 7) / vp.pixels.length });
      const held = me.actor?.holding != null ? sim.state.entities.get(me.actor.holding) : undefined;
      out.thing.push(held ? held.prevZ + (held.z - held.prevZ) * (q / 3) : NaN);
      if (o.pictures) out.pictures.push(paper(vp.pixels, p, W, H, s?.spot ?? null, sim, me));
    }
  }
  return out;
}

/** The frame over a plain sky and ground, with a cross where the hand is bound. */
function paper(px: Uint32Array, p: Projection, W: number, H: number, spot: P2 | null, sim: Simulation, me: Entity): Uint32Array {
  const out = new Uint32Array(W * H);
  const place = placer(p);
  const boxes = [...sim.state.entities.values()].filter((e) => e !== me && Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 4).flatMap((e) => {
    const s = place(e.pos.x, e.pos.y, e.z);
    const b = CONTENT.things[e.def]?.body;
    return s && b ? [{ x: W / 2 + s.x * H, y: H / 2 - s.y * H, w: (Math.max(0.12, b.radius) * s.focal * H) / s.depth, h: (Math.max(0.15, b.height) * s.focal * H) / s.depth }] : [];
  });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let g = y < p.HOR ? [136, 168, 208] : (Math.floor((y - p.HOR) / 9) + 0) % 2 ? [84, 116, 70] : [90, 122, 74];
    if (boxes.some((b) => Math.abs(x - b.x) < b.w && y < b.y && y > b.y - b.h)) g = [150, 110, 70];
    if (spot && ((Math.abs(x - W / 2 - spot.x * H) < 1 && Math.abs(y - H / 2 + spot.y * H) < 7) || (Math.abs(y - H / 2 + spot.y * H) < 1 && Math.abs(x - W / 2 - spot.x * H) < 7))) g = [255, 40, 40];
    const c = px[y * W + x] ?? 0;
    const k = 1 - (c >>> 24) / 255;
    out[y * W + x] = (0xff000000 | [0, 1, 2].reduce((v, b) => v | (Math.min(255, Math.round((g[b] ?? 0) * k + ((c >>> (b * 8)) & 255))) << (b * 8)), 0)) >>> 0;
  }
  return out;
}

/** Marks: how near the hand's hold is to the very thing (screen heights); how soon it is there (s); a jump against the frames round it; rad a wrist bends; share of frames flickering between two pictures; how far the body leans in and how still it is at the end (m). */
export const DEED_MARKS = { off: 0.05, soon: 0.27, pop: 3.2, popFrom: 0.09, bent: 1.25, flips: 0.06, lean: 0.04, most: 0.21, still: 0.006, shown: 0.12 } as const;

export function judgeDeed(m: DeedFilm): { bad: string[]; numbers: string } {
  const M = DEED_MARKS;
  const bad: string[] = [];
  const def = m.how ? HAND_DEEDS[m.how] : null;
  const steps = m.shots.map((s, i) => { const p = m.shots[i - 1]?.hand; return s.hand && p ? Math.hypot(s.hand.x - p.x, s.hand.y - p.y) : 0; });
  let pop = 0;
  if (!def?.both) steps.forEach((s, i) => { if (s > M.popFrom && steps[i - 1] && steps[i + 1]) pop = Math.max(pop, s / Math.max(steps[i - 1] ?? 0, steps[i + 1] ?? 0, 0.012)); });
  const bent = Math.max(0, ...m.shots.filter((s) => s.hand).map((s) => s.bent));
  const pics = m.shots.filter((s) => s.hand);
  let flips = 0;
  for (let i = 2; i < pics.length; i++) if (pics[i]?.pic !== pics[i - 1]?.pic && pics.slice(Math.max(0, i - 5), i - 1).some((q) => q.pic === pics[i]?.pic)) flips++;
  flips /= Math.max(1, pics.length);
  const lean = Math.max(...m.shots.map((s) => Math.hypot(s.ahead, s.up)));
  const end = m.shots.at(-1);
  const still = end ? Math.hypot(end.ahead, end.up) : 9;
  const shown = m.shots.filter((s) => s.hand).length / 60;
  const off = m.shots.find((s) => s.t >= m.meets)?.off ?? 0;
  if (def && m.meets < 0) bad.push('no hand goes to it');
  if (def && !def.both && off > M.off) bad.push('takes hold beside the thing');
  if (def && m.meets > M.soon) bad.push('is slow to get there');
  if (shown < M.shown) bad.push('is hardly seen');
  if (pop > M.pop) bad.push('jumps');
  if (bent > M.bent) bad.push('breaks the wrist');
  if (flips > M.flips) bad.push('flickers between two pictures');
  if (def && lean < M.lean) bad.push('the body does not go with it');
  if (lean > M.most) bad.push('throws the view about');
  if (still > M.still) bad.push('never settles');
  return { bad, numbers: Object.entries({ off, meets: m.meets, shown, pop, bent, flips, lean, still }).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', ') };
}

export function deedSheet(m: DeedFilm, cols: number, from = 0, every = 2, n = 20): Uint8Array {
  const { w: W, h: H } = FULL;
  const rows = Math.ceil(n / cols);
  const out = new Uint32Array(W * cols * H * rows).fill(0xff000000);
  for (let i = 0; i < n; i++) {
    const pic = m.pictures[from + i * every];
    if (pic) for (let y = 0; y < H - 2; y++) out.set(pic.subarray(y * W, y * W + W - 2), (Math.floor(i / cols) * H + y) * W * cols + (i % cols) * W);
  }
  return png(W * cols, H * rows, out, 1);
}
