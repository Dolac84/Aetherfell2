// Checks: sneaking works through the shared senses: sight by facing and light per kind, noise muffled by walls and shut doors, unease at blades and blood, trails read from prints, torches burning down
import { Simulation, createState } from '../src/sim';
import { CONTENT, heldLight, isCreature, thingDef } from '../src/content';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { sense } from '../src/sim/ai/senses';
import { attempt } from '../src/sim/ai/behaviours';
import { heardReach } from '../src/sim/ecology/startle';
import { pressTrails, printNear } from '../src/sim/trails';
import type { BrainDef, Creature, Entity, SimContext } from '../src/types';
import { GROUND_Z, Tile, shapeByte } from '../src/types';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const CUBE = shapeByte(shapeId('cube'), 0);
const LEAF = shapeByte(shapeId('panelMid'), 0);
const STONE = tileCode('stoneWall');
const WOOD = tileCode('woodFloor');
const DOOR = tileCode('door');
// A flat stretch of land (hills would get between the eye and what it looks at, and muffle noise).
const [X, Y] = ((): [number, number] => {
  const sim = new Simulation(createState(4242));
  let best: [number, number] = [18000, 18000];
  let low = Infinity;
  for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) {
    const x = 18000 + i * 60;
    const y = 18000 + j * 60;
    let lo = Infinity;
    let hi = -Infinity;
    for (let b = -12; b <= 12; b += 3) for (let a = -12; a <= 44; a += 4) {
      const g = sim.tiles.ground(x + a, y + b);
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
    if (hi - lo < low && sim.tiles.waterLevel(x, y) <= sim.tiles.ground(x, y)) [low, best] = [hi - lo, [x, y]];
  }
  return best;
})();

function world(ground: number = Tile.Flagstone): { sim: Simulation; ctx: SimContext; me: Entity } {
  const sim = new Simulation(createState(4242));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const id = sim.state.players['local'];
  const me = id !== undefined ? sim.state.entities.get(id) : undefined;
  if (!me?.actor) throw new Error('no player');
  const w = sim.state.weather;
  w.hold = 0;
  w.nextShift = 1e9;
  w.time = 0.5;
  for (let j = -12; j <= 12; j++) for (let i = -12; i <= 44; i++) sim.tiles.setKind(X + i, Y + j, ground as 0);
  for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
  me.actor.weapon = null;
  // (One step, so the world's lookup of who is where forgets what was cleared and finds who is placed next.)
  place(me, X - 6, Y - 6, sim.tiles.ground(X - 6, Y - 6));
  return { sim, ctx: (sim as unknown as { ctx: SimContext }).ctx, me };
}
function place(e: Entity, x: number, y: number, z: number): void {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
  e.vel.x = e.vel.y = 0;
}
function mind(e: Entity): { c: Creature; brain: BrainDef } {
  const brain = CONTENT.brains[thingDef(CONTENT, e.def).brain ?? ''];
  if (!isCreature(e) || !brain) throw new Error(`${e.def} has no mind`);
  return { c: e, brain };
}
/** Takes a step so the world's lookup finds everyone where they now stand, and puts them back (and facing) as they were. */
function settle(sim: Simulation, list: Entity[]): void {
  const was = list.map((e) => ({ e, x: e.pos.x, y: e.pos.y, z: e.z, a: e.angle }));
  for (const w of was) if (w.e.ai) Object.assign(w.e.ai, { think: 1e9, mode: 'idle', goal: null, yaw: w.a });
  sim.step();
  for (const w of was) {
    place(w.e, w.x, w.y, w.z);
    w.e.angle = w.a;
  }
}
const seesMe = (ctx: SimContext, e: Entity, me: Entity, night = false): boolean => {
  const { c, brain } = mind(e);
  return sense(ctx, c, brain, night).seen.some((o) => o.e === me);
};

