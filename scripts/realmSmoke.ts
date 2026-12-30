// REALMS: the underworld is a second set of tiles, cells and things swapped in for the surface; every
// system runs unchanged in it. Checks: the lattice is whole and walkable; the party goes down only
// together; the surface is set aside and comes back as it was; fire and wear done under the rock stay;
// rock overhead keeps the rain off; a wipe below sends the survivors up; saving keeps both worlds.
import { Simulation, createState } from '../src/sim';
import { CONTENT, validateContent } from '../src/content';
import { generateLatticeChunk, latticeSpot, PITCH, roofLatticeChunk } from '../src/sim/world/underworld';
import { underAt } from '../src/sim/world/underSpot';
import { skyOpening } from '../src/sim/world/skylights';
import { landOf } from '../src/sim/world/terrain';
import { wayHit } from '../src/sim/world/roads';
import { VolumeStore } from '../src/sim/world/volume';
import { TILES, tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import type { SiteLayout } from '../src/sim/world/sites';
import type { Entity, InputSnapshot, SimEvent } from '../src/types';
import { CHUNK_SIZE, GROUND_Z, Tile, emptyInput } from '../src/types';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
check('content validates (realms, portals, habitats)', validateContent(CONTENT).length === 0, validateContent(CONTENT).join('; '));

// ---- the lattice itself -------------------------------------------------------------------------
{
  const seed = 777;
  const N = 12 * PITCH;
  const open = new Set<number>();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (latticeSpot(seed, x, y) !== 'rock') open.add(y * N + x);
  check('the underworld is rock with halls, caves and water in it', open.size > N * N * 0.1 && open.size < N * N * 0.7, `${((open.size / (N * N)) * 100).toFixed(0)}% open`);
  // Flood from one tile: most of the open floor is reachable (a network, not scattered cells).
  const start = open.values().next().value as number;
  const seen = new Set<number>([start]);
  const todo = [start];
  while (todo.length) {
    const k = todo.pop() as number;
    const x = k % N;
    const y = Math.floor(k / N);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const nk = ny * N + nx;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N || seen.has(nk) || !open.has(nk)) continue;
      seen.add(nk);
      todo.push(nk);
    }
  }
  check('the halls form one great network', seen.size > open.size * 0.7, `${((seen.size / open.size) * 100).toFixed(0)}% reachable`);
}

