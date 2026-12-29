import { crossBorders } from './borders';
import { crossWards } from '../wards';
import { CONTENT } from '../../content';
import { countryOf } from './countries';
import { type Entity, type Location, type SimState, type PlannedStructure, type SimContext, type Vec2, packKey, unpackKey } from '../../types';
import { REGION_SIZE, type SiteLayout, type SiteSpot, greatAround, siteInRegion, siteName, sitePieces, siteSpot, spotRadius } from './sites';
import type { Terrain } from './terrain';
import type { WorldTiles } from './worldTiles';
import { fieldsNow, populate, raise, refill } from './worldPopulate';
import { furnishHalls } from './underFurnish';
import { moorFleets } from './moorings';
import { portTalk, surveyor } from './ports';
import { sleepFarPlaces } from './placeSleep';
import { awayLife } from './awayLife';
import { heartGifts } from './heartGifts';
import { heartSystem } from './hearts';
import type { RareSpot } from './rareSites';
import { type Budget, PATCH, PATCH_LOAD, aloft, loadAhead, loadArea, unloadFarChunks, warmWaysDown } from './worldLoad';
export { unloadFarChunks } from './worldLoad';

/** Ticks between looks at how one more known place is come at from the sea. */
const SURVEY = 15;

/**
 * Keeps the world around the party alive: registers named places as players approach,
 * fills them with people and things the first time, notices discoveries, and unloads
 * untouched far-away chunks so memory stays flat no matter how far you travel. It hands its step's work out in pieces
 * (sim/ahead.ts does them in the frames before the step is due): a slice of a plan, a chunk, a building, one person.
 */
