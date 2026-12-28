// Townsfolk: they find their way round walls and in through doors (ground and 3D cells), keep routines, and answer "where is" topics.
import { talkGroups } from '../src/content/talkGroups';
import { CUBE, STONE, check, failures, flatten, gz, run, world } from './matterKit';
import { siteInRegion } from '../src/sim/world/sites';
import { spawner } from './smokeKit';
import { CONTENT, hauntNow } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import { findPath, walkable } from '../src/sim/ai/paths';
import { buildStructure } from '../src/sim/structures';
import { makeRng } from '../src/sim/simState';
import type { Entity, NpcData, SimContext } from '../src/types';
import { GROUND_Z, shapeByte } from '../src/types';

const { sim, me } = world();
const s = sim.state;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const { spawn } = spawner(sim);
const X = 6400;
const Y = 7300; // open ground (a megacity now spreads near 7300,7300)
flatten(sim, X, Y, 30, tileCode('grass'));
me.pos.x = X + 20;
me.pos.y = Y + 20;
// The tester only stands and watches: nothing may hurt or hunt them, or a wolf that downs them sends them home far
// away (the ground here unloads) and the later checks fail for no reason of their own.
for (const cheat of ['god', 'unseen'] as const) sim.enqueue({ type: 'cheat', playerId: 'local', cheat, value: null as never });
run(sim, 1);
const folk = (x: number, y: number, npc: Partial<NpcData>): Entity =>
  spawn('villager', x, y, { npc: { name: 'Tess', role: 'farmer', home: { x, y }, haunts: {}, locationId: 999, questId: null, stock: [], ...npc } });
/** Closest the watched walker came to its goal in the last `calm` (once there, folk may potter off a few steps). */
let near = Infinity;
/** Steps the world with the night's roaming beasts sent away: this is about finding the way, not about wolves. */
const calm = (ticks: number, who?: Entity, goal?: { x: number; y: number }): void => {
  near = Infinity;
  for (let t = 0; t < ticks; t++) {
    run(sim, 1);
    if (who && goal) near = Math.min(near, Math.hypot(who.pos.x - goal.x, who.pos.y - goal.y));
    if (t % 10 === 0) for (const o of [...s.entities.values()]) if (o.ai && !o.npc && !o.player) s.entities.delete(o.id);
  }
};
const at = (e: Entity, p: { x: number; y: number }, r: number): boolean => Math.hypot(e.pos.x - p.x, e.pos.y - p.y) < r;

// ---- On the ground: a U of wall tiles, the goal inside, the walker outside its closed end. ----
{
  const wall = tileCode('stoneWall');
  const gx = X - 12;
  const gy = Y;
  for (let i = -4; i <= 4; i++) {
    sim.tiles.setKind(gx + i, gy - 4, wall);
    sim.tiles.setKind(gx - 4, gy + i, wall);
    sim.tiles.setKind(gx + 4, gy + i, wall);
  }
  const goal = { x: gx + 0.5, y: gy + 0.5 };
  const path = findPath(ctx, { x: gx + 0.5, y: gy - 9.5 }, goal, gz(sim, gx, gy));
  check('a way is found round a wall of tiles', !!path && path.length > 1, `${path?.length ?? 0} waypoints`);
  s.weather.time = 0.9;
  const v = folk(gx + 0.5, gy - 9.5, { home: goal, haunts: { home: goal } });
  calm(20 * 30, v, goal);
  check('a villager walks round the wall to get home', near <= 1.8, `came within ${near.toFixed(1)} m`);
}

