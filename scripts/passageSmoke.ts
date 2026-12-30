// PASSAGES: a stair down is a barrow (stairs into the ground, a square S of hallway, stairs on down); the same hallway stands
// in the underworld, and walking past its middle swaps the realms with the party walking on, unchanged but for the level.
import { Simulation, createState } from '../src/sim';
import { CONTENT } from '../src/content';
import { landOf } from '../src/sim/world/terrain';
import type { SiteLayout } from '../src/sim/world/sites';
import type { Entity, PassageRef } from '../src/types';
import { emptyInput, turnCell } from '../src/types';
import { arena, check, failures, spawner } from './smokeKit';
import { passageWalk } from '../src/sim/world/passageWalk';
import { emptyRealm } from '../src/sim/world/realms';
import { blockRows } from '../src/render/raycaster/terrainLodBuild';
import { BLOCK, type LodBlock } from '../src/render/raycaster/terrainLodPaint';
import { brickNear, freshReach } from '../src/render/gpu/gpuBrickPick';
import { Acoustics } from '../src/audio/acoustics';

const seed = 4242;
const land = landOf(seed);
const sites: SiteLayout[] = [];
for (let y = -3000; y <= 3000; y += 512) for (let x = -3000; x <= 3000; x += 512) for (const t of land.sitesNear(x, y)) if (!sites.includes(t)) sites.push(t);
const ruins = sites.filter((s) => s.kind === 'ruin');
const withBarrow = ruins.filter((s) => s.plan.some((p) => p.id === 'barrow'));
check('ruins raise their stair down as a barrow when there is room', ruins.length > 0 && withBarrow.length >= ruins.length / 2, `${withBarrow.length}/${ruins.length}`);
const site = withBarrow.sort((a, b) => Math.hypot(a.cx, a.cy) - Math.hypot(b.cx, b.cy))[0];
if (!site) throw new Error('no barrow');

const sim = new Simulation(createState(seed));
sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
sim.enqueue({ type: 'join', playerId: 'pal', name: 'Pal' });
sim.step();
const me = sim.state.entities.get(sim.state.players['local'] ?? -1);
const pal = sim.state.entities.get(sim.state.players['pal'] ?? -1);
if (!me || !pal) throw new Error('no players');
const place = (e: Entity, x: number, y: number, z: number): void => {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
  e.vel.x = e.vel.y = e.vz = 0;
};
place(me, site.cx + 0.5, site.cy - 12, sim.tiles.ground(site.cx, site.cy - 12));
place(pal, site.cx + 1.5, site.cy - 12, sim.tiles.ground(site.cx, site.cy - 12));
let seq = 0;
const step = (n: number): void => {
  for (let i = 0; i < n; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(++seq, 0) });
    sim.step();
  }
};
/** Walks me toward (x, y) until the realm changes (or a second and a half goes by). */
const walk = (x: number, y: number): void => {
  const realm = sim.state.realm;
  for (let i = 0; i < 30 && sim.state.realm === realm; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, Math.atan2(y - me.pos.y, x - me.pos.x)), forward: 1 } });
    sim.step();
  }
};
const wayOf = (def: string): Entity | undefined => [...sim.state.entities.values()].find((e) => e.def === def && e.passage);
for (let i = 0; i < 3000 && !wayOf('wayDown'); i += 20) step(20);
const down = wayOf('wayDown');
check('the barrow stands, its way mid-hallway', !!down?.passage);
if (!down?.passage) throw new Error('no way down');
const way: Entity = down;
{
  // The sky's sounds fade as the room closes in, so the hallway must already sound shut in where the realms swap.
  const ears = new Acoustics();
  for (let i = 0; i < 30; i++) ears.update(0.1, way.pos.x, way.pos.y, way.z, sim.matter, false);
  check('the hallway sounds shut in at its way, so the sky is quiet before going below', ears.space().enclosed > 0.8, ears.space().enclosed.toFixed(2));
}
// The ruin's guards are sent off: a hexer's frost on the party would decide these walks, not the stair.
for (const e of [...sim.state.entities.values()]) if (!e.player && CONTENT.things[e.def]?.actor && Math.hypot(e.pos.x - site.cx, e.pos.y - site.cy) < site.radius + 30) sim.state.entities.delete(e.id);
me.status = {};
pal.status = {};