export function createWorldSystem(terrain: Terrain, tiles: WorldTiles): (ctx: SimContext) => Generator<void> {
  const gifts = heartGifts();
  /** A vast place's plan by patch (worked out once a session per place). */
  const patches = new Map<number, Map<number, PlannedStructure[]>>();
  const patchesOf = (id: number, site: SiteLayout): Map<number, PlannedStructure[]> => {
    let m = patches.get(id);
    if (!m) patches.set(id, (m = byPatch(site.plan)));
    return m;
  };
  /** Regions that already hold a registered place (rebuilt from state.locations, so loads need nothing extra). */
  const placed = new Set<number>();
  /** Regions whose place has its plan worked out this session. */
  const planned = new Set<number>();
  /** A place still waiting for its plan: nothing of it goes up yet. */
  const waits = (loc: Location): boolean => {
    const rx = Math.floor(loc.pos.x / REGION_SIZE);
    const ry = Math.floor(loc.pos.y / REGION_SIZE);
    if (planned.has(packKey(rx, ry))) return false;
    const spot = siteSpot(terrain.seed, rx, ry, probe);
    return spot?.cx === loc.pos.x && spot.cy === loc.pos.y;
  };
  const talk = portTalk();
  const survey = surveyor();
  /** `survey` has a place in hand here: it goes on every step till that is done. */
  let surveying = false;
  let placedCount = 0;
  let realmSeen = '';
  /** Where each player stood last step, so ground loads where they are heading (walking, gliding or aboard a ship alike). */
  const lastPos = new Map<number, Vec2>();
  const probe = (x: number, y: number): number => terrain.rawGround(x, y, 3);
  /** Plans of the places the party is near, held while it is (sites.ts keeps only the few cities used last). */
  const near = new Map<number, SiteLayout | null>();
  const siteOf = (loc: Location): SiteLayout | null => {
    const hit = near.get(loc.id);
    if (hit !== undefined) return hit;
    const site = siteInRegion(terrain.seed, Math.floor(loc.pos.x / REGION_SIZE), Math.floor(loc.pos.y / REGION_SIZE), probe);
    near.set(loc.id, site);
    return site;
  };

  /** A place goes into the world's record by name, before any of it stands. */
  const known = (state: SimState, rx: number, ry: number, spot: SiteSpot, called = '{name}'): Location => {
    const country = CONTENT.realms[state.realm]?.ground === 'surface' ? countryOf(state.seed, spot.cx, spot.cy) : undefined;
    const loc: Location = { id: state.locations.length, kind: spot.kind, name: called.replace('{name}', siteName(state.seed, rx, ry, spot.kind)), pos: { x: spot.cx, y: spot.cy }, radius: spotRadius(state.seed, spot), ...(country ? { country } : {}), discovered: false, populated: false };
    placed.add(packKey(rx, ry));
    state.locations.push(loc);
    placedCount = state.locations.length;
    return loc;
  };
  /** A wonder is known of from as far as its heart is felt. */
  const wonder = (state: SimState, spot: RareSpot): string => (state.locations.find((l) => l.pos.x === spot.cx && l.pos.y === spot.cy) ?? known(state, spot.rx, spot.ry, spot)).name;

  return function* (ctx: SimContext) {
    const { state } = ctx;
    const players = Object.values(state.players)
      .map((id) => state.entities.get(id))
      .filter((e): e is Entity => !!e);

    crossBorders(ctx, players);
    crossWards(ctx, players, (loc) => (waits(loc) ? null : siteOf(loc)));
    // Each realm keeps its own places (they travel with it): start the bookkeeping over when the party changes realm.
    if (state.realm !== realmSeen) {
      realmSeen = state.realm;
      patches.clear();
      placed.clear();
      placedCount = 0;
    }
    for (; placedCount < state.locations.length; placedCount++) {
      const l = state.locations[placedCount];
      if (l) placed.add(packKey(Math.floor(l.pos.x / REGION_SIZE), Math.floor(l.pos.y / REGION_SIZE)));
    }
    // Ground ahead: the land's costly pieces first (ways, city plans), then the chunk, one piece a step in all, for each
    // place the players are in (friends far apart each load as fast as one alone).
    const budget: Budget = { left: ctx.content.rules.chunks.rows, warm: terrain };
    yield* loadAhead(state, players, tiles, ctx.content.rules.chunks.ahead, ctx.content.rules.chunks.lead, budget, lastPos);
    // A realm of halls is furnished chunk by chunk as the party comes near (its own data says with what).
    if (ctx.content.realms[state.realm]?.ground === 'lattice') furnishHalls(ctx, players);
    // The halls below a way down are made while the party stands near it, so going down is no stall.
    warmWaysDown(ctx, players);
    // Villages, ruins and the rest are places of the land. A realm under it shows those that have a cavern beneath them,
    // by its own name pattern; it has no places of its own.
    const realm = ctx.content.realms[state.realm];
    const below = realm?.places;
    const landed = realm?.ground === 'surface';
    // A step that already worked on a plan leaves the warming of others for a later one (one slow piece a step at most).
    let worked = false;
    for (const p of landed || below ? players : []) {
      const rx = Math.floor(p.pos.x / REGION_SIZE);
      const ry = Math.floor(p.pos.y / REGION_SIZE);
      // The regions round the player, then any place wide enough (a megacity) to reach them from further out.
      const around: [number, number][] = [];
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) around.push([rx + i, ry + j]);
      for (const g of greatAround(state.seed, rx, ry, 2, probe)) if (!planned.has(packKey(g.rx, g.ry))) around.push([g.rx, g.ry]);
      for (const [ax, ay] of around) {
        {
          const key = packKey(ax, ay);
          if (state.regions.has(key) && (planned.has(key) || !placed.has(key)) && Math.max(Math.abs(ax - rx), Math.abs(ay - ry)) <= 2) continue;
          state.regions.add(key);
          const spot = siteSpot(state.seed, ax, ay, probe);
          const def = spot ? ctx.content.sites[spot.kind] : undefined;
          if (!spot || !def || (!landed && !def.under?.cavern)) continue;
          // Known by name at once, so which places the world knows never hangs on how fast plans are worked out.
          // (A region forgotten after a long journey may already hold its place: never register it twice.)
          if (!placed.has(key)) known(state, ax, ay, spot, landed || !below ? '{name}' : below.name);
          // Its plan is worked out after, a city's a few streets a step and one city at a time; it goes up once that is done.
          if (planned.has(key)) continue;
          const city = def.layout.shape === 'city';
          if (worked && city) continue;
          if (yield* sitePieces(state.seed, ax, ay, probe)) planned.add(key);
          else if (city) worked = true;
        }
      }
    }

    const lead = players[state.tick % Math.max(1, players.length)];
    if (landed && lead) talk(state, lead.pos, probe, 1);
    yield;
    if (landed && !worked && (surveying || state.tick % SURVEY === 0)) worked = surveying = survey(state, probe, tiles.helper);
    yield;
    if ((landed || below) && !worked && state.tick % WARM_EVERY === 0) yield* warmCities(state.seed, players, ctx.content.rules.sites.warm, probe, (k) => ctx.content.sites[k]?.layout.shape === 'city');

    for (const loc of state.locations) {
      let nearest = Infinity;
      let who: Entity | null = null;
      for (const p of players) {
        const d = Math.hypot(p.pos.x - loc.pos.x, p.pos.y - loc.pos.y);
        if (d < nearest) {
          nearest = d;
          who = p;
        }
      }
      const fill = ctx.content.rules.sites.fill;
      // Far away a vast place's patch index goes (it is worked out again from the plan if the party comes back).
      if (nearest - loc.radius > ctx.content.rules.sites.warm) (patches.delete(loc.id), near.delete(loc.id));
      const ruin = landed ? 0 : (ctx.content.sites[loc.kind]?.under?.ruin ?? 0);
      const folk = landed || (ruin > 0 && !!ctx.content.sites[loc.kind]?.under?.folk);
      // A place wider than the fill distance (a megacity) goes up a patch at a time round the players, and fills as it goes.
      if (nearest - loc.radius < ctx.content.rules.sites.stage && waits(loc)) {
        // Its plan comes first.
      } else if (loc.radius > fill && nearest - loc.radius < fill) {
        const site = siteOf(loc);
        if (site) yield* risePatch(ctx, loc, site, patchesOf(loc.id, site), players, fill, landed ? 0 : ruin > 0 ? ruin : -1, folk, !landed, tiles, budget);
      }
      // A place goes up only once the ground under it is built (a few rows a step, from `sites.stage` out, so it is ready
      // as the party arrives), never in one long step; one someone already stands in (arrived by a jump) cannot wait.
      else if (!loc.populated && nearest - loc.radius < ctx.content.rules.sites.stage && loadArea(state, tiles, loc.pos, loc.radius, nearest < loc.radius && who && !aloft(tiles, who) ? { ...budget, left: Infinity } : budget) && nearest - loc.radius < fill) {
        const site = siteOf(loc);
        // Buildings go up first, a few every tick; people and things move in once they stand.
        // Below the land a place is only its own buildings, fallen (`under.ruin`), and whoever lives in them (`under.folk`).
        if (!site || (!landed && ruin <= 0) || (yield* raise(ctx, loc, site.plan, ruin, who?.pos))) {
          if (!site || !folk || (yield* populate(ctx, loc, site, undefined, !landed))) {
            loc.populated = true;
            if (landed) fieldsNow(ctx, loc);
          }
        }
      }
      // Folk a save left out come back as the party comes near their homes.
      if (loc.dropped && loc.populated && !waits(loc) && nearest - loc.radius < fill) {
        const site = siteOf(loc);
        if (site) yield* refill(ctx, loc, site, (x, y) => tiles.loaded(x, y) && players.some((p) => Math.hypot(p.pos.x - x, p.pos.y - y) < fill), !landed);
      }
      if (!loc.discovered && who && nearest < loc.radius + 8) {
        loc.discovered = true;
        ctx.emit({ type: 'discovered', locationId: loc.id, name: loc.name, x: loc.pos.x, y: loc.pos.y });
        const verb = ctx.content.sites[loc.kind]?.verb ?? 'discovered';
        const text = `${who.player?.name ?? 'Someone'} ${verb} ${loc.name}.`;
        state.journal.push({ tick: state.tick, day: state.weather.day, text });
        ctx.emit({ type: 'journal', text });
      }
    }

    yield;
    heartSystem(ctx, probe, (spot) => wonder(state, spot), gifts);
    if (state.tick % 100 === 0) unloadFarChunks(state, players.map((p) => p.pos), tiles);
    if (landed && state.tick % 20 === 7) moorFleets(ctx, terrain, players, (l) => (waits(l) ? null : siteOf(l)));
    yield;
    sleepFarPlaces(ctx, players);
    yield;
    awayLife(ctx);
  };
}

