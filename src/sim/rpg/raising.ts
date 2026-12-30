// A kit raised by hand: its frame goes up course by course, a few cells a stroke for each pair of hands standing by it, furniture set in as its floor is laid (sim/rpg)
import type { Entity, Furnishing, SimContext, StructureDef } from '../../types';
import { shapeByte } from '../../types';
import { bodyOf, isDisabled, kitSize } from '../../content';
import { SHAPE_FINE } from '../../content/shapes';
import { raiseFacing } from '../raise';
import { noteLaid } from '../whose';

const FINE_BYTE = shapeByte(SHAPE_FINE, 0);

/** Raises the kit's building where you face, then takes back all but its lowest course to go up again as you work by it. */
export function startRaising(ctx: SimContext, e: Entity, recipe: string, def: StructureDef, claim: (o: Entity) => void): { x: number; y: number; z: number } {
  const v = ctx.state.volume;
  const things: Furnishing[] = [];
  const before = new Map<string, number>();
  const lo = Math.floor(Math.min(e.z, ctx.tiles.ground(e.pos.x, e.pos.y))) - 6;
  // The ground ahead is read before it rises, so only what the kit itself lays is taken back.
  const span = Math.max(...kitSize(def)) + ctx.content.rules.crafting.kitDistance + 3;
  const [cx, cy] = [Math.floor(e.pos.x), Math.floor(e.pos.y)];
  for (let x = cx - span; x <= cx + span; x++) for (let y = cy - span; y <= cy + span; y++) for (let z = lo; z < lo + 30; z++) {
    const s = v.shapeAt(x, y, z);
    if (s) before.set(`${x},${y},${z}`, s);
  }
  const b = raiseFacing(ctx, def, e, ctx.content.rules.crafting.kitDistance, undefined, kitSize(def), things);
  const mid = { x: (b.x0 + b.x1 + 1) / 2, y: (b.y0 + b.y1 + 1) / 2, z: e.z };
  const cells: number[][] = [];
  for (let x = b.x0 - 1; x <= b.x1 + 1; x++) for (let y = b.y0 - 1; y <= b.y1 + 1; y++) for (let z = lo; z < lo + 30; z++) {
    const s = v.shapeAt(x, y, z);
    if (s && s !== FINE_BYTE && before.get(`${x},${y},${z}`) !== s) cells.push([x, y, z, s, v.matAt(x, y, z)]);
  }
  cells.sort((p, q) => (p[2] ?? 0) - (q[2] ?? 0) || (p[1] ?? 0) - (q[1] ?? 0) || (p[0] ?? 0) - (q[0] ?? 0));
  const first = cells[0]?.[2] ?? Math.floor(e.z);
  const rest = cells.filter((c) => (c[2] ?? 0) > first);
  for (const [x = 0, y = 0, z = 0] of rest) v.set(x, y, z, 0, 0);
  if (!e.actor) return mid;
  e.actor.raising = { name: def.name.toLowerCase(), cells: rest.flat(), things, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, z: first };
  e.actor.working = { recipe, t: 0, x: mid.x, y: mid.y, hp: e.hp };
  if (!rest.length) finish(ctx, e, claim);
  return mid;
}

/** Inside the kit's ground, or within `raise.reach` m of it, from its footing to its roof. */
export function bySite(ctx: SimContext, o: Entity, g: NonNullable<NonNullable<Entity['actor']>['raising']>): boolean {
  const m = ctx.content.rules.crafting.raise.reach;
  return o.pos.x > g.x0 - m && o.pos.x < g.x1 + 1 + m && o.pos.y > g.y0 - m && o.pos.y < g.y1 + 1 + m && o.z > g.z - 2 && o.z < g.z + 12;
}

/** One tick of raising: while you stay by it (hurt or not), each stroke lays the next cells, more with friends standing by who are not busy. */
export function raiseStep(ctx: SimContext, e: Entity, claim: (o: Entity) => void): void {
  const a = e.actor;
  const w = a?.working;
  const g = a?.raising;
  if (!a || !w || !g) return;
  const rules = ctx.content.rules.crafting;
  w.hp = e.hp;
  if (e.dead || (e.player?.downed ?? 0) > 0 || isDisabled(ctx.content, e.status) || !bySite(ctx, e, g)) return;
  if (++w.t % rules.stroke !== 0) return;
  let hands = 1;
  for (const id of Object.values(ctx.state.players)) {
    const o = ctx.state.entities.get(id);
    if (o && o !== e && !o.dead && !o.actor?.working && bySite(ctx, o, g)) hands++;
  }
  const left: number[] = [];
  let laid = 0;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i + 4 < g.cells.length; i += 5) {
    const [x = 0, y = 0, z = 0, s = 0, m = 0] = g.cells.slice(i, i + 5);
    if (laid >= rules.raise.cells * hands || inTheWay(ctx, x, y, z)) {
      left.push(x, y, z, s, m);
      continue;
    }
    ctx.state.volume.set(x, y, z, s, m);
    noteLaid(ctx, e, x, y, z);
    laid++;
    sx += x;
    sy += y;
    sz += z;
  }
  g.cells = left;
  const next = left[2] ?? Infinity;
  g.things = g.things.filter((t) => {
    if (Math.floor(t.z) >= next) return true;
    claim(ctx.spawn(t.thing, t.x, t.y, { z: t.z, prevZ: t.z, angle: t.angle }));
    return false;
  });
  if (laid) ctx.emit({ type: 'placed', entity: e.id, recipe: w.recipe, x: sx / laid + 0.5, y: sy / laid + 0.5, z: sz / laid + 0.5, course: true });
  if (!left.length) finish(ctx, e, claim);
}

/** Leaves the frame as it stands now (its furniture not yet set in is lost with the rest). */
export function leaveRaising(ctx: SimContext, e: Entity): void {
  const a = e.actor;
  if (!a?.raising) return;
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `You leave the frame of your ${a.raising.name} half raised.` });
  delete a.raising;
  delete a.working;
}

function finish(ctx: SimContext, e: Entity, claim: (o: Entity) => void): void {
  const a = e.actor;
  const g = a?.raising;
  if (!a || !g) return;
  for (const t of g.things) claim(ctx.spawn(t.thing, t.x, t.y, { z: t.z, prevZ: t.z, angle: t.angle }));
  const r = a.working ? ctx.content.recipes[a.working.recipe] : undefined;
  if (r) a.sheet.skills[r.skill].xp += r.seconds * ctx.content.rules.crafting.xp;
  delete a.raising;
  delete a.working;
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `Your ${g.name} stands.`, moment: 'ready' });
}

/** A solid body (someone, a thing) stands where the cell goes: it waits until they step out. */
function inTheWay(ctx: SimContext, x: number, y: number, z: number): boolean {
  return ctx.query.near(x + 0.5, y + 0.5, 1.5).some((o) => {
    const b = bodyOf(ctx.content, ctx.state.tick, o);
    return b.solid && !o.dead && Math.abs(o.pos.x - x - 0.5) < 0.5 + b.radius && Math.abs(o.pos.y - y - 0.5) < 0.5 + b.radius && o.z < z + 1 && o.z + b.height > z;
  });
}
