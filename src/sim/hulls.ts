// A craft's hull as it was built: laid once per kind, its cells listed to count and mend by, and what is torn or broken away put back by hand (recipes with `makes.hull`, and the mending chest)
import type { CraftDef, Entity, MaterialId, SailDef, SimContext, Volume } from '../types';
import { brickKey, shapeByte } from '../types';
import { thingDef } from '../content';
import { shapeId } from '../content/shapes';
import { TILES, tileCode } from '../content/tiles';

const hulls = new WeakMap<CraftDef, Volume>();

/** Is a kind's hull laid and its cells listed? */
export const hullLaid = (cd: CraftDef): boolean => plans.has(cd);

/** A kind's hull, laid once with its anchor at 0, 0, 0. */
export function hullOf(cd: CraftDef, like: Volume): Volume {
  let vol = hulls.get(cd);
  if (vol) return vol;
  hulls.set(cd, (vol = like.blank()));
  const laid = vol;
  for (const b of cd.hull) {
    const shape = b.shape ? shapeByte(shapeId(b.shape), b.rot ?? 0) : 0;
    const mat = b.shape && b.mat ? tileCode(b.mat) : 0;
    const every = b.every ?? 1;
    const k = b.fine ? 2 : 1;
    const put = b.fine ? (cx: number, cy: number, cz: number): unknown => laid.setFine(cx, cy, cz, shape, mat) : (cx: number, cy: number, cz: number): unknown => laid.set(cx, cy, cz, shape, mat);
    const [x0, y0, z0] = b.from.map((v) => Math.round(v * k));
    const [x1, y1, z1] = b.to.map((v) => Math.round(v * k));
    for (let cx = x0 ?? 0; cx < (x1 ?? 0); cx++) {
      for (let cy = y0 ?? 0; cy < (y1 ?? 0); cy++) {
        if ((cx - (x0 ?? 0)) % every || (cy - (y0 ?? 0)) % every) continue;
        for (let cz = z0 ?? 0; cz < (z1 ?? 0); cz++) put(cx, cy, cz);
      }
    }
  }
  return vol;
}

/** One cell of a finished hull: from its anchor, in half metres if `fine`, with the shape and stuff it was built of. */
export interface PlanCell {
  x: number;
  y: number;
  z: number;
  fine: boolean;
  shape: number;
  mat: number;
}

const plans = new WeakMap<CraftDef, PlanCell[]>();

/** Every cell of a kind's hull as built, lowest first. */
export function planCells(cd: CraftDef, like: Volume): readonly PlanCell[] {
  let out = plans.get(cd);
  if (out) return out;
  plans.set(cd, (out = []));
  const vol = hullOf(cd, like);
  const [lx, ly] = cd.low ?? [0, 0];
  for (let z = 0; z < cd.size[2]; z++) {
    for (let x = lx; x < cd.size[0]; x++) {
      for (let y = ly; y < cd.size[1]; y++) {
        const shape = vol.shapeAt(x, y, z);
        let split = false;
        // Most of the box is air: only a part of the hull with fine cells in it is looked through by halves.
        for (let i = vol.bricks.get(brickKey(x >> 4, y >> 4, z >> 4))?.fine ? 0 : 8; i < 8; i++) {
          const [fx, fy, fz] = [x * 2 + (i & 1), y * 2 + ((i >> 1) & 1), z * 2 + (i >> 2)];
          const s = vol.fineAt(fx, fy, fz);
          if (!s) continue;
          split = true;
          out.push({ x: fx, y: fy, z: fz, fine: true, shape: s, mat: vol.fineMatAt(fx, fy, fz) });
        }
        if (!split && shape) out.push({ x, y, z, fine: false, shape, mat: vol.matAt(x, y, z) });
      }
    }
  }
  return out;
}

/** The craft someone stands on or beside (within `patch.reach` m of its hull). */
export function hullBy(ctx: SimContext, e: Entity): Entity | undefined {
  const m = ctx.content.rules.crafting.patch.reach;
  return ctx.query.near(e.pos.x, e.pos.y, 30).find((o) => {
    const cd = o.craft && !o.dead ? thingDef(ctx.content, o.def).craft : undefined;
    if (!cd) return false;
    const [x, y, z] = within(o, cd, e);
    return x > (cd.low?.[0] ?? 0) - m && y > (cd.low?.[1] ?? 0) - m && x < cd.size[0] + m && y < cd.size[1] + m && z > -m && z < cd.size[2];
  });
}

/** Where someone stands in a craft's own metres. */
function within(o: Entity, cd: CraftDef, e: Entity): [number, number, number] {
  const [dx, dy] = [e.pos.x - o.pos.x, e.pos.y - o.pos.y];
  const [ca, sa] = [Math.cos(o.angle), Math.sin(o.angle)];
  return [cd.pivot[0] + dx * ca + dy * sa, cd.pivot[1] - dx * sa + dy * ca, e.z - o.z];
}

/** Where a sail's cell is in the 3D layer: `n` counts along the yard, row by row down from it. */
export function sailSpot(e: Entity, s: SailDef, n: number): [number, number, number] {
  const a = e.craft?.anchor ?? { x: 0, y: 0, z: 0 };
  const w = s.at.y1 - s.at.y0;
  return [a.x + s.at.x, a.y + s.at.y0 + (n % w), a.z + s.at.top - Math.floor(n / w)];
}

