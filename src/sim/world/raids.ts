// Raids (content/raids.ts): now and then a band of raiders gathers out of sight and makes for a traveller on the road or a settlement.
import type { Group, Entity, Home, Location, RaidDef, SimContext, SimSystem, Vec2 } from '../../types';
import { TICK_RATE, addItem, bagOf } from '../../types';
import { holdsLoot, isDark } from '../../content';
import { makeRng } from '../rng';
import { answer, groupNear, struck } from '../groupClock';
import { wardOf } from '../groupMarks';
import { giveSteeds, mounted } from '../steeds';

/** Raids roll their own dice (from the seed and tick), so looking for one never shifts what the shared `ctx.rng` gives other systems. */
let rolled: { ctx: SimContext; tick: number; r: ReturnType<typeof makeRng> } | null = null;
function dice(ctx: SimContext): ReturnType<typeof makeRng> {
  if (rolled?.ctx !== ctx || rolled.tick !== ctx.state.tick) rolled = { ctx, tick: ctx.state.tick, r: makeRng({ rng: (ctx.state.seed ^ Math.imul(ctx.state.tick + 1, 0x9e3779b1) ^ 0x5a1d) | 0 }) };
  return rolled.r;
}

/** Seconds between looks (and the chance of a raid is spread over them). */
const EVERY = 2;

/**
 * Starts raids round the travellers and sends raiders whose time is up off home. A raider on a raid makes for its mark
 * as its home; its brain does the rest (fights who it hates, smashes stores, robs, `kindle`s). Nothing here is kept
 * outside the raiders themselves, so a raid needs no saving and nothing extra goes to other players.
 */
