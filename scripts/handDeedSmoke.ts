// Checks a hand put to the world: said before what it brings about, on the ground and on a 3D floor; its doings wait for it; a big thing stands till the arms are round it; meals follow the bite
import { CONTENT, thingDef } from '../src/content';
import { HAND_DEEDS } from '../src/content/handDeeds';
import { reachOf, workOf } from '../src/content/handTime';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { HandLag, Later } from '../src/handLag';
import { emptyInput, shapeByte, type Entity, type InputSnapshot, type SimEvent } from '../src/types';
import type { Simulation } from '../src/sim';
import { ViewLunge, still } from '../src/render/entities/viewLunge';
import { SpriteRenderer } from '../src/render/entities/spriteRenderer';
import { project } from '../src/render/raycaster/camera';
import { DEED_SCENES, filmDeed, judgeDeed } from './sense/deedFilm';
import { arena, check, failures, nextSeq, spawner, world } from './smokeKit';

const step = (sim: Simulation, o: Partial<InputSnapshot> = {}): readonly SimEvent[] => {
  sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(nextSeq(), 0), ...o } });
  return [...sim.step()];
};
const deed = (list: readonly SimEvent[]): Extract<SimEvent, { type: 'handled' }> | undefined => list.find((e): e is Extract<SimEvent, { type: 'handled' }> => e.type === 'handled');

for (const raised of [false, true]) {
  const { sim, me } = world();
  arena(sim, me);
  const where = raised ? 'on a 3D floor' : 'on the ground';
  if (raised) {
    const z0 = Math.floor(me.z) + 3;
    const [cx, cy] = [Math.floor(me.pos.x), Math.floor(me.pos.y)];
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) sim.state.volume.set(cx + i, cy + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneFloor'));
    me.z = me.prevZ = z0 + 1;
  }
  for (let i = 0; i < 12; i++) step(sim);
  const put = (id: string, d: number, o: object = {}): Entity => spawner(sim).spawn(id, me.pos.x + d, me.pos.y, { z: me.z + 0.05, prevZ: me.z + 0.05, ...o });
  const it = put('looseItem', 1.2, { item: { id: 'bread', count: 1 } });
  for (let i = 0; i < 6; i++) step(sim);
  const ev = step(sim, { interact: true, pitch: -0.7 });
  const h = deed(ev);
  check(`${where}: E on a loose thing sends the hand to that very thing, before it is said to be taken`, h?.how === 'take' && h.thing === it.id && h.item === 'bread' && Math.hypot(h.x - it.pos.x, h.y - it.pos.y, h.z - it.z) < 0.15 && ev.indexOf(h) < ev.findIndex((e) => e.type === 'pickup'));
  check(`${where}: others see the arm go out`, me.actor?.act?.stance === 'grasp' && !!CONTENT.postures.grasp?.over);

  const box = put('crate', 1.3);
  for (let i = 0; i < 10; i++) step(sim);
  const z = box.z;
  const up: number[] = [];
  const lift = step(sim, { grab: true, pitch: -0.4 });
  up.push(box.z);
  for (let i = 0; i < 16; i++) (step(sim), up.push(box.z));
  const reach = Math.ceil(reachOf(HAND_DEEDS.heft) * 20) - 1;
  check(`${where}: F puts both arms round a crate, which stands till they are there and then comes up in several steps`, deed(lift)?.how === 'heft' && Math.abs((up[reach - 1] ?? 9) - z) < 0.02 && (up.at(-1) ?? 0) - me.z > 0.85 && !box.hoist && Math.max(...up.map((v, i) => (i ? v - (up[i - 1] ?? v) : 0))) < 0.62, up.slice(0, 12).map((v) => (v - z).toFixed(2)).join(' '));
  const off = [...step(sim, { grab: true }), ...step(sim), ...step(sim)];
  check(`${where}: heaving it thrusts both arms out`, deed(off)?.how === 'hurl' && box.heldBy === null);
}

