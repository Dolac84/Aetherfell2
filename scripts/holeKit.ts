// Falling through a hole in the roof of the underworld, walked and fallen for real (part of skylightSmoke.ts)
import { check, run, world } from './matterKit';
import type { Entity } from '../src/types';
import { shaftTop, type Skylight } from '../src/sim/world/skylights';
import { underFloor } from '../src/sim/world/underSpot';
import { spawner } from './smokeKit';
import { lightAt } from '../src/sim/lightAt';
import type { SimContext } from '../src/types';

const put = (e: Entity, x: number, y: number, z: number): void => {
  Object.assign(e.pos, { x, y });
  Object.assign(e.prev, { x, y });
  e.z = e.prevZ = z;
  e.vz = 0;
};

export function fallHole(seed: number, s: Skylight): void {
  const { sim, me } = world(seed);
  const st = sim.state;
  put(me, s.cx + s.r + 4, s.cy, sim.tiles.ground(s.cx + s.r + 4, s.cy));
  run(sim, 10);
  const lip = me.z;
  const crate = spawner(sim).spawn('crate', s.cx + 0.6, s.cy + 0.6, { z: lip + 1, prevZ: lip + 1 });
  run(sim, 30);
  check('a crate thrown into the hole is gone from the land and lies in the realm below', !st.entities.has(crate.id) && !!st.stash['underworld']?.entities.some((e) => e.id === crate.id));
  check('nobody went with it', st.realm === 'overworld');
  // Over the edge, as from a jump: the hole takes them, still falling.
  put(me, s.cx, s.cy, lip + 1);
  const hp = me.hp;
  let through = -1;
  let speed = 0;
  let top = 0;
  for (let i = 0; i < 60 && through < 0; i++) {
    run(sim, 1);
    if (st.realm === 'underworld') { through = i; speed = me.vz; top = me.z; }
  }
  check('jumping in takes you through to the underworld', through >= 0, `after ${through} ticks`);
  check('you come out at the top of the shaft, still falling', Math.abs(top - shaftTop(s)) < 1.5 && speed < -8, `${top.toFixed(1)} m up at ${speed.toFixed(1)} m/s`);
  check('under the same spot of land', Math.hypot(me.pos.x - s.cx, me.pos.y - s.cy) < 1);
  run(sim, 60);
  const lvl = sim.tiles.waterLevel(me.pos.x, me.pos.y);
  check('you land in the rain pool at its foot, unhurt', me.hp === hp && sim.tiles.info(me.pos.x, me.pos.y).liquid && me.z < lvl && me.z > lvl - 2.5, `hp ${me.hp}/${hp}, z ${me.z.toFixed(2)}, water ${lvl.toFixed(2)}`);
  check('the crate came down there too', !!st.entities.get(crate.id) && st.entities.get(crate.id)!.z < underFloor() + 1.5);
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const me2 = lightAt(ctx, s.cx + 3, s.cy, underFloor() + 1);
  check('eyes below see by the light of the hole', me2 > 0.6, me2.toFixed(2));
  // A running leap with the way on still held: clear of the shaft's sides, into the water.
  st.queues.travel.push({ to: 'overworld', x: s.cx, y: s.cy, by: me.id, magic: true, z: lip });
  run(sim, 2);
  put(me, s.cx - s.r - 1.5, s.cy, sim.tiles.ground(s.cx - s.r - 1.5, s.cy));
  me.hp = me.maxHp;
  let least = 99;
  for (let i = 0; i < 90; i++) {
    run(sim, 1, () => ({ forward: 1, yaw: 0 }));
    if (st.realm === 'underworld') least = Math.min(least, me.hp);
  }
  check('a leap from the rim takes you through too, not onto a ledge of the shaft', st.realm === 'underworld' && me.z < underFloor() + 1 && me.hp > me.maxHp * 0.5, `${st.realm}, z ${me.z.toFixed(1)}, hp ${me.hp}/${me.maxHp}`);
  // Out again the way the light comes in.
  if (me.player) me.player.cheats = { ...me.player.cheats, fly: true } as never;
  put(me, s.cx, s.cy, shaftTop(s) - 0.4);
  me.vz = 9;
  for (let i = 0; i < 20 && st.realm === 'underworld'; i++) { me.vz = 9; run(sim, 1); }
  check('flying up the shaft brings you out on the land', st.realm === 'overworld' && Math.abs(me.z - sim.tiles.ground(me.pos.x, me.pos.y)) < 3, `${st.realm} z ${me.z.toFixed(1)}`);
  parted(seed, s);
}

/** Co-op: whoever is in the hole goes, a friend at its rim stays and plays on. */
function parted(seed: number, s: Skylight): void {
  const { sim, me } = world(seed);
  sim.enqueue({ type: 'join', playerId: 'pal', name: 'Pal' });
  run(sim, 2);
  const pal = sim.state.entities.get(sim.state.players['pal'] ?? -1)!;
  sim.crossing = () => 'out';
  const rim = s.cx + s.r + 3;
  put(pal, rim, s.cy, sim.tiles.ground(rim, s.cy));
  run(sim, 5);
  put(me, s.cx, s.cy, pal.z);
  const crate = spawner(sim).spawn('crate', s.cx + 0.7, s.cy + 0.7, { z: pal.z + 6, prevZ: pal.z + 6 });
  const deps = [];
  for (let i = 0; i < 40; i++) { run(sim, 1); deps.push(...sim.takeDepartures()); }
  const mine = deps.find((d) => d.players['local']);
  const its = deps.find((d) => d.things.some((t) => t.id === crate.id));
  check('co-op: only who fell goes; the friend at the rim stays', !!mine && Object.keys(mine.players).length === 1 && !!sim.state.players['pal'] && sim.state.realm === 'overworld');
  check('co-op: a thing that falls is handed over by itself', !!its && Object.keys(its.players).length === 0);
  const there = world(seed);
  there.sim.state.queues.travel.push({ to: 'underworld', x: s.cx + 30, y: s.cy, by: there.me.id });
  run(there.sim, 2);
  if (mine) there.sim.arrive(mine);
  const e = there.sim.state.absent['local'];
  check('co-op: they come out at the top of the shaft there, still falling', !!e && Math.abs(e.z - shaftTop(s)) < 0.1 && e.vz < -5, e ? `z ${e.z.toFixed(1)} at ${e.vz.toFixed(1)}` : 'none');
}
