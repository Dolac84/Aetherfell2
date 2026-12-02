import { turnCell, type Entity, type Location, type Placement, type PlannedStructure, type SimContext, type SpawnInit, type StructureReport } from '../../types';
import type { House, SiteLayout } from './sites';
import { fillText, thingDef } from '../../content';
import { houseFor } from './cityParts';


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

export function place(ctx: SimContext, thing: string, x: number, y: number, init: SpawnInit = {}): Entity {
  // On the floor here, never inside it (a house floor or a plinth over the ground).
  const z = ctx.state.volume.standAt(x, y, ctx.tiles.ground(x, y), thingDef(ctx.content, thing).body.height);
  return ctx.spawn(thing, x, y, { z, prevZ: z, ...init });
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

/** Someone who lives in house `h` and works as `role`: their routine spots, rack, quest and body. */
function settle(ctx: SimContext, loc: Location, site: SiteLayout, role: string, h: House, idx: number): void {
  const { state } = ctx;
  const job = ctx.content.roles[role];
  const names = ctx.content.villagerNames;
  const name = names[(loc.id * 7 + idx * 3) % names.length] ?? 'Nell';
  const g = h.geometry;
  const home = { x: g.home.x + 0.5, y: g.home.y + 0.5 };
  const door = { out: { x: g.out.x + 0.5, y: g.out.y + 0.5 }, in: { x: g.in.x + 0.5, y: g.in.y + 0.5 }, room: g.interior };
  // Their own spot at every place their routine (or the shared one) names.
  const haunts: Record<string, { x: number; y: number }> = { home };
  const words = new Set([...Object.values(job?.routine ?? {}), ...Object.values(ctx.content.rules.routine)].flat());
  for (const w of words) {
    const spot = hauntSpot(ctx, site, w, home);
    if (spot) haunts[w] = spot;
  }
  const stock = (job?.stock ?? []).map((st) => ({ ...st }));
  let questId: number | null = null;
  const qt = job?.quest;
  if (qt) {
    questId = state.nextQuestId++;
    state.quests.push({
      id: questId,
      title: fillText(qt.title, { place: loc.name }),
      giver: 0,
      giverName: name,
      kind: qt.kind,
      targetKind: qt.kind === 'cull' ? qt.target : qt.kind === 'fetch' ? qt.item : qt.site,
      ...(qt.kind === 'explore' ? { what: qt.what } : {}),
      targetLocation: loc.id,
      needed: qt.kind === 'explore' ? 1 : qt.count,
      progress: 0,
      state: 'offered',
      reward: qt.reward,
    });
  }
  // They start the day at home and walk out to wherever their routine sends them.
  const v = place(ctx, job?.body ?? 'villager', home.x, home.y, { site: loc.id, npc: { name, role, home, haunts, door, locationId: loc.id, questId, stock } });
  const q = questId === null ? undefined : state.quests.find((qq) => qq.id === questId);
  if (q) q.giver = v.id;
}

/** A place's buildings by recipe id (worked out once per plan). */
const kinds = new WeakMap<SiteLayout, Map<string, House[]>>();
function byKind(site: SiteLayout): Map<string, House[]> {
  let m = kinds.get(site);
  if (m) return m;
  kinds.set(site, (m = new Map()));
  for (const s of site.plan) {
    const list = m.get(s.id) ?? [];
    list.push(houseFor(s));
    m.set(s.id, list);
  }
  return m;
}

/** Open ground here: no tile obstacle near and nothing of the 3D layer overhead. */
function openAt(ctx: SimContext, x: number, y: number): boolean {
  const ring = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]];
  return ring.every(([dx, dy]) => !ctx.tiles.blocked(x + (dx ?? 0), y + (dy ?? 0))) && ctx.state.volume.topAt(x, y) <= ctx.tiles.ground(x, y) + 0.05;
}

/**
 * One person's spot for a place word of a routine: 'home', 'square' (somewhere open near the middle),
 * 'edge' (out past the houses) or a building recipe id (a clear cell inside the nearest such building).
 * Null when the place has none, so the routine skips that word.
 */
function hauntSpot(ctx: SimContext, site: SiteLayout, word: string, home: { x: number; y: number }): { x: number; y: number } | null {
  const { rng, state } = ctx;
  const sx = site.square.x + 0.5;
  const sy = site.square.y + 0.5;
  if (word === 'home') return home;
  if (word === 'square' || word === 'edge') {
    // Spread over the whole open square, not bunched at its middle.
    const around = Math.max(5, site.layout.shape === 'village' ? site.layout.square * 0.7 : 5);
    for (let tries = 0; tries < 16; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const r = word === 'square' ? rng.range(0, around) : site.radius + rng.range(2, 8);
      const x = sx + Math.cos(a) * r;
      const y = sy + Math.sin(a) * r;
      // Ground not loaded yet (far across a vast place) is taken as it is, never made just to look at it.
      if (!ctx.tiles.loaded(x, y) || openAt(ctx, x, y)) return { x, y };
    }
    return word === 'square' ? { x: sx, y: sy } : null;
  }
  // Any building raised here, not only the ones someone lives in (taverns, barns and halls have no householder).
  let best: House | null = null;
  for (const h of byKind(site).get(word) ?? []) {
    if (!best || Math.hypot(h.x0 - home.x, h.y0 - home.y) < Math.hypot(best.x0 - home.x, best.y0 - home.y)) best = h;
  }
  if (!best) return null;
  // A post outside its front, beside the door (a gate's watch keeps the way from outside).
  const s = best.structure;
  if (ctx.content.structures[word]?.post === 'front') {
    const [px, py] = turnCell(Math.floor(s.w / 2) + (rng.chance(0.5) ? -1 : 1) * Math.ceil(s.w / 4), -2, s.w, s.d, s.rot);
    return { x: s.x + px + 0.5, y: s.y + py + 0.5 };
  }
  const r = best.geometry.interior;
  for (let tries = 0; tries < 12; tries++) {
    const x = r.x0 + rng.int(r.x1 - r.x0 + 1) + 0.5;
    const y = r.y0 + rng.int(r.y1 - r.y0 + 1) + 0.5;
    if (!ctx.tiles.loaded(x, y)) return { x, y };
    const g = ctx.tiles.ground(x, y);
    if (!state.volume.solidBetween(x, y, g + 0.6, g + 1.5)) return { x, y };
  }
  return { x: best.geometry.home.x + 0.5, y: best.geometry.home.y + 0.5 };
}