/**
 * sites.ts keeps only the few city plans used last (each is several MB), so one passed long ago is worked out again:
 * here, a few streets a step, for every city within `warm` m of a player (its middle, or its edge for a vast one), so
 * none is ever worked out in one long step when the ground near the party asks for it. One city at a time.
 */
/** Steps between looks for cities to warm (a look reads ~100 regions; a plan takes a few hundred steps to work out). */
const WARM_EVERY = 5;

function* warmCities(seed: number, players: readonly Entity[], warm: number, probe: (x: number, y: number) => number, isCity: (kind: string) => boolean): Generator<void> {
  const n = Math.ceil(warm / REGION_SIZE);
  for (const p of players) {
    const rx = Math.floor(p.pos.x / REGION_SIZE);
    const ry = Math.floor(p.pos.y / REGION_SIZE);
    const spots = greatAround(seed, rx, ry, n, probe).map((g) => [g.rx, g.ry] as const);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) spots.push([rx + i, ry + j]);
    for (const [ax, ay] of spots) {
      const sp = siteSpot(seed, ax, ay, probe);
      if (!sp || !isCity(sp.kind)) continue;
      if (!(yield* sitePieces(seed, ax, ay, probe))) return;
      siteInRegion(seed, ax, ay, probe);
    }
  }
}

