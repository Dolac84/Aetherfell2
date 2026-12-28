// What holds a craft up and what brings it down: how much of its envelope is left, storms shoving and pressing on it, and crashing into the ground
import type { CraftDef, Entity, SimContext, VolumeBrick } from '../../types';
import { brickKey } from '../../types';
import { TICK_RATE } from '../../types';
import { tileCode } from '../../content/tiles';
import { rainAt } from '../../content/skyWeather';
import { planCells } from '../hulls';

/** Ticks between counts of what is left of its envelope. */
const LOOK = 2 * TICK_RATE;

/** What a hull was last counted from: while every brick it stands in is as it was then, so is the count. */
interface Look {
  cd: CraftDef;
  at: readonly [number, number, number];
  bricks: (VolumeBrick | undefined)[];
  revs: number[];
  lift: number;
  whole: number;
}
const looks = new WeakMap<Entity, Look>();

/** The bricks the hull's box reaches into. */
function bricksOf(ctx: SimContext, cd: CraftDef, at: Look['at']): (VolumeBrick | undefined)[] {
  const out: (VolumeBrick | undefined)[] = [];
  const [lx, ly] = cd.low ?? [0, 0];
  const [x, y, z] = at;
  for (let bz = z >> 4; bz <= (z + cd.size[2]) >> 4; bz++)
    for (let by = (y + ly) >> 4; by <= (y + cd.size[1]) >> 4; by++)
      for (let bx = (x + lx) >> 4; bx <= (x + cd.size[0]) >> 4; bx++) out.push(ctx.state.volume.bricks.get(brickKey(bx, by, bz)));
  return out;
}

/** Counts (now and then) the share of what holds it up (its envelope, or a boat's planks under the waterline) and of all its cells still there: burnt, cut or battered ones are gone. */
function count(ctx: SimContext, e: Entity, cd: CraftDef): void {
  const c = e.craft;
  const cloth = cd.lift ? tileCode(cd.lift.mat) : -1;
  const line = cd.float?.line ?? -1;
  if (!c || (!cd.lift && !cd.float) || (c.lift !== undefined && ((ctx.state.tick + e.id) % LOOK !== 0 || c.looked === ctx.state.tick))) return;
  c.looked = ctx.state.tick;
  const vol = ctx.state.volume;
  const a = c.anchor;
  const at = [a.x, a.y, a.z] as const;
  const bricks = bricksOf(ctx, cd, at);
  const was = looks.get(e);
  if (was && was.cd === cd && at.every((v, i) => v === was.at[i]) && c.lift === was.lift && c.whole === was.whole && bricks.every((b, i) => b === was.bricks[i] && (b?.rev ?? 0) === was.revs[i])) return;
  let kept = 0;
  let up = 0;
  const gone = { low: 0, high: 0, x: 0, y: 0 };
  const f = cd.float;
  for (const p of planCells(cd, vol)) {
    if ((p.fine ? vol.fineMatAt(a.x * 2 + p.x, a.y * 2 + p.y, a.z * 2 + p.z) : vol.matAt(a.x + p.x, a.y + p.y, a.z + p.z)) !== p.mat) {
      const k = p.fine ? 2 : 1;
      if (!f || p.z / k >= f.rim) continue;
      if (p.z / k < line) gone.low++;
      else gone.high++;
      gone.x += ((p.x + 0.5) / k - cd.pivot[0]) / ((f.keel[2] - f.keel[0]) / 2);
      gone.y += ((p.y + 0.5) / k - cd.pivot[1]) / ((f.keel[3] - f.keel[1]) / 2);
      continue;
    }
    kept++;
    if (p.mat === cloth || (p.fine ? p.z / 2 : p.z) < line) up++;
  }
  // (Parts of a plan lie over one another, so some of its cells were never there: only what has gone since is a hole.)
  const base = (c.unlaid ??= { ...gone });
  const holes = { low: Math.max(0, gone.low - base.low), high: Math.max(0, gone.high - base.high), x: gone.x - base.x, y: gone.y - base.y };
  const n = holes.low + holes.high;
  if (n > 0) c.holes = { ...holes, x: holes.x / n, y: holes.y / n };
  else delete c.holes;
  const [all, under] = (c.made ??= [kept, up]);
  c.lift = under ? Math.min(1, up / under) : 1;
  c.whole = all ? Math.min(1, kept / all) : 1;
  looks.set(e, { cd, at, bricks, revs: bricks.map((b) => b?.rev ?? 0), lift: c.lift, whole: c.whole });
}

/** Share (0..1) of its envelope still there. */
export function liftLeft(ctx: SimContext, e: Entity, cd: CraftDef): number {
  count(ctx, e, cd);
  return e.craft?.lift ?? 1;
}

/** Its frame is broken (less than `lift.whole` of its cells left): nothing it is worked by moves it any more. */
export function broken(ctx: SimContext, e: Entity, cd: CraftDef): boolean {
  count(ctx, e, cd);
  return !!cd.lift && (e.craft?.whole ?? 1) < cd.lift.whole;
}

/** A wreck: down on the ground with too little envelope left to rise, or its frame broken. */
export function wrecked(ctx: SimContext, e: Entity, cd: CraftDef): boolean {
  return broken(ctx, e, cd) || (!holdsUp(ctx, e, cd) && Math.abs(e.craft?.vz ?? 0) < 0.3);
}

/** Can it still rise? Below `keep` of its envelope it cannot. */
export function holdsUp(ctx: SimContext, e: Entity, cd: CraftDef): boolean {
  return !cd.lift || liftLeft(ctx, e, cd) >= cd.lift.keep;
}

/** How fast it must at least be sinking with what is left of its envelope (0: held up). */
export function falling(ctx: SimContext, e: Entity, cd: CraftDef): number {
  const l = cd.lift;
  if (!l) return 0;
  const left = liftLeft(ctx, e, cd);
  return left >= l.keep ? 0 : l.fall * (1 - left / l.keep);
}

/** How hard a storm (the rain over it) bears on it, 0..1. */
export function stormOn(ctx: SimContext, e: Entity): number {
  return Math.min(1, rainAt(ctx.content.sky, ctx.state.weather, e.pos.x, e.pos.y));
}

/** It met the ground or a hillside at `speed` m/s: past its `crash` speed the blow batters its hull (and whoever is there) at that spot. */
export function crash(ctx: SimContext, e: Entity, cd: CraftDef, speed: number, x: number, y: number, z: number): void {
  const k = cd.crash;
  if (!k || speed < k.speed) return;
  const amount = (speed - k.speed) * k.harm;
  ctx.state.queues.effects.push({ target: { kind: 'area', x, y, z, radius: k.reach }, effects: [{ type: 'damage', amount, kind: 'blunt' }], source: null, from: null });
  ctx.emit({ type: 'impact', entity: e.id, x, y, z, strength: Math.min(1, speed / (k.speed * 3)) });
}
