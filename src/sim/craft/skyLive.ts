// The sky way of a travelling group: near a player its ship and crew are built where its record is, flown along its journey for real, and folded back into the record once nobody is near
import type { CraftDef, Entity, Group, GroupWay, SimContext, Vec2 } from '../../types';
import { thingDef } from '../../content';
import { buildCraft } from './craftBuild';
import { aboard } from '../hullRoom';
import { crewShip } from './crewBuild';
import { groundUnder } from './flying';
import { companyOf, fold, leaves, manHelm, shareOut, shore, watched } from './company';
import { arrive, groupAt } from '../groupClock';

/** The highest ground (or roof) round a spot, about a ship's length across: what a ship built there must clear. */
function groundAround(ctx: SimContext, p: Vec2): number {
  let g = -Infinity;
  for (const [dx, dy] of [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15]] as const) {
    g = Math.max(g, ctx.tiles.ground(p.x + dx, p.y + dy), ctx.state.volume.worldTop(p.x + dx, p.y + dy));
  }
  return g;
}

/** Metres round a landing spot that must be loaded before it is judged (about a house across). */
const SPARE = 24;
/** Metres round the hull kept clear of roofs and slopes: a ship settles within a few metres of its spot. */
const ROOM = 1;
/** Trees or rocks a ship may set down over, at most. */
const FEW = 8;

/**
 * Open ground near a spot to set a ship of `cd` down on, lying to `yaw`: the spot itself or the nearest of rings round it
 * where nothing stands under the hull (every metre: no roof or wall; at most a few trees or rocks, which its deck rides
 * over) and the ground is near level; the fewest trees found if no spot is clear of them. Ground not yet loaded round it
 * is not judged: the spot is kept as it is. Never on top of another ship lying there, nor where one is bound (`self` is not another).
 */
export function clearSpot(ctx: SimContext, cd: CraftDef, p: Vec2, yaw: number, self?: Entity): Vec2 {
  const { tiles, state } = ctx;
  const k = Math.max(cd.size[0], cd.size[1]) / 2 + SPARE;
  const known = (x: number, y: number): boolean => tiles.loaded(x - k, y - k) && tiles.loaded(x + k, y - k) && tiles.loaded(x - k, y + k) && tiles.loaded(x + k, y + k) && tiles.loaded(x, y - k) && tiles.loaded(x, y + k) && tiles.loaded(x - k, y) && tiles.loaded(x + k, y);
  const [x0, y0] = cd.low ?? [0, 0];
  // Room for both hulls whichever way they swing, middle to middle.
  const half = (d: CraftDef | undefined): number => (d ? Math.hypot(d.size[0], d.size[1]) / 2 : 0);
  const others = [...state.entities.values()].filter((o) => o.craft && !o.dead && o !== self && Math.hypot(o.pos.x - p.x, o.pos.y - p.y) < 250).flatMap((o) => {
    const r = half(cd) + half(thingDef(ctx.content, o.def).craft);
    return [{ x: o.pos.x, y: o.pos.y, r }, ...(o.craft?.course?.land ? [{ x: o.craft.course.x, y: o.craft.course.y, r }] : [])];
  });
  const taken = (x: number, y: number): boolean => others.some((o) => Math.hypot(o.x - x, o.y - y) < o.r);
  // Trees and rocks under the hull it may set down over a few of (its deck rides above them); never a roof or a slope.
  const trees = (x: number, y: number): number => {
    if (taken(x, y)) return Infinity;
    const at = { pos: { x, y }, angle: yaw };
    let lo = Infinity;
    let hi = -Infinity;
    let n = 0;
    // The hull's box seen from above with room to settle a little off the spot, on the whole metres its own ground is read at (craftSystem groundUnder).
    for (let i = x0 - ROOM; i <= cd.size[0] + ROOM; i += 1) {
      for (let j = y0 - ROOM; j <= cd.size[1] + ROOM; j += 1) {
        const q = aboard(at, cd, i, j);
        if (tiles.blocked(q.x, q.y) && ++n > FEW) return Infinity;
        const g = tiles.ground(q.x, q.y);
        lo = Math.min(lo, g);
        hi = Math.max(hi, g, state.volume.worldTop(q.x, q.y));
        if (hi - lo >= 2) return Infinity;
      }
    }
    return n;
  };
  if (!known(p.x, p.y) || trees(p.x, p.y) === 0) return { x: p.x, y: p.y };
  // The nearest spot with nothing under it; failing that, the one with fewest trees.
  let best: Vec2 = { x: p.x, y: p.y };
  let fewest = trees(p.x, p.y);
  // Rough ground all round: still never on top of another ship.
  let spare: Vec2 | null = taken(p.x, p.y) ? null : best;
  for (let r = 15; r <= 150; r += 15) {
    const n = Math.round(r / 7.5);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = p.x + Math.cos(a) * r;
      const y = p.y + Math.sin(a) * r;
      if (!known(x, y)) continue;
      const t = trees(x, y);
      if (t === 0) return { x, y };
      if (t < fewest) [best, fewest] = [{ x, y }, t];
      if (!spare && !taken(x, y)) spare = { x, y };
    }
  }
  return fewest < Infinity ? best : (spare ?? best);
}

/** Where its helmsman is taking it now: its leg's end, or where it waits (held or set down there). */
function setCourse(ctx: SimContext, f: Group, ship: Entity): void {
  const v = ctx.content.journeys[f.journey];
  if (!ship.craft) return;
  ship.craft.course = f.stage === 'out' ? { x: f.to.x, y: f.to.y, land: !!v?.land, ...(f.high ? { high: f.high } : {}) } : v?.land ? { x: f.to.x, y: f.to.y, land: true } : { x: ship.pos.x, y: ship.pos.y, land: false };
}

