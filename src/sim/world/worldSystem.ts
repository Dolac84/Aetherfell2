import { CHUNK_SIZE, type Entity, type Location, type PlannedStructure, type SimContext, type SimState, type SimSystem, type Vec2, packKey, unpackKey } from '../../types';
import { REGION_SIZE, type SiteLayout, greatAround, siteInRegion, siteStep } from './sites';
import type { Terrain } from './terrain';
import type { WorldTiles } from './worldTiles';
import { populate, raise } from './worldPopulate';
import { furnishHalls } from './underFurnish';


/**
 * Keeps the world around the party alive: registers named places as players approach,
 * fills them with people and things the first time, notices discoveries, and unloads
 * untouched far-away chunks so memory stays flat no matter how far you travel.
 */
export function createWorldSystem(terrain: Terrain, tiles: WorldTiles): SimSystem {
  const layouts = new Map<number, SiteLayout>();
  /** A vast place's plan by patch (worked out once a session per place). */
  const patches = new Map<number, Map<number, PlannedStructure[]>>();
  const patchesOf = (id: number, site: SiteLayout): Map<number, PlannedStructure[]> => {
    let m = patches.get(id);
    if (!m) patches.set(id, (m = byPatch(site.plan)));
    return m;
  };
  /** Regions that already hold a registered place (rebuilt from state.locations, so loads need nothing extra). */
  const placed = new Set<number>();
  let placedCount = 0;
  let realmSeen = '';
  const probe = (x: number, y: number): number => terrain.rawGround(x, y, 3);

  return (ctx: SimContext) => {
    const { state } = ctx;
    const players = Object.values(state.players)
      .map((id) => state.entities.get(id))
      .filter((e): e is Entity => !!e);

    // Each realm keeps its own places (they travel with it): start the bookkeeping over when the party changes realm.
    if (state.realm !== realmSeen) {
      realmSeen = state.realm;
      layouts.clear();
      patches.clear();
      placed.clear();
      placedCount = 0;
    }
    for (; placedCount < state.locations.length; placedCount++) {
      const l = state.locations[placedCount];
      if (l) placed.add(packKey(Math.floor(l.pos.x / REGION_SIZE), Math.floor(l.pos.y / REGION_SIZE)));
    }
    // Ground ahead: the land's costly pieces first (ways, city plans), then the chunk, one piece a step in all.
    const budget: Budget = { left: ctx.content.rules.chunks.rows, warm: ctx.content.realms[state.realm]?.ground === 'surface' ? terrain : null };
    loadAhead(state, players, tiles, ctx.content.rules.chunks.ahead, budget);
    // A realm of halls is furnished chunk by chunk as the party comes near (its own data says with what).
    if (ctx.content.realms[state.realm]?.ground === 'lattice') furnishHalls(ctx, players);
    // Villages, ruins and the rest are places of the land. A realm under it shows those that have a cavern beneath them,
    // by its own name pattern; it has no places of its own.
    const realm = ctx.content.realms[state.realm];
    const below = realm?.places;
    const landed = realm?.ground === 'surface';
    for (const p of landed || below ? players : []) {
      const rx = Math.floor(p.pos.x / REGION_SIZE);
      const ry = Math.floor(p.pos.y / REGION_SIZE);
      // The regions round the player, then any place wide enough (a megacity) to reach them from further out.
      const around: [number, number][] = [];
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) around.push([rx + i, ry + j]);
      for (const g of greatAround(state.seed, rx, ry, 2, probe)) if (!placed.has(packKey(g.rx, g.ry))) around.push([g.rx, g.ry]);
      for (const [ax, ay] of around) {
        {
          const key = packKey(ax, ay);
          if (state.regions.has(key) && Math.max(Math.abs(ax - rx), Math.abs(ay - ry)) <= 2) continue;
          state.regions.add(key);
          // A region forgotten after a long journey may already hold a place: never register it twice.
          if (placed.has(key)) continue;
          // A city's plan is worked a few streets a step: its place registers once that is done.
          if (!siteStep(state.seed, ax, ay, probe)) {
            state.regions.delete(key);
            continue;
          }
          const site = siteInRegion(state.seed, ax, ay, probe);
          if (!site || (!landed && !ctx.content.sites[site.kind]?.under?.cavern)) continue;
          const siteKey = packKey(Math.floor(site.cx / REGION_SIZE), Math.floor(site.cy / REGION_SIZE));
          if (placed.has(siteKey)) continue;
          placed.add(key);
          placed.add(siteKey);
          const loc: Location = {
            id: state.locations.length,
            kind: site.kind,
            name: landed || !below ? site.name : below.name.replace('{name}', site.name),
            pos: { x: site.cx, y: site.cy },
            radius: site.radius,
            discovered: false,
            populated: false,
          };
          state.locations.push(loc);
          placedCount = state.locations.length;
          layouts.set(loc.id, site);
        }
      }
    }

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
      const ruin = landed ? 0 : (ctx.content.sites[loc.kind]?.under?.ruin ?? 0);
      // A place wider than the fill distance (a megacity) goes up a patch at a time round the players, and fills as it goes.
      if (loc.radius > fill && nearest - loc.radius < fill) {
        const site = layouts.get(loc.id) ?? siteInRegion(state.seed, Math.floor(loc.pos.x / REGION_SIZE), Math.floor(loc.pos.y / REGION_SIZE), probe);
        if (site) risePatch(ctx, loc, site, patchesOf(loc.id, site), players, fill, landed ? 0 : ruin > 0 ? ruin : -1, landed, tiles, budget);
      }
      // A place goes up only once the ground under it is built (a few rows a step, from `sites.stage` out, so it is ready
      // as the party arrives), never in one long step; one someone already stands in (arrived by a jump) cannot wait.
      else if (!loc.populated && nearest - loc.radius < ctx.content.rules.sites.stage && loadArea(state, tiles, loc.pos, loc.radius, nearest < loc.radius ? { ...budget, left: Infinity } : budget) && nearest - loc.radius < fill) {
        const site = layouts.get(loc.id) ?? siteInRegion(state.seed, Math.floor(loc.pos.x / REGION_SIZE), Math.floor(loc.pos.y / REGION_SIZE), probe);
        // Buildings go up first, a few every tick; people and things move in once they stand.
        // Below the land a place is only its own buildings, fallen (`under.ruin`), with nobody living there.
        if (!site || (!landed && ruin <= 0) || raise(ctx, loc, site.plan, ruin, who?.pos)) {
          if (site && landed) populate(ctx, loc, site);
          loc.populated = true;
        }
      }
      if (!loc.discovered && who && nearest < loc.radius + 8) {
        loc.discovered = true;
        loc.discoveredAt = state.tick;
        ctx.emit({ type: 'discovered', locationId: loc.id, name: loc.name, x: loc.pos.x, y: loc.pos.y });
        const verb = ctx.content.sites[loc.kind]?.verb ?? 'discovered';
        const text = `${who.player?.name ?? 'Someone'} ${verb} ${loc.name}.`;
        state.journal.push({ tick: state.tick, day: state.weather.day, text });
        ctx.emit({ type: 'journal', text });
      }
    }

    if (state.tick % 100 === 0) unloadFarChunks(state, players.map((p) => p.pos), tiles);
  };
}

