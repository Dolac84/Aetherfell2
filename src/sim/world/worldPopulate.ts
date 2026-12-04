// Brings a place into being a few buildings and people a tick: raising its structures, furnishing them, and moving in its people.
import type { Location, Placement, PlannedStructure, SimContext, StructureReport } from '../../types';
import type { House, SiteLayout } from './sites';
import { fillText, thingDef } from '../../content';
import { settle } from './villagers';
import { place } from './worldPlacer';

// Where a thing is put down lives in worldPlacer.ts; kept exported here so existing import paths still find it.
export { place } from './worldPlacer';


/** Buildings of the place's usual size it raises per tick (a big one counts as several), so a whole city goes up over a few
 * seconds instead of in one stall. */
export const BUILDS_PER_TICK = 4;
/** A very large place (a megacity) goes up faster, so it is standing within about half a minute. */
export const BUILDS_FULL_IN = 600;

/** A plan in the order it goes up: nearest `from` first (kept per plan while `from` holds). */
const orders = new WeakMap<readonly PlannedStructure[], { x: number; y: number; list: readonly PlannedStructure[] }>();
function nearFirst(plan: readonly PlannedStructure[], from: { x: number; y: number } | undefined): readonly PlannedStructure[] {
  if (!from) return plan;
  const o = orders.get(plan);
  if (o && o.x === from.x && o.y === from.y) return o.list;
  const d = (s: PlannedStructure): number => (s.x + s.fx / 2 - from.x) ** 2 + (s.y + s.fy / 2 - from.y) ** 2;
  const list = [...plan].sort((a, b) => d(a) - d(b));
  orders.set(plan, { x: from.x, y: from.y, list });
  return list;
}

/**
 * Raises the next few of a place's planned structures in `plan` (all of it, or one patch of a vast place), fallen at least
 * `ruin` (0..1), nearest `from` (where the party is as it begins) first; true once all of them stand. A patch goes up at
 * the pace of its `whole` place.
 */
export function raise(ctx: SimContext, loc: Location, plan: readonly PlannedStructure[], ruin = 0, from?: { x: number; y: number }, whole = plan.length): boolean {
  const total = plan.length;
  let n = loc.built ?? 0;
  if (n === 0 && from) loc.from = { x: from.x, y: from.y };
  plan = nearFirst(plan, loc.from);
  const perTick = Math.max(BUILDS_PER_TICK, Math.ceil(whole / BUILDS_FULL_IN));
  // Shared out by ground covered, never fewer than one building a tick.
  let left = perTick * meanArea(plan);
  for (let k = 0; (k === 0 || left > 0) && n < total; k++, n++) {
    const s = plan[n];
    if (s) left -= s.w * s.d;
    const recipe = s ? ctx.content.structures[s.id] : undefined;
    if (!s || !recipe) continue;
    // Its district's materials over the recipe's.
    const plain = s.look ? { ...recipe, materials: { ...recipe.materials, ...s.look } } : recipe;
    // Fallen further where the place says so (the same building, as a ruin under the land).
    const def = ruin > (plain.decay ?? 0) ? { ...plain, decay: ruin } : plain;
    const report = ctx.build(def, { x: s.x, y: s.y, rot: s.rot, size: [s.w, s.d], ground: (x, y) => ctx.tiles.ground(x, y) }, s.seed);
    furnish(ctx, loc, report);
  }
  loc.built = n;
  return n >= total;
}

const areas = new WeakMap<readonly PlannedStructure[], number>();
function meanArea(plan: readonly PlannedStructure[]): number {
  let a = areas.get(plan);
  if (a === undefined) areas.set(plan, (a = plan.reduce((t, s) => t + s.w * s.d, 0) / Math.max(1, plan.length)));
  return a;
}

/** Puts the things a building holds (beds, tables, chests, torches…) inside it. */
export function furnish(ctx: SimContext, loc: Location, report: StructureReport): void {
  for (const f of report.furnishings) {
    // Things made to hang on a wall go up on it: their angle faces away from the wall, and a cell is half a metre across.
    const m = thingDef(ctx.content, f.thing).mount;
    const back = m ? 0.5 - m.flush : 0;
    const z = f.z + (m?.height ?? 0);
    ctx.spawn(f.thing, f.x - Math.cos(f.angle) * back, f.y - Math.sin(f.angle) * back, { z, prevZ: z, angle: f.angle, site: loc.id });
  }
}