function byPatch(plan: readonly PlannedStructure[]): Map<number, PlannedStructure[]> {
  const out = new Map<number, PlannedStructure[]>();
  for (const s of plan) {
    const k = packKey(Math.floor(s.x / PATCH), Math.floor(s.y / PATCH));
    const list = out.get(k);
    if (list) list.push(s);
    else out.set(k, [s]);
  }
  return out;
}

/**
 * Raises the patch of a vast place nearest a player within `fill` (a few buildings a tick, once its ground is loaded),
 * then moves its people and things in (`people`). `ruin` < 0: nothing of it stands here. So a megacity costs only what
 * the party has come near, never its thousands of buildings at once.
 */
function* risePatch(ctx: SimContext, loc: Location, site: SiteLayout, patches: Map<number, PlannedStructure[]>, players: readonly Entity[], fill: number, ruin: number, people: boolean, below: boolean, tiles: WorldTiles, budget: Budget): Generator<void> {
  if (ruin < 0) return;
  const raised = (loc.raised ??= []);
  const dist = (k: number, p: Entity): number => {
    const { x, y } = unpackKey(k);
    return Math.hypot(Math.max(x * PATCH - p.pos.x, 0, p.pos.x - (x + 1) * PATCH), Math.max(y * PATCH - p.pos.y, 0, p.pos.y - (y + 1) * PATCH));
  };
  if (loc.patch === undefined) {
    const done = new Set(raised);
    let best = fill;
    for (const k of patches.keys()) {
      if (done.has(k)) continue;
      for (const p of players) if (dist(k, p) < best) (best = dist(k, p)), (loc.patch = k);
    }
    if (loc.patch === undefined) return;
    loc.built = 0;
  }
  const k = loc.patch;
  const { x, y } = unpackKey(k);
  // Someone already standing in it (arrived by a jump) cannot wait: its ground loads at once.
  const inside = players.some((p) => dist(k, p) < 8 && !aloft(tiles, p));
  if (!loadArea(ctx.state, tiles, { x: (x + 0.5) * PATCH, y: (y + 0.5) * PATCH }, PATCH_LOAD, inside ? { ...budget, left: Infinity } : budget)) return;
  const near = players.reduce((a, p) => (dist(k, p) < dist(k, a) ? p : a));
  if (!(yield* raise(ctx, loc, patches.get(k) ?? [], ruin, near.pos, site.plan.length))) return;
  if (people && !(yield* populate(ctx, loc, site, (qx, qy) => Math.floor(qx / PATCH) === x && Math.floor(qy / PATCH) === y, below))) return;
  raised.push(k);
  loc.populated = true;
  loc.patch = undefined;
  loc.built = 0;
}