/** Lays or strikes one cell of canvas. */
export function laySail(ctx: SimContext, e: Entity, s: SailDef, n: number, up: boolean): void {
  const [x, y, z] = sailSpot(e, s, n);
  if (up) ctx.state.volume.set(x, y, z, shapeByte(shapeId('panelThin'), 3), tileCode(s.mat));
  else ctx.state.volume.set(x, y, z, 0, 0);
}

const stuffOf = (mat: number): MaterialId | undefined => TILES[mat]?.material;
/** A sail let down from a yard, if this is what it is made of: its rents are kept count of, its cloth is no part of the hull's plan. */
const canvas = (cd: CraftDef, of: MaterialId): SailDef | undefined => (cd.sail && stuffOf(tileCode(cd.sail.mat)) === of ? cd.sail : undefined);
/** Half-metre cells a cell of the plan is worth. */
const worth = (p: PlanCell): number => (p.fine ? 1 : 8);

/** The cells of a stuff gone from its hull. */
function gaps(ctx: SimContext, o: Entity, cd: CraftDef, of: MaterialId): PlanCell[] {
  const a = o.craft?.anchor;
  const vol = ctx.state.volume;
  if (!a) return [];
  const there = (p: PlanCell): boolean => {
    if (p.fine) return vol.fineAt(a.x * 2 + p.x, a.y * 2 + p.y, a.z * 2 + p.z) !== 0 && vol.fineMatAt(a.x * 2 + p.x, a.y * 2 + p.y, a.z * 2 + p.z) === p.mat;
    const [x, y, z] = [a.x + p.x, a.y + p.y, a.z + p.z];
    return vol.shapeAt(x, y, z) === p.shape && vol.matAt(x, y, z) === p.mat;
  };
  return planCells(cd, vol).filter((p) => stuffOf(p.mat) === of && !there(p));
}

/** Whether anything of this stuff wants mending aboard a craft. */
export function needs(ctx: SimContext, o: Entity, of: MaterialId): boolean {
  const cd = thingDef(ctx.content, o.def).craft;
  return !!cd && ((!!canvas(cd, of) && !!o.craft?.sail?.torn.length) || gaps(ctx, o, cd, of).length > 0);
}

/** One load of a stuff worked into a craft by someone there: rents in its sail first, then what its hull has lost, below the waterline before the rest and nearest them first. How many cells are still missing. */
export function mendCraft(ctx: SimContext, o: Entity, e: Entity, of: MaterialId): number {
  const cd = thingDef(ctx.content, o.def).craft;
  const c = o.craft;
  if (!cd || !c) return 0;
  const rule = ctx.content.rules.crafting.patch;
  const load = (all: number): number => Math.max(1, Math.min(rule.cells[of] ?? 60, all / rule.loads));
  const all = gaps(ctx, o, cd, of);
  const s = canvas(cd, of);
  const torn = c.sail?.torn ?? [];
  if (s && torn.length) {
    const w = s.at.y1 - s.at.y0;
    for (const n of torn.splice(0, Math.ceil(load(w * s.rows)))) if (n < (c.sail?.out ?? 0) * w) laySail(ctx, o, s, n, true);
    return torn.length + all.length;
  }
  const vol = ctx.state.volume;
  const a = c.anchor;
  const [ex, ey, ez] = within(o, cd, e);
  const line = cd.float?.line ?? -Infinity;
  const far = (p: PlanCell): number => {
    const k = p.fine ? 2 : 1;
    return (p.z / k < line ? 0 : 1e6) + (p.x / k - ex) ** 2 + (p.y / k - ey) ** 2 + (p.z / k - ez) ** 2;
  };
  const order = all.map((p) => ({ p, d: far(p) })).sort((x, y) => x.d - y.d);
  let left = load(planCells(cd, vol).reduce((n, p) => n + (stuffOf(p.mat) === of ? worth(p) : 0), 0));
  let done = 0;
  for (const { p } of order) {
    if (left <= 0) break;
    if (p.fine) vol.setFine(a.x * 2 + p.x, a.y * 2 + p.y, a.z * 2 + p.z, p.shape, p.mat);
    else vol.set(a.x + p.x, a.y + p.y, a.z + p.z, p.shape, p.mat);
    left -= worth(p);
    done++;
  }
  // Looked over afresh at once: a stopped leak stops now.
  delete c.lift;
  return all.length - done;
}

/** Why someone here cannot patch a hull with this stuff, or null. */
export function patchProblem(ctx: SimContext, e: Entity, of: MaterialId): string | null {
  const o = hullBy(ctx, e);
  if (!o) return 'You need to be aboard a ship, or beside one, to mend it.';
  return needs(ctx, o, of) ? null : of === 'cloth' ? 'There is not a tear in her sail.' : 'Her hull is sound.';
}

/** Works one load of this stuff into the craft someone is aboard or beside; returns how many cells are still missing. */
export function patchHull(ctx: SimContext, e: Entity, of: MaterialId): number {
  const o = hullBy(ctx, e);
  return o ? mendCraft(ctx, o, e, of) : 0;
}
