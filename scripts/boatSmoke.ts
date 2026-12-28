// BOATS: a hull rides the water by its weight, oars and canvas drive it, the wind's angle and the swell matter, holes and waves fill it, buckets, planks and cloth save it, its anchor holds, shoals and piers stop it
import { check, failures, world } from './matterKit';
import { openSea } from './seaKit';
import { aboard } from '../src/sim/hullRoom';
import { sits } from '../src/sim/craft/floating';
import { CONTENT, thingDef } from '../src/content';
import { tileCode } from '../src/content/tiles';
import type { Entity, InputSnapshot, SimContext, SimEvent } from '../src/types';
import { addItem, countItem, emptyInput, swellAt, swellHeight, swellShare, swellWaves } from '../src/types';

const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const s = sim.state;
let seq = 0;
function run(ticks: number, input?: (i: number) => Partial<InputSnapshot>): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), ...(input ? input(i) : {}) } });
    seen.push(...sim.step());
  }
  return seen;
}
const blow = (x: number, y: number): void => {
  s.weather.wind = { x, y };
  s.weather.windTarget = { x, y };
};
const open = openSea(sim, 8, 150);
const put = (x: number, y: number, z: number): void => {
  me.pos.x = me.prev.x = x;
  me.pos.y = me.prev.y = y;
  me.z = me.prevZ = z;
  me.vel.x = me.vel.y = me.vz = 0;
};
/** A boat of a kind on the water at (x, y), the tester on her floor. */
function launch(kind: string, x = open.x, y = open.y, yaw = 0): Entity {
  for (const o of [...s.entities.values()]) if (o.craft || o.ride || o.tether) s.entities.delete(o.id);
  if (me.player) me.player.station = null;
  delete me.aboard;
  put(x + 40, y, 1.6);
  const b = ctx.spawn(kind, x, y, { z: 0, prevZ: 0, angle: yaw });
  run(40);
  if (me.aboard !== b.id) {
    const at = aboard(b, def(b), kind === 'seaCog' ? 13 : 3.2, thingDef(CONTENT, kind).craft?.pivot[1] ?? 0);
    me.status.wet = 0;
    put(at.x, at.y, b.z + (kind === 'seaCog' ? 4.6 : 1.2));
    run(20);
  }
  return b;
}
const def = (e: Entity): NonNullable<ReturnType<typeof thingDef>['craft']> => {
  const cd = thingDef(CONTENT, e.def).craft;
  if (!cd) throw new Error('no craft');
  return cd;
};
const fit = (b: Entity, thing: string): Entity => {
  const f = [...s.entities.values()].find((e) => e.def === thing && (e.ride?.craft === b.id || e.tether?.craft === b.id));
  if (!f) throw new Error(`no ${thing}`);
  return f;
};
const use = (f: Entity): void => {
  if (!me.player) return;
  // Within arm's reach first: a boat is longer than an arm.
  if (Math.hypot(f.pos.x - me.pos.x, f.pos.y - me.pos.y) > 2) {
    put(f.pos.x - 1, f.pos.y, f.z + 0.3);
    run(5);
  }
  s.queues.use.push({ player: me.id, entity: f.id } as never);
  run(1);
};
const pace = (b: Entity): number => Math.hypot(b.craft?.vel.x ?? 0, b.craft?.vel.y ?? 0);
const rest = (): void => {
  if (me.actor) me.actor.sheet.stamina = 100;
};

blow(0, 0);
for (const kind of ['rowboat', 'smack', 'longship', 'seaCog']) {
  const b = launch(kind);
  const cd = def(b);
  const f = cd.float;
  if (!f) throw new Error('no float');
  check(`${kind}: rides at her weight, sound and dry`, Math.abs(b.z + sits(b, f)) < 0.2 && (b.craft?.flood ?? 0) === 0 && b.craft?.lift === 1, `keel ${b.z.toFixed(2)}, draws ${sits(b, f).toFixed(2)}, load ${b.craft?.load?.toFixed(0)}`);
  check(`${kind}: her floor holds you up, dry-shod over the water`, me.aboard === b.id && me.z > 0 && (me.status.wet ?? 0) === 0, `feet at ${me.z.toFixed(2)}`);
}