export const raidSystem: SimSystem = (ctx: SimContext) => {
  const { state } = ctx;
  if (state.tick % (EVERY * TICK_RATE) !== 0 || ctx.content.realms[state.realm]?.ground !== 'surface') return;
  // Time up: the survivors make off the way they came (and are gone once nobody is near: their own `despawn`).
  for (const e of state.entities.values()) {
    const r = e.ai?.raid;
    if (r && state.tick >= r.until && e.ai) e.ai.home = r.off;
  }
  const players = Object.values(state.players).map((id) => state.entities.get(id)).filter((e): e is Entity => !!e && !e.dead);
  if (!players.length || !ctx.content.raids.length) return;
  const dark = isDark(ctx.content, state.realm, state.weather);
  const kindOf = (def: RaidDef): string | undefined => Object.keys(ctx.content.groups).find((k) => ctx.content.groups[k]?.member === def.band[0]?.thing && !!ctx.content.groups[k]?.journeys.some((j) => ctx.content.journeys[j]?.raid));
  const share = (EVERY / (ctx.content.rules.day.minutes * 60)) * (state.cheats?.daySpeed ?? 1);
  for (const def of ctx.content.raids) {
    const p = (dark ? def.perDay.night : def.perDay.day) * share;
    if (p <= 0) continue;
    if (def.mark === 'road') {
      // Where a patrol wards the road the raid still falls, and the patrol makes for it: the fight is real, not called off.
      for (const pl of players) {
        if (!dice(ctx).chance(p) || !onWay(ctx, def, pl)) continue;
        const w = wardOf(state, ctx.content, pl.pos);
        if (raid(ctx, def, pl) > 0 && w) answer(ctx, w, pl.pos);
      }
    } else if (def.mark === 'home') {
      for (const h of state.homes ?? []) {
        if (h.realm !== state.realm || !players.some((pl) => Math.hypot(pl.pos.x - h.x, pl.pos.y - h.y) < h.radius + 60)) continue;
        const days = (state.tick - (h.seen ?? state.tick)) / (ctx.content.rules.day.minutes * 60 * TICK_RATE);
        h.seen = state.tick;
        // In a town its own raids find it.
        if (state.locations.some((l) => l.populated && Math.hypot(l.pos.x - h.x, l.pos.y - h.y) < l.radius)) continue;
        const goods = kept(ctx, h).reduce((n, o) => n + (o.stored?.length ?? 0), 0);
        const b = goods ? groupNear(state, kindOf(def) ?? '', { x: h.x, y: h.y }, ctx.content.rules.groups.raid.reach) : undefined;
        if (!b || !def.rich) continue;
        const k = Math.min(def.rich.most, goods / def.rich.stacks);
        // Come home after days away: they may be at it just now.
        const back = 1 - (1 - Math.min(0.9, def.perDay.night * k)) ** Math.min(def.rich.away, days);
        if (!dice(ctx).chance(p + back)) continue;
        const w = wardOf(state, ctx.content, h);
        if (raidHome(ctx, def, h, b) > 0 && w) answer(ctx, w, h);
      }
    } else {
      // A raid on a place comes from a group of its folk about that goes raiding on foot (content/groups.ts): one bound there falls on it, one near may.
      const kind = kindOf(def);
      for (const l of state.locations) {
        if (!l.populated || !def.sites?.includes(l.kind) || !players.some((pl) => Math.hypot(pl.pos.x - l.pos.x, pl.pos.y - l.pos.y) < l.radius + 60)) continue;
        const b = kind ? groupNear(state, kind, l.pos, ctx.content.rules.groups.raid.reach) : undefined;
        if (kind && !b) continue;
        // Come to it, or the first of them already among its houses: from there on it is a raid, with the bell and the watch, not a brawl.
        const among = (): boolean => !!b?.live?.some((id) => { const e = state.entities.get(id); return !!e && !e.dead && Math.hypot(e.pos.x - l.pos.x, e.pos.y - l.pos.y) < l.radius; });
        const due = !!b && !b.hit && b.target === l.id && ctx.content.journeys[b.journey]?.raid === def.name && (b.stage === 'there' || among());
        const w = wardOf(state, ctx.content, l.pos);
        const mark = l.landmarks?.['square'] ?? l.pos;
        // A patrol warding the place does not stop the raid: it marches to meet it, and they fight it out in the streets.
        if (due && b?.live?.length) {
          charge(ctx, def, l, b);
          if (w) answer(ctx, w, mark);
        } else if ((due || dice(ctx).chance(p)) && raid(ctx, def, l, b) > 0 && w) answer(ctx, w, mark);
      }
    }
  }
};

/** Starts a raid on a traveller (a road raid) or a place now; how many raiders it set off (0: none, too many about already or no room). */
export function raid(ctx: SimContext, def: RaidDef, on: Entity | Location, band?: Group): number {
  const place = 'kind' in on && 'radius' in on && 'populated' in on ? (on as Location) : null;
  const mark = place ? (place.landmarks?.['square'] ?? place.pos) : on.pos;
  const at = place ? edgeStart(ctx, def, place) : roadStart(ctx, def, mark);
  return at ? start(ctx, def, mark, at, place, place ? undefined : (on as Entity), band) : 0;
}

/** Stores and chests with goods in them that a home's owners keep there. */
const kept = (ctx: SimContext, h: Home): Entity[] => ctx.query.near(h.x, h.y, h.radius).filter((o) => !o.dead && !o.ride && o.site === undefined && !!o.stored?.some((x) => x.count > 0)).sort((a, b) => a.id - b.id);

/** Starts a raid on a home travellers made: each raider makes for one of its stores. */
export function raidHome(ctx: SimContext, def: RaidDef, h: Home, band?: Group): number {
  const mark = { x: h.x, y: h.y };
  const at = roadStart(ctx, def, mark);
  const goods = kept(ctx, h);
  return at ? start(ctx, def, mark, at, null, undefined, band, (i) => goods[i % Math.max(1, goods.length)]?.pos ?? mark) : 0;
}

