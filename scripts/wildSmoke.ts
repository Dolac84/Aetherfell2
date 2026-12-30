// Checks: birds flock in the air, land on the ground and on 3D cells, spook at people, noise and fire; who hunts whom in the wild, and a fed hunter's pause; which wild animals each biome holds
import { Simulation, createState } from '../src/sim';
import { CONTENT, isCreature, thingDef } from '../src/content';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { sense } from '../src/sim/ai/senses';
import { attempt } from '../src/sim/ai/behaviours';
import type { Creature, Entity, SimContext } from '../src/types';
import { GROUND_Z, Tile, shapeByte } from '../src/types';
import { calmSkies } from './smokeKit';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const CUBE = shapeByte(shapeId('cube'), 0);
const STONE = tileCode('stoneWall');
const X = 18000;
const Y = 18000;

function world(): { sim: Simulation; ctx: SimContext; me: Entity; g: number } {
  const sim = new Simulation(createState(4242));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const id = sim.state.players['local'];
  const me = id !== undefined ? sim.state.entities.get(id) : undefined;
  if (!me) throw new Error('no player');
  const w = sim.state.weather;
  w.hold = 0;
  w.nextShift = 1e9;
  w.time = 0.5;
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  for (let j = -40; j <= 40; j++) for (let i = -40; i <= 40; i++) sim.tiles.setKind(X + i, Y + j, Tile.Grass as 0);
  // No passing ship over these scripted scenes.
  calmSkies(sim);
  for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
  // Keep the habitat spawner from adding strangers.
  (ctx.content.habitats as unknown[]).length = 0;
  const g = sim.tiles.ground(X, Y);
  place(me, X + 25, Y + 25, sim.tiles.ground(X + 25, Y + 25));
  return { sim, ctx, me, g };
}
function place(e: Entity, x: number, y: number, z: number): void {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
}
function spawn(ctx: SimContext, thing: string, x: number, y: number, z?: number): Creature {
  const e = ctx.spawn(thing, x, y);
  place(e, x, y, z ?? ctx.tiles.ground(x, y));
  if (!isCreature(e)) throw new Error(`${thing} is no creature`);
  return e;
}
function aloft(e: Creature, goal: { x: number; y: number }): void {
  e.actor.aloft = true;
  e.ai.mode = 'fly';
  e.ai.goal = goal;
}
const flying = (e: Creature): boolean => e.ai.mode === 'fly' || e.ai.mode === 'land';
function perched(cell: boolean): { sim: Simulation; ctx: SimContext; me: Entity; birds: Creature[]; top: number } {
  const w = world();
  let top = w.g;
  if (cell) {
    const gz = Math.floor(w.g) + 2;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) w.sim.state.volume.set(X + i, Y + j, gz, CUBE, STONE);
    top = gz + 1;
  }
  const birds = [0, 1, 2].map((k) => spawn(w.ctx, 'finch', X + 0.5 + k * 0.6, Y + 0.5, top));
  for (const b of birds) b.ai.think = 400;
  for (let i = 0; i < 5; i++) w.sim.step();
  return { ...w, birds, top };
}