// Oars.
{
  const b = launch('rowboat');
  rest();
  use(fit(b, 'oars'));
  const was = me.actor?.sheet.stamina ?? 0;
  run(160, () => ({ forward: 1 }));
  check('rowing drives a boat along at a fair pace, and tires you', pace(b) > 1.8 && (me.actor?.sheet.stamina ?? 0) < was - 20, `${pace(b).toFixed(2)} m/s, breath ${me.actor?.sheet.stamina.toFixed(0)}`);
  const yaw = b.angle;
  run(60, () => ({ forward: 0.5, strafe: 1 }));
  check('pulling harder on one side brings her round', Math.abs(b.angle - yaw) > 0.4, `${(b.angle - yaw).toFixed(2)} rad`);
}

// Canvas and the wind's angle.
{
  const drive = (kind: string, wx: number, wy: number, out: number, ticks = 500): { b: Entity; v: number } => {
    const b = launch(kind);
    blow(wx, wy);
    const line = fit(b, 'sheets').control;
    if (line) line.v = out;
    run(ticks);
    return { b, v: (b.craft?.vel.x ?? 0) };
  };
  const beam = drive('smack', 0, 7, 1).v;
  const half = drive('smack', 0, 7, 0.5).v;
  const astern = drive('smack', 7, 0, 1).v;
  const eye = drive('smack', -7, 0, 1).v;
  const bare = drive('smack', 0, 7, 0).v;
  check('a sail drives her: fastest with the wind on her side or quarter, less running dead before it, not at all into its eye', beam > 3 && astern > 2.5 && beam > astern && eye < 0.1, `abeam ${beam.toFixed(1)}, astern ${astern.toFixed(1)}, ahead ${eye.toFixed(1)}`);
  check('less canvas, less speed; none, and she lies there', half < beam * 0.7 && bare < 0.4, `half ${half.toFixed(1)}, bare ${bare.toFixed(1)}`);
  const cog = drive('seaCog', 5, 5, 1, 640).v;
  check('a cog gathers way slowly but gets along', cog > 2.5, cog.toFixed(1));
  const gale = drive('smack', 0, 12, 1, 700).b;
  const torn = gale.craft?.sail?.torn.length ?? 0;
  const reefed = drive('smack', 0, 12, 0.5, 700).b.craft?.sail?.torn.length ?? 0;
  check('too much canvas in a gale rips; reefed down it holds', torn > 2 && reefed === 0, `${torn} torn, ${reefed} reefed`);
  // Patched from the mending chest.
  const b2 = drive('smack', 0, 12, 1, 700).b;
  blow(0, 0);
  const before = b2.craft?.sail?.torn.length ?? 0;
  const bag = me.actor?.inventory ?? [];
  addItem(bag, 'cloth', 1);
  use(fit(b2, 'mendChest'));
  check('a bolt of cloth patches the sail', (b2.craft?.sail?.torn.length ?? 0) < before && countItem(bag, 'cloth') === 0, `${before} to ${b2.craft?.sail?.torn.length}`);
}

// A gust of your own: the air rune fills her canvas in a dead calm, shoves another hull off, and does little to a great cog.
{
  const gust = (kind: string, from: [number, number], up: number, out: number): number => {
    const b = launch(kind);
    blow(0, 0);
    if (def(b).sail) {
      const line = fit(b, 'sheets').control;
      if (line) line.v = out;
    }
    run(120);
    const at = aboard(b, def(b), def(b).pivot[0] + from[0], def(b).pivot[1] + from[1]);
    if (me.actor) Object.assign(me.actor.sheet, { mana: 100, runes: [...CONTENT.runeOrder] });
    let top = 0;
    for (let i = 0; i < 90; i++) {
      if (from[0] < -8) put(at.x, at.y, 3);
      run(1, () => ({ ...(i === 0 ? { prepare: ['air', 'bolt'] } : {}), cast: i % 30 === 5, pitch: up, yaw: 0 }));
      top = Math.max(top, b.craft?.vel.x ?? 0);
    }
    return top;
  };
  const [sail, furled, row, cog] = [gust('smack', [-4, 0], 0.5, 1), gust('smack', [-4, 0], 0.5, 0), gust('rowboat', [-9, 0], -0.45, 0), gust('seaCog', [-20, 0], 0, 0)];
  check('the air rune fills her sail in a dead calm, and shoves a small boat off; a cog hardly stirs', sail > 0.6 && sail > furled * 2 && row > 0.1 && cog < 0.1, [sail, furled, row, cog].map((v) => v.toFixed(2)).join(' '));
}