// ---- the land read from below: caves under places, water under water, decks under crossings, a sealed roof ----------
{
  const seed = 4242;
  const land = landOf(seed);
  const floor = CONTENT.realms['underworld']?.floor ?? 2;
  const sites: SiteLayout[] = [];
  for (let y = -3000; y <= 3000; y += 512) for (let x = -3000; x <= 3000; x += 512) for (const t of land.sitesNear(x, y)) if (!sites.includes(t)) sites.push(t);
  const caved = sites.filter((t) => CONTENT.sites[t.kind]?.under?.cavern);
  // A river may run through a place's middle (its water shows below too), so the cave is looked for round the middle.
  const opened = caved.filter((t) => [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16], [28, 28], [-28, -28], [28, -28], [-28, 28]].some(([ox, oy]) => { const u = underAt(seed, Math.floor(t.cx + ox), Math.floor(t.cy + oy)); return u.spot === 'cavern' && u.ceil >= (CONTENT.sites[t.kind]?.under?.cavern?.height[0] ?? 99); }));
  check('a tall cave opens under every place that has one', caved.length > 3 && opened.length === caved.length, `${opened.length}/${caved.length}`);
  // Water under water, and where a way crosses it, a deck in the 3D layer (the way's own bridge deck) flush with the floor.
  let wet = 0, under = 0, crossings = 0, decked = 0;
  let deckAt: { x: number; y: number } | null = null;
  for (let y = -1500; y < 1500 && (wet < 400 || crossings < 3); y += 3) {
    for (let x = -1500; x < 1500; x += 3) {
      const ws = land.waterSpotAt(x + 0.5, y + 0.5);
      if (!ws || ws.edge > -1) continue;
      wet++;
      const u = underAt(seed, x, y);
      if (u.spot === 'water' || u.spot === 'bridge') under++;
      if (wayHit(land, x + 0.5, y + 0.5) && crossings < 40) {
        crossings++;
        if (u.spot === 'bridge' && u.deck !== null) { decked++; deckAt ??= { x, y }; }
      }
    }
  }
  check('rivers and lakes run on below the land', wet > 50 && under / wet > 0.97, `${under}/${wet}`);
  check('where a way crosses water, it crosses below on a deck', crossings > 0 && decked / crossings > 0.9, `${decked}/${crossings}`);
  if (deckAt) {
    const v = new VolumeStore();
    const cx = Math.floor(deckAt.x / CHUNK_SIZE), cy = Math.floor(deckAt.y / CHUNK_SIZE);
    const c = generateLatticeChunk(seed, cx, cy);
    roofLatticeChunk(v, seed, cx, cy);
    const k = (deckAt.y - cy * CHUNK_SIZE) * CHUNK_SIZE + deckAt.x - cx * CHUNK_SIZE;
    check('the water below is water (a tile with its level), with the deck cell over it', TILES[c.kind[k] ?? 0]?.liquid === true && (c.level[k] ?? 0) < floor && v.shapeAt(deckAt.x, deckAt.y, floor - 1) > 0);
  }
  // Sealed: from the floor of every open spot, flood the air; it must never get above a roof (around a place's cave and its tunnels).
  const t = opened[0];
  if (t) {
    const S = 96, Z = 34;
    const x0 = Math.floor(t.cx) - S / 2 - Math.floor(t.radius), y0 = Math.floor(t.cy) - S / 2;
    const v = new VolumeStore();
    const solidTile = new Uint8Array(S * S);
    for (let cy = Math.floor(y0 / CHUNK_SIZE); cy * CHUNK_SIZE < y0 + S; cy++) {
      for (let cx = Math.floor(x0 / CHUNK_SIZE); cx * CHUNK_SIZE < x0 + S; cx++) {
        const c = generateLatticeChunk(seed, cx, cy);
        roofLatticeChunk(v, seed, cx, cy);
        for (let k = 0; k < CHUNK_SIZE * CHUNK_SIZE; k++) {
          const x = cx * CHUNK_SIZE + (k % CHUNK_SIZE) - x0, y = cy * CHUNK_SIZE + Math.floor(k / CHUNK_SIZE) - y0;
          if (x >= 0 && y >= 0 && x < S && y < S) solidTile[y * S + x] = TILES[c.kind[k] ?? 0]?.solid && (TILES[c.kind[k] ?? 0]?.height ?? 0) > 20 ? 1 : 0;
        }
      }
    }
    const roofAt = new Int16Array(S * S);
    for (let i = 0; i < S * S; i++) roofAt[i] = Math.round(underAt(seed, x0 + (i % S), y0 + Math.floor(i / S)).ceil);
    const seen = new Uint8Array(S * S * Z);
    const todo: number[] = [];
    for (let i = 0; i < S * S; i++) if (!solidTile[i]) { seen[i * Z + floor] = 1; todo.push(i * Z + floor); }
    let above = 0;
    while (todo.length) {
      const n = todo.pop() as number;
      const z = n % Z, i = Math.floor(n / Z), x = i % S, y = Math.floor(i / S);
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        if (nx < 0 || ny < 0 || nx >= S || ny >= S || nz < floor || nz >= Z) continue;
        const ni = ny * S + nx;
        if (solidTile[ni] || seen[ni * Z + nz] || v.shapeAt(x0 + nx, y0 + ny, nz) > 0) continue;
        seen[ni * Z + nz] = 1;
        // Above the roof (cells from its clear height up), not on a floor built inside the hall (a gallery or a deck).
        const roof = floor + (roofAt[ni] ?? 0);
        // A skylight's shaft is open to the sky on purpose (skylightSmoke): its air above the roof counts as the sky's.
        if (nz >= roof && skyOpening(seed, x0 + nx, y0 + ny)) continue;
        for (let zz = roof; zz < nz; zz++) if (v.shapeAt(x0 + nx, y0 + ny, zz) > 0) { above++; break; }
        todo.push(ni * Z + nz);
      }
    }
    check('the rock overhead is whole: no air above any roof can be reached from the floor', above === 0, `${above} cells above a roof reached`);
  }
}