/** A raid begins: the band gathers at `at` and makes for `mark`. */
function start(ctx: SimContext, def: RaidDef, mark: Vec2, at: Vec2, place: Location | null, prey: Entity | undefined, band?: Group, each: (i: number) => Vec2 = (i) => (place ? markOf(ctx, place, i) : mark)): number {
  const kinds = new Set(def.band.map((b) => b.thing));
  let near = 0;
  for (const o of ctx.query.near(mark.x, mark.y, 120)) if (kinds.has(o.def) && !o.dead) near++;
  if (near > def.crowd) return 0;
  let made = 0;
  const until = untilOf(ctx, def);
  const all: Entity[] = [];
  for (const b of def.band) {
    const n = b.count[0] + dice(ctx).int(b.count[1] - b.count[0] + 1);
    for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
      const x = at.x + dice(ctx).range(-4, 4);
      const y = at.y + dice(ctx).range(-4, 4);
      if (!fit(ctx, x, y)) continue;
      i++;
      const z = ctx.tiles.ground(x, y);
      const e = ctx.spawn(b.thing, x, y, { z, prevZ: z });
      if (!e.ai) continue;
      const to = each(made);
      e.ai.home = { x: to.x, y: to.y };
      e.ai.raid = { until, off: { x: at.x, y: at.y }, ...(prey ? { prey: prey.id } : made % 2 ? {} : { take: true }) };
      // Of a band on the ground: it is the band, about for real now (sim/places/bandLive.ts keeps it).
      if (band) {
        e.ai.band = band.id;
        (band.live ??= []).push(e.id);
      }
      all.push(e);
      made++;
    }
  }
  bearer(def, all);
  const mounts = band && ctx.content.groups[band.kind]?.mounts;
  if (band && mounts && mounted(ctx.content, band)) band.live?.push(...giveSteeds(ctx, band.live.slice(-made).flatMap((id) => ctx.state.entities.get(id) ?? []), mounts, true));
  if (made && band && place) struck(ctx, band, place.id);
  if (made && place && def.note) ctx.state.queues.places.push({ place: place.id, what: def.note, foe: def.band[0]?.thing, n: made, ...(band ? { by: band.name, band: band.id } : {}), byHand: true });
  if (made && def.word) ctx.emit({ type: 'journal', text: def.word.replace('{place}', place?.name ?? 'the road'), moment: 'dread' });
  return made;
}

/** One of a band that has a horn bears it: one who stays in the street, if any do. */
function bearer(def: RaidDef, band: readonly Entity[]): void {
  const e = band.find((o) => o.ai?.raid && !o.ai.raid.take) ?? band[0];
  if (!def.horn || !e?.ai?.raid) return;
  addItem(bagOf(e), def.horn, 1);
  e.ai.raid.horn = { of: band.length };
}

/** Where the `i`-th raider of a raid on a place makes for: its stores and the chests in its homes in turn, else what breaks open, else its square. */
function markOf(ctx: SimContext, l: Location, i: number): Vec2 {
  const near = ctx.query.near(l.pos.x, l.pos.y, l.radius).filter((o) => o.site === l.id && !o.dead);
  for (const h of ctx.state.homes ?? []) if (h.realm === ctx.state.realm && Math.hypot(h.x - l.pos.x, h.y - l.pos.y) < l.radius) near.push(...kept(ctx, h));
  // One of them for a comrade the watch has tied up.
  const mate = i === 1 ? near.find((o) => o.ai?.bound?.held) : undefined;
  if (mate) return { x: mate.pos.x, y: mate.pos.y };
  // Stores with goods in them first, then the chests, crates and urns of its homes to break open.
  const full = near.filter((o) => !!o.stored?.some((x) => x.count > 0)).sort((a, b) => a.id - b.id);
  const goods = [...full, ...near.filter((o) => !o.stored && holdsLoot(ctx.content, o)).sort((a, b) => a.id - b.id)];
  // Those here for the goods (every other one, `take`) each to a store with something in it; the rest to the houses.
  const o = i % 2 === 0 && full.length ? full[(i / 2) % full.length] : goods[i % Math.max(1, goods.length)];
  const sq = l.landmarks?.['square'] ?? l.pos;
  return o ? { x: o.pos.x, y: o.pos.y } : { x: sq.x, y: sq.y };
}

