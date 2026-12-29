// SKYLIGHTS: some tall underworld halls are open to the sky through a hole in the roof; the land over it has the same hole
import { check, failures, run, world } from './matterKit';
import { TILES, tileCode } from '../src/content/tiles';
import { skyOpening, skylightOf, skySink, skylightDef } from '../src/sim/world/skylights';
import type { Skylight } from '../src/sim/world/skylights';
import { hasHall, underAt, underFloor } from '../src/sim/world/underSpot';
import { fallHole } from './holeKit';
import { generateLatticeChunk, roofLatticeChunk } from '../src/sim/world/underworld';
import { generateChunk } from '../src/sim/world/chunkgen';
import { landOf } from '../src/sim/world/terrain';
import { wayHit } from '../src/sim/world/roads';
import { VolumeStore } from '../src/sim/world/volume';
import { computeEnv } from '../src/render/env';
import { CONTENT } from '../src/content';
import { CHUNK_SIZE } from '../src/types';

const seed = 4242;
const floor = underFloor();
const def = skylightDef();
check('skylights are data (the underworld lattice)', !!def);
if (!def) throw new Error('no skylights');
const S = def;

// ---- where: some tall halls, never under a place, a way or water ----------------------------------------------------
const all: Skylight[] = [];
let halls = 0;
for (let j = -45; j < 45; j++) for (let i = -45; i < 45; i++) {
  if (!hasHall(seed, i, j)) continue;
  halls++;
  const s = skylightOf(seed, i, j);
  if (s) all.push(s);
}
check('some halls (not most) have a skylight', all.length > 30 && all.length < halls * 0.1, `${all.length} of ${halls} halls`);
check('only tall halls: the roof is high over the hole', all.every((s) => s.ceil >= S.minCeil));
const land = landOf(seed);
const clash = all.filter((s) => {
  for (let y = Math.floor(s.cy - s.r - 8); y <= s.cy + s.r + 8; y++) for (let x = Math.floor(s.cx - s.r - 8); x <= s.cx + s.r + 8; x++) {
    if (!skyOpening(seed, x, y)) continue;
    if (wayHit(land, x + 0.5, y + 0.5, 2)) return true;
    const ws = land.waterSpotAt(x + 0.5, y + 0.5);
    if (ws && ws.edge < 3) return true;
    for (const site of land.sitesNear(x, y)) if (Math.hypot(x + 0.5 - site.cx, y + 0.5 - site.cy) < site.radius + 4) return true;
  }
  return false;
});
check('the land over a hole is clear: no place, stair, way or water there', clash.length === 0, clash.slice(0, 3).map((s) => `${s.cx},${s.cy}`).join('; '));
// Fresh caches give the same holes (every machine in a party opens the same ones).
const first = all.slice(0, 20).map((s) => `${s.cx},${s.cy},${s.r.toFixed(3)},${s.cracks.length}`).join('|');
skylightOf(seed + 1, 0, 0);
check('the same seed opens the same holes', all.slice(0, 20).map((s) => { const t = skylightOf(seed, s.i, s.j); return t ? `${t.cx},${t.cy},${t.r.toFixed(3)},${t.cracks.length}` : 'none'; }).join('|') === first);