// A delver walks the barrow as a player does: in at the mouth, down the stair and along to its way, where they pass below.
{
  const walk = passageWalk(seed, { x: site.cx, y: site.cy }, land);
  const door = walk?.pts[walk.door];
  check('a delver\'s way through the barrow meets its way down', !!door && Math.hypot(door.x - down.pos.x, door.y - down.pos.y) < 0.3, door ? `${door.x},${door.y} vs ${down.pos.x},${down.pos.y}` : 'none');
  const s = sim.state;
  const start = walk?.pts[0];
  if (walk && start) {
    s.stash['underworld'] = emptyRealm(s.tick);
    const v = spawner(sim).spawn('villager', start.x, start.y, { z: sim.tiles.ground(start.x, start.y), npc: { name: 'Tess', role: 'farmer', home: { ...start }, haunts: { home: { ...start } }, locationId: 0, questId: null, stock: [] } });
    if (v.ai?.likes) v.ai.likes.wander = 0;
    v.errand = { kind: 'delve', stage: 'out', way: [{ ...start }, ...walk.pts, { x: start.x + 300, y: start.y }], start: s.tick, end: s.tick + 99999, next: 1, door: 1 + walk.door };
    let low = v.z;
    for (let i = 0; i < 1200 && s.entities.has(v.id); i++) {
      step(1);
      low = Math.min(low, v.z);
    }
    const gone = Math.hypot(v.pos.x - down.pos.x, v.pos.y - down.pos.y);
    check('a delver walks down the barrow stair and passes below at its way', !s.entities.has(v.id) && gone < 2.5 && Math.abs(low - down.z) < 0.6, `${gone.toFixed(1)} m from the way, lowest ${low.toFixed(2)} of ${down.z}`);
    delete s.stash['underworld'];
    s.entities.delete(v.id);
  }
}
const ref: PassageRef = down.passage;
const P = CONTENT.structures['barrow']?.passage;
if (!P) throw new Error('no recipe');
const at = (r: PassageRef, lx: number, ly: number): [number, number] => {
  const [rx, ry] = turnCell(lx, ly, r.w, r.d, r.rot);
  return [r.x + rx + 0.5, r.y + ry + 0.5];
};
const [d1, d2] = P.down;
const a = d1 + 1;
const [ix, iy] = at(ref, Math.floor(ref.w / 2), a + 1);
check('the ground inside the barrow is sunk well below its lowest floor (the stairs go into the land)', sim.tiles.ground(ix, iy) < ref.z - d1 - d2 - 1, `${sim.tiles.ground(ix, iy).toFixed(1)} vs mouth ${ref.z}`);
const [mx, my] = at(ref, 1, 0);
check('the mouth is open at ground level', sim.state.volume.shapeAt(Math.floor(mx), Math.floor(my), ref.z) === 0 && Math.abs(sim.state.volume.floorBelow(mx, my, ref.z + 1) - ref.z) < 0.3);
{
  // The drawn land (the finest level of the terrain's far blocks) against the walked ground, corner by corner.
  const span = BLOCK;
  const blocks = new Map<string, LodBlock>();
  let worst = 0;
  for (let y = ref.y; y <= ref.y + (ref.rot & 1 ? ref.w : ref.d); y++) for (let x = ref.x; x <= ref.x + (ref.rot & 1 ? ref.d : ref.w); x++) {
    const bx = Math.floor(x / span);
    const by = Math.floor(y / span);
    let b = blocks.get(`${bx},${by}`);
    if (!b) {
      const rows = blockRows(land, 0, bx, by);
      let r = rows.next();
      while (!r.done) r = rows.next();
      b = r.value;
      blocks.set(`${bx},${by}`, b);
    }
    worst = Math.max(worst, Math.abs((b.h[(y - by * span) * (BLOCK + 1) + x - bx * span] ?? 0) - sim.tiles.ground(x, y)));
  }
  check('the land is drawn sunk inside the barrow as it is walked (no ground drawn over the stair)', worst < 0.05, `off by ${worst.toFixed(2)} m`);
}
check('the hallway floor mid-way is a cell floor below the ground', Math.abs(sim.state.volume.floorBelow(down.pos.x, down.pos.y, down.z + 1) - down.z) < 0.05 && down.z === ref.z - d1);