/** Game minutes of a raid as ticks from now. */
function untilOf(ctx: SimContext, def: RaidDef): number {
  return ctx.state.tick + Math.round((def.minutes / 60) * (ctx.content.rules.day.minutes * 60 * TICK_RATE) / 24);
}

/** A band about for real falls on the place it came to: its own members raid it, no new ones are made. */
function charge(ctx: SimContext, def: RaidDef, l: Location, b: Group): void {
  const until = untilOf(ctx, def);
  let n = 0;
  const all: Entity[] = [];
  for (const id of b.live ?? []) {
    const e = ctx.state.entities.get(id);
    if (!e?.ai || e.dead || e.ai.band !== b.id) continue;
    e.ai.raid = { until, off: { x: e.pos.x, y: e.pos.y }, ...(n % 2 ? {} : { take: true }) };
    e.ai.home = markOf(ctx, l, n);
    delete e.ai.trek;
    all.push(e);
    n++;
  }
  bearer(def, all);
  if (!n) return;
  struck(ctx, b, l.id);
  if (def.note) ctx.state.queues.places.push({ place: l.id, what: def.note, foe: def.band[0]?.thing, n, by: b.name, band: b.id, byHand: true });
  if (def.word) ctx.emit({ type: 'journal', text: def.word.replace('{place}', l.name), moment: 'dread' });
}

/** Is the traveller on (or beside) a way of one of the raid's grades, well clear of lived-in places? */
function onWay(ctx: SimContext, def: RaidDef, pl: Entity): boolean {
  const ways = def.ways;
  if (!ways) return false;
  const tiles = new Set(ways.grades.map((g) => ctx.content.tileIds[ctx.content.world.roads.grades[g]?.tile ?? ''] ?? -1));
  let on = false;
  for (const [dx, dy] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) if (tiles.has(ctx.tiles.kind(pl.pos.x + dx, pl.pos.y + dy))) on = true;
  if (!on) return false;
  return !ctx.state.locations.some((l) => !!ctx.content.sites[l.kind]?.villagers?.length && Math.hypot(l.pos.x - pl.pos.x, l.pos.y - pl.pos.y) < l.radius + ways.clear);
}

/** Open dry ground `from` metres off the traveller, on the way itself if one lies there. */
function roadStart(ctx: SimContext, def: RaidDef, from: Vec2): Vec2 | null {
  let open: Vec2 | null = null;
  for (let t = 0; t < 16; t++) {
    const a = dice(ctx).range(0, Math.PI * 2);
    const d = dice(ctx).range(def.from[0], def.from[1]);
    const x = from.x + Math.cos(a) * d;
    const y = from.y + Math.sin(a) * d;
    if (!fit(ctx, x, y)) continue;
    const g = ctx.content.world.roads.grades;
    if (def.ways?.grades.some((w) => ctx.content.tileIds[g[w]?.tile ?? ''] === ctx.tiles.kind(x, y))) return { x, y };
    open ??= { x, y };
  }
  return open;
}

/** Open dry ground `from` metres past a place's edge (below 0: inside it). */
function edgeStart(ctx: SimContext, def: RaidDef, l: Location): Vec2 | null {
  for (let t = 0; t < 16; t++) {
    const a = dice(ctx).range(0, Math.PI * 2);
    const d = l.radius + dice(ctx).range(def.from[0], def.from[1]);
    const x = l.pos.x + Math.cos(a) * d;
    const y = l.pos.y + Math.sin(a) * d;
    if (fit(ctx, x, y)) return { x, y };
  }
  return null;
}

function fit(ctx: SimContext, x: number, y: number): boolean {
  return !ctx.tiles.blocked(x, y) && !ctx.tiles.info(x, y).liquid && ctx.tiles.ground(x, y) > 0.5;
}