// ---- In the 3D layer: home is inside a stone pen open on one side; the walker starts behind it and must go round. ----
{
  const px = X + 8;
  const py = Y;
  for (let i = -3; i <= 3; i++) {
    for (const [cx, cy] of [[px + i, py + 3], [px - 3, py + i], [px + 3, py + i]] as const) {
      const z0 = gz(sim, cx, cy);
      for (let z = z0; z <= z0 + 2; z++) s.volume.set(cx, cy, z, CUBE, STONE);
    }
  }
  const home = { x: px + 0.5, y: py + 0.5 };
  const back = { x: px + 0.5, y: py + 7.5 };
  const z = sim.tiles.ground(px, py);
  check('cells of a wall are not walkable, the pen inside is', Number.isNaN(walkable(ctx, px, py + 3, z)) && !Number.isNaN(walkable(ctx, px, py, z)));
  const v = folk(back.x, back.y, { home, haunts: { home } });
  s.weather.time = 0.9;
  calm(20 * 30, v, home);
  check('from behind the pen, a villager goes round the 3D walls and in', near <= 1.8, `came within ${near.toFixed(1)} m`);
  // In the morning they come back out to the place their role names.
  const field = { x: px + 0.5, y: py - 12 };
  if (v.npc) v.npc.haunts['edge'] = v.npc.haunts['square'] = field;
  s.weather.time = 0.3;
  calm(20 * 30);
  check('by day they leave home for their work place', at(v, field, 4.5), `${Math.hypot(v.pos.x - field.x, v.pos.y - field.y).toFixed(1)} m off`);
}

// ---- Held fast: a walker pressed against a wall it has no way round plans again; a far goal is walked in stages. ----
{
  for (const layer of ['ground', '3D'] as const) {
    const wx = X - 18;
    const wy = layer === 'ground' ? Y + 20 : Y - 20;
    for (let j = -9; j <= 9; j++) {
      if (layer === 'ground') sim.tiles.setKind(wx, wy + j, tileCode('stoneWall') as 0);
      else for (let k = 0; k < 3; k++) s.volume.set(wx, wy + j, gz(sim, wx, wy + j) + k, CUBE, STONE);
    }
    const v = folk(wx - 2.5, wy + 0.5, {});
    const ai = v.ai!;
    const goal = { x: wx + 8.5, y: wy + 0.5 };
    Object.assign(ai, { mode: 'goto', doing: 'routine', goal, think: 1e6 });
    delete ai.path;
    let replanned = false;
    for (let t = 0; t < 100 && !replanned; t++) {
      run(sim, 1);
      // Only the wall may hold it: beasts wandering in from the land around are kept out.
      for (const o of [...s.entities.values()]) if (o.actor && !o.npc && !o.player && Math.hypot(o.pos.x - wx, o.pos.y - wy) < 80) s.entities.delete(o.id);
      replanned = ai.goal !== goal;
    }
    check(`${layer}: a walker held fast against a wall (no way found) gives up that line and thinks again`, replanned);
    s.entities.delete(v.id);
  }
  // A routine spot a few steps off that cannot be reached (walled in): it waits beside it instead of pressing at the wall.
  for (const layer of ['ground', '3D'] as const) {
    const bx = X - 30;
    const by = layer === 'ground' ? Y + 34 : Y - 34;
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== 2) continue;
        if (layer === 'ground') sim.tiles.setKind(bx + i, by + j, tileCode('stoneWall') as 0);
        else for (let k = 0; k < 3; k++) s.volume.set(bx + i, by + j, gz(sim, bx + i, by + j) + k, CUBE, STONE);
      }
    }
    const spot = { x: bx + 0.5, y: by + 0.5 };
    const v = folk(bx - 4.5, by + 0.5, { role: 'farmer', haunts: { home: spot, square: spot, tavern: spot, smithy: spot } });
    let pushing = 0;
    for (let t = 0; t < 600; t++) {
      run(sim, 1);
      if (v.ai?.mode === 'goto' && v.ai.doing !== 'heed' && Math.hypot(spot.x - v.pos.x, spot.y - v.pos.y) < 6) pushing++;
    }
    check(`${layer}: a walker kept from a near spot it cannot reach waits beside it instead of pressing on`, pushing < 150, `${pushing} of 600 ticks pressing`);
    s.entities.delete(v.id);
  }
  const far = { x: X + 230, y: Y + 6 };
  const way = findPath(ctx, { x: X + 0.5, y: Y + 0.5 }, far, sim.tiles.ground(X, Y));
  const end = way?.[way.length - 1];
  check('a goal further than one search reaches is walked in stages (a way that heads there)', !!end && Math.hypot(far.x - end.x, far.y - end.y) < 230 - 40, end ? `${Math.hypot(far.x - end.x, far.y - end.y).toFixed(0)} m left` : 'no way');
}

