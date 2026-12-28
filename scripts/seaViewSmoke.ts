// The sea as it is drawn: the same swell boats float on, kept out of their hulls, with a bow wave, a trail and spray where one makes way
import { check, failures, world } from './matterKit';
import { openSea } from './seaKit';
import { CONTENT, thingDef } from '../src/content';
import type { SimContext } from '../src/types';
import { emptyInput } from '../src/types';
import { seaLift } from '../src/sim/swell';
import { sits } from '../src/sim/craft/floating';
import { Ripples } from '../src/render/gpu/gpuWater';
import { SeaSurface, ribsOf } from '../src/render/vfx/seaSurface';
import { FarFleets } from '../src/render/entities/farFleets';
import { Wakes } from '../src/render/vfx/wakes';

for (const id of ['rowboat', 'smack', 'longship', 'seaCog']) {
  const cd = thingDef(CONTENT, id).craft;
  const r = cd && ribsOf(cd);
  if (!cd?.float || !r) {
    check(`${id} has an inside`, false);
    continue;
  }
  const line = cd.float.line;
  // Every rib ends within her own planks, so no hole ever opens in the sea beside her; amidships it clears her floor.
  const within = r.ribs.every((w, k) => {
    const x = Math.min(r.x0 + r.length - 0.1, Math.max(r.x0 + 0.1, r.x0 + (r.length * k) / (r.ribs.length - 1)));
    return w <= 0 || cd.hull.some((b) => b.shape && x >= b.from[0] && x < b.to[0] && line - 0.3 >= b.from[2] && line - 0.3 < b.to[2] && r.yc + w - 0.05 >= b.from[1] && r.yc + w - 0.05 < b.to[1]);
  });
  check(`the sea is kept out of the ${id} and only out of her`, within && Math.max(...r.ribs) > (cd.float.keel[3] - cd.float.keel[1]) * 0.3 && r.length > (cd.float.keel[2] - cd.float.keel[0]) * 0.6, r.ribs.map((w) => w.toFixed(1)).join(' '));
}

const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const s = sim.state;
const open = openSea(sim, 8, 150);
const hold = (): void => {
  Object.assign(me.pos, { x: open.x, y: open.y + 12 });
  Object.assign(me.prev, me.pos);
  me.z = me.prevZ = 30;
  s.weather.wind = { x: 8, y: 0 };
  s.weather.windTarget = { x: 8, y: 0 };
};
let seq = 0;
const run = (n: number): void => {
  for (let i = 0; i < n; i++) {
    hold();
    sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(++seq, 0) });
    sim.step();
  }
};
run(40);
const ripples = new Ripples();
const sea = new SeaSurface(ripples.swell);
const wakes = new Wakes();
const boat = ctx.spawn('smack', open.x, open.y, { angle: 0, z: -0.7 });
const f = thingDef(CONTENT, 'smack').craft?.float;
run(60);
let gap = 0;
let ride = 0;
let high = 0;
for (let k = 0; k < 200; k++) {
  const [x, y] = [open.x + 20, open.y - 15];
  sea.step(s, me.pos.x, me.pos.y, 1, () => 1);
  gap = Math.max(gap, Math.abs(sea.lift(sim.tiles, x, y) - seaLift(ctx, x, y)));
  high = Math.max(high, Math.abs(sea.lift(sim.tiles, x, y)));
  if (f) ride = Math.max(ride, Math.abs(boat.z + sits(boat, f) - sea.lift(sim.tiles, boat.pos.x, boat.pos.y)));
  run(1);
}
check('the swell drawn is the one boats float on', gap < 0.001 && high > 0.15, `off by ${gap.toFixed(4)} m of ${high.toFixed(2)}`);
check('a boat sits on the sea you see, not over or under it', ride < 0.3, `${ride.toFixed(2)} m at worst`);
/** How she presses the water over two seconds at `v` m/s (spots along her, and how hard), and the drops she throws. */
const pass = (v: number): { spots: number; bow: number; drops: number } => {
  const out = { spots: 0, bow: 0, drops: 0 };
  const seen = new Ripples();
  for (let i = 0; i < 40; i++) {
    boat.prev = { ...boat.pos };
    boat.pos.x += v / 20;
    boat.prevZ = boat.z;
    wakes.collect(s, sim.tiles, me.pos.x, me.pos.y, () => 1, 0.05, i / 20, seen, { one: () => void out.drops++ }, sea);
    const hers = seen.waders.filter((w) => w.id >> 2 === boat.id);
    out.spots = new Set(hers.map((w) => w.id)).size;
    out.bow = Math.max(0, ...hers.map((w) => w.v * w.r));
  }
  return out;
};
if (boat.craft) boat.craft.vz = 0;
const [still, going] = [pass(0), pass(4)];
check('making way she shoulders the water aside from stem to stern and throws spray; lying still she only sits in it', going.spots === 3 && going.bow > 3 && going.drops > 10 && still.drops === 0 && still.bow < 0.01, JSON.stringify([still, going]));
{
  const kept = (flood: number): number => {
    if (boat.craft) boat.craft.flood = flood;
    sea.step(s, boat.pos.x, boat.pos.y, 1, () => 1);
    return ripples.swell.hulls.length;
  };
  const [dry, half, under] = [kept(0), kept(0.5), kept(1)];
  check('the sea is kept out of a hull that floats, and closes over one that has gone down', dry === 1 && half === 1 && under === 0, `${dry}, ${half}, ${under} hulls`);
  if (boat.craft) boat.craft.flood = 0;
}
// Far from everyone a sea company is one picture of its boat, lying in the water as deep as the built one, and not hung up in the sky.
const fleets = new FarFleets();
fleets.use(sim.terrain);
for (const [id, kind] of Object.entries(CONTENT.groups)) {
  const float = kind.way === 'sea' && kind.ship ? thingDef(CONTENT, kind.ship.thing).craft?.float : undefined;
  if (!float) continue;
  const at = { x: open.x, y: open.y };
  s.groups = { ...(s.groups ?? {}), list: [{ id: 1, kind: id, name: id, stage: 'out', journey: 'trade', from: at, to: { x: at.x + 1, y: at.y }, home: at, start: s.tick, end: s.tick + 99999, needs: {} }] } as unknown as NonNullable<typeof s.groups>;
  const zs: number[] = [];
  // (The land there is made ready a piece a frame, and she is unseen till then.)
  for (let k = 0; k < 500 && !zs.length; k++) fleets.each(s, () => 1, at.x + 400, at.y, (_e, _d, _x, _y, z) => void zs.push(z));
  check(`from 400 m the ${id} lie in the water, not over it`, zs.length === 1 && Math.abs((zs[0] ?? 99) + float.draught) < 0.01, `${zs[0]?.toFixed(2)} m`);
}
if (failures()) throw new Error(`${failures()} failed`);
