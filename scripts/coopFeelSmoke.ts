// CO-OP FEEL: on a real-life line (delay, jitter, loss, a host that hitches) a friend's own hands answer at once, nothing jolts, and blows land as seen
import type { Entity, InputSnapshot, SimEvent } from '../src/types';
import { GROUND_Z } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { check, exit } from './coopKit';
import { Feel, Kicks, share } from './feelKit';
import { slowness } from './machineKit';

let bad = 0;
const ok = (name: string, pass: boolean, detail = ''): void => {
  if (!pass) bad++;
  check(name, pass, detail);
};
const LINE = { delay: 60, jitter: 40, loss: 0.03 };
const flat = (a: Entity, b: Entity): number => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
const f1 = (xs: readonly number[]): string => `99 in 100 under ${share(xs, 0.99).toFixed(1)} cm, worst ${share(xs, 1).toFixed(1)}`;

/** Puts a thing in the host's world. */
function put(f: Feel, thing: string, dx: number, dy: number, init: Partial<Entity> = {}): Entity {
  const e = f.hostSelf;
  const made = f.hostCtx.spawn(thing, e.pos.x + dx, e.pos.y + dy);
  return Object.assign(made, init);
}

// 1. Running about among folk while the host's game hitches for a third of a second every two: nothing on screen jolts.
{
  const f = await Feel.open({ ...LINE, stall: { every: 2000, ms: 350 } });
  const me = new Kicks();
  const folk = new Map<number, Kicks>();
  let far = 0;
  let last = { ...f.self.pos };
  f.ms.length = 0;
  await f.run(10_000, (i) => ({ forward: 1, yaw: 0.6 + Math.sin(i / 25) * 2.2, sprint: i % 100 > 60, jump: i % 60 === 30 }), () => {
    me.add(f.drawn(f.self));
    far += Math.hypot(f.self.pos.x - last.x, f.self.pos.y - last.y);
    last = { ...f.self.pos };
    for (const e of f.world.entities.values()) {
      if (!e.actor || e.player) continue;
      let k = folk.get(e.id);
      if (!k) folk.set(e.id, (k = new Kicks()));
      k.add(flat(e, f.self) < 20 ? f.drawn(e) : null);
    }
  });
  const others = [...folk.values()].flatMap((k) => k.cm);
  ok('a running friend is never jolted, whatever the line and the host do', far > 25 && share(me.cm, 0.99) < 8 && share(me.cm, 1) < 20, `${far.toFixed(0)} m; ${f1(me.cm)}`);
  ok('the folk they see move evenly too', others.length > 500 && share(others, 0.99) < 6, `${folk.size} folk; ${f1(others)}`);
  ok('foresight costs the friend little', share(f.ms, 0.5) < 6 * slowness(), `${share(f.ms, 0.5).toFixed(1)} ms a step, 95 in 100 under ${share(f.ms, 0.95).toFixed(1)}`);
}