// ---- one hole, from below and above -------------------------------------------------------------------------------
const s = all.reduce((a, b) => (b.cracks.length > a.cracks.length ? b : a), all[0] as Skylight);
const tiles: { x: number; y: number; o: number }[] = [];
for (let y = Math.floor(s.cy - s.hy); y <= s.cy + s.hy; y++) for (let x = Math.floor(s.cx - s.hx); x <= s.cx + s.hx; x++) {
  const o = skyOpening(seed, x, y);
  if (o) tiles.push({ x, y, o });
}
check('a hole and its cracks', tiles.some((t) => t.o === 1) && tiles.some((t) => t.o === 2), `${tiles.filter((t) => t.o === 1).length} hole, ${tiles.filter((t) => t.o === 2).length} crack tiles`);
const v = new VolumeStore();
const cs = new Set(tiles.map((t) => `${Math.floor(t.x / CHUNK_SIZE)},${Math.floor(t.y / CHUNK_SIZE)}`));
for (const k of [...cs]) {
  const [cx, cy] = k.split(',').map(Number) as [number, number];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    generateLatticeChunk(seed, cx + dx, cy + dy);
    roofLatticeChunk(v, seed, cx + dx, cy + dy);
  }
}
const openAbove = (x: number, y: number): boolean => { for (let z = floor; z < floor + 40; z++) if (v.shapeAt(x, y, z) > 0) return false; return true; };
check('below: the roof is open over every hole and crack tile', tiles.every((t) => openAbove(t.x, t.y)));
check('below: the floor under the hole is open floor (nothing to trip on)', tiles.filter((t) => t.o === 1).every((t) => { const u = underAt(seed, t.x, t.y); return u.spot === 'hall' && (u.tile === null || !TILES[u.tile]?.solid); }));
const shell = CONTENT.realms['underworld']?.lattice?.shell ?? 2;
const roofZ = floor + Math.round(s.ceil);
const topZ = roofZ + shell + S.chimney - 1;
const inHallAt = (x: number, y: number): boolean => underAt(seed, x, y).spot === 'hall';
let openLow = 0, openHigh = 0;
for (let y = Math.floor(s.cy - s.hy); y <= s.cy + s.hy; y++) for (let x = Math.floor(s.cx - s.hx); x <= s.cx + s.hx; x++) if (inHallAt(x, y)) { if (v.shapeAt(x, y, roofZ) === 0) openLow++; if (v.shapeAt(x, y, topZ) === 0) openHigh++; }
check('below: the shaft widens as it rises (a slanting sun still finds the floor)', openHigh > openLow, `${openLow} open cells at the roof, ${openHigh} up top`);
const topR = s.r + S.wide + (S.chimney + shell) * S.flare;
const ring = [];
for (let y = Math.floor(s.cy - topR - 2); y <= s.cy + topR + 2; y++) for (let x = Math.floor(s.cx - topR - 2); x <= s.cx + topR + 2; x++) { const d = Math.hypot(x + 0.5 - s.cx, y + 0.5 - s.cy); if (d > topR + 0.5 && d <= topR + 1.5 && inHallAt(x, y)) ring.push([x, y]); }
check('below: rock closes the shaft all round at its top', ring.every(([x, y]) => v.shapeAt(x as number, y as number, topZ) > 0), `${ring.length} tiles round it`);
const capped = (() => { for (let y = Math.floor(s.cy - s.hy) + 1; y < s.cy + s.hy - 1; y++) for (let x = Math.floor(s.cx - s.hx) + 1; x < s.cx + s.hx - 1; x++) if (Math.hypot(x + 0.5 - s.cx, y + 0.5 - s.cy) > s.r + 3 && !skyOpening(seed, x, y)) return { x, y }; return null; })();
check('below: away from the hole the hall keeps its roof', !!capped && !openAbove(capped.x, capped.y));
check('below: sky reaches the floor under the hole (rain wets it), not beside it', v.openSky(Math.floor(s.cx), Math.floor(s.cy), floor + 0.5) && !!capped && !v.openSky(capped.x, capped.y, floor + 0.5));

const c = generateChunk(land, Math.floor(s.cx / CHUNK_SIZE), Math.floor(s.cy / CHUNK_SIZE));
const kindAt = (x: number, y: number): number => (c.kind[(y - c.cy * CHUNK_SIZE) * CHUNK_SIZE + x - c.cx * CHUNK_SIZE] ?? -1);
const inChunk = tiles.filter((t) => Math.floor(t.x / CHUNK_SIZE) === c.cx && Math.floor(t.y / CHUNK_SIZE) === c.cy);
check('above: the same tiles are a sinkhole and fissures on the land', inChunk.length > 0 && inChunk.every((t) => kindAt(t.x, t.y) === tileCode(t.o === 1 ? S.hole : S.crack)), `${inChunk.length} tiles`);
check('above: walkers keep off the hole, but it has no floor', TILES[tileCode(S.hole)]?.solid === true && TILES[tileCode(S.hole)]?.drops === true && TILES[tileCode(S.crack)]?.solid !== true);
const W = CHUNK_SIZE + 1;
const hAt = (x: number, y: number): number => c.height[(y - c.cy * CHUNK_SIZE) * W + x - c.cx * CHUNK_SIZE] ?? 0;
const mx = Math.floor(s.cx), my = Math.floor(s.cy);
check('above: the ground sinks into it, and the drawn land sinks the same', skySink(seed, mx, my) > 2 && Math.abs(land.sample(mx, my, 1).ground - hAt(mx, my)) < 0.6, `${land.sample(mx, my, 1).ground.toFixed(2)} vs ${hAt(mx, my).toFixed(2)}`);