/** Builds a company's ship and crew where its record is now, the helmsman at the wheel, bound where its journey takes it. */
function materialize(ctx: SimContext, f: Group): Entity | null {
  const { content, state } = ctx;
  const crew = content.groups[f.kind]?.ship;
  const cd = crew ? thingDef(content, crew.thing).craft : undefined;
  if (!crew || !cd) return null;
  const v = content.journeys[f.journey];
  // Set down there: on open ground near its spot, not on a roof or a tree.
  const unit = groupAt(f, state.tick);
  const yaw = f.stage === 'out' ? Math.atan2(f.to.y - unit.y, f.to.x - unit.x) : (f.id * 2.399) % (Math.PI * 2);
  const at = f.stage === 'there' && v?.land ? clearSpot(ctx, cd, unit, yaw) : unit;
  if (f.stage === 'there') f.to = { ...at };
  // Set down on open ground (near level, so a little over the ground where its pivot is); else aloft, clear of all round,
  // coming down once the ground there can be judged (keepLive).
  const landed = f.stage === 'there' && !!v?.land && ctx.tiles.loaded(at.x, at.y);
  const z = landed ? ctx.tiles.ground(at.x, at.y) + cd.clearance + 2.5 : Math.max(groundAround(ctx, at) + (cd.flight?.called.cruise ?? 0), f.stage === 'out' ? (f.high ?? 0) : 0);
  // Built with its pivot at the unit's spot: the hull reaches back and to the sides from there.
  const ship = buildCraft(ctx, crew.thing, at.x, at.y, z, yaw);
  if (!ship) return null;
  const hands = crewShip(ctx, ship, f.kind);
  shareOut(ctx, f, hands);
  manHelm(ctx, ship, hands);
  // Aether for the voyage.
  for (const o of state.entities.values()) if (o.ride?.craft === ship.id && o.control && thingDef(content, o.def).station?.channel === cd.flight?.fuel) o.control.v = Math.max(o.control.v, 1500);
  f.live = [ship.id];
  setCourse(ctx, f, ship);
  if (f.stage === 'there') shore(ctx, f, ship, true);
  return ship;
}

/**
 * One look at a company whose ship is about: lost if the ship is gone or nobody of its crew is left (the ship stays,
 * free for the taking); its journey moved on as the ship arrives and its stay runs out; folded once nobody is near.
 * Returns false once it is a unit again (or lost).
 */
function keepLive(ctx: SimContext, f: Group, players: readonly Entity[]): boolean {
  const { state, content } = ctx;
  const co = companyOf(ctx, f);
  if (!co) return false;
  const { ship, hands } = co;
  const craft = ship.craft;
  if (!craft) return false;
  const R = content.rules.groups.ship;
  const v = content.journeys[f.journey];
  const p = ship.pos;
  if (f.stage === 'out') {
    // Hunting: it follows its prey's ship or unit.
    const prey = v?.to === 'prey' ? state.groups?.list.find((o) => o.id === f.target && !o.lost) : undefined;
    if (prey) {
      const ps = prey.live?.[0] !== undefined ? state.entities.get(prey.live[0]) : undefined;
      f.to = ps ? { x: ps.pos.x, y: ps.pos.y } : groupAt(prey, state.tick);
      setCourse(ctx, f, ship);
    }
    // Coming in to land: its spot moved to open ground once in sight of it (a clear spot is its own).
    const cd = thingDef(content, ship.def).craft;
    if (cd && v?.land && !prey && Math.hypot(f.to.x - p.x, f.to.y - p.y) < 100) {
      const c = clearSpot(ctx, cd, f.to, Math.atan2(f.to.y - p.y, f.to.x - p.x), ship);
      if (c.x !== f.to.x || c.y !== f.to.y) {
        f.to = c;
        setCourse(ctx, f, ship);
      }
    }
    const slow = Math.hypot(craft.vel.x, craft.vel.y) < 1.5;
    if (Math.hypot(f.to.x - p.x, f.to.y - p.y) < R.near && (slow || !v?.land)) {
      arrive(ctx, f, false);
      // Setting down: on the open spot it chose; else it holds where it is.
      if (!v?.land) f.to = { x: p.x, y: p.y };
      setCourse(ctx, f, ship);
      shore(ctx, f, ship, true);
    }
  } else if (state.tick < f.end) {
    // Set down, it keeps to open ground: come to rest high on a roof or wall (one raised since its spot was chosen, or turned onto), it moves off.
    const cd = thingDef(content, ship.def).craft;
    const perched = !!cd && ship.z - ctx.tiles.ground(p.x, p.y) > cd.clearance + 3 && Math.hypot(f.to.x - p.x, f.to.y - p.y) < R.near && Math.abs(craft.vz) < 0.2 && ship.z <= groundUnder(ctx, cd, p.x, p.y, ship.angle) + cd.clearance + 0.5;
    if (cd && v?.land && perched) {
      const c = clearSpot(ctx, cd, p, ship.angle, ship);
      if ((c.x !== p.x || c.y !== p.y) && (c.x !== f.to.x || c.y !== f.to.y)) {
        f.to = c;
        craft.course = { x: c.x, y: c.y, land: true };
        shore(ctx, f, ship, true);
      }
    }
  } else if (leaves(ctx, f, ship, hands)) setCourse(ctx, f, ship);
  if (watched(ctx, f, ship, players)) return true;
  fold(ctx, f, ship);
  return false;
}

/** Ships and their crews, for the travelling groups of the sky. */
export const skyWay: GroupWay = { make: (ctx, g) => !!materialize(ctx, g), keep: keepLive };
