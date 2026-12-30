// THE DARK RIVERS: under the land old boats lie half full along the banks, a rowed boat goes far on the black water, blind fish take a bare hook there, and a lamp brings a candlejaw up under her
import { check, failures, world } from './matterKit';
import { takers, waterAt } from '../src/sim/shoals';
import { herdLeft } from '../src/sim/herds';
import { hullLight } from '../src/sim/lightAt';
import { latticeSpot } from '../src/sim/world/underworld';
import { CONTENT, thingDef } from '../src/content';
import type { Creature, Entity, InputSnapshot, SimContext, SimEvent } from '../src/types';
import { addItem, emptyInput } from '../src/types';

const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
let seq = 0;
// (one hard knock would send them home, above ground)
me.maxHp = 1e6;
const run = (ticks: number, each?: () => void, input?: Partial<InputSnapshot>): SimEvent[] => {
  const seen: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    each?.();
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), ...input } });
    seen.push(...sim.step());
    me.hp = me.maxHp;
    if (me.actor) me.actor.sheet.stamina = 100;
  }
  return seen;
};
const put = (x: number, y: number, z: number): void => {
  Object.assign(me.pos, { x, y });
  Object.assign(me.prev, { x, y });
  me.z = me.prevZ = z;
  me.vel.x = me.vel.y = me.vz = 0;
};

// The longest straight run of river near the first water found, looked for in the map before anyone goes there.
const seed = sim.state.seed;
const wet = (x: number, y: number): boolean => latticeSpot(seed, Math.floor(x), Math.floor(y)) === 'water';
const along = (x: number, y: number, a: number): number => {
  let d = 0;
  while (d < 120 && [-3, 0, 3].every((w) => wet(x + Math.cos(a) * d - Math.sin(a) * w, y + Math.sin(a) * d + Math.cos(a) * w))) d += 2;
  return d;
};
let best = { x: 0, y: 0, a: 0, d: 0 };
for (let i = 0; i < 40000 && best.d < 60; i++) {
  const x = ((i % 200) - 100) * 12;
  const y = (Math.floor(i / 200) - 100) * 12;
  if (!wet(x, y)) continue;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const d = along(x, y, a);
    if (d > best.d) best = { x, y, a, d };
  }
}
sim.state.queues.travel.push({ to: 'underworld', x: best.x, y: best.y, by: me.id });
run(5);
const s = sim.state;
const w = waterAt(ctx, best.x, best.y);
check('there is a river under the land, wide and deep enough to row', s.realm === 'underworld' && best.d >= 40 && !!w && !w.sea && w.deep > 1, `${best.d} m straight, ${w?.deep.toFixed(1)} m deep`);
const level = w?.level ?? 0;

// Old boats along the bank, met by wandering beside the water.
{
  const met = new Map<number, Entity>();
  const from = { x: best.x, y: best.y };
  for (let r = 0; r < 14 && met.size < 1; r++) {
    const a = r * 2.4;
    const at = { x: from.x + Math.cos(a) * r * 22, y: from.y + Math.sin(a) * r * 22 };
    run(60, () => put(at.x, at.y, level + 4));
    for (const e of s.entities.values()) if (e.craft) met.set(e.id, e);
  }
  const boat = [...met.values()][0];
  const under = boat ? waterAt(ctx, boat.pos.x, boat.pos.y) : null;
  check('an old boat lies by the bank, afloat and half full', !!boat && thingDef(CONTENT, boat.def).craft?.float !== undefined && (boat.craft?.flood ?? 0) > 0.3 && (boat.craft?.flood ?? 0) < 1 && !!under, `${met.size} ${boat?.def}, flood ${boat?.craft?.flood?.toFixed(2)}`);
}
const clear = (): void => {
  for (const e of [...s.entities.values()]) if (!e.player && (e.ai || e.craft || e.ride || e.tether)) s.entities.delete(e.id);
  delete me.aboard;
  if (me.player) me.player.station = null;
};
const launch = (): Entity => {
  clear();
  put(best.x, best.y, level + 1.5);
  const cd = thingDef(CONTENT, 'rowboat').craft;
  const b = ctx.spawn('rowboat', best.x, best.y, { z: level - (cd?.float?.draught ?? 0), prevZ: level, angle: best.a });
  run(30);
  const oars = [...s.entities.values()].find((e) => e.def === 'oars' && e.ride?.craft === b.id);
  if (!oars) throw new Error('no oars');
  put(oars.pos.x, oars.pos.y, oars.z + 0.4);
  run(10);
  s.queues.use.push({ player: me.id, entity: oars.id } as never);
  run(1);
  return b;
};

{
  const b = launch();
  const from = { ...b.pos };
  run(300, undefined, { forward: 1 });
  const went = Math.hypot(b.pos.x - from.x, b.pos.y - from.y);
  check('a boat rows down the dark river with you in her', me.aboard === b.id && went > 18, `${went.toFixed(0)} m in 15 s`);
}
{
  const bare = takers(ctx, best.x, best.y, 'bare');
  check('blind fish take even a bare hook down there, and nothing from the rivers above but eels', bare.some((t) => t.id === 'cavefish') && bare.every((t) => t.id === 'cavefish' || t.id === 'eel'), bare.map((t) => t.id).join(' '));
}
{
  /** A candlejaw off a drifting boat for a minute: from how far off it came at her (0: never). */
  const struck = (lit: boolean): { from: number; light: number } => {
    const b = launch();
    const bag = me.actor?.inventory;
    if (!bag || !me.actor) throw new Error('no hands');
    bag.length = 0;
    if (lit) addItem(bag, 'torch', 1);
    me.actor.weapon = lit ? 'torch' : null;
    const at = { x: best.x + Math.cos(best.a) * 24, y: best.y + Math.sin(best.a) * 24 };
    for (const e of [...ctx.state.entities.values()]) if (e.def === 'candlejaw') ctx.state.entities.delete(e.id);
    const jaw = ctx.spawn('candlejaw', at.x, at.y, { z: level - 1.6 }) as Creature;
    let from = 0;
    let light = 0;
    run(900, () => {
      if (jaw.ai.mode === 'ram' && !from) from = Math.hypot(jaw.pos.x - b.pos.x, jaw.pos.y - b.pos.y);
      light = Math.max(light, hullLight(ctx, b));
    });
    return { from, light };
  };
  const lamp = struck(true);
  const dark = struck(false);
  check('a torch in the boat brings the candlejaw up under her', lamp.light === 1 && lamp.from > 15, `from ${lamp.from.toFixed(0)} m`);
  check('rowed dark it finds her only by blundering into her', dark.light === 0 && dark.from < 12, `light ${dark.light}, from ${dark.from.toFixed(0)} m`);
}
{
  clear();
  // Not every stretch has any: along the river to one that does.
  let at = { x: best.x, y: best.y };
  for (let i = 0; i < 4000 && !(wet(at.x, at.y) && herdLeft(ctx, 'candlejaw', at.x, at.y) > 0); i++) at = { x: best.x + Math.cos(i * 2.4) * Math.sqrt(i) * 12, y: best.y + Math.sin(i * 2.4) * Math.sqrt(i) * 12 };
  let seen = 0;
  for (let k = 0; k < 60 && !seen; k++) {
    run(40, () => put(at.x, at.y, level + 4));
    for (const e of s.entities.values()) if (e.def === 'candlejaw') seen++;
  }
  check('candlejaws live in the rivers under the land', seen > 0, `${seen}`);
}
console.log(failures() === 0 ? 'dark river checks passed' : `${failures()} dark river checks FAILED`);
if (failures()) throw new Error('dark river checks failed');