// ---- Routines: the role's own list by day part; rain sends folk in. ----
{
  const v = folk(X, Y + 12, { role: 'smith', haunts: { home: { x: X, y: Y }, smithy: { x: X + 1, y: Y }, tavern: { x: X + 2, y: Y }, square: { x: X + 3, y: Y } } });
  s.weather.time = 0.3;
  check('a smith spends the morning at the smithy', hauntNow(CONTENT, s, v) === 'smithy', hauntNow(CONTENT, s, v));
  s.weather.time = 0.9;
  check('and the night at home', hauntNow(CONTENT, s, v) === 'home');
  s.weather.time = 0.3;
  const tr = folk(X, Y + 14, { role: 'trader', haunts: { home: { x: X, y: Y }, tavern: { x: X + 2, y: Y }, square: { x: X + 3, y: Y } } });
  const calm = hauntNow(CONTENT, s, tr);
  s.ledger = { books: { ...(s.ledger?.books ?? {}), [tr.npc?.locationId ?? 0]: { safety: 0.2, standing: {}, empty: [], log: [], kept: 0 } } };
  const shaken = hauntNow(CONTENT, s, tr);
  delete s.ledger.books[tr.npc?.locationId ?? 0];
  check('a town shaken by raids or killings keeps indoors by day', calm === 'square' && (shaken === 'tavern' || shaken === 'home'), `${calm} -> ${shaken}`);
  const days = new Set<string>();
  const t = folk(X, Y + 13, { role: 'farmer', haunts: { home: { x: X, y: Y }, tavern: { x: X + 2, y: Y }, square: { x: X + 3, y: Y } } });
  s.weather.time = 0.75;
  for (let d = 0; d < 12; d++) {
    s.weather.day = d;
    days.add(hauntNow(CONTENT, s, t));
  }
  check('evenings differ from day to day', days.size > 1, [...days].join(','));
}

// ---- Talk: "Where is..." a place and a person, Daggerfall style. ----
{
  const out = { x: X - 12.5, y: Y - 5.5 };
  s.locations.push({ id: 999, kind: 'village', name: 'Testford', pos: { x: X, y: Y }, radius: 30, discovered: true, populated: true, landmarks: { tavern: out, square: { x: X, y: Y + 10 } } });
  const a = folk(X + 20, Y + 22, { name: 'Bram', role: 'smith', haunts: { home: { x: X + 20, y: Y + 22 } } });
  folk(X - 10, Y + 22, { name: 'Wren', haunts: { home: { x: X - 10, y: Y + 22 } } });
  s.weather.time = 0.3;
  me.pos.x = X + 21;
  me.pos.y = Y + 22;
  me.actor!.sheet.skills.charisma.level = 10;
  s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: a.id });
  run(sim, 1);
  const pick = (action: string): void => {
    const i = me.player?.dialogue?.options.findIndex((o) => o.action === action) ?? -1;
    run(sim, 1, () => ({ choice: i }));
  };
  pick('where');
  const opts = me.player?.dialogue?.options.map((o) => o.label).join('|') ?? '';
  check('"Where is..." lists the places of the town', opts.includes('tavern') && opts.includes('square'), opts);
  pick('place');
  const said = me.player?.dialogue?.text ?? '';
  check('and the answer gives a direction and a distance', /(north|south|east|west)/.test(said), said);
  const first = me.player?.dialogue?.options.find((o) => o.action === 'person')?.label.split(' ')[0] ?? '?';
  pick('person');
  const who = me.player?.dialogue?.text ?? '';
  check('asking after someone tells where they are at this hour', who.includes(first) && /(north|south|east|west)/.test(who), who);
  const shown = talkGroups(me.player?.dialogue?.options ?? []);
  check('the window shows every answer once: places, then people, the way back last', shown.map((g) => g.id).join() === 'places,people,out' && shown.flatMap((g) => g.at).length === me.player?.dialogue?.options.length, shown.map((g) => `${g.id} ${g.at.join()}`).join(' | '));
  pick('back');
  pick('about');
  pick('self');
  check('asked about themselves, they talk about their trade', (me.player?.dialogue?.text ?? '').startsWith(CONTENT.roles['smith']?.about ?? '?'), me.player?.dialogue?.text);
}

