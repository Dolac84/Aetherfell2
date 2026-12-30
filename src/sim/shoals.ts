// Fish in the water: which kinds a spot holds, where the shoals run just now, and how fished out a stretch is (sim/herds.ts keeps the count)
import type { FishDef, ItemId, SimContext } from '../types';
import { TICK_RATE } from '../types';
import { hash3, isNight, rainAt, ticksPerHour } from '../content';
import { herdLeft } from './herds';
import { openWater } from './splash';

export interface Shoal {
  fish: ItemId;
  x: number;
  y: number;
  r: number;
}

/** Water over the bed here when it is open and its ground is loaded: how deep, and whether it is the sea. */
export function waterAt(ctx: SimContext, x: number, y: number): { deep: number; sea: boolean; level: number } | null {
  if (!ctx.tiles.loaded(x, y)) return null;
  const level = openWater(ctx.tiles, x, y);
  return level === null ? null : { deep: level - ctx.tiles.ground(x, y), sea: level === 0, level };
}

const lives = (f: FishDef, w: { deep: number; sea: boolean }): boolean => (f.water === 'sea') === w.sea && w.deep >= f.depth[0] && w.deep <= f.depth[1];

/** Shoals running within `reach` of a spot now. Each keeps to its own square of sea, going round it over some hours; another kind takes the square another day. */
export function shoalsNear(ctx: SimContext, x: number, y: number, reach: number): Shoal[] {
  const S = ctx.content.rules.fishing.shoal;
  const { seed, tick, weather } = ctx.state;
  const kinds = Object.entries(ctx.content.fish).filter(([, f]) => f.shoals);
  const out: Shoal[] = [];
  const c0 = Math.floor((x - reach) / S.cell);
  const c1 = Math.floor((x + reach) / S.cell);
  for (let cy = Math.floor((y - reach) / S.cell); cy <= Math.floor((y + reach) / S.cell); cy++) for (let cx = c0; cx <= c1; cx++) {
    if (hash3(seed + 641, cx, cy, weather.day) > S.share) continue;
    const a = (hash3(seed + 642, cx, cy, 0) + tick / (S.hours * ticksPerHour(ctx.content))) * Math.PI * 2;
    const at = { x: (cx + 0.5) * S.cell + Math.cos(a) * S.roam, y: (cy + 0.5) * S.cell + Math.sin(a) * S.roam };
    if (Math.hypot(at.x - x, at.y - y) > reach + S.radius) continue;
    const w = waterAt(ctx, at.x, at.y);
    if (!w) continue;
    const here = kinds.filter(([, f]) => lives(f, w));
    const k = here[Math.floor(hash3(seed + 643, cx, cy, weather.day) * here.length)];
    if (!k || herdLeft(ctx, k[0], at.x, at.y) < k[1].stock * 0.12) continue;
    out.push({ fish: k[0], ...at, r: S.radius });
  }
  return out;
}

/** How thick a kind is here, 0..1 and past it in a shoal: what a stretch has left of it, and a shoal of its own over the spot. */
function thick(ctx: SimContext, id: ItemId, f: FishDef, shoals: readonly Shoal[], x: number, y: number): number {
  const left = herdLeft(ctx, id, x, y) / f.stock;
  let run = 0;
  for (const s of shoals) if (s.fish === id) run = Math.max(run, 1 - Math.hypot(s.x - x, s.y - y) / s.r);
  return left * (f.shoals ? 0.25 + run * 4 : 1);
}

/** What would take a hook with this bait (its tag, or 'bare') here and now, and how readily each; null: a net, which takes all alike (but those that run alone mostly slip it). */
export function takers(ctx: SimContext, x: number, y: number, bait: string | null): { id: ItemId; w: number }[] {
  const w = waterAt(ctx, x, y);
  if (!w) return [];
  const night = isNight(ctx.content.rules.day, ctx.state.weather);
  const rain = rainAt(ctx.content.sky, ctx.state.weather, x, y, w.level) > 0.15;
  const shoals = w.sea ? shoalsNear(ctx, x, y, 1) : [];
  const out: { id: ItemId; w: number }[] = [];
  for (const [id, f] of Object.entries(ctx.content.fish)) {
    if (!lives(f, w)) continue;
    const k = f.common * (night ? (f.night ?? 1) : 1) * (rain ? (f.rain ?? 1) : 1) * (bait === null ? (f.shoals ? 1 : 0.15) : (f.bait[bait] ?? 0)) * thick(ctx, id, f, shoals, x, y);
    if (k > 0) out.push({ id, w: k });
  }
  return out;
}

/** The surface over a shoal near a traveller breaks in little rings, so it is seen from a boat or a cliff. */
export function showShoals(ctx: SimContext): void {
  if (ctx.state.tick % (TICK_RATE / 2) !== 0) return;
  for (const id of Object.values(ctx.state.players)) {
    const p = ctx.state.entities.get(id);
    if (!p) continue;
    for (const s of shoalsNear(ctx, p.pos.x, p.pos.y, 90)) {
      const a = hash3(ctx.state.tick, Math.floor(s.x), 1, ctx.state.seed) * Math.PI * 2;
      const r = Math.sqrt(hash3(ctx.state.tick, Math.floor(s.y), 2, ctx.state.seed)) * s.r;
      const x = s.x + Math.cos(a) * r;
      const y = s.y + Math.sin(a) * r;
      if (openWater(ctx.tiles, x, y) === 0) ctx.emit({ type: 'splash', x, y, z: 0, force: 0.12, r: 0.3, vx: 0, vy: 0, vz: -1 });
    }
  }
}

/** Which way the nearest castable water lies from a spot (somewhere to turn and fish), or null. */
export function fishable(ctx: SimContext, x: number, y: number, out = 7): number | null {
  const first = hash3(ctx.state.seed + 651, Math.floor(x), Math.floor(y), 0) * 12;
  let best: number | null = null;
  let deep = ctx.content.rules.fishing.least;
  for (let k = 0; k < 12; k++) {
    const a = ((first + k) / 12) * Math.PI * 2;
    const w = waterAt(ctx, x + Math.cos(a) * out, y + Math.sin(a) * out);
    if (w && w.deep > deep + 0.5 && waterAt(ctx, x + Math.cos(a) * 3, y + Math.sin(a) * 3)) {
      deep = w.deep;
      best = a;
    }
  }
  return best;
}