// ---- Sight by facing: ahead it makes you out, behind it does not, unless it already knows you are there ----------------
for (const cell of [false, true]) {
  const { sim, ctx, me } = world();
  let z = sim.tiles.ground(X + 0.5, Y + 0.5);
  if (cell) {
    const top = Math.ceil(z) + 2;
    for (let j = -3; j <= 3; j++) for (let i = -12; i <= 12; i++) sim.state.volume.set(X + i, Y + j, top, CUBE, STONE);
    z = top + 1;
  }
  const where = cell ? 'on a raised floor of cells' : 'on the ground';
  const r = ctx.spawn('raider', X + 0.5, Y + 0.5);
  place(r, X + 0.5, Y + 0.5, z);
  r.angle = 0;
  const r2 = ctx.spawn('raider', X + 0.5, Y + 2.5);
  place(r2, X + 0.5, Y + 2.5, z);
  r2.angle = Math.PI;
  place(me, X + 10.5, Y + 2.5, z);
  settle(sim, [r, r2, me]);
  const behind = seesMe(ctx, r2, me);
  place(me, X + 10.5, Y + 0.5, z);
  const ahead = seesMe(ctx, r, me);
  place(me, X - 9.5, Y + 0.5, z);
  const kept = seesMe(ctx, r, me);
  check(`a raider makes you out 10 m ahead of it (${where})`, ahead);
  check(`but not 10 m behind its back (${where})`, !behind);
  check(`someone it has just seen it keeps track of behind it (${where})`, kept);
}

// ---- Night eyes differ by kind: a deer loses you in the dark, a torch gives you away; a wolf sees you anyway ----------------
{
  const { sim, ctx, me } = world();
  sim.state.weather.time = 0;
  const deer = ctx.spawn('deer', X + 0.5, Y + 0.5);
  const wolf = ctx.spawn('wolf', X + 0.5, Y - 4.5);
  for (const b of [deer, wolf]) {
    place(b, b.pos.x, b.pos.y, sim.tiles.ground(b.pos.x, b.pos.y));
    b.angle = 0;
  }
  place(me, X + 9.5, Y + 0.5, sim.tiles.ground(X + 9.5, Y + 0.5));
  settle(sim, [deer, wolf, me]);
  sim.state.weather.time = 0;
  const dark = seesMe(ctx, deer, me, true);
  const wolfDark = seesMe(ctx, wolf, me, true);
  if (me.actor) me.actor.weapon = 'torch';
  settle(sim, [deer, wolf, me]);
  sim.state.weather.time = 0;
  const lit = seesMe(ctx, deer, me, true);
  check('at night a deer cannot make you out 9 m off in the dark', !dark);
  check('with a torch in your hand it can', lit);
  check('a wolf sees you in the dark all the same', wolfDark);
}

// ---- Noise through walls and doors: a shut door muffles a fight, an open one lets it through ---------------------------
for (const cell of [false, true]) {
  const { sim, ctx, me } = world();
  const g = sim.tiles.ground(X + 0.5, Y + 0.5);
  const gz = Math.floor(g);
  for (let j = -5; j <= 5; j++) {
    if (cell) for (let k = -1; k < 4; k++) sim.state.volume.set(X + 4, Y + j, gz + k, j === 0 && k >= 0 && k < 3 ? LEAF : CUBE, j === 0 && k >= 0 && k < 3 ? DOOR : STONE);
    else sim.tiles.setKind(X + 4, Y + j, j === 0 ? DOOR : STONE);
  }
  if (!cell) sim.tiles.setDoor(X + 4, Y, 0);
  const guard = ctx.spawn('raider', X + 0.5, Y + 0.5);
  place(guard, X + 0.5, Y + 0.5, sim.tiles.ground(X + 0.5, Y + 0.5));
  guard.angle = Math.PI;
  const ear = guard.z + 1.5;
  const ev = { x: X + 12.5, y: Y + 0.5 };
  const ez = sim.tiles.ground(ev.x, ev.y) + 1;
  const loud = CONTENT.rules.senses.loud.hit ?? 0;
  const d = Math.hypot(ev.x - guard.pos.x, ev.y - guard.pos.y);
  const shut = heardReach(ctx, loud, 1, guard.pos.x, guard.pos.y, ear, ev, ez);
  const door = cell ? [X + 4, Y, gz + 1] as const : [X + 4, Y, GROUND_Z] as const;
  ctx.matter.setDoor(door[0], door[1], door[2], true);
  const open = heardReach(ctx, loud, 1, guard.pos.x, guard.pos.y, ear, ev, ez);
  const where = cell ? 'a door of cells' : 'a door tile';
  check(`a fight ${d.toFixed(0)} m off behind a shut door (${where}) is not heard`, shut < d, `reach ${shut.toFixed(1)} m`);
  check(`with the door open it is (${where})`, open >= d, `reach ${open.toFixed(1)} m`);
  place(me, X + 40, Y + 10, sim.tiles.ground(X + 40, Y + 10));
}