fallHole(seed, s);

// ---- the light down the shaft: sun by day, the moon by night, nothing far from any hole -------------------------------
const { sim, me } = world(seed);
sim.state.queues.travel.push({ to: 'underworld', x: s.cx, y: s.cy, by: me.id });
run(sim, 8);
check('down below', sim.state.realm === 'underworld', sim.state.realm);
const at = (frac: number): ReturnType<typeof computeEnv> => { sim.state.weather.time = frac; return computeEnv(sim.state, 0, s.cx, s.cy, 1, floor + 1); };
let noon = at(0), night = at(0);
const el = (e: ReturnType<typeof computeEnv>): number => e.above?.sunEl ?? 0;
for (let f = 0; f < 1; f += 1 / 48) { const e = at(f); if (el(e) > el(noon)) noon = e; if (el(e) < el(night)) night = e; }
check('by day sunlight comes down the shaft', noon.through[0] > 0.5 && noon.lz > 0.5 && noon.above !== null, noon.through.map((n) => n.toFixed(2)).join(','));
check('by night it is the moon, cool and blue', night.through[2] > night.through[0] && night.through[2] > 0.2, night.through.map((n) => n.toFixed(2)).join(','));
const a = at(0.45);
const b = at(0.45 + 1 / 24);
const m1 = at(0.95);
const m2 = at(0.95 + 1 / 24);
check('the light moves through the day and night, so its patch and shadows creep', Math.hypot(a.lx - b.lx, a.ly - b.ly, a.lz - b.lz) > 0.05 && Math.hypot(m1.lx - m2.lx, m1.ly - m2.ly, m1.lz - m2.lz) > 0.05);
// The renderer's sun ray under rock (gpuSolid skyRay): lit only if it climbs clear to the shaft's top. Living rock walls
// stand far over any roof, so the rock spots are solid all the way up.
const reaches = (e: ReturnType<typeof computeEnv>, x: number, y: number): boolean => {
  const d = [e.lx, e.ly, e.lz];
  if (d[2]! <= 0) return false;
  for (let t = 0.3; ; t += 0.1) {
    const p = [x + 0.5 + d[0]! * t, y + 0.5 + d[1]! * t, floor + 0.05 + d[2]! * t];
    if (p[2]! >= e.skyZ) return true;
    const cx = Math.floor(p[0]!), cy = Math.floor(p[1]!), cz = Math.floor(p[2]!);
    if (v.shapeAt(cx, cy, cz) > 0 || underAt(seed, cx, cy).spot === 'rock') return false;
  }
};
const litFloor = (e: ReturnType<typeof computeEnv>): number => { let n = 0; for (let y = Math.floor(s.cy - s.hy); y <= s.cy + s.hy; y++) for (let x = Math.floor(s.cx - s.hx); x <= s.cx + s.hx; x++) if (inHallAt(x, y) && reaches(e, x, y)) n++; return n; };
const low = at(0.25 + 0.5 * 0.92);
check('the high sun lights the floor round the foot of the shaft', litFloor(noon) > 0, `${litFloor(noon)} floor tiles lit, up to ${noon.skyZ}`);
check('a low sun lights none of it: no light through rock', low.above !== null && low.lz < 0.6 && litFloor(low) === 0, `${litFloor(low)} lit`);
check('soft sky light gathers round the foot of the shaft', noon.holes.length > 0 && noon.fill[2] > 0);
const far = (() => { for (let d = 60; d < 400; d += 8) { const e = computeEnv(sim.state, 0, s.cx + d, s.cy + d, 1, floor + 1); if (!e.above) return e; } return null; })();
check('far from any hole the deep stays dark (no sun, no sky)', !!far && far.through.every((n) => n === 0) && far.holes.length === 0);

if (failures()) throw new Error(`${failures()} skylight check(s) failed`);