// Wildlife follows the land (HabitatDef.biomes): boar and deer in the woods, hares on the steppe. First, before the rest empty the habitats.
{
  const sim = new Simulation(createState(4242));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const me = sim.state.entities.get(sim.state.players['local'] ?? -1);
  if (!me) throw new Error('no player');
  sim.state.weather.time = 0.5;
  const spots = (biome: string, most = 4): { x: number; y: number }[] => {
    const out: { x: number; y: number }[] = [];
    for (let k = 0; k < 4000 && out.length < most; k++) {
      const x = ((k * 7919) % 200) * 300 - 30000, y = Math.floor(k / 200) * 300 - 3000;
      if (sim.tiles.biome(x, y) === biome && sim.tiles.biome(x + 60, y) === biome && sim.tiles.biome(x - 60, y + 60) === biome) out.push({ x, y });
    }
    return out;
  };
  const tally = (biome: string, most = 4, ticks = 1200): Record<string, number> => {
    const seen: Record<string, number> = {};
    for (const at of spots(biome, most)) {
      for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
      place(me, at.x, at.y, sim.tiles.ground(at.x, at.y));
      for (let t = 0; t < ticks; t++) {
        sim.state.weather.time = 0.5;
        sim.step();
      }
      // (gulls over a shoal or the sand by it are where they belong, and one out on the wing from such a home)
      for (const e of sim.state.entities.values()) if (!(e.def === 'gull' && (sim.tiles.biome(e.pos.x, e.pos.y) === 'beach' || (e.ai && sim.tiles.biome(e.ai.home.x, e.ai.home.y) === 'beach') || sim.tiles.info(e.pos.x, e.pos.y).liquid)) && CONTENT.habitats.some((h) => h.thing === e.def)) seen[e.def] = (seen[e.def] ?? 0) + 1;
    }
    return seen;
  };
  const wood = tally('forest');
  const open = tally('steppe');
  check('more boar and deer in the woods than on the steppe', (wood['boar'] ?? 0) + (wood['deer'] ?? 0) > ((open['boar'] ?? 0) + (open['deer'] ?? 0)) * 1.5, `woods ${JSON.stringify(wood)} steppe ${JSON.stringify(open)}`);
  check('more hares on the steppe than in the woods', (open['hare'] ?? 0) > (wood['hare'] ?? 0), `woods ${wood['hare'] ?? 0} steppe ${open['hare'] ?? 0}`);
  // The heights are looked at more briefly; the shore is not walked (its sea makes each step slow), only gulls kept off land.
  const high = tally('highland', 2, 600);
  check('wild horses run the steppe, not the woods', (open['horse'] ?? 0) > 0 && !wood['horse'], `steppe ${open['horse'] ?? 0}, woods ${wood['horse'] ?? 0}`);
  check('ibex and bears keep to the heights and snows', (high['ibex'] ?? 0) + (high['bear'] ?? 0) > 0 && !open['ibex'] && !open['bear'], `heights ${JSON.stringify(high)}`);
  const gullLands = CONTENT.habitats.filter((h) => h.thing === 'gull');
  check('gulls live on beach sand and turn up nowhere inland', gullLands.length > 0 && gullLands.every((h) => h.water || (h.biomes?.elsewhere === 0 && Object.keys(h.biomes.weights).join() === 'beach')) && !wood['gull'] && !open['gull'] && !high['gull'], JSON.stringify(gullLands.map((h) => h.biomes)));
}
// ---- A flock flies together, above the ground ----------------------------------------------------
{
  const { sim, ctx, g } = world();
  const birds = [0, 1, 2, 3, 4, 5].map((k) => spawn(ctx, 'finch', X + (k % 3) * 1.5, Y + Math.floor(k / 3) * 1.5, g + 5));
  for (const b of birds) aloft(b, { x: X + 25, y: Y });
  for (let i = 0; i < 40; i++) sim.step();
  const cx = birds.reduce((s, b) => s + b.pos.x, 0) / birds.length;
  const cy = birds.reduce((s, b) => s + b.pos.y, 0) / birds.length;
  const spread = Math.max(...birds.map((b) => Math.hypot(b.pos.x - cx, b.pos.y - cy)));
  const low = Math.min(...birds.map((b) => b.z - ctx.tiles.ground(b.pos.x, b.pos.y)));
  check('a flock stays in the air', birds.every((b) => b.actor.aloft) && low > 1, `lowest ${low.toFixed(1)} m up`);
  check('a flock keeps together', spread < 6, `spread ${spread.toFixed(1)} m`);
  check('a flock heads where it is going', cx > X + 8, `moved ${(cx - X).toFixed(1)} m`);
  const close = Math.min(...birds.flatMap((a, i) => birds.slice(i + 1).map((b) => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.z - b.z))));
  check('flockmates keep a little apart', close > 0.25, `closest ${close.toFixed(2)} m`);
  let landed = 0;
  for (let i = 0; i < 1600 && landed < birds.length; i++) {
    sim.step();
    landed = birds.filter((b) => !b.dead && !flying(b) && b.actor.onGround).length;
  }
  check('in time the flock comes down to perch', landed >= 4, `${landed} of ${birds.length} down`);
}

