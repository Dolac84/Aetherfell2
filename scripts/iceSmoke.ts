// ICE: still water freezes for the winter from its banks out and thaws in spring, by the place and the day alone; it bears by its thickness, groans, gives way, melts and breaks, and running water stays open and runs high with the melt
import { check, failures, world } from './smokeKit';
import { CONTENT, YEAR, iceBears } from '../src/content';
import { seasonWarmth } from '../src/content/yearClock';
import { lakesIn } from '../src/sim/world/water';
import { type RiverPiece, riverPieces } from '../src/sim/world/rivers';
import { landWarmth } from '../src/sim/world/climate';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { warm } from '../src/sim/effects/temperature';
import { strikeSpot } from '../src/sim/effects/spotEffects';
import { CHUNK_SIZE, GROUND_Z, Tile, shapeByte, waterCurrent } from '../src/types';
import type { SimContext } from '../src/types';

const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const w = sim.state.weather;
const T = sim.tiles;
const go = (phase: number): void => {
  w.day = Math.floor((((phase - YEAR.start + 1) % 1) * YEAR.days)) + 1;
  w.time = 0.5;
};
interface Spot { x: number; y: number; ice: number; rush: number }
const deep = (x: number, y: number): boolean => T.waterLevel(x, y) - T.ground(x + 0.5, y + 0.5) > 1.3;
const cur = { x: 0, y: 0, rush: 0, drop: 0 };
go(0.875);
const wet: Spot[] = [];
const seed = sim.state.seed;
const cold = (x: number, y: number): boolean => landWarmth(seed, x, y) + seasonWarmth(w) < 0.17;
const lakes = lakesIn(T.terrain, -15000, -15000, 15000, 15000).filter((l) => cold(l.x, l.y)).sort((a, b) => landWarmth(seed, b.x, b.y) - landWarmth(seed, a.x, a.y)).slice(0, 5);
/** Every water tile of the chunks round (x, y). */
const take = (x: number, y: number, r: number): void => {
  for (let cy = Math.floor((y - r) / CHUNK_SIZE); cy <= Math.floor((y + r) / CHUNK_SIZE); cy++) for (let cx = Math.floor((x - r) / CHUNK_SIZE); cx <= Math.floor((x + r) / CHUNK_SIZE); cx++) {
    const c = T.chunk(cx, cy);
    c.kind.forEach((k, i) => k === Tile.Water && wet.push({ x: cx * CHUNK_SIZE + (i % CHUNK_SIZE), y: cy * CHUNK_SIZE + Math.floor(i / CHUNK_SIZE), ice: 0, rush: 0 }));
  }
};
for (const l of lakes) take(l.x, l.y, 24);
// Streams that drop as they go, in the same cold land.
const runs = new Set<RiverPiece>();
for (const l of lakes) for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) for (const p of riverPieces(T.terrain, () => false, l.x + i * 200, l.y + j * 200, 150, [])) runs.add(p);
[...runs].filter((p) => (p.la - p.lb) / Math.hypot(p.bx - p.ax, p.by - p.ay) > 0.008 && p.la > 2).slice(0, 4).forEach((p) => take((p.ax + p.bx) / 2, (p.ay + p.by) / 2, 6));
function TILE_WET(x: number, y: number): boolean {
  return T.cell(x, y).kind === Tile.Water;
}
for (const s of wet) {
  s.ice = T.ice(s.x, s.y);
  go(0.4);
  if (waterCurrent(T, CONTENT.rules.current, s.x + 0.5, s.y + 0.5, cur)) s.rush = Math.hypot(cur.x, cur.y) / CONTENT.rules.current.speed;
  go(0.875);
}
const bankOf = (s: Spot): number => {
  for (let r = 1; r < 7; r++) for (let k = 0; k < 8; k++) if (!TILE_WET(Math.round(s.x + r * Math.cos((k * Math.PI) / 4)), Math.round(s.y + r * Math.sin((k * Math.PI) / 4)))) return r;
  return 7;
};
const mean = (l: Spot[]): number => l.reduce((n, s) => n + s.ice, 0) / Math.max(1, l.length);
const still = wet.filter((s) => s.rush < 0.05);
const edge = still.filter((s) => bankOf(s) <= 1);
const far = still.filter((s) => bankOf(s) >= 6);
const fast = wet.filter((s) => s.rush > 0.6);
check('still water freezes in deep winter, thickest at its banks', edge.length > 20 && far.length > 20 && mean(edge) > 60 && mean(edge) > mean(far) + 15, `${lakes.length} lakes, ${wet.length} tiles, bank ${mean(edge).toFixed(0)} (${edge.length}), out ${mean(far).toFixed(0)} (${far.length})`);
check('running water stays open', fast.length > 5 && mean(fast) < 5, `${fast.length} tiles, ${mean(fast).toFixed(1)}`);
const dirty = wet.filter((s) => T.cell(s.x, s.y).bared > 0).length;
go(0.4);
check('in summer all of it is open water, and nothing was kept of the ice', wet.every((s) => T.ice(s.x, s.y) === 0 && T.kind(s.x, s.y) === Tile.Water) && dirty === 0);
const flowing = fast[0];
if (flowing) {
  const paceAt = (p: number): number => (go(p), waterCurrent(T, CONTENT.rules.current, flowing.x + 0.5, flowing.y + 0.5, cur), Math.hypot(cur.x, cur.y));
  const [spring, summer] = [paceAt(0.09), paceAt(0.4)];
  check('streams run harder with the melt in spring', spring > summer * 1.3, `${spring.toFixed(2)} against ${summer.toFixed(2)} m/s`);
}
go(0.875);
const stand = (s: Spot, up = 0): void => {
  me.pos.x = me.prev.x = s.x + 0.5;
  me.pos.y = me.prev.y = s.y + 0.5;
  me.z = me.prevZ = T.waterLevel(s.x, s.y) + up;
  me.vel.x = me.vel.y = me.vz = 0;
};
/** Steps until `until`, counting what the ice did here. */
const watch = (ticks: number): { groans: number; broke: number } => {
  const n = { groans: 0, broke: 0 };
  for (let i = 0; i < ticks; i++) {
    for (const ev of sim.step()) if (ev.type === 'strain') n.groans++;
    else if (ev.type === 'tileBroken' && ev.tile === Tile.Ice) n.broke++;
  }
  return n;
};
const thick = wet.find((s) => s.ice === 255 && deep(s.x, s.y));
check('there is ice thick enough to cross on deep water', !!thick);
if (thick) {
  stand(thick);
  const n = watch(60);
  check('it bears a traveller without a sound, at the height of the water', n.broke === 0 && n.groans === 0 && Math.abs(me.z - T.waterLevel(thick.x, thick.y)) < 0.05 && !!me.actor?.onGround, JSON.stringify(n));
  warm(ctx, thick.x, thick.y, GROUND_Z, -20);
  check('a passing chill leaves it be', T.kind(thick.x, thick.y) === Tile.Ice);
  warm(ctx, thick.x, thick.y, GROUND_Z, 200);
  check('heat melts a hole in it', T.kind(thick.x, thick.y) === Tile.Water && T.ice(thick.x + 1, thick.y) > 0);
  const by = wet.find((s) => s.ice > 200 && Math.hypot(s.x - thick.x, s.y - thick.y) > 3);
  if (by) {
    strikeSpot(ctx, by.x, by.y, GROUND_Z, 500, 'blunt');
    check('a hard blow breaks through it', T.kind(by.x, by.y) === Tile.Water);
  }
}
const thin = wet.filter((s) => s.ice > 95 && s.ice < 118 && deep(s.x, s.y));
const a = thin[0];
const b = thin.find((s) => a && Math.hypot(s.x - a.x, s.y - a.y) > 6);
check('there is thin ice further out', !!a && !!b, `${thin.length} tiles`);
if (a && b) {
  check('nobody who knows ice would walk there', iceBears(CONTENT, a.ice) < CONTENT.rules.ice.trust);
  // On a plank deck over the thin ice nothing groans.
  const z = Math.floor(T.waterLevel(b.x, b.y)) + 1;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sim.state.volume.set(b.x + i, b.y + j, z, shapeByte(shapeId('cube'), 0), tileCode('woodFloor'));
  sim.step();
  stand(b, z + 1 - T.waterLevel(b.x, b.y));
  const over = watch(60);
  check('a body on a deck over thin ice weighs nothing on it', over.groans === 0 && over.broke === 0 && T.ice(b.x, b.y) === b.ice, `${JSON.stringify(over)}, z ${me.z.toFixed(1)}`);
  stand(a);
  const n = watch(160);
  check('thin ice groans, then gives way under a traveller who lingers', n.groans > 0 && n.broke > 0, JSON.stringify(n));
  check('and there they are, in water that bites', me.z < T.waterLevel(a.x, a.y) - 0.3 && me.status.chilled > 0, `${(T.waterLevel(a.x, a.y) - me.z).toFixed(1)} m down`);
}
if (failures()) throw new Error(`${failures()} ice check(s) failed`);
console.log('all ice checks passed');