// ---- A real village from the game's start: folk begin at home and their routines reach the buildings it has. ----
{
  const real = world();
  const rs = real.sim.state;
  // The start may lie away from any village (spawns keep off water): walk to the nearest one first.
  if (!rs.locations.some((l) => l.kind === 'village')) {
    let best: { x: number; y: number } | null = null;
    for (let ry = -8; ry <= 8; ry++) for (let rx = -8; rx <= 8; rx++) {
      const v = siteInRegion(rs.seed, rx, ry, (x, y) => real.sim.terrain.rawGround(x, y, 3));
      if (v?.kind === 'village' && (!best || Math.hypot(v.cx - real.me.pos.x, v.cy - real.me.pos.y) < Math.hypot(best.x - real.me.pos.x, best.y - real.me.pos.y))) best = { x: v.cx, y: v.cy };
    }
    if (best) {
      real.me.pos.x = real.me.prev.x = best.x + 3;
      real.me.pos.y = real.me.prev.y = best.y + 3;
      run(real.sim, 5);
    }
  }
  const town = rs.locations.filter((l) => l.kind === 'village').sort((a, b) => Math.hypot(a.pos.x - real.me.pos.x, a.pos.y - real.me.pos.y) - Math.hypot(b.pos.x - real.me.pos.x, b.pos.y - real.me.pos.y))[0];
  if (town) {
    real.me.pos.x = town.pos.x + 3;
    real.me.pos.y = town.pos.y + 3;
    run(real.sim, 40);
    // The watch (guards) walks its rounds from the first moment; everyone else starts at home.
    const folk = [...rs.entities.values()].filter((e) => e.npc?.locationId === town.id && e.def !== 'guard');
    check('real village: townsfolk start at their homes, not all in the square', folk.length > 0 && folk.every((e) => Math.hypot(e.pos.x - e.npc!.home.x, e.pos.y - e.npc!.home.y) < 5), `${folk.length} folk`);
    const smiths = folk.filter((e) => e.npc!.role === 'smith');
    check('real village: its smith has a smithy to work in (non-dwellings count too)', smiths.length === 0 || smiths.some((e) => 'smithy' in e.npc!.haunts), smiths.map((e) => Object.keys(e.npc!.haunts).join('/')).join(' '));
    // Night in the middle of the village: roaming wolves keep to the wilds (habitat `clear`).
    rs.weather.time = 0.95;
    const was = new Set([...rs.entities.values()].filter((e) => e.def === 'wolf').map((e) => e.id));
    run(real.sim, 400);
    const wolves = [...rs.entities.values()].filter((e) => e.def === 'wolf' && !was.has(e.id) && Math.hypot(e.pos.x - town.pos.x, e.pos.y - town.pos.y) < town.radius);
    check('real village: no wolves turn up inside it at night', wolves.length === 0, `${wolves.length} wolves`);
  } else check('real village found near the start', false);
}

// ---- Stairs: a flight of stair blocks (two half-metre treads each, a metre a block) up to a platform: folk climb it as a player does. ----
{
  const x0 = X - 22;
  const y0 = Y + 10;
  const z0 = gz(sim, x0, y0);
  const stair = shapeByte(shapeId('stair'), 0);
  for (let w = -1; w <= 1; w++) {
    for (let k = 0; k < 3; k++) {
      for (let z = z0; z < z0 + k; z++) s.volume.set(x0 + k, y0 + w, z, CUBE, STONE);
      s.volume.set(x0 + k, y0 + w, z0 + k, stair, STONE);
    }
    for (let k = 3; k < 7; k++) for (let z = z0; z < z0 + 3; z++) s.volume.set(x0 + k, y0 + w, z, CUBE, STONE);
  }
  const top = { x: x0 + 5.5, y: y0 + 0.5 };
  const via = findPath(ctx, { x: x0 - 3.5, y: y0 + 0.5 }, top, z0);
  const last = via?.[via.length - 1];
  check('stairs: a way is found up a flight of stair blocks', !!last && Math.hypot(last.x - top.x, last.y - top.y) < 1, JSON.stringify(last));
  s.weather.time = 0.9;
  const v = folk(x0 - 3.5, y0 + 0.5, { home: top, haunts: { home: top } });
  let high = -Infinity;
  near = Infinity;
  for (let t = 0; t < 20 * 30; t++) {
    calm(1);
    high = Math.max(high, v.z);
    near = Math.min(near, Math.hypot(v.pos.x - top.x, v.pos.y - top.y));
  }
  check('stairs: a villager climbs them to get home', near <= 1.8 && high > z0 + 2.5, `came within ${near.toFixed(1)} m, rose to ${(high - z0).toFixed(1)} m`);
}