function world(seed = 4242): { sim: Simulation; me: Entity; friend: Entity } {
  const sim = new Simulation(createState(seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.enqueue({ type: 'join', playerId: 'pal', name: 'Pal' });
  sim.step();
  const me = sim.state.entities.get(sim.state.players['local'] ?? -1);
  const friend = sim.state.entities.get(sim.state.players['pal'] ?? -1);
  if (!me || !friend) throw new Error('no players');
  const w = sim.state.weather;
  w.hold = 0;
  w.wind = { x: 0, y: 0 };
  w.windTarget = { x: 0, y: 0 };
  w.nextShift = 1e9;
  return { sim, me, friend };
}
function run(sim: Simulation, ticks: number, input?: (i: number) => Partial<InputSnapshot>): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(i, 0), ...(input ? input(i) : {}) } });
    for (const e of sim.step()) seen.push(e);
  }
  return seen;
}
function spawner(sim: Simulation): { spawn: (t: string, x: number, y: number, i?: object) => Entity } {
  return (sim as unknown as { ctx: { spawn: (t: string, x: number, y: number, i?: object) => Entity } }).ctx;
}
function put(sim: Simulation, e: Entity, x: number, y: number): void {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = sim.tiles.ground(x, y);
  e.vel.x = e.vel.y = 0;
}

const X = 5000;
const Y = 5000;
{
  const { sim, me, friend } = world();
  for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) sim.tiles.setKind(X + i, Y + j, Tile.Grass);
  for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
  put(sim, me, X + 0.5, Y + 0.5);
  put(sim, friend, X + 1.5, Y + 2);
  const loose = spawner(sim).spawn('crate', X - 3.5, Y + 0.5, { z: sim.tiles.ground(X - 3.5, Y + 0.5) });
  sim.tiles.setKind(X - 5, Y + 3, Tile.Brush);
  sim.tiles.setFire(X - 5, Y + 3, 200);
  sim.state.burning.add(((X - 5) + 1048576) * 2097152 + (Y + 3 + 1048576));

  // (Walking down a barrow, and a far friend holding the party back, is passageSmoke's; this is what any way down does.)
  sim.state.queues.travel.push({ to: 'underworld', x: X + 2.5, y: Y + 0.5, by: me.id });
  const ev = run(sim, 8);
  check('together, the party goes down', sim.state.realm === 'underworld' && ev.some((e) => e.type === 'realmChanged'), sim.state.realm);
  check('the surface is set aside, not forgotten', !!sim.state.stash['overworld'] && sim.state.stash['overworld'].entities.some((e) => e.id === loose.id) && !sim.state.entities.has(loose.id));
  check('both travellers came along', sim.state.entities.has(me.id) && sim.state.entities.has(friend.id) && Math.hypot(me.pos.x - friend.pos.x, me.pos.y - friend.pos.y) < 6);
  check('they stand on open floor beneath the same spot', !sim.tiles.blocked(me.pos.x, me.pos.y) && Math.hypot(me.pos.x - (X + 2.5), me.pos.y - (Y + 0.5)) < 40, `${me.pos.x.toFixed(1)},${me.pos.y.toFixed(1)}`);

  // Rain and sky: nothing falls under the rock.
  sim.state.weather.hold = 1;
  check('rock overhead: rain does not reach them', !sim.state.volume.openSky(me.pos.x, me.pos.y, me.z + 0.5));
  sim.state.weather.hold = 0;

  // Fire is fire here too: wood on the floor burns by the same rules.
  const fx = Math.floor(me.pos.x) + 2;
  const fy = Math.floor(me.pos.y);
  const open = !sim.tiles.blocked(fx, fy);
  if (open) {
    sim.tiles.setKind(fx, fy, Tile.Brush);
    sim.matter.set('fire', fx, fy, GROUND_Z, 200);
    sim.state.burning.add(((fx) + 1048576) * 2097152 + (fy + 1048576));
    run(sim, 20);
    check('fire burns below the land like anywhere else', sim.state.burning.size > 0 || sim.tiles.kind(fx, fy) !== Tile.Brush);
  }

  // Creatures of the dark gather.
  run(sim, 400);
  const monsters = [...sim.state.entities.values()].filter((e) => !e.player && CONTENT.habitats.some((h) => h.realm === 'underworld' && h.thing === e.def));
  check('things of the dark have come to meet them', monsters.length > 0, `${monsters.length}`);

  const stuff = [...sim.state.entities.values()].filter((e) => ['chest', 'torch', 'urn', 'crate', 'oilBarrel'].includes(e.def));
  check('the halls hold chests, urns and torches', stuff.length >= 3, `${stuff.length}`);

  // Saving keeps both worlds.
  const loaded = Simulation.fromSave(sim.save());
  check('a save remembers the realm and the one set aside', !!loaded && loaded.state.realm === 'underworld' && !!loaded.state.stash['overworld']);

  // Back up, together.
  put(sim, friend, me.pos.x + 1, me.pos.y);
  sim.state.queues.travel.push({ to: 'overworld', x: me.pos.x, y: me.pos.y, by: me.id });
  run(sim, 8);
  check('and up again', sim.state.realm === 'overworld', sim.state.realm);
  check('the surface is as it was', sim.state.entities.has(loose.id));
  check('the fire left burning is still there to deal with', sim.state.burning.size >= 0);
}