/** Finds a free spot for a placement, trying a few times so nothing lands inside a wall. */
export function spot(ctx: SimContext, site: SiteLayout, p: Placement, houseIdx: number, here: (x: number, y: number) => boolean = () => true): { x: number; y: number } | null {
  const cx = site.cx + 0.5;
  const cy = site.cy + 0.5;
  for (let tries = 0; tries < 8; tries++) {
    let x = cx;
    let y = cy;
    if (p.at === 'centre') {
      x += p.offset?.[0] ?? 0;
      y += p.offset?.[1] ?? 0;
    } else if (p.at === 'ring') {
      const a = ctx.rng.range(0, Math.PI * 2);
      const d = ctx.rng.range(p.min, p.max);
      x += Math.cos(a) * d;
      y += Math.sin(a) * d;
    } else {
      const h = site.houses[houseIdx];
      // Houses raised in the 3D layer are furnished by their own recipe.
      if (!h || h.structure) return null;
      x = p.corner === 'near' ? h.x0 + 1.5 : h.x1 - 0.5;
      y = p.corner === 'near' ? h.y0 + 1.5 : h.y1 - 0.5;
    }
    // Somewhere else (another patch of a vast place) is left for when that part goes up, never looked at now.
    if (!here(x, y)) return null;
    // Not inside or on top of anything built in the 3D layer.
    if (!ctx.tiles.blocked(x, y) && !ctx.tiles.info(x, y).liquid && ctx.state.volume.topAt(x, y) <= ctx.tiles.ground(x, y) + 0.05) return { x, y };
    if (p.at !== 'ring') return null;
  }
  return null;
}

/** How many people or things a place moves in per tick (a whole town at once is a stall; this is done in well under a second). */
export const FILLS_PER_TICK = 12;

/**
 * Fills a place with its people and things, a few a tick (`loc.filled` counts how far it got, so a save mid-way carries on);
 * true once all are in. `here` limits it to the spots of one patch (a vast place fills as it goes up).
 */
export function populate(ctx: SimContext, loc: Location, site: SiteLayout, here: (x: number, y: number) => boolean = () => true): boolean {
  const { rng } = ctx;
  const def = ctx.content.sites[site.kind];
  if (!def) return true;
  const from = loc.filled ?? 0;
  let k = 0;
  let made = 0;
  let stop = false;
  /** Whether the next one is still to do (earlier ones are in); once the tick's share is made, or looked through, `stop`. */
  const mine = (): boolean => {
    if (stop) return false;
    if (made >= FILLS_PER_TICK || k - from >= FILLS_PER_TICK * 8) {
      stop = true;
      return false;
    }
    return k++ >= from;
  };
  const done = (): boolean => {
    loc.filled = stop ? k : undefined;
    return !stop;
  };
  // The population list, as data.
  for (const entry of def.population) {
    const p = entry.place;
    const slots = p.at === 'house' ? site.houses.map((_, i) => i).filter((i) => i >= p.first && (i - p.first) % p.every === 0) : [-1];
    for (const houseIdx of slots) {
      // A house outside `here` (elsewhere in a vast place) takes no turn of the share.
      const h = site.houses[houseIdx];
      if (h && !here(h.geometry.home.x, h.geometry.home.y)) continue;
      for (let n = 0; n < entry.count; n++) {
        if (!mine()) {
          if (stop) return done();
          continue;
        }
        if (!rng.chance(entry.chance)) continue;
        const at = spot(ctx, site, p, houseIdx, here);
        if (!at) continue;
        place(ctx, entry.thing, at.x, at.y, entry.item ? { item: { ...entry.item }, site: loc.id } : { site: loc.id });
        made++;
      }
    }
  }
  // Signposts and shop signs, reading what the layout wrote on them.
  if (!mine()) {
    if (stop) return done();
  } else for (const sg of site.signs) if (here(sg.x, sg.y)) place(ctx, sg.thing, sg.x, sg.y, { site: loc.id, label: fillText(sg.text, { place: loc.name }) });
  // Where each kind of building stands (outside its door), for giving directions; the nearest to the middle of each kind.
  const sq = { x: site.square.x + 0.5, y: site.square.y + 0.5 };
  const landmarks: Record<string, { x: number; y: number }> = { square: sq };
  for (const h of loc.landmarks ? [] : [...site.houses, ...site.workplaces]) {
    const at = { x: h.geometry.out.x + 0.5, y: h.geometry.out.y + 0.5 };
    const was = landmarks[h.building];
    if (!was || Math.hypot(at.x - sq.x, at.y - sq.y) < Math.hypot(was.x - sq.x, was.y - sq.y)) landmarks[h.building] = at;
  }
  loc.landmarks ??= landmarks;
  // One villager per house, taking the site's roles in turn; then the staff of each workplace, who live over the shop.
  // What each role sells, asks and wears, and the body it has, is data.
  const roles = def.villagers ?? [];
  let n = 0;
  const homeHere = (h: House): boolean => here(h.geometry.home.x, h.geometry.home.y);
  // Only those whose home is in `here` take a turn of the tick's share (the rest of a vast place's folk cost nothing).
  const one = (role: string, h: House): boolean => {
    const idx = n++;
    if (!homeHere(h)) return true;
    if (!mine()) return !stop;
    settle(ctx, loc, site, role, h, idx);
    made++;
    return true;
  };
  if (roles.length > 0) for (const [idx, h] of site.houses.entries()) if (!one(roles[idx % roles.length] ?? 'farmer', h)) return done();
  for (const h of site.workplaces) {
    const staff = ctx.content.structures[h.building]?.staff;
    if (!staff) continue;
    for (let s = 0; s < staff.count; s++) {
      const role = staff.roles[(h.structure.seed + s) % staff.roles.length];
      if (role && !one(role, h)) return done();
    }
  }
  return done();
}