// Holes, buckets, planks.
{
  const hole = (b: Entity, n: number): void => {
    const a = b.craft?.anchor;
    if (!a) return;
    const f = def(b).pivot;
    for (let i = 0; i < n; i++) s.volume.set(a.x + 3 + i, a.y + f[1], a.z, 0, 0);
    if (b.craft) delete b.craft.lift;
  };
  blow(0, 0);
  const b = launch('smack');
  hole(b, 1);
  const said = run(400);
  const f1 = b.craft?.flood ?? 0;
  check('a hole below the waterline lets the sea in and she settles', f1 > 0.05 && said.some((e) => e.type === 'notice' && /planks/.test(e.text)), `${f1.toFixed(2)} full after 20 s, keel ${b.z.toFixed(2)}`);
  rest();
  use(fit(b, 'bailer'));
  run(100, () => ({ forward: 1 }));
  const f2 = b.craft?.flood ?? 0;
  check('bailing throws it back out', f2 < f1, `${f1.toFixed(2)} to ${f2.toFixed(2)}`);
  use(fit(b, 'bailer'));
  const bag = me.actor?.inventory ?? [];
  addItem(bag, 'plank', 6);
  for (let i = 0; i < 4; i++) use(fit(b, 'mendChest'));
  run(20);
  const f3 = b.craft?.flood ?? 0;
  run(100);
  check('planks from your bag close the hole', b.craft?.lift === 1 && (b.craft?.flood ?? 0) <= f3, `sound ${b.craft?.lift?.toFixed(2)}, ${countItem(bag, 'plank')} planks left`);
  const c = launch('smack');
  const hold = fit(c, 'shipHold');
  hold.stored = [{ id: 'cloth', count: 3 }];
  hole(c, 5);
  const an = c.craft?.anchor ?? { x: 0, y: 0, z: 0 };
  const mast = { x: an.x + 6, y: an.y + Math.floor(def(c).pivot[1]), z: an.z + 1 };
  s.volume.set(mast.x, mast.y, mast.z, 1, tileCode('plank'));
  s.volume.cellSet('fire', mast.x, mast.y, mast.z, 200);
  const lit = s.volume.burningCells.size;
  let [tip, ahead, slow, quick] = [0, 0, 0, 0];
  const planks = new Set<number>();
  for (let i = 0; i < 1600; i++) {
    const z = c.z;
    run(1);
    if ((c.craft?.flood ?? 0) < 1) ahead = c.craft?.tilt?.[0] ?? 0;
    else {
      if (c.craft?.sunk === 20) slow = z - c.z;
      quick = Math.max(quick, z - c.z);
      if (Math.abs(c.craft?.tilt?.[0] ?? 0) > Math.abs(tip)) tip = c.craft?.tilt?.[0] ?? 0;
    }
    for (const o of s.entities.values()) if (o.item?.id === 'plank' && Math.hypot(o.pos.x - c.pos.x, o.pos.y - c.pos.y) < 20) planks.add(o.id);
  }
  check('she leans to her holed end as she fills, goes down by it ever faster, and planks of her come up', Math.abs(ahead) > 0.02 && Math.sign(tip) === Math.sign(ahead) && Math.abs(tip) > 0.3 && quick > slow * 1.5 && planks.size >= 2, `lean ${ahead.toFixed(2)} to ${tip.toFixed(2)}, ${slow.toFixed(3)} to ${quick.toFixed(3)} m a tick, ${planks.size} planks`);
  check('the sea puts her fires out as it reaches them', lit > 0 && s.volume.burningCells.size === 0, `${lit} cells alight, ${s.volume.burningCells.size} after`);
  check('left to fill, she goes down, spills her hold and leaves you swimming', (c.craft?.flood ?? 0) >= 1 && c.z < -4 && me.aboard === undefined && me.z > -1.5 && [...s.entities.values()].some((e) => e.item?.id === 'cloth' && e.z > -0.5), `flood ${c.craft?.flood?.toFixed(2)}, keel ${c.z.toFixed(1)}, you at ${me.z.toFixed(1)}`);
}

