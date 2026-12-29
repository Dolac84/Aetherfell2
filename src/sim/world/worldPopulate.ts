import { stackFor } from '../hearthwood';
import { keepToWard, tradesOf, wardAt } from './wardFolk';
import { addItem, GROUND_Z, packKey, type Entity, type HouseGeometry, type Location, type NpcData, type PassageRef, type StructureDef, type Placement, type PlannedStructure, type SimContext, type SpawnInit, type StructureReport } from '../../types';
import type { House, SiteLayout } from './sites';
import { cropRipe, fillText, hash3, rackOf, thingDef, waysOf } from '../../content';
import { heartless } from '../hearts';
import { massReady } from './siteMass';
import { tileCode } from '../../content/tiles';
import { portOfSite } from './crossings';
import { hauntSpot } from './haunts';
import { featureRoll, villageIn } from './siteKinds';
import { BORN, foundFamilies, houseOf, seatName } from '../kin';
import { pickedOver } from '../delving';
import { foundTales } from '../tales';
import { dressed } from '../racks';
import { fortuneOf } from '../stores';
import { makeRng } from '../rng';
import { bookAt, bookHere } from '../homes';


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
 * the pace of its `whole` place. A building at a time (`loc.built` holds how far it got, so a save in between carries on).
 */
export function* raise(ctx: SimContext, loc: Location, plan: readonly PlannedStructure[], ruin = 0, from?: { x: number; y: number }, whole = plan.length): Generator<void, boolean> {
  const total = plan.length;
  let n = loc.built ?? 0;
  if (n === 0 && from) loc.from = { x: from.x, y: from.y };
  plan = nearFirst(plan, loc.from);
  // A square of a wonder is thousands of cells: one a tick.
  const perTick = plan[0]?.mid ? 1 : Math.max(BUILDS_PER_TICK, Math.ceil(whole / BUILDS_FULL_IN));
  // Shared out by ground covered, never fewer than one building a tick.
  let left = perTick * meanArea(plan);
  for (let k = 0; (k === 0 || left > 0) && n < total; k++) {
    const s = plan[n];
    const recipe = s ? ctx.content.structures[s.id] : undefined;
    // A thick square of a wonder is worked out over a few ticks before it goes up.
    if (s?.mid && !massReady(ctx.content, s, heartless(ctx.state, s.mid.x, s.mid.y))) break;
    n++;
    if (s) left -= s.w * s.d;
    // Below the land a passage is not raised as a ruin: its twin meets whoever comes down it (sim/travel.ts).
    if (!s || !recipe || (recipe.passage && ruin > 0)) continue;
    // Its district's materials over the recipe's.
    const plain = s.look ? { ...recipe, materials: { ...recipe.materials, ...s.look } } : recipe;
    // Fallen further where the place says so (the same building, as a ruin under the land).
    const def = ruin > (plain.decay ?? 0) ? { ...plain, decay: ruin } : plain;
    const report = ctx.build(def, { x: s.x, y: s.y, rot: s.rot, size: [s.w, s.d], ground: (x, y) => ctx.tiles.ground(x, y), ...(s.mid ? { of: { ...s.mid, seed: s.seed, spent: heartless(ctx.state, s.mid.x, s.mid.y) }, z: Math.ceil(ctx.tiles.ground(s.mid.x, s.mid.y) - 0.05) } : {}) }, s.seed);
    furnish(ctx, loc, report);
    if (def.passage) standWay(ctx, def, { id: s.id, x: s.x, y: s.y, rot: s.rot, w: s.w, d: s.d, seed: s.seed, z: report.floor, open: 'top' }, report, loc.id);
    loc.built = n;
    yield;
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

/** Puts a passage's way mid-hallway: the one leading to the realm where its other end opens. */
export function standWay(ctx: SimContext, def: StructureDef, ref: PassageRef, report: StructureReport, site?: number): void {
  const way = report.way;
  const thing = def.passage?.way[ref.open];
  if (!way || !thing) return;
  // A way faces where it leads: on down the hallway at its top end, back up it at the bottom end (the twin's).
  const angle = way.angle + (ref.open === 'bottom' ? Math.PI : 0);
  ctx.spawn(thing, way.x, way.y, { z: way.z, prevZ: way.z, angle, passage: ref, ...(site !== undefined ? { site } : {}) });
}

/** Puts the things a building holds (beds, tables, chests, torches…) inside it. */
export function furnish(ctx: SimContext, loc: Location | null, report: StructureReport): void {
  for (const f of report.furnishings) {
    // Things made to hang on a wall go up on it: their angle faces away from the wall, and a cell is half a metre across.
    const m = thingDef(ctx.content, f.thing).mount;
    const back = m ? 0.5 - m.flush : 0;
    const z = f.z + (m?.height ?? 0);
    ctx.spawn(f.thing, f.x - Math.cos(f.angle) * back, f.y - Math.sin(f.angle) * back, { z, prevZ: z, angle: f.angle, ...(loc ? { site: loc.id } : {}) });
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
    } else if (p.at === 'store') {
      const at = storeSpots(site)[houseIdx] ?? site.square;
      // Beside the spot if it is taken (a well, a market stall).
      x = at.x + 0.5 + (p.offset?.[0] ?? 0) + (tries ? ctx.rng.range(-3, 3) : 0);
      y = at.y + 0.5 + (p.offset?.[1] ?? 0) + (tries ? ctx.rng.range(-3, 3) : 0);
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
    if (p.at !== 'ring' && p.at !== 'store') return null;
  }
  return null;
}

/** Where a place's common stores stand: its layout's spots (a city's quarters), else its square. */
const storeSpots = (site: SiteLayout): readonly { x: number; y: number }[] => site.stores ?? [site.square];

/** How many people or things a place moves in per tick (a whole town at once is a stall; this is done in well under a second). */
export const FILLS_PER_TICK = 12;

/**
 * Fills a place with its people and things, a few a tick (`loc.filled` counts how far it got, so a save mid-way carries on);
 * true once all are in; one of them at a time. `here` limits it to the spots of one patch (a vast place fills as it goes up).
 */
export function* populate(ctx: SimContext, loc: Location, site: SiteLayout, here: (x: number, y: number) => boolean = () => true, below = false): Generator<void, boolean> {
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
  /** One more is in. */
  const one = (): void => {
    made++;
    loc.filled = k;
  };
  const done = (): boolean => {
    loc.filled = stop ? k : undefined;
    return !stop;
  };
  // The population list, as data (the land's: below, the fallen place keeps only its folk).
  const had = below ? undefined : bookAt(ctx.state, ctx.content, ctx.state.realm, loc.id)?.picked;
  for (const [ei, entry] of below ? [] : def.population.entries()) {
    const p = entry.place;
    const slots = p.at === 'house' ? site.houses.map((_, i) => i).filter((i) => i >= p.first && (i - p.first) % p.every === 0) : p.at === 'store' ? storeSpots(site).map((_, i) => i) : [-1];
    for (const houseIdx of slots) {
      // A house outside `here` (elsewhere in a vast place) takes no turn of the share.
      const h = p.at === 'house' ? site.houses[houseIdx] : undefined;
      if (h && !here(h.geometry.home.x, h.geometry.home.y)) continue;
      for (let n = 0; n < entry.count; n++) {
        if (!mine()) {
          if (stop) return done();
          continue;
        }
        if (!featureRoll(ctx.state.seed, site.rx, site.ry, ei, n, entry.chance)) continue;
        // Raised as its structure instead (a stair down as a barrow, whose way comes with it): never stood up bare.
        if (entry.build) continue;
        const picked = pickedOver(ctx, loc, had, entry.thing, ei, n);
        // Whoever went through it left the chest standing open; the rest is gone, or lies broken.
        if (picked && !thingDef(ctx.content, entry.thing).container && (entry.item || thingDef(ctx.content, entry.thing).onDestroy?.loot)) continue;
        const at = spot(ctx, site, p, houseIdx, here);
        if (!at) continue;
        const o = place(ctx, entry.thing, at.x, at.y, entry.item ? { item: { ...entry.item }, site: loc.id } : { site: loc.id });
        if (picked && o.container) o.container = { ...o.container, opened: true, locked: false };
        one();
        yield;
      }
    }
  }
  // Signposts and shop signs, reading what the layout wrote on them.
  if (!mine()) {
    if (stop) return done();
  } else for (const sg of below ? [] : site.signs) if (here(sg.x, sg.y)) place(ctx, sg.thing, sg.x, sg.y, { site: loc.id, label: fillText(sg.text, { place: loc.name }) });
  if (k > from) loc.filled = k;
  // Where each kind of building stands (outside its door), for giving directions; the nearest to the middle of each kind.
  const sq = { x: site.square.x + 0.5, y: site.square.y + 0.5 };
  const landmarks: Record<string, { x: number; y: number }> = { square: sq };
  for (const h of loc.landmarks ? [] : [...site.houses, ...site.workplaces]) {
    const at = { x: h.geometry.out.x + 0.5, y: h.geometry.out.y + 0.5 };
    const was = landmarks[h.building];
    if (!was || Math.hypot(at.x - sq.x, at.y - sq.y) < Math.hypot(was.x - sq.x, was.y - sq.y)) landmarks[h.building] = at;
  }
  // A city's open grounds by name (the castle grounds, the cathedral close): folk send you to the nearest of each.
  for (const g of loc.landmarks ? [] : (site.grounds ?? [])) {
    const at = { x: (g.x0 + g.x1 + 1) / 2, y: (g.y0 + g.y1 + 1) / 2 };
    const was = landmarks[g.name];
    if (!was || Math.hypot(at.x - sq.x, at.y - sq.y) < Math.hypot(was.x - sq.x, was.y - sq.y)) landmarks[g.name] = at;
  }
  loc.landmarks ??= landmarks;
  // Only those whose home is in `here` take a turn of the tick's share (the rest of a vast place's folk cost nothing).
  const hearth = below ? def.under?.folk?.hearth : undefined;
  const beds = below ? def.under?.folk?.beds : undefined;
  const store = below ? def.under?.folk?.store : undefined;
  const stood: { x: number; y: number }[] = [];
  const lit = new Set<House>();
  for (const { idx, ...st } of roster(ctx, loc, site, below)) {
    const out = st.h.geometry.out;
    // One common store by the first door of each stretch of the ruin.
    const keeps = !!store && !stood.some((p) => Math.hypot(p.x - out.x, p.y - out.y) < store.apart);
    if (keeps) stood.push(out);
    // The first of a house brings its hearth and beds.
    const first = below && !lit.has(st.h);
    if (first) lit.add(st.h);
    if (!here(st.h.geometry.home.x, st.h.geometry.home.y)) continue;
    if (!mine()) {
      if (stop) return done();
      continue;
    }
    settle(ctx, loc, site, st, idx);
    one();
    if (!first) {
      yield;
      continue;
    }
    sweep(ctx, st.h.geometry);
    if (store && keeps) {
      const at = openBy(ctx, st.h.geometry);
      if (at) place(ctx, store.thing, at.x, at.y, { site: loc.id });
    }
    // By the door, not on its step: a hearth burns whoever walks through it.
    const by = hearth && openBy(ctx, st.h.geometry, store && keeps ? 1.6 : 0);
    if (hearth && by) place(ctx, hearth, by.x, by.y, { site: loc.id });
    if (beds) sowBeds(ctx, { ...beds, count: beds.count * (st.split?.of ?? 1) }, st.h.geometry.out.x, st.h.geometry.out.y);
    yield;
  }
  // Every roof with a hearth keeps its firewood by the door.
  for (const h of below ? [] : site.houses) {
    if (!here(h.geometry.home.x, h.geometry.home.y)) continue;
    if (!mine()) {
      if (stop) return done();
      continue;
    }
    const room = h.geometry.interior;
    const fire = ctx.query.near(h.geometry.home.x, h.geometry.home.y, 12).find((e) => thingDef(ctx.content, e.def).feeds && !e.stored && e.pos.x >= room.x0 && e.pos.x < room.x1 + 1 && e.pos.y >= room.y0 && e.pos.y < room.y1 + 1);
    const at = fire && openBy(ctx, h.geometry);
    if (!fire || !at) continue;
    stackFor(ctx, fire, place(ctx, ctx.content.rules.firewood.stack, at.x, at.y, { site: loc.id, angle: Math.atan2(h.geometry.out.y + 0.5 - at.y, h.geometry.out.x + 0.5 - at.x) }));
    one();
    yield;
  }
  // What each district of a city keeps by its doors.
  for (const h of below || !site.districtAt ? [] : site.houses) {
    if (!here(h.geometry.home.x, h.geometry.home.y)) continue;
    if (!mine()) {
      if (stop) return done();
      continue;
    }
    let r = hash3(h.geometry.out.x, h.geometry.out.y, 91, ctx.state.seed);
    const thing = ctx.content.districts[wardAt(site, h) ?? '']?.yard?.find((y: { share: number }) => (r -= y.share) < 0)?.thing;
    const at = thing && openBy(ctx, h.geometry, 1.2);
    if (!thing || !at) continue;
    place(ctx, thing, at.x, at.y, { site: loc.id });
    one();
    yield;
  }
  return done();
}

/**
 * A place's folk in order (each one's seat): one villager per house, taking the site's roles in turn; then the staff of
 * each workplace, who live over the shop. What each role sells, asks and wears, and the body it has, is data.
 */
function seatsOf(ctx: SimContext, site: SiteLayout, below: boolean): Seat[] {
  const out: Seat[] = [];
  if (below) {
    const folk = ctx.content.sites[site.kind]?.under?.folk;
    if (!folk) return out;
    let n = 0;
    for (const h of site.houses) {
      if (((h.structure.seed >>> 3) % 1000) / 1000 >= folk.share) continue;
      const q = h.geometry.interior;
      const of = Math.max(1, Math.round(((q.x1 - q.x0 + 1) * (q.y1 - q.y0 + 1)) / folk.room));
      for (let k = 0; k < of; k++) out.push({ role: folk.roles[n++ % folk.roles.length] ?? 'farmer', h, split: { k, of } });
    }
    return out;
  }
  const roles = ctx.content.sites[site.kind]?.villagers ?? [];
  const settled = roles.length && site.districtAt ? tradesOf(ctx, site, roles) : undefined;
  if (roles.length > 0) for (const [idx, h] of site.houses.entries()) out.push({ role: settled?.[idx] ?? roles[idx % roles.length] ?? 'farmer', h });
  for (const h of site.workplaces) {
    const staff = ctx.content.structures[h.building]?.staff;
    if (!staff) continue;
    for (let s = 0; s < staff.count; s++) {
      const role = staff.roles[(h.structure.seed + s) % staff.roles.length];
      if (role) out.push({ role, h });
    }
  }
  return out;
}

/** `split`: which of the households sharing a fallen hall this is, and of how many. */
type Seat = { role: string; h: House; split?: { k: number; of: number } };

/** A seat's holder as they are now: the house they live in and the work they do (someone born here has only the place's record of them). */
function seatNow(ctx: SimContext, loc: Location, seats: readonly Seat[], idx: number): Seat | undefined {
  const b = bookAt(ctx.state, ctx.content, ctx.state.realm, loc.id);
  const k = b?.kin?.[idx];
  const at = seats[houseOf(b, idx)] ?? seats[idx];
  const role = k?.role ?? (idx >= BORN ? (k ? 'child' : undefined) : seats[idx]?.role);
  return at && role ? { ...at, role } : undefined;
}

/** Everyone to move in: the seats its houses came with (founding their families, the first time), then those born to them. */
function roster(ctx: SimContext, loc: Location, site: SiteLayout, below: boolean): (Seat & { idx: number })[] {
  const seats = seatsOf(ctx, site, below);
  if (seats.length) {
    const b = bookHere(ctx.state, ctx.content, loc);
    const first = !b.kin;
    if (below) foundFamilies(ctx, loc, b, seats.map((s) => spotOf(s.h, s.split)));
    else if (ctx.content.sites[site.kind]?.villagers?.length) foundFamilies(ctx, loc, b, site.houses.map((h) => spotOf(h)));
    if (first && !below && b.kin) foundTales(ctx, loc, b, Math.min(seats.length, site.houses.length));
    const out: (Seat & { idx: number })[] = [];
    for (const idx of [...seats.keys(), ...Object.keys(b.kin ?? {}).map(Number).filter((i) => i >= BORN)]) {
      const st = seatNow(ctx, loc, seats, idx);
      if (st) out.push({ ...st, idx });
    }
    return out;
  }
  return seats.map((st, idx) => ({ ...st, idx }));
}

/** A house's home spot and door, as a person living there keeps them. */
function spotOf(h: House, split?: Seat['split']): { home: { x: number; y: number }; door: NonNullable<NpcData['door']> } {
  const g = h.geometry;
  // Households sharing a hall each keep their own corner of its hearthside.
  const a = ((split?.k ?? 0) / (split?.of ?? 1)) * Math.PI * 2;
  const r = split && split.of > 1 ? 0.8 : 0;
  return { home: { x: g.home.x + 0.5 + Math.cos(a) * r, y: g.home.y + 0.5 + Math.sin(a) * r }, door: { out: { x: g.out.x + 0.5, y: g.out.y + 0.5 }, in: { x: g.in.x + 0.5, y: g.in.y + 0.5 }, room: g.interior, ...(split && split.of > 1 ? { shared: split.of } : {}) } };
}

/** A place's fields as the season has them when first seen: ripe, green, or bare earth; from then on they grow (or freeze) by themselves. */
export function fieldsNow(ctx: SimContext, loc: Location): void {
  const { state, tiles, content } = ctx;
  const L = content.sites[loc.kind]?.layout;
  const F = L?.shape === 'village' ? villageIn(L, loc.country) : L;
  const crop = F && 'fields' in F && F.fields ? tileCode(F.fields.crop) : undefined;
  if (crop === undefined) return;
  const green = Number(Object.keys(content.tiles).find((k) => content.tiles[Number(k)]?.later?.into === crop && content.tiles[Number(k)]?.sown !== undefined) ?? crop);
  const ripe = cropRipe(state.weather);
  const R = Math.ceil(loc.radius);
  for (let y = Math.floor(loc.pos.y) - R; y <= loc.pos.y + R; y++)
    for (let x = Math.floor(loc.pos.x) - R; x <= loc.pos.x + R; x++) {
      if (tiles.kind(x, y) !== crop) continue;
      const inf = content.tiles[crop];
      if (hash3(x, y, 91, state.seed) >= ripe) tiles.setKind(x, y, (tiles.heat(x, y) > (content.tiles[green]?.later?.air?.above ?? 0) ? green : (inf?.sown ?? crop)) as 0);
      else state.later.set(packKey(x, y), state.tick);
    }
}

/** How far to either side of a door's way out its folk's big things keep (m). */
const DOORWAY = 1.6;

/** Open floor beside a door for something big to stand on, off the way in. */
function openBy(ctx: SimContext, g: HouseGeometry, clear = 0): { x: number; y: number } | undefined {
  const { tiles, matter } = ctx;
  const ox = g.out.x + 0.5;
  const oy = g.out.y + 0.5;
  // Straight out through the door: whoever lives here walks this line, and what stands on it shuts them in.
  const [dx, dy] = [Math.sign(g.out.x - g.in.x), Math.sign(g.out.y - g.in.y)];
  const taken = clear ? openBy(ctx, g) : undefined;
  for (let r = 2; r <= 5; r++) for (let k = 0; k < 12; k++) {
    const x = Math.floor(ox + Math.cos((k * Math.PI) / 6) * r) + 0.5;
    const y = Math.floor(oy + Math.sin((k * Math.PI) / 6) * r) + 0.5;
    if (taken && Math.hypot(x - taken.x, y - taken.y) < clear) continue;
    if ((x - ox) * dx + (y - oy) * dy < 0 || Math.abs((x - ox) * dy - (y - oy) * dx) < DOORWAY) continue;
    const inf = tiles.info(x, y);
    if (!inf.solid && inf.shape === 'floor' && !inf.level && !inf.liquid && !inf.linked && !matter.cellAt(x, y, tiles.ground(x, y) + 0.2)) return { x, y };
  }
  return undefined;
}

/** Folk who live down here keep their own doorway clear of fallen stone: the room, the step and the first strides out. */
function sweep(ctx: SimContext, g: HouseGeometry): void {
  const [dx, dy] = [Math.sign(g.out.x - g.in.x), Math.sign(g.out.y - g.in.y)];
  const swept = (x: number, y: number): void => {
    const inf = ctx.tiles.info(x + 0.5, y + 0.5);
    if (inf.solid && inf.shape === 'billboard' && inf.breaksInto !== undefined) ctx.matter.setKind(x, y, GROUND_Z, inf.breaksInto);
  };
  for (let k = 0; k <= 4; k++) for (let j = -1; j <= 1; j++) swept(g.out.x + dx * k + dy * j, g.out.y + dy * k + dx * j);
  for (let y = g.interior.y0; y <= g.interior.y1; y++) for (let x = g.interior.x0; x <= g.interior.x1; x++) swept(x, y);
}

/** A dweller's beds of crop by the door below, laid on open bare floor (some already ripe); kept beds count, so a second visit lays none. */
function sowBeds(ctx: SimContext, beds: { crop: string; reach: number; count: number }, ox: number, oy: number): void {
  const { tiles, content, state } = ctx;
  const crop = tileCode(beds.crop);
  const bare = content.tiles[crop]?.sown ?? crop;
  const R = Math.ceil(beds.reach);
  let n = 0;
  for (let j = -R; j <= R && n < beds.count; j++)
    for (let i = -R; i <= R && n < beds.count; i++) {
      const x = Math.floor(ox) + i;
      const y = Math.floor(oy) + j;
      const d = Math.hypot(i, j);
      if (d < 1.5 || d > beds.reach) continue;
      const inf = tiles.info(x + 0.5, y + 0.5);
      if (inf.sown !== undefined) {
        n++;
        continue;
      }
      if (inf.solid || inf.shape !== 'floor' || inf.level || inf.made || inf.lock || inf.linked || hash3(x, y, 77, state.seed) > 0.45) continue;
      if (ctx.matter.cellAt(x + 0.5, y + 0.5, tiles.ground(x + 0.5, y + 0.5) + 0.2)) continue;
      tiles.setKind(x, y, (hash3(x, y, 78, state.seed) < 0.7 ? crop : bare) as 0);
      n++;
    }
}

/** Folk a save left out (nothing lasting about them) moving back in round `here`, a few a tick, remade from the seed. */
export function* refill(ctx: SimContext, loc: Location, site: SiteLayout, here: (x: number, y: number) => boolean, below = false): Generator<void> {
  const seats = seatsOf(ctx, site, below);
  let made = 0;
  const back = (idx: number): void => void (loc.dropped = loc.dropped?.filter((i) => i !== idx));
  for (const idx of loc.dropped ?? []) {
    if (made >= FILLS_PER_TICK) break;
    const st = seatNow(ctx, loc, seats, idx);
    if (st && !here(st.h.geometry.home.x, st.h.geometry.home.y)) continue;
    back(idx);
    if (!st) continue;
    settle(ctx, loc, site, st, idx);
    made++;
    yield;
  }
  if (!loc.dropped?.length) delete loc.dropped;
}

/** Someone who lives in house `h` and works as `role`: their routine spots, rack, quest and body. */
function settle(ctx: SimContext, loc: Location, site: SiteLayout, st: Seat, idx: number): void {
  const { role, h, split } = st;
  const job = ctx.content.roles[role];
  const b = bookAt(ctx.state, ctx.content, ctx.state.realm, loc.id);
  const name = seatName(ctx.content, loc, b, idx);
  const { home, door } = spotOf(h, split);
  const born = role === 'child' ? b?.kin?.[idx]?.born : undefined;
  // Their own spot at every place their routine (or the shared one) names.
  const haunts: Record<string, { x: number; y: number }> = { home };
  const words = new Set([...Object.values(job?.routine ?? {}), ...Object.values(ctx.content.rules.routine), ...Object.values(ctx.content.roles[b?.kin?.[idx]?.was ?? '']?.routine ?? {})].flat());
  for (const w of words) {
    const spot = hauntSpot(ctx, site, w, home, portOfSite(ctx.state.seed, site)?.spans, role);
    if (spot) haunts[w] = spot;
  }
  const ward = split ? undefined : wardAt(site, h);
  const lives = ctx.content.districts[ward ?? ''];
  if (lives) keepToWard(ctx, site, h, idx, haunts, !!job?.arms && !!lives.keep);
  // Whoever keeps private ground walks it instead of the gates, at night too.
  if (job?.arms && lives?.keep) {
    const out = { x: h.geometry.out.x + 0.5, y: h.geometry.out.y + 0.5 };
    const beat = haunts.square ?? out;
    if (haunts.cityGate) haunts.cityGate = idx % 2 ? out : beat;
    if (haunts.edge) haunts.edge = beat;
  }
  const light = role !== 'child' && !job?.arms && hash3(loc.id, idx, 94, ctx.state.seed) < (lives?.thieves ?? 0);
  const stock = rackOf(ctx.content, role, waysOf(ctx.content, loc), ward).map((s) => ({ ...s }));
  // They start the day at home and walk out to wherever their routine sends them.
  const v = place(ctx, job?.body ?? 'villager', home.x, home.y, { site: loc.id, npc: { name, role, home, haunts, door, locationId: loc.id, ...(loc.country ? { country: loc.country } : {}), ...(ctx.content.realms[ctx.state.realm]?.ground === 'surface' ? {} : { realm: ctx.state.realm }), questId: null, stock: dressed(ctx.content, stock, fortuneOf(ctx.state, ctx.content, loc.id, lives?.wealth), makeRng({ rng: (ctx.state.seed ^ Math.imul(loc.id + 1, 0x7ac5) ^ Math.imul(idx + 1, 0x2c1b3c6d)) | 0 })), seat: idx, ...(ward === undefined ? {} : { ward }), ...(born === undefined ? {} : { born }) } });
  if (light && v.ai?.likes) v.ai.likes.filch = 5.1;
  for (const t of job?.tools ?? []) if (v.actor) addItem(v.actor.inventory, t, 1);
}