// ---- Doors: folk open a shut door in their way and shut it behind them (a door tile, then a house's leaf in the 3D layer). ----
{
  const wall = tileCode('stoneWall');
  const bx = X;
  const by = Y - 16;
  for (let i = -3; i <= 3; i++) {
    for (const [cx, cy] of [[bx + i, by - 3], [bx + i, by + 3], [bx - 3, by + i], [bx + 3, by + i]] as const) sim.tiles.setKind(cx, cy, wall);
  }
  sim.tiles.setKind(bx, by - 3, tileCode('door'));
  const home = { x: bx + 0.5, y: by + 0.5 };
  s.weather.time = 0.9;
  const via = findPath(ctx, { x: bx + 0.5, y: by - 9.5 }, home, gz(sim, bx, by));
  const last = via?.[via.length - 1];
  check('ground: a way is found in through a shut door tile (not just up to it)', !!last && Math.hypot(last.x - home.x, last.y - home.y) < 1, JSON.stringify(last));
  const v = folk(bx + 0.5, by - 9.5, { home, haunts: { home } });
  // Once home they may potter back out later, so "behind them" is the door seen shut while they are inside.
  let best = Infinity;
  let shut = false;
  for (let t = 0; t < 20 * 30; t++) {
    calm(1, v, home);
    best = Math.min(best, near);
    if (best <= 1.8 && v.pos.y > by - 2.4 && ctx.matter.doorOpen(bx, by - 3, GROUND_Z) === false) shut = true;
  }
  near = best;
  check('ground: a villager opens a door tile to get home', near <= 1.8, `came within ${near.toFixed(1)} m`);
  check('ground: and shuts it behind them', shut);

  const def = CONTENT.structures['cottage'];
  if (!def) throw new Error('no cottage');
  const r = buildStructure(def, s.volume, { x: X - 12, y: Y + 16, rot: 0, ground: (x, y) => sim.tiles.ground(x, y) }, makeRng({ rng: 3 }));
  const inside = { x: r.home.x + 0.5, y: r.home.y + 0.5 };
  const w = folk(r.door.outX + 0.5, r.door.outY - 4.5, { home: inside, haunts: { home: inside } });
  calm(20 * 40, w, inside);
  check('3D: a villager opens a house door to get in', near <= 1.8, `came within ${near.toFixed(1)} m`);
  check('3D: and shuts it behind them', ctx.matter.doorOpen(r.door.outX, r.door.outY + 1, r.floor) === false);
  const sx = X - 14;
  const sy = Y - 14;
  // A step with its high side to a wall, as before a house door; the way runs along the wall.
  const pave = gz(sim, sx, sy) + 2;
  for (let i = -5; i <= 6; i++) for (let j = 0; j <= 4; j++) s.volume.set(sx + i, sy + j, pave - 1, CUBE, STONE);
  for (let i = -5; i <= 6; i++) for (let z = 0; z < 3; z++) s.volume.set(sx + i, sy - 1, pave + z, CUBE, STONE);
  s.volume.set(sx, sy, pave, shapeByte(shapeId('stair'), 3), STONE);
  const from = { x: sx - 3.5, y: sy + 0.5 };
  const past = [from, ...(findPath(ctx, from, { x: sx + 4.5, y: sy + 0.5 }, pave) ?? [])];
  const crossed = past.slice(1).some((q, i) => {
    const o = past[i] ?? q;
    return Array.from({ length: 41 }, (_, k) => k / 40).some((t) => Math.floor(o.x + (q.x - o.x) * t) === sx && Math.floor(o.y + (q.y - o.y) * t) === sy);
  });
  check('3D: going along a house, they go round its doorstep', past.length > 1 && !crossed, JSON.stringify(past));
}

console.log(failures() === 0 ? 'townSmoke: all passed' : `townSmoke: ${failures()} failed`);
if (failures() > 0) (globalThis as unknown as { process: { exit: (n: number) => void } }).process.exit(1);