// Sample the hallway's cells (both ends left out), to compare with the twin.
const sample = (v: Simulation['state']['volume'], r: PassageRef): string => {
  const out: number[] = [];
  for (let ly = 2; ly < r.d - 1; ly++) for (let lx = 0; lx < r.w; lx++) for (let lz = -d1 - d2; lz < 0; lz++) {
    const [x, y] = at(r, lx, ly);
    out.push(v.shapeAt(Math.floor(x), Math.floor(y), r.z + lz));
  }
  return out.join(',');
};
const surface = sample(sim.state.volume, ref);

// Walking past the middle: me from the stair's foot, Pal a step behind, both in the hallway.
const [px, py] = at(ref, 2, a);
const [nx, ny] = at(ref, Math.floor(ref.w / 2), a);
place(pal, px, py, way.z);
place(me, px, py, way.z);
const before = { pz: pal.z, z: way.z };
walk(nx + (nx - px), ny + (ny - py));
const mid = { x: me.pos.x, y: me.pos.y };
check('walking past the way takes the party into the underworld', sim.state.realm === 'underworld');
const up = wayOf('wayUp');
const twin = up?.passage;
check('the same barrow stands below, open at its foot', !!twin && twin.x === ref.x && twin.y === ref.y && twin.open === 'bottom');
if (!twin || !up) throw new Error('no twin');
const wayUp: Entity = up;
const below: PassageRef = twin;
const lift = twin.z - ref.z;
check('you walk on where you were, only lifted to the twin level', Math.hypot(mid.x - nx, mid.y - ny) < 1 && Math.abs(me.z - before.z - lift) < 0.3 && Math.hypot(me.vel.x, me.vel.y) > 1, `dz ${(me.z - before.z).toFixed(2)} lift ${lift}`);
check('a friend in the hallway walks on beside you', Math.abs(pal.z - before.pz - lift) < 0.3 && Math.hypot(pal.pos.x - px, pal.pos.y - py) < 0.5);
check('you keep moving through the swap (no stalled tick: last position carries on, lifted)', Math.hypot(me.pos.x - me.prev.x, me.pos.y - me.prev.y) > 0.05 && Math.abs(me.z - me.prevZ) < 0.3);
/** Walks `who` toward (x, y) for n ticks. */
const stride = (who: string, e: Entity, x: number, y: number, n: number): void => {
  for (let i = 0; i < n; i++) {
    sim.enqueue({ type: 'input', playerId: who, input: { ...emptyInput(++seq, Math.atan2(y - e.pos.y, x - e.pos.x)), forward: 1 } });
    sim.step();
  }
};
stride('pal', pal, nx + (nx - px) * 2, ny + (ny - py) * 2, 12);
check('the friend behind you walks on past the way too: the party stays below', sim.state.realm === 'underworld' && Math.hypot(pal.pos.x - px, pal.pos.y - py) > 1.5, `${Math.hypot(pal.pos.x - px, pal.pos.y - py).toFixed(1)} m on`);
place(pal, me.pos.x, me.pos.y, me.z);
{
  const s2 = sample(sim.state.volume, below).split(',');
  const s1 = surface.split(',');
  const diff = s1.map((v, i) => (v === s2[i] ? -1 : i)).filter((i) => i >= 0);
  check('the hallway below is the very same as above', diff.length === 0, `${diff.length} differ, first ${diff.slice(0, 4).map((i) => `${i}:${s1[i]}/${s2[i]}`).join(' ')}`);
}
const [ex, ey] = at(below, ref.w - 2, ref.d);
check('its foot opens onto the underworld floor', !sim.tiles.blocked(ex, ey) && sim.tiles.ground(ex, ey) <= below.z - d1 - d2 + 0.1 && sim.tiles.ground(ex, ey) > below.z - d1 - d2 - 4);
check('no way back is left anywhere but mid-hallway', ![...sim.state.entities.values()].some((e) => e.def === 'ascent' && Math.hypot(e.pos.x - wayUp.pos.x, e.pos.y - wayUp.pos.y) < 20));

{
  const fp = new Set<string>();
  for (let ly = 0; ly < below.d; ly++) for (let lx = 0; lx < below.w; lx++) fp.add(at(below, lx, ly).map(Math.floor).join(','));
  const stuck = [...sim.state.entities.values()].filter((e) => !e.player && !CONTENT.things[e.def]?.actor && CONTENT.things[e.def]?.body.solid && fp.has(`${Math.floor(e.pos.x)},${Math.floor(e.pos.y)}`));
  check('nothing of the underworld stands in the hallway raised there', stuck.length === 0, stuck.map((e) => e.def).join(' '));
}

