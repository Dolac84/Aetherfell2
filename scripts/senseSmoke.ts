// Checks: creatures see in 3D (height, line of sight, the light where you stand), hear what they cannot see, one "is it dark here" check, and what bodies stand in (ground and cells)
import { Simulation, createState } from '../src/sim';
import { CONTENT, isCreature, isDark, thingDef } from '../src/content';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { sense } from '../src/sim/ai/senses';
import { startle } from '../src/sim/ecology/startle';
import type { Creature, Entity, SimContext, SimEvent } from '../src/types';
import { GROUND_Z, Tile, shapeByte } from '../src/types';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const CUBE = shapeByte(shapeId('cube'), 0);
const STONE = tileCode('stoneWall');
const WOOD = tileCode('woodFloor');

function world(): { sim: Simulation; ctx: SimContext; me: Entity } {
  const sim = new Simulation(createState(4242));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const id = sim.state.players['local'];
  const me = id !== undefined ? sim.state.entities.get(id) : undefined;
  if (!me) throw new Error('no player');
  const w = sim.state.weather;
  w.hold = 0;
  w.nextShift = 1e9;
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  return { sim, ctx, me };
}
const X = 18000;
const Y = 18000;
function flat(sim: Simulation): number {
  for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) sim.tiles.setKind(X + i, Y + j, Tile.Flagstone as 0);
  for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
  return sim.tiles.ground(X, Y);
}
function place(e: Entity, x: number, y: number, z: number): void {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
}

// ---- Sight: line of sight on the ground and through cells, height counts ----------------------
{
  const { sim, ctx, me } = world();
  const g = flat(sim);
  place(me, X + 5.5, Y + 0.5, sim.tiles.ground(X + 5.5, Y + 0.5));
  const wolf = ctx.spawn('wolf', X + 0.5, Y + 0.5);
  wolf.z = wolf.prevZ = sim.tiles.ground(X + 0.5, Y + 0.5);
  if (!isCreature(wolf)) throw new Error('wolf is no creature');
  const brain = CONTENT.brains[thingDef(CONTENT, wolf.def).brain ?? ''];
  if (!brain) throw new Error('wolf has no brain');
  sim.step();
  place(me, X + 5.5, Y + 0.5, sim.tiles.ground(X + 5.5, Y + 0.5));
  wolf.z = wolf.prevZ = sim.tiles.ground(X + 0.5, Y + 0.5);
  const sees = (): boolean => sense(ctx, wolf as Creature, brain, false).seen.some((s) => s.e === me);
  check('a wolf sees a traveller in the open', sees());
  for (let j = -2; j <= 2; j++) sim.tiles.setKind(X + 3, Y + j, STONE);
  check('a ground wall between them hides the traveller', !sees());
  for (let j = -2; j <= 2; j++) sim.tiles.setKind(X + 3, Y + j, Tile.Flagstone as 0);
  check('remove it and the wolf sees again', sees());
  const gz = Math.floor(sim.tiles.ground(X + 3.5, Y + 0.5)) - 1;
  for (let j = -2; j <= 2; j++) for (let k = 0; k < 4; k++) sim.state.volume.set(X + 3, Y + j, gz + k, CUBE, STONE);
  check('a wall of 3D cells between them hides the traveller', !sees());
  wolf.actor.lastAttacker = me.id;
  check('but whoever just hurt it is noticed anyway', sees());
  wolf.actor.lastAttacker = null;
  for (let j = -2; j <= 2; j++) for (let k = 0; k < 4; k++) sim.state.volume.set(X + 3, Y + j, gz + k, 0, 0);
  place(me, X + 0.5, Y + 0.5, g + 30);
  const s = sense(ctx, wolf as Creature, brain, false).seen.find((o) => o.e === me);
  check('height counts: someone high straight above is far, not beside it', !s || s.d > 25, `d ${s?.d.toFixed(1)}`);
}

// ---- Dark: one check, underworld always dark ---------------------------------------------------
{
  check('the surface is light at noon', !isDark(CONTENT, 'surface', { day: 1, time: 0.5 }));
  check('the surface is dark at midnight', isDark(CONTENT, 'surface', { day: 1, time: 0 }));
  check('the underworld is dark even at noon', isDark(CONTENT, 'underworld', { day: 1, time: 0.5 }));
}

// ---- Light: at night who is seen hangs on the light where they stand (a torch, a burning floor) -------------
function nightWatch(cell: boolean): { lit: boolean; dark: boolean } {
  const { sim, ctx, me } = world();
  flat(sim);
  sim.state.weather.time = 0;
  const guard = ctx.spawn('guard', X + 0.5, Y + 0.5);
  if (!isCreature(guard)) throw new Error('guard is no creature');
  const brain = CONTENT.brains[thingDef(CONTENT, guard.def).brain ?? ''];
  if (!brain) throw new Error('guard has no brain');
  const top = Math.ceil(sim.tiles.ground(X + 9.5, Y + 0.5)) + 1;
  if (cell) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sim.state.volume.set(X + 9 + i, Y + j, top, CUBE, STONE);
  const stand = (): void => {
    place(guard, X + 0.5, Y + 0.5, sim.tiles.ground(X + 0.5, Y + 0.5));
    place(me, X + 9.5, Y + 0.5, cell ? top + 1 : sim.tiles.ground(X + 9.5, Y + 0.5));

    // Facing them: what it is doing that tick would otherwise turn its blind side their way.
    guard.angle = 0;
  };
  stand();
  sim.step();
  stand();
  sim.state.weather.time = 0;
  const sees = (): boolean => sense(ctx, guard as Creature, brain, true).seen.some((o) => o.e === me);
  const dark = sees();
  if (cell) {
    sim.state.volume.set(X + 10, Y + 1, top + 1, CUBE, WOOD);
    ctx.matter.set('fuel', X + 10, Y + 1, top + 1, 255);
    ctx.matter.set('fire', X + 10, Y + 1, top + 1, 255);
  } else if (me.actor) me.actor.weapon = 'torch';
  sim.step();
  stand();
  sim.state.weather.time = 0;
  return { lit: sees(), dark };
}
for (const cell of [false, true]) {
  const r = nightWatch(cell);
  const where = cell ? 'on a raised floor of cells' : 'on the ground';
  check(`at night a guard 9 m off cannot make out someone in the dark ${where}`, !r.dark);
  check(cell ? 'a burning floor beside them shows them up' : 'a torch in their hand shows them up', r.lit);
}