// A swimmer beside a ship as she goes under is drawn in over her.
{
  const drift = (sunk: boolean): number => {
    const b = launch('smack');
    put(b.pos.x, b.pos.y + 5, -1);
    delete me.aboard;
    run(20);
    if (sunk && b.craft) Object.assign(b.craft, { flood: 1, sunk: 0 });
    const from = Math.abs(me.pos.y - b.pos.y);
    run(80);
    return from - Math.abs(me.pos.y - b.pos.y);
  };
  const [calm, drawn] = [drift(false), drift(true)];
  check('a ship going under draws a swimmer in; one afloat does not', drawn > calm + 0.5, `${calm.toFixed(2)} and ${drawn.toFixed(2)} m`);
}

// Weight, swell, anchor.
{
  const b = launch('rowboat');
  const z = b.z;
  for (let i = 0; i < 3; i++) {
    const at = aboard(b, def(b), 2 + i * 0.7, 2);
    ctx.spawn('barrel', at.x, at.y, { z: b.z + 1.2, prevZ: b.z + 1.2 });
  }
  run(60);
  check('load her and she sits lower and slower', b.z < z - 0.04, `${z.toFixed(2)} to ${b.z.toFixed(2)}, ${b.craft?.load?.toFixed(0)} kg`);

  const swell = CONTENT.rules.sea.swell;
  const c = launch('rowboat');
  blow(9, 0);
  let lo = 9;
  let hi = -9;
  let off = 0;
  for (let i = 0; i < 200; i++) {
    run(1);
    const w = swellWaves(swell, s.weather.wind, 0, s.tick * ctx.dt);
    lo = Math.min(lo, c.z);
    hi = Math.max(hi, c.z);
    off = Math.max(off, Math.abs(c.z + sits(c, def(c).float as never) - swellAt(w, c.pos.x, c.pos.y) * swellShare(sim.tiles, swell, c.pos.x, c.pos.y)));
  }
  check('wind raises a swell, and a boat lifts and falls on it', hi - lo > 0.3 && off < 0.45, `${lo.toFixed(2)}..${hi.toFixed(2)}, sea runs ${swellHeight(swell, s.weather.wind, 0).toFixed(2)}, off ${off.toFixed(2)}`);
  blow(0, 0);

  const d = launch('smack', open.x, open.y + 50);
  const cleat = fit(d, 'anchorCleat');
  use(cleat);
  run(120);
  const an = fit(d, 'boatAnchor');
  check('the anchor goes over the side and to the bottom', an.aboard === undefined && an.z < -6, `anchor at ${an.z.toFixed(1)}`);
  blow(0, 8);
  const from = { ...d.pos };
  run(600);
  const held = Math.hypot(d.pos.x - from.x, d.pos.y - from.y);
  check('at anchor she stays where she lies in a stiff wind', held < 30 && pace(d) < 0.4, `${held.toFixed(1)} m off, ${pace(d).toFixed(2)} m/s`);
  blow(0, 0);
  use(cleat);
  run(500);
  check('and it is wound back in the same way', an.aboard === d.id && !an.tether?.reel, `anchor at ${an.z.toFixed(1)}`);
}

// Back aboard from the water.
{
  const b = launch('smack');
  const l = fit(b, 'boatLadder');
  put(l.pos.x + 0.3, l.pos.y + 0.4, -1.1);
  delete me.aboard;
  run(120, () => ({ forward: 1, yaw: b.angle - Math.PI / 2, pitch: 0.2 }));
  check('a swimmer climbs back aboard by her ladder', me.aboard === b.id && me.z > 0, `at ${me.z.toFixed(2)}, aboard ${me.aboard}`);
}
console.log(failures() ? `${failures()} FAILED` : 'boat checks passed');
if (failures()) throw new Error('boat checks failed');