// 2. Every hand's deed shows on the friend's own next step, once, and the host agrees.
{
  const f = await Feel.open(LINE);
  const bag = f.hostSelf.actor;
  if (!bag) throw new Error('no hands');
  bag.weapon = 'sword';
  bag.inventory.push({ id: 'oilFlask', count: 2 }, { id: 'runebook', count: 1 });
  bag.sheet.needs = undefined;
  bag.sheet.runes = [...new Set([...bag.sheet.runes, 'fire', 'bolt'])];
  bag.sheet.prepared = ['fire', 'bolt'];
  await f.run(600);
  const deed = async (name: string, press: Partial<InputSnapshot>, kind: SimEvent['type'], done: (e: Entity, s: Feel['world'], host: boolean) => boolean, wait = 900): Promise<void> => {
    const t0 = f.now;
    f.heard.length = 0;
    let at = -1;
    let flicker = 0;
    const was = done(f.self, f.world, false);
    await f.run(wait, (i) => (i === 0 ? press : {}), () => {
      const is = done(f.self, f.world, false) !== was;
      if (is && at < 0) at = f.now - t0;
      if (!is && at >= 0) flicker++;
    });
    const heard = f.heard.filter((h) => h.ev.type === kind).length;
    const host = done(f.hostSelf, f.s.host.play.sim.state, true) !== was;
    ok(`${name}: at once, once, for good, and the host agrees`, at >= 0 && at <= 75 && heard === 1 && flicker === 0 && host, `${at < 0 ? 'never' : `${at} ms`}, ${kind} ${heard}x, undone for ${flicker} frames, host ${host ? 'agrees' : 'does not'}`);
  };
  await deed('putting the sword away', { sheathe: true }, 'equip', (e) => e.actor?.weapon === null);
  const e = f.hostSelf;
  const x = Math.floor(e.pos.x);
  const y = Math.floor(e.pos.y);
  const host = f.s.host.play.sim;
  // Clear ground to stand on, with nobody about to get between.
  const local = host.state.entities.get(host.state.players['local'] ?? -1);
  if (local) local.pos.x += 12;
  for (const o of [...host.state.entities.values()]) if (o !== e && !o.player && flat(o, e) < 8) host.state.entities.delete(o.id);
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) host.tiles.setKind(x + i, y + j, tileCode('grass'));
  host.tiles.setKind(x + 1, y, tileCode('door'));
  await f.run(500);
  const toDoor = Math.atan2(y + 0.5 - e.pos.y, x + 1.5 - e.pos.x);
  await deed('opening a door on the ground', { interact: true, yaw: toDoor }, 'doorToggled', (_e, s) => (s === f.world ? f.s.friends[0]?.play.sim : host)?.matter.doorOpen(x + 1, y, GROUND_Z) === true);
  host.tiles.setKind(x + 1, y, tileCode('grass'));
  const z = Math.floor(e.z + 0.5);
  for (const k of [z, z + 1]) host.state.volume.set(x - 1, y, k, shapeId('panelMid'), tileCode('door'));
  await f.run(500);
  await deed('opening a door of the 3D layer', { interact: true, yaw: Math.atan2(y + 0.5 - e.pos.y, x - 0.5 - e.pos.x) }, 'doorToggled', (_e, s) => (s === f.world ? f.s.friends[0]?.play.sim : host)?.matter.doorOpen(x - 1, y, z) === true);
  const apple = put(f, 'looseItem', 0, 1, { item: { id: 'apple', count: 1 } });
  await f.run(900);
  await deed('picking an apple up', { pickUp: apple.id }, 'pickup', (_e, s) => !s.entities.has(apple.id));
  put(f, 'crate', 0, 1.4);
  await f.run(900);
  await deed('lifting a crate', { grab: true, yaw: Math.PI / 2 }, 'handled', (b) => b.actor?.holding != null);
  await deed('heaving it away', { grab: true, yaw: Math.PI / 2 }, 'thrown', (b) => b.actor?.holding != null);
  const flying = (b: Entity, s: Feel['world']): boolean => [...s.entities.values()].some((o) => o.item?.id === 'oilFlask' && o.thrownBy === b.id);
  let seen = -1;
  let gone = 0;
  const t0 = f.now;
  await f.run(450, (i) => (i === 0 ? { useItem: 'oilFlask', yaw: 1.2, pitch: 0.7 } : { yaw: 1.2 }), () => {
    if (flying(f.self, f.world)) seen = seen < 0 ? f.now - t0 : seen;
    else if (seen >= 0) gone++;
  });
  ok('a thrown flask is in the air at once and stays there when the host has it', seen >= 0 && seen <= 75 && gone === 0, `${seen} ms, missing for ${gone} frames`);
  await f.run(1200);
  await deed('beginning a spell', { cast: true, yaw: 1.2 }, 'chant', (b, _s, h) => h || b.actor?.sheet.channel !== undefined, 200);
}