// ---- Hearing: footsteps carry by pace; a fight behind a thin wall draws a wolf over, a thick stone one muffles it -------------------
function hears(cell: boolean): { fight: boolean; came: number; walk: boolean; run: boolean } {
  const { sim, ctx, me } = world();
  const g = flat(sim);
  const wolf = ctx.spawn('wolf', X + 0.5, Y + 0.5);
  if (!isCreature(wolf)) throw new Error('wolf is no creature');
  place(wolf, X + 0.5, Y + 0.5, sim.tiles.ground(X + 0.5, Y + 0.5));
  place(me, X + 9.5, Y + 0.5, sim.tiles.ground(X + 9.5, Y + 0.5));
  (sim.state.factions[wolf.faction] ??= {})[me.faction] = -1;
  const deer = ctx.spawn('deer', X + 9.5, Y + 2.5);
  const heard = ctx.heard as SimEvent[];
  const hear = (ev: SimEvent): boolean => {
    delete wolf.ai.heard;
    heard.length = 0;
    heard.push(ev);
    startle(ctx);
    heard.length = 0;
    return !!wolf.ai.heard;
  };
  // Steps in the open, unseen: the wolf looks the other way.
  wolf.angle = Math.PI;
  me.vel.x = 4;
  const walk = hear({ type: 'footstep', entity: me.id, x: me.pos.x, y: me.pos.y, surface: 'stone' });
  me.vel.x = 6.8;
  const run = hear({ type: 'footstep', entity: me.id, x: me.pos.x, y: me.pos.y, surface: 'stone' });
  me.vel.x = 0;
  // A timber wall of cells, or a stone wall of tiles, each a metre thick.
  const gz = Math.floor(g) - 1;
  for (let j = -6; j <= 6; j++) {
    if (cell) for (let k = 0; k < 6; k++) sim.state.volume.set(X + 4, Y + j, gz + k, CUBE, WOOD);
    else sim.tiles.setKind(X + 4, Y + j, STONE);
  }
  const fight = hear({ type: 'hit', target: deer.id, source: me.id, damage: 3, blocked: false, parried: false, x: deer.pos.x, y: deer.pos.y, z: deer.z + 1 });
  // Walk away out of the test (so it is the noise, not the sight of you, that draws it).
  place(me, X - 40, Y + 0.5, sim.tiles.ground(X - 40, Y + 0.5));
  deer.dead = true;
  const d0 = Math.hypot(wolf.pos.x - (X + 9.5), wolf.pos.y - (Y + 2.5));
  // Closest it comes: once it has looked it may wander off again.
  let d1 = d0;
  for (let i = 0; i < 20 * 10; i++) {
    sim.step();
    d1 = Math.min(d1, Math.hypot(wolf.pos.x - (X + 9.5), wolf.pos.y - (Y + 2.5)));
  }
  return { fight, came: d0 - d1, walk, run };
}
for (const cell of [false, true]) {
  const r = hears(cell);
  if (cell) {
    check('a wolf behind a timber wall of 3D cells hears a fight it cannot see', r.fight);
    check('and goes round to see what it was', r.came > 3, `${r.came.toFixed(1)} m nearer`);
    check('a walking step 9 m off is not heard, a running one is (on a 3D floor test)', !r.walk && r.run, `walk ${r.walk}, run ${r.run}`);
  } else {
    check('a stone wall muffles more: the wolf behind it never hears the same fight', !r.fight);
    check('a walking step 9 m off is not heard, a running one is', !r.walk && r.run, `walk ${r.walk}, run ${r.run}`);
  }
}

// ---- Standing in: the same rules for a ground tile and a cell underfoot -------------------------
function standIn(cell: boolean, field: 'fire' | 'wet', status: string): boolean {
  const { sim, ctx, me } = world();
  const gz = Math.floor(flat(sim)) + 3;
  if (cell) {
    sim.state.volume.set(X, Y, gz, CUBE, WOOD);
    place(me, X + 0.5, Y + 0.5, gz + 1);
  } else {
    sim.tiles.setKind(X, Y, tileCode('grass'));
    place(me, X + 0.5, Y + 0.5, sim.tiles.ground(X + 0.5, Y + 0.5));
  }
  for (let i = 0; i < 40; i++) {
    ctx.matter.set(field, X, Y, cell ? gz : GROUND_Z, 255);
    if (cell) place(me, X + 0.5, Y + 0.5, gz + 1);
    sim.step();
    if ((me.status[status] ?? 0) > 0) return true;
  }
  return false;
}
check('standing on burning ground sets you alight', standIn(false, 'fire', 'burning'));
check('standing on a burning floor cell sets you alight', standIn(true, 'fire', 'burning'));
check('standing in a puddle on the ground soaks you', standIn(false, 'wet', 'wet'));
check('standing on a soaked floor cell soaks you', standIn(true, 'wet', 'wet'));

console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
if (failed > 0) throw new Error('senseSmoke failed');