/** What a step may still build (chunk rows), and the land whose costly pieces come first (none below). */
interface Budget {
  left: number;
  warm: Terrain | null;
}

/** Readies the land under a chunk a piece at a time, then builds the chunk a few rows at a time, while the step's budget lasts. */
function build(tiles: WorldTiles, cx: number, cy: number, budget: Budget): void {
  const x0 = cx * CHUNK_SIZE;
  const y0 = cy * CHUNK_SIZE;
  // One costly piece (a way, a city plan: about a chunk's work) ends the step, unless the ground cannot wait.
  while (budget.warm && !budget.warm.prepare(x0, y0, x0 + CHUNK_SIZE, y0 + CHUNK_SIZE, 1)) {
    if (budget.left === Infinity) continue;
    budget.left = 0;
    return;
  }
  budget.left = tiles.grow(cx, cy, budget.left);
}

/** Builds the nearest missing chunks round each traveller, a few a step (rules.chunks), well inside what unloading keeps. */
function loadAhead(state: SimState, players: readonly Entity[], tiles: WorldTiles, ahead: number, budget: Budget): void {
  for (let r = 0; r <= ahead && budget.left > 0; r++) {
    for (const p of players) {
      const pcx = Math.floor(p.pos.x / CHUNK_SIZE);
      const pcy = Math.floor(p.pos.y / CHUNK_SIZE);
      // Ring r (square), so nearer chunks always come first.
      for (let j = -r; j <= r && budget.left > 0; j++) {
        for (let i = -r; i <= r && budget.left > 0; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r || state.chunks.has(packKey(pcx + i, pcy + j))) continue;
          // The ground right round a traveller cannot wait (they jumped here): it is built at once, like a load.
          build(tiles, pcx + i, pcy + j, r <= 1 ? { left: Infinity, warm: budget.warm } : budget);
        }
      }
    }
  }
}