// 3. A door the host never moves for the friend's hand goes back to how the host has it.
{
  const f = await Feel.open(LINE, 77, 'wild');
  const e = f.hostSelf;
  const host = f.s.host.play.sim;
  const x = Math.floor(e.pos.x) + 1;
  const y = Math.floor(e.pos.y);
  host.tiles.setKind(x, y, tileCode('door'));
  await f.run(500);
  const yaw = Math.atan2(y + 0.5 - e.pos.y, x + 0.5 - e.pos.x);
  const local = host.state.entities.get(host.state.players['local'] ?? -1);
  if (local) local.pos.x += 12;
  const enqueue = host.enqueue.bind(host);
  host.enqueue = (c) => enqueue(c.type === 'input' ? { ...c, input: { ...c.input, interact: false } } : c);
  const mine = f.s.friends[0]?.play.sim;
  let opened = false;
  await f.run(2500, (i) => (i === 0 ? { interact: true, yaw } : {}), () => {
    if (mine?.matter.doorOpen(x, y, GROUND_Z)) opened = true;
  });
  ok('a door only foresight moved ends as the host has it', opened && mine?.matter.doorOpen(x, y, GROUND_Z) === false && host.matter.doorOpen(x, y, GROUND_Z) === false, opened ? 'it opened, and shut again' : 'it never opened');
}

// 4. In a fight, blows land as the friend sees them, and a guard raised as the foe's blow falls is in time.
{
  const f = await Feel.open(LINE);
  f.hostSelf.hp = f.hostSelf.maxHp = 5000;
  if (f.hostSelf.actor) f.hostSelf.actor.weapon = 'sword';
  const foe = put(f, 'raider', 4, 0, { hp: 5000, maxHp: 5000 });
  await f.run(800);
  const host = f.s.host.play.sim;
  const step = host.step.bind(host);
  let landed = 0;
  let taken = 0;
  const saw = new Map<number, { x: number; y: number }>();
  const off: number[] = [];
  host.step = () => {
    const evs = step();
    for (const ev of evs) if (ev.type === 'hit') ev.source === f.hostSelf.id ? landed++ : ev.target === f.hostSelf.id && taken++;
    const s = saw.get(f.hostSelf.player?.input.seq ?? -1);
    if (s) off.push(100 * Math.hypot(foe.pos.x - s.x, foe.pos.y - s.y));
    return evs;
  };
  f.heard.length = 0;
  const me = new Kicks();
  await f.run(12_000, (i) => {
    const w = f.world.entities.get(foe.id);
    if (!w) return {};
    return { yaw: Math.atan2(w.pos.y - f.self.pos.y, w.pos.x - f.self.pos.x), forward: flat(w, f.self) > 1.3 ? 1 : 0, strafe: i % 80 < 40 ? 0.6 : -0.6, attack: i % 24 < 3 };
  }, () => {
    me.add(f.drawn(f.self));
    const w = f.world.entities.get(foe.id);
    if (w) saw.set(f.seq, { ...w.pos });
  });
  await f.run(500);
  const hits = f.heard.filter((h) => h.ev.type === 'hit').map((h) => h.ev as Extract<SimEvent, { type: 'hit' }>);
  const mine = hits.filter((h) => h.source === f.self.id && !h.blocked && !h.parried).length;
  const theirs = hits.filter((h) => h.target === f.self.id).length;
  ok('the blows a friend sees land are the blows that land', landed > 2 && Math.abs(mine - landed) <= 2, `${mine} seen, ${landed} on the host`);
  ok('and so are those they take', taken > 0 && Math.abs(theirs - taken) <= 1, `${theirs} seen, ${taken} on the host`);
  ok('a foe stands on screen where the host has it when the keys arrive', share(off, 0.5) < 25, `half the time within ${share(off, 0.5).toFixed(0)} cm`);
  ok('fighting jolts nobody', share(me.cm, 0.99) < 10, f1(me.cm));
}

if (bad) {
  console.log(`${bad} co-op feel checks FAILED`);
  exit(1);
}
console.log('co-op feel checks passed');