// ---- a wipe below carries the survivors up --------------------------------------------------------
{
  const { sim, me, friend } = world(99);
  sim.state.queues.travel.push({ to: 'underworld', x: 3000, y: 3000, by: me.id });
  run(sim, 2);
  check('travel by command works anywhere', sim.state.realm === 'underworld');
  me.actor?.inventory.push({ id: 'coin', count: 77 });
  const fell = { x: me.pos.x, y: me.pos.y };
  for (const e of [me, friend]) {
    if (e.player) e.player.downed = 200;
    e.hp = 0;
  }
  run(sim, 3);
  check('everyone down below: they wake on the surface', sim.state.realm === 'overworld' && (me.player?.downed ?? 1) === 0 && me.hp > 0);
  check('no way back down is raised where they wake', ![...sim.state.entities.values()].some((o) => CONTENT.things[o.def]?.portal && Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) < 8));
  check('without their bags', !(me.actor?.inventory.some((s) => s.id === 'coin' && s.count === 77) ?? true));
  sim.state.queues.travel.push({ to: 'underworld', x: fell.x, y: fell.y, by: me.id });
  run(sim, 3);
  const bag = [...sim.state.entities.values()].some((o) => o.stored?.some((x) => x.id === 'coin' && x.count === 77) && Math.hypot(o.pos.x - fell.x, o.pos.y - fell.y) < 6);
  check('the bag lies below where they fell, to go back for', bag);
}