{
  const lag = new HandLag();
  const at = { entity: 1, x: 5, y: 5, z: 1 } as const;
  const key = lag.of({ type: 'handled', how: 'unlock', ...at }, 10);
  const lock = lag.of({ type: 'unlocked', entity: 1, x: 5.5, y: 5.5 }, 10);
  const push = lag.of({ type: 'handled', how: 'door', ...at }, 10);
  const swing = lag.of({ type: 'doorToggled', x: 5, y: 5, open: true }, 10);
  check('A lock gives when the key is in it, and the door swings once the key is turned and the hand on the wood', Math.abs(key - lock) < 1e-9 && Math.abs(lock - reachOf(HAND_DEEDS.unlock)) < 1e-9 && Math.abs(push - swing) < 1e-9 && swing >= lock + workOf(HAND_DEEDS.unlock));
  check('Doors no hand is at, and what happens elsewhere, wait for nothing', lag.of({ type: 'doorToggled', x: 50, y: 5, open: true }, 10) === 0 && lag.of({ type: 'doorToggled', x: 5, y: 5, open: false }, 20) === 0);
  let most = 0;
  for (let i = 0; i < 12; i++) most = Math.max(most, lag.of({ type: 'handled', how: 'take', ...at }, 30 + i * 0.1));
  check('Snatching up one thing after another never falls behind the presses', most < 0.6, `${most.toFixed(2)} s`);
  const l = new Later<number>();
  l.add(2, 1);
  l.add(1, 2);
  check('What waits comes when it is due, once', l.due(0.5).length === 0 && l.due(1.5).join() === '2' && l.due(3).join() === '1' && l.due(4).length === 0);
}

for (const fps of [30, 144]) {
  const g = new ViewLunge();
  let peak = 0;
  for (let i = 0; i < fps; i++) (g.step(1 / fps, { ...still(), ahead: i / fps < 0.14 ? 0.12 : 0 }, { stiff: 330, damp: 25, ahead: 0.2, turn: 0.13 }), (peak = Math.max(peak, g.at.ahead)));
  check(`The body leans in and comes back alike at ${fps} frames a second`, peak > 0.08 && peak < 0.14 && Math.abs(g.at.ahead) < 0.004, peak.toFixed(3));
}

check('Every deed starts with a reach short enough to feel like the press, and sends the hand home', Object.values(HAND_DEEDS).every((d) => reachOf(d) <= 0.24 && d.keys.length >= 3 && (d.both || (d.keys.at(-1)?.y ?? 0) < -0.6)));
for (const [name, bow] of [['potion', false], ['crate', false], ['door', true]] as const) {
  const v = judgeDeed(filmDeed(name, { weapon: bow ? 'bow' : null }));
  check(`Filmed, the hand really goes to it: ${name}${bow ? ' (the other hand full of bow)' : ''}`, v.bad.length === 0, v.bad.join(', ') || v.numbers);
}
{
  const { sim, me } = world();
  arena(sim, me);
  for (let i = 0; i < 12; i++) step(sim);
  const it = spawner(sim).spawn('looseItem', me.pos.x + 1.2, me.pos.y, { z: me.z, prevZ: me.z, item: { id: 'bread', count: 1 } });
  for (let i = 0; i < 6; i++) step(sim);
  const sr = new SpriteRenderer();
  const p = project({ x: me.pos.x, y: me.pos.y, z: me.z + 1.6, yaw: 0, pitch: -0.7 }, 320, 180);
  const seen = (t: number): boolean => sr.collect(p, sim.state, sim.tiles, me.id, () => 1, t, new Map()).some((b) => Math.hypot(b.x - it.pos.x, b.y - it.pos.y) < 0.1);
  const before = seen(1) && seen(1.02);
  const h = deed(step(sim, { interact: true, pitch: -0.7 }));
  if (h) sr.await(h, 1.2);
  check('What is picked up lies there till the hand has closed on it, then is gone from the floor', before && !sim.state.entities.has(it.id) && seen(1.1) && !seen(1.25));
}
{
  const f = filmDeed('eat');
  const ys = f.shots.map((s) => s.hand?.y ?? 0.6);
  const bites = f.events.filter((e) => e.type === 'consumed').length;
  check('A meal is in the hand while it is eaten, not after', bites === 1 && f.shots.filter((s) => s.hand && s.t < 2.4).length > 100, `${ys.filter((y) => y < 0.5).length} frames`);
}
check('Every scene filmed names a deed the game has', Object.values(DEED_SCENES).every((s) => !s.how || !!HAND_DEEDS[s.how]) && thingDef(CONTENT, 'crate').body.mass > 0);
if (failures()) throw new Error(`${failures()} check(s) failed`);