// Turning back just past the way: crossing it again takes the party back up into the same barrow (never the underworld's stair).
walk(px, py);
check('turning back past the way takes the party up into the same barrow', sim.state.realm === 'overworld' && Math.abs(me.z - way.z) < 0.3, `${sim.state.realm} dz ${(me.z - way.z).toFixed(2)}`);
check('only one way down stands in it', [...sim.state.entities.values()].filter((e) => e.def === 'wayDown' && e.passage?.x === ref.x).length === 1);

// Not all near: the way does not take you, and turning back keeps you on the surface (never into the twin's shut end below).
{
  const [fx, fy] = at(ref, 1, -6);
  place(pal, fx, fy, sim.tiles.ground(fx, fy));
  place(me, px, py, way.z);
  walk(nx + (nx - px), ny + (ny - py));
  const stayed = sim.state.realm === 'overworld';
  walk(px, py);
  check('a friend far off: walking past the way leaves you on the surface, and so does turning back', stayed && sim.state.realm === 'overworld' && Math.abs(me.z - way.z) < 0.3, sim.state.realm);
  // From up at the mouth (outside the hallway), the friend is set down a step past the way below, on the side you arrive on.
  const [ox, oy] = at(ref, 1, -1);
  place(pal, ox, oy, sim.tiles.ground(ox, oy));
  place(me, px, py, way.z);
  walk(nx + (nx - px), ny + (ny - py));
  const w2 = wayOf('wayUp');
  const behind = w2 ? (pal.pos.x - w2.pos.x) * Math.cos(w2.angle) + (pal.pos.y - w2.pos.y) * Math.sin(w2.angle) : 0;
  check('a friend from outside the hallway is set down below beside the way, on your side of it, on its floor', sim.state.realm === 'underworld' && !!w2 && behind < -0.5 && Math.abs(sim.state.volume.floorBelow(pal.pos.x, pal.pos.y, pal.z + 1) - w2.z) < 0.1, `${behind.toFixed(2)} m`);
  stride('pal', pal, pal.pos.x - Math.cos(w2?.angle ?? 0) * 3, pal.pos.y - Math.sin(w2?.angle ?? 0) * 3, 20);
  check('and walking on from there keeps the party below', sim.state.realm === 'underworld');
  place(pal, me.pos.x, me.pos.y, me.z);
  walk(px, py);
}

// Two of the party crowded against the hallway wall are pushed apart along it, never into it (and so never up onto it).
{
  const [wx, wy] = at(ref, 1, a);
  const [sx, sy] = at(ref, 0, a);
  const ux = sx - wx;
  const uy = sy - wy;
  place(me, wx + ux * 0.1, wy + uy * 0.1, way.z);
  // Pal keeps pressing in from the hallway side (as a crowd does), tick after tick.
  for (let i = 0; i < 10; i++) {
    place(pal, me.pos.x - ux * 0.05, me.pos.y - uy * 0.05, me.z);
    step(1);
  }
  const v = sim.state.volume;
  const clear = (e: Entity): boolean => Math.abs(e.z - way.z) < 0.3 && !v.solidBetween(e.pos.x, e.pos.y, e.z + 0.6, e.z + 1.6);
  check('two crowded against the hallway wall are pushed apart along it, never into or onto it', clear(me) && clear(pal), `z ${me.z.toFixed(2)} / ${pal.z.toFixed(2)} of ${way.z}`);
}