/** Builds missing chunks under a circle within the step's budget; true once all of them are in memory. */
/** A vast place goes up in squares this wide (by where each building's corner stands); its ground loads this far round a square's middle. */
const PATCH = 64;
const PATCH_LOAD = PATCH / 2 + 40;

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
function risePatch(ctx: SimContext, loc: Location, site: SiteLayout, patches: Map<number, PlannedStructure[]>, players: readonly Entity[], fill: number, ruin: number, people: boolean, tiles: WorldTiles, budget: Budget): void {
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
  const inside = players.some((p) => dist(k, p) < 8);
  if (!loadArea(ctx.state, tiles, { x: (x + 0.5) * PATCH, y: (y + 0.5) * PATCH }, PATCH_LOAD, inside ? { ...budget, left: Infinity } : budget)) return;
  const near = players.reduce((a, p) => (dist(k, p) < dist(k, a) ? p : a));
  if (!raise(ctx, loc, patches.get(k) ?? [], ruin, near.pos)) return;
  raised.push(k);
  if (people) populate(ctx, loc, site, (qx, qy) => Math.floor(qx / PATCH) === x && Math.floor(qy / PATCH) === y);
  loc.populated = true;
  loc.patch = undefined;
  loc.built = 0;
}

function loadArea(state: SimState, tiles: WorldTiles, at: Vec2, radius: number, budget: Budget): boolean {
  const x0 = Math.floor((at.x - radius) / CHUNK_SIZE);
  const x1 = Math.floor((at.x + radius) / CHUNK_SIZE);
  const y0 = Math.floor((at.y - radius) / CHUNK_SIZE);
  const y1 = Math.floor((at.y + radius) / CHUNK_SIZE);
  let ready = true;
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (state.chunks.has(packKey(cx, cy))) continue;
      ready = false;
      if (budget.left > 0) build(tiles, cx, cy, budget);
    }
  }
  return ready;
}

/**
 * Forgets untouched chunks far from everyone (they regrow from the seed when needed). Also run by
 * guests on their copy of the world, around themselves, so a long session does not fill memory.
 */
export function unloadFarChunks(state: SimState, centres: readonly Vec2[], tiles: WorldTiles): void {
  const keep = 7;
  let removed = false;
  // Ground under a place still going up stays: it waits for all of it (loadArea), so forgetting some would stall it.
  const rising = state.locations.filter((l) => !l.populated && l.raised === undefined);
  for (const [key, c] of state.chunks) {
    if (c.dirty) continue;
    let near = rising.some((l) => {
      const x = (c.cx + 0.5) * CHUNK_SIZE - l.pos.x;
      const y = (c.cy + 0.5) * CHUNK_SIZE - l.pos.y;
      return Math.abs(x) <= l.radius + CHUNK_SIZE && Math.abs(y) <= l.radius + CHUNK_SIZE;
    });
    // So does the ground under a vast place's patch going up.
    for (const l of state.locations) {
      if (l.patch === undefined) continue;
      const m = unpackKey(l.patch);
      near ||= Math.abs((c.cx + 0.5) * CHUNK_SIZE - (m.x + 0.5) * PATCH) <= PATCH_LOAD + CHUNK_SIZE && Math.abs((c.cy + 0.5) * CHUNK_SIZE - (m.y + 0.5) * PATCH) <= PATCH_LOAD + CHUNK_SIZE;
    }
    for (const p of centres) {
      const pcx = Math.floor(p.x / CHUNK_SIZE);
      const pcy = Math.floor(p.y / CHUNK_SIZE);
      if (Math.abs(pcx - c.cx) <= keep && Math.abs(pcy - c.cy) <= keep) {
        near = true;
        break;
      }
    }
    if (!near) {
      state.chunks.delete(key);
      removed = true;
    }
  }
  if (removed) tiles.resetCache();
  // Regions far from everyone can be forgotten; their places stay registered and are never added twice.
  if (state.regions.size > 2000) {
    for (const k of state.regions) {
      const r = unpackKey(k);
      const far = centres.every((p) => Math.abs(Math.floor(p.x / REGION_SIZE) - r.x) > 4 || Math.abs(Math.floor(p.y / REGION_SIZE) - r.y) > 4);
      if (far) state.regions.delete(k);
    }
  }
}