// ---- Landing beside a flockmate, on the ground and on a 3D cell (a roof) ---------------------------
for (const cell of [false, true]) {
  const { sim, ctx, top } = perched(cell);
  const late = spawn(ctx, 'finch', X - 6, Y + 0.5, top + 6);
  aloft(late, { x: X, y: Y + 0.5 });
  late.ai.think = 0;
  for (let i = 0; i < 400 && flying(late); i++) sim.step();
  for (let i = 0; i < 20; i++) sim.step();
  const under = cell ? top : sim.tiles.ground(late.pos.x, late.pos.y);
  const beside = Math.hypot(late.pos.x - X - 1, late.pos.y - Y - 0.5) < 3;
  check(`a late bird lands beside its flock ${cell ? 'on a roof of 3D cells (the cell holds it up)' : 'on the ground'}`, !flying(late) && beside && Math.abs(late.z - under) < 0.15, `z ${(late.z - under).toFixed(2)} over the perch, mode ${late.ai.mode}`);
}

// ---- Spooking: someone close, a loud blow, fire on the ground and on a cell ------------------------
{
  const { sim, me, birds } = perched(false);
  place(me, X + 3, Y + 0.5, sim.tiles.ground(X + 3, Y + 0.5));
  for (const b of birds) b.ai.think = 1;
  for (let i = 0; i < 12; i++) sim.step();
  check('perched birds burst up when a traveller walks up', birds.every((b) => flying(b) && b.actor.aloft), birds.map((b) => b.ai.mode).join(','));
  const z0 = Math.min(...birds.map((b) => b.z));
  for (let i = 0; i < 10; i++) sim.step();
  check('and climb away', Math.min(...birds.map((b) => b.z)) > z0);
}
{
  const { sim, ctx, birds } = perched(false);
  const deer = spawn(ctx, 'deer', X + 9, Y + 0.5);
  deer.ai.think = 400;
  sim.state.queues.effects.push({ target: { kind: 'entity', id: deer.id }, effects: [{ type: 'damage', amount: 5, kind: 'blunt' }], source: null, from: null });
  for (let i = 0; i < 6; i++) sim.step();
  check('a loud blow nearby startles the whole flock up', birds.every(flying), birds.map((b) => b.ai.mode).join(','));
}
for (const cell of [false, true]) {
  const { sim, ctx, birds, top } = perched(cell);
  const fx = X + 3;
  for (let i = 0; i < 10; i++) {
    ctx.matter.set('fire', fx, Y, cell ? Math.floor(top) - 1 : GROUND_Z, 255);
    if (i === 0) for (const b of birds) b.ai.think = 1;
    sim.step();
  }
  check(`fire ${cell ? 'on a cell of the roof' : 'on the ground'} beside them sends them up`, birds.every(flying), birds.map((b) => b.ai.mode).join(','));
}