// The whole way on foot: in at the mouth, down the stair, along the hallway and past its middle.
{
  const [ox, oy] = at(ref, 1, -2);
  // The ruin's fire plates by the mouth are cleared: this walk is about the stair, and a plate's timing would decide it.
  for (const e of [...sim.state.entities.values()]) if (CONTENT.things[e.def]?.contact && Math.hypot(e.pos.x - ox, e.pos.y - oy) < 12) sim.state.entities.delete(e.id);
  place(me, ox + 0.5, oy, sim.tiles.ground(ox + 0.5, oy));
  place(pal, ox + 0.5, oy, sim.tiles.ground(ox + 0.5, oy));
  const [fx, fy] = at(ref, 1, a);
  const go = (x: number, y: number, n: number): void => {
    for (let i = 0; i < n && sim.state.realm === 'overworld'; i++) {
      sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, Math.atan2(y - me.pos.y, x - me.pos.x)), forward: 1 } });
      sim.step();
      pal.pos.x = pal.prev.x = me.pos.x;
      pal.pos.y = pal.prev.y = me.pos.y;
      pal.z = pal.prevZ = me.z;
    }
  };
  go(fx + 0.5, fy, 80);
  const foot = me.z;
  go(nx + (nx - fx) * 2, ny + (ny - fy) * 2, 80);
  check('you can walk in at the mouth, down the stair and through to the underworld', sim.state.realm === 'underworld' && Math.abs(foot - way.z) < 0.4, `reached ${foot.toFixed(2)} of ${way.z}`);
  // On along the hallway, down its second stair and out of its foot into the underworld, then all the way back up.
  const mid2 = (lx: number, ly: number): [number, number] => {
    const [x1, y1] = at(below, lx, ly);
    const [x2, y2] = at(below, lx + 1, ly);
    return [(x1 + x2) / 2, (y1 + y2) / 2];
  };
  const x3 = ref.w - 1 - P.width;
  const route = (pts: [number, number][], realm: string): void => {
    for (const [x, y] of pts) {
      for (let i = 0; i < 120 && sim.state.realm === realm && Math.hypot(x - me.pos.x, y - me.pos.y) > 0.3; i++) {
        sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, Math.atan2(y - me.pos.y, x - me.pos.x)), forward: 1 } });
        sim.step();
      }
    }
  };
  // Pal waits in the hallway a step short of the way (the party only goes when all are near it).
  place(pal, wayUp.pos.x - Math.cos(wayUp.angle) * 0.6, wayUp.pos.y - Math.sin(wayUp.angle) * 0.6, wayUp.z);
  // Just out of the foot (the twin keeps that clear; further on, the realm's own rubble may lie).
  route([mid2(x3, a), mid2(x3, ref.d - 2), mid2(x3, ref.d + 1)], 'underworld');
  const [ox2, oy2] = mid2(x3, ref.d + 1);
  check('you walk out of its foot into the underworld', sim.state.realm === 'underworld' && Math.hypot(me.pos.x - ox2, me.pos.y - oy2) < 0.5 && me.z < below.z - d1 - d2 + 0.6, `${Math.hypot(me.pos.x - ox2, me.pos.y - oy2).toFixed(1)} m short, z ${me.z.toFixed(2)}`);
  {
    // Back below, the whole realm is swapped in at once: the graphics card copies the bricks nearest you first, not in stored order.
    const eye = { x: me.pos.x, y: me.pos.y, z: me.z + 1.6 };
    const [gx0, gy0] = [(Math.floor(eye.x) >> 4) - 11, (Math.floor(eye.y) >> 4) - 11];
    const bricks = sim.state.volume.bricks;
    const reach = freshReach(bricks, () => false, eye, gx0, gy0, 170, 16);
    const near = [...bricks.values()].map((b) => brickNear(b, eye, gx0, gy0, 170)).filter((d) => d >= 0);
    check('swapped in, the bricks round you are copied first (nearest first, not stored order)', near.length > 16 && near.filter((d) => d <= 64).every((d) => d <= reach), `${near.length} in reach`);
  }
  route([mid2(x3, ref.d - 2), mid2(x3, a), mid2(1, a)], 'underworld');
  check('and walk back in, up its stair and past the way to the surface', sim.state.realm === 'overworld' && Math.abs(me.z - way.z) < 0.4, `${sim.state.realm} z ${me.z.toFixed(2)} of ${way.z}`);
}

// On plain ground a walk-in way takes the party just the same (no passage: set down round the spot).
{
  arena(sim, me);
  const g = sim.tiles.ground(me.pos.x, me.pos.y);
  place(pal, me.pos.x - 1, me.pos.y + 1, g);
  const bare = spawner(sim).spawn('wayDown', me.pos.x + 3, me.pos.y, { z: sim.tiles.ground(me.pos.x + 3, me.pos.y) });
  walk(bare.pos.x + 2, bare.pos.y);
  check('a walk-in way on bare ground takes the party too', sim.state.realm === 'underworld');
}
if (failures() > 0) throw new Error(`${failures()} failed`);