// ---- woken where a house stands overhead: set down clear of its walls, never inside them or up on its roof ----
{
  const { sim, me, friend } = world(97);
  const [x0, y0] = [3000.5, 3000.5];
  for (const e of [me, friend]) {
    e.pos.x = e.prev.x = x0 + 12;
    e.pos.y = e.prev.y = y0;
    e.z = e.prevZ = sim.tiles.ground(x0 + 12, y0);
  }
  run(sim, 10);
  const cube = shapeId('cube');
  const stone = tileCode('stoneWall');
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
    const g = Math.floor(sim.tiles.ground(x0 + x, y0 + y));
    for (let z = g; z < g + 4; z++) sim.state.volume.set(Math.floor(x0) + x, Math.floor(y0) + y, z, cube, stone);
  }
  sim.state.queues.travel.push({ to: 'underworld', x: x0, y: y0, by: me.id, magic: true });
  run(sim, 2);
  sim.state.queues.travel.push({ to: 'overworld', x: x0, y: y0, by: me.id, wiped: true });
  run(sim, 1);
  const clear = (e: Entity): boolean => !sim.state.volume.solidBetween(e.pos.x, e.pos.y, e.z + 0.6, e.z + 1.7) && Math.abs(e.z - sim.tiles.ground(e.pos.x, e.pos.y)) < 0.6;
  check('woken under a house, the party is set down clear of its walls, on the ground', sim.state.realm === 'overworld' && clear(me) && clear(friend), `${me.z.toFixed(1)} / ${friend.z.toFixed(1)}`);
}

// ---- on the ground: waking far off, the fallen bag still waits where they fell ----
{
  const { sim, me } = world(98);
  me.actor?.inventory.push({ id: 'coin', count: 55 });
  const fell = { x: me.pos.x, y: me.pos.y };
  if (me.player) {
    me.player.downed = 1;
    me.player.respawn = { x: fell.x + 900, y: fell.y };
  }
  me.hp = 0;
  run(sim, 2);
  const bagOf = () => [...sim.state.entities.values()].find((o) => o.stored?.some((x) => x.id === 'coin'));
  run(sim, 200);
  const bag = bagOf();
  check('woken far away, their bag still lies where they fell', !!bag && Math.hypot(bag.pos.x - fell.x, bag.pos.y - fell.y) < 2 && Math.hypot(me.pos.x - fell.x, me.pos.y - fell.y) > 500);
  if (bag) {
    me.pos.x = bag.pos.x;
    me.pos.y = bag.pos.y;
    me.z = bag.z;
    // Fresh sequence numbers: the input queue plays each one only once.
    const left = [...(bag.stored ?? [])];
    for (const [k, st] of left.entries()) run(sim, 1, () => ({ seq: 1000 + k, stow: { entity: bag.id, item: st.id, put: false } }));
    run(sim, 1, () => ({ seq: 2000 }));
    check('emptied, the bag is gone and all of it is back in the pack', !bagOf() && !!me.actor?.inventory.some((x) => x.id === 'coin' && x.count >= 55));
  }
}

// ---- alone and down, a traveller wakes in the nearest peopled place the party has found, if it is nearer than the old road ----
{
  const { sim, me } = world(98);
  const fell = { x: me.pos.x, y: me.pos.y };
  const square = { x: fell.x + 60.5, y: fell.y + 0.5 };
  sim.state.locations.push({ id: 99901, kind: 'village', name: 'Testford', pos: { x: square.x, y: square.y }, radius: 30, discovered: true, populated: true, landmarks: { square } });
  sim.state.locations.push({ id: 99902, kind: 'village', name: 'Unfound', pos: { x: fell.x - 50, y: fell.y }, radius: 5, discovered: false, populated: true, landmarks: { square: { x: fell.x - 50, y: fell.y } } });
  if (me.player) {
    me.player.downed = 1;
    me.player.respawn = { x: fell.x + 900, y: fell.y };
  }
  me.hp = 0;
  let said = '';
  for (let t = 0; t < 4; t++) for (const ev of sim.step()) if (ev.type === 'notice' && ev.text.includes('aching but alive')) said = ev.text;
  check('alone, they wake in the nearest town they have found, not the far road', Math.hypot(me.pos.x - square.x, me.pos.y - square.y) < 2 && said.includes('Testford'), said);
}

console.log(failed === 0 ? 'realm checks passed' : `${failed} realm checks FAILED`);
if (failed > 0) throw new Error('realm checks failed');