// ---- Who hunts whom -----------------------------------------------------------------------------
function hunts(ctx: SimContext, hunter: Creature): Entity | undefined {
  const brain = CONTENT.brains[thingDef(CONTENT, hunter.def).brain ?? ''];
  const way = brain?.behaviours.find((b) => b.do === 'hunt');
  if (!brain || !way) return undefined;
  hunter.ai.target = null;
  return attempt(sense(ctx, hunter, brain, false), way) ? (ctx.state.entities.get(hunter.ai.target ?? -1) ?? undefined) : undefined;
}
{
  const { sim, ctx, g } = world();
  const wolf = spawn(ctx, 'wolf', X, Y);
  const bird = spawn(ctx, 'finch', X + 3, Y, g + 6);
  for (const e of [wolf, bird]) e.ai.think = 400;
  sim.step();
  aloft(bird, { x: X + 30, y: Y });
  place(bird, X + 3, Y, g + 6);
  check('a wolf does not chase a bird flying overhead', hunts(ctx, wolf) !== bird);
  place(bird, X + 3, Y, g + 1);
  check('nor one on the wing just above its head (it would only leap at the air)', hunts(ctx, wolf) !== bird);
  bird.actor.aloft = false;
  bird.ai.mode = 'idle';
  place(bird, X + 3, Y, ctx.tiles.ground(X + 3, Y));
  check('but goes for one sat on the ground', hunts(ctx, wolf) === bird);
}
{
  const { sim, ctx } = world();
  const fox = spawn(ctx, 'fox', X, Y);
  const deer = spawn(ctx, 'deer', X + 3, Y);
  for (const e of [fox, deer]) e.ai.think = 400;
  sim.step();
  check('a fox leaves a deer alone (too big)', hunts(ctx, fox) === undefined);
  const hare = spawn(ctx, 'hare', X + 5, Y + 1);
  hare.ai.think = 400;
  sim.step();
  check('but hunts a hare', hunts(ctx, fox) === hare);
  const wolf = spawn(ctx, 'wolf', X - 4, Y);
  wolf.ai.think = 400;
  check('a wolf hunts a fox', hunts(ctx, wolf) === fox || hunts(ctx, wolf) === hare);
}
{
  const { sim, ctx, me } = world();
  const boar = spawn(ctx, 'boar', X, Y);
  boar.ai.think = 400;
  place(me, X + 9, Y, sim.tiles.ground(X + 9, Y));
  sim.step();
  place(me, X + 9, Y, sim.tiles.ground(X + 9, Y));
  check('a boar lets a traveller pass at a distance', hunts(ctx, boar) === undefined);
  place(me, X + 2.5, Y, sim.tiles.ground(X + 2.5, Y));
  check('but charges one that comes close', hunts(ctx, boar) === me);
}
// A wolf that has just made a kill has eaten: for a while it lets the next deer go by (hunt.sated), yet still goes for a player,
// fights back at whatever strikes it, and hunts again once the while is up.
for (const cell of [false, true]) {
  const { sim, ctx, me, g } = world();
  let top = g;
  if (cell) {
    const gz = Math.floor(g) + 2;
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) sim.state.volume.set(X + i, Y + j, gz, CUBE, STONE);
    top = gz + 1;
  }
  const wolf = spawn(ctx, 'wolf', X, Y, top);
  const deer = spawn(ctx, 'deer', X + 3, Y, top);
  for (const e of [wolf, deer]) e.ai.think = 400;
  sim.step();
  const brain = CONTENT.brains[thingDef(CONTENT, wolf.def).brain ?? ''];
  const way = brain.behaviours.find((b) => b.do === 'hunt');
  const where = cell ? '(3D cells)' : '(ground)';
  // Its last prey has just fallen and left the world.
  Object.assign(wolf.ai, { doing: 'hunt', target: 999999 });
  const ate = way ? attempt(sense(ctx, wolf, brain, false), way) : true;
  check(`a wolf that has just made a kill lets a deer go by ${where}`, !ate && wolf.ai.target !== deer.id, `fed until ${wolf.ai.fed}`);
  place(me, X - 4, Y, top);
  const fed = wolf.ai.fed;
  sim.step();
  place(me, X - 4, Y, top);
  check(`but still goes for a player ${where}`, hunts(ctx, wolf) === me);
  place(me, X + 25, Y + 25, sim.tiles.ground(X + 25, Y + 25));
  wolf.actor.lastAttacker = deer.id;
  check(`and fights back at a deer that strikes it ${where}`, hunts(ctx, wolf) === deer);
  wolf.actor.lastAttacker = null;
  sim.state.tick = (fed ?? 0) + 1;
  check(`and hunts again once it has had time to digest ${where}`, hunts(ctx, wolf) === deer && wolf.ai.fed === undefined);
}
// A beast crossing open ground on a line that only grazes a post (a tree trunk, a pillar of 3D cells) steers round it by its whole width.
for (const cell of [false, true]) {
  const { sim, ctx, g } = world();
  const px = X - 10;
  const py = Y + (cell ? 12 : -12);
  if (cell) for (let k = 0; k < 3; k++) sim.state.volume.set(px, py, Math.floor(g) + k, CUBE, STONE);
  else sim.tiles.setKind(px, py, STONE as 0);
  const deer = spawn(ctx, 'deer', px - 4, py + 1.15);
  const goal = { x: px + 5, y: py + 1.15 };
  Object.assign(deer.ai, { mode: 'wander', goal, think: 1e6 });
  delete deer.ai.path;
  let t = 0;
  for (; t < 300 && deer.ai.goal === goal; t++) {
    sim.step();
    deer.ai.think = 1e6;
  }
  const past = deer.pos.x > px + 1.5;
  check(`a deer steers round a post its line only grazes ${cell ? '(3D cells)' : '(ground)'}`, past && t < 200, `${t} ticks, x ${(deer.pos.x - px).toFixed(1)} past the post`);
}
{
  for (const id of ['finch', 'crow', 'fox', 'hare', 'boar']) {
    const d = CONTENT.things[id];
    check(`${id} has a body, a brain and a look`, !!d && !!d.brain && !!CONTENT.brains[d.brain] && !!CONTENT.art[d.sprite ?? '']);
  }
}

console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
if (failed > 0) throw new Error('wildSmoke failed');