// ---- Unease: folk speak up at a drawn blade and step back from someone bleeding ----------------------------------------
{
  const { sim, ctx, me } = world();
  const v = ctx.spawn('villager', X + 0.5, Y + 0.5);
  place(v, X + 0.5, Y + 0.5, sim.tiles.ground(X + 0.5, Y + 0.5));
  v.angle = 0;
  place(me, X + 3, Y + 0.5, sim.tiles.ground(X + 3, Y + 0.5));
  if (me.actor) me.actor.weapon = 'gear:sword:iron:common';
  const lines = CONTENT.barks.folk?.sawDrawn ?? [];
  let spoke = false;
  for (let t = 0; t < 20 * 8 && !spoke; t++) for (const e of sim.step()) if (e.type === 'say' && lines.includes(e.text)) spoke = true;
  check('a villager tells you to put a drawn blade away', spoke);
  place(me, X + 3, Y + 0.5, sim.tiles.ground(X + 3, Y + 0.5));
  place(v, X + 0.5, Y + 0.5, sim.tiles.ground(X + 0.5, Y + 0.5));
  v.angle = 0;
  if (me.actor) me.actor.weapon = null;
  settle(sim, [v, me]);
  const { c, brain } = mind(v);
  const avoid = brain.behaviours.find((b) => b.do === 'avoid');
  const calm = !!avoid && attempt(sense(ctx, c, brain, false), avoid);
  me.status.bleeding = 200;
  const s = sense(ctx, c, brain, false);
  const uneasy = s.seen.find((o) => o.e === me)?.alarm ?? 0;
  const backs = !!avoid && attempt(s, avoid);
  check('someone bleeding up close unsettles them', uneasy > 0, `alarm ${uneasy}`);
  check('and they step back (they did not from you unhurt)', !calm && backs);
}

// ---- Trails: prints in snow lead a wolf to you; rock and a floor of planks keep none -----------------------------------
function walk(sim: Simulation, ctx: SimContext, me: Entity, z: (x: number) => number): void {
  for (let i = 0; i < 60; i++) {
    sim.state.tick += 2;
    me.prev.x = X + i * 0.5;
    me.pos.x = X + (i + 1) * 0.5;
    me.prev.y = me.pos.y = Y + 0.5;
    me.vel.x = 4;
    me.z = me.prevZ = z(me.pos.x);
    pressTrails(ctx);
  }
}
for (const ground of ['snow', 'stone', 'planks'] as const) {
  const { sim, ctx, me } = world(ground === 'snow' ? tileCode('snow') : Tile.Flagstone);
  let floor: number | undefined;
  if (ground === 'planks') {
    floor = Math.ceil(sim.tiles.ground(X + 0.5, Y + 0.5)) + 2;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 34; i++) sim.state.volume.set(X + i, Y + j, floor, CUBE, WOOD);
  }
  walk(sim, ctx, me, (x) => floor !== undefined ? floor + 1 : sim.tiles.ground(x, Y + 0.5));
  const end = me.pos.x;
  const mid = printNear(ctx, X + 15, Y + 0.5, 3, -1, (w) => w === me);
  if (ground !== 'snow') {
    check(`walking on ${ground === 'stone' ? 'stone' : 'a floor of planks (cells)'} leaves no trail`, !mid);
    continue;
  }
  check('walking through snow leaves a trail the world can read', !!mid);
  const wolf = ctx.spawn('wolf', X - 1.5, Y + 0.5);
  place(wolf, X - 1.5, Y + 0.5, sim.tiles.ground(X - 1.5, Y + 0.5));
  wolf.angle = Math.PI;
  (sim.state.factions[wolf.faction] ??= {})[me.faction] = -1;
  place(me, X + 30, Y + 60, sim.tiles.ground(X + 30, Y + 60));
  let most = wolf.pos.x;
  for (let t = 0; t < 20 * 20; t++) {
    sim.step();
    most = Math.max(most, wolf.pos.x);
  }
  check('a wolf picks up your prints and follows them along', most > X + 20, `got to ${(most - X).toFixed(1)} of ${(end - X).toFixed(1)} m`);
}

// ---- Torches burn down: a lit brand loses wear by the second and ends a stub with no light -----------------------------
{
  const { sim, me } = world();
  if (me.actor) me.actor.weapon = 'torch';
  for (let t = 0; t < 20 * 10; t++) sim.step();
  const worn = me.actor?.weapon ?? '';
  if (me.actor) me.actor.weapon = 'torch@1';
  for (let t = 0; t < 20 * 6; t++) sim.step();
  check('a held torch burns away as it is held', worn.startsWith('torch@'), worn);
  check('burnt through it is a stub that gives no light', me.actor?.weapon === 'torchStub' && !heldLight(CONTENT, me), `${me.actor?.weapon}`);
}

console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
if (failed > 0) throw new Error('stealthSmoke failed');
