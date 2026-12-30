// Headless checks: boars and bears warn whoever comes near, let those who back off go, run down those who do not (flat on the ground, legs hurt), run past
// whoever steps aside, take a guard's weight, stun themselves on a wall, and a bear lets a felled traveller be; wolves howl each other in. On the ground and a 3D floor.
import { CONTENT, isFloored } from '../src/content';
import type { Entity, SimEvent } from '../src/types';
import { emptyInput, shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { check, failures, nextSeq, spawner, world } from './smokeKit';

for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';
  /** One meeting: the beast `d` m off to the east, the traveller facing it; `act` is asked every tick what the traveller does. */
  const meet = (beast: string, d: number, ticks: number, act?: (e: Entity, me: Entity, t: number) => { x?: number; y?: number; guard?: boolean } | undefined, wall = false) => {
    const { sim, me } = world();
    const [x0, y0] = [me.pos.x, me.pos.y];
    let z = me.z;
    const cube = shapeByte(shapeId('cube'), 0);
    if (raised) {
      const z0 = Math.floor(me.z) + 7;
      for (let j = -16; j <= 16; j++) for (let i = -20; i <= 20; i++) sim.state.volume.set(Math.floor(x0) + i, Math.floor(y0) + j, z0, cube, tileCode('stoneWall'));
      z = z0 + 1;
      me.z = me.prevZ = z;
    }
    if (wall) for (let j = -4; j <= 4; j++) for (let k = 0; k < 3; k++) sim.state.volume.set(Math.floor(x0) - 1, Math.floor(y0) + j, Math.floor(z) + k, cube, tileCode('stoneWall'));
    sim.state.weather.time = 0.5;
    me.hp = me.maxHp = 200;
    const e = spawner(sim).spawn(beast, x0 + d, y0, { z, prevZ: z, angle: Math.PI });
    const out = { me, e, growls: 0, warned: 0, ran: 0, floored: false, past: 0, dazed: false, stance: '', content: false, blows: 0 };
    for (let t = 0; t < ticks; t++) {
      const does = act?.(e, me, t);
      if (does?.x !== undefined) me.pos.x = me.prev.x = does.x;
      if (does?.y !== undefined) me.pos.y = me.prev.y = does.y;
      sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(nextSeq(), 0), block: !!does?.guard } });
      for (const ev of sim.step() as SimEvent[]) {
        if (ev.type === 'growl' && ev.entity === e.id) out.growls++;
        if (ev.type === 'hit' && ev.source === e.id && ev.target === me.id) out.blows++;
      }
      const r = e.ai?.rush;
      if (r?.stage === 'warn' && !out.ran) { out.warned++; out.stance = e.actor?.act?.stance ?? out.stance; }
      if (r?.stage === 'run') out.ran++;
      if (r?.stage === 'content') out.content = true;
      out.floored ||= isFloored(CONTENT, me);
      out.past = Math.max(out.past, x0 - e.pos.x);
      out.dazed ||= (e.status.dazed ?? 0) > 0;
    }
    return out;
  };

  for (const [beast, stance] of [['boar', 'paw'], ['bear', 'rear']] as const) {
    const still = meet(beast, 8, 200);
    check(`a ${beast} shows it means it before it comes (${where})`, still.warned >= 20 && still.stance === stance && still.growls >= 2, `${still.warned} ticks, ${still.stance}, ${still.growls} growls`);
    check(`whoever stays where they are is run down, flat on the ground (${where})`, still.ran > 0 && still.floored && still.me.hp < 200, `${still.ran} ticks, ${still.me.hp} hp`);
    const back = meet(beast, 8, 200, (e, me, t) => (t > 10 && Math.abs(me.pos.x - e.pos.x) < 14 ? { x: me.pos.x - 0.2 } : undefined));
    check(`whoever backs off from a ${beast} is let go (${where})`, back.warned > 0 && back.ran === 0 && back.me.hp === 200, `${back.ran} ticks run, ${back.me.hp} hp`);
    const aside = meet(beast, 8, 160, (e, me) => (e.ai?.rush?.stage === 'run' && Math.abs(e.pos.x - me.pos.x) < 4 && Math.abs(me.pos.y - e.pos.y) < 2.6 ? { y: me.pos.y + 0.25 } : undefined));
    check(`a late step aside lets a ${beast} run past (${where})`, aside.ran > 0 && !aside.floored && aside.past > 1.5, `${aside.past.toFixed(1)} m past, ${aside.me.hp} hp`);
    const guarded = meet(beast, 8, 125, () => ({ guard: true }));
    check(`a guard held toward a ${beast} keeps you standing (${where})`, guarded.ran > 0 && !guarded.floored, `${guarded.me.hp} hp`);
    const wall = meet(beast, 7, 170, (e, me) => (e.ai?.rush?.stage === 'run' && Math.abs(e.pos.x - me.pos.x) < 4 && Math.abs(me.pos.y - e.pos.y) < 2.6 ? { y: me.pos.y + 0.25 } : undefined), true);
    check(`a ${beast} that runs into a wall dazes itself (${where})`, wall.ran > 0 && wall.dazed);
  }
  const legs = meet('boar', 8, 140);
  check(`a boar goes for the legs (${where})`, !!legs.me.limbHarm?.['legs'] || !!legs.me.severed?.['legs']);
  const bear = meet('bear', 8, 260);
  check(`a bear that has knocked down somebody who never touched it leaves them be (${where})`, bear.content && bear.blows <= 1 && Math.hypot(bear.e.pos.x - bear.me.pos.x, bear.e.pos.y - bear.me.pos.y) > 3, `${bear.blows} blows`);
}

{
  const { sim, me } = world();
  sim.state.weather.time = 0.5;
  me.hp = me.maxHp = 1e6;
  const wolves = [[13, 0], [16, 3], [16, -3]].map(([x, y]) => spawner(sim).spawn('wolf', me.pos.x + (x ?? 0), me.pos.y + (y ?? 0), { angle: Math.PI }));
  let howled = false;
  let most = 0;
  for (let i = 0; i < 400; i++) {
    for (const ev of sim.step() as SimEvent[]) if (ev.type === 'growl' && ev.call) howled = true;
    const a = wolves.filter((w) => Math.hypot(w.pos.x - me.pos.x, w.pos.y - me.pos.y) < 11).map((w) => Math.atan2(w.pos.y - me.pos.y, w.pos.x - me.pos.x)).sort((p, q) => p - q);
    if (a.length === 3) most = Math.max(most, 2 * Math.PI - Math.max(...a.map((v, k) => (k ? v - (a[k - 1] ?? 0) : v + 2 * Math.PI - (a[2] ?? 0)))));
  }
  check('wolves howl each other in and come from all round', howled && most > 3.3, `${((most * 180) / Math.PI).toFixed(0)} degrees round`);
}

if (failures()) throw new Error(`${failures()} charge check(s) failed`);
console.log('all charge checks passed');
