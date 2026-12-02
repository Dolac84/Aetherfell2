// Loading ground round the players a few rows a step (nearest first, where they are heading), and forgetting it far away.
import { CHUNK_SIZE, type Entity, type SimContext, type SimState, type Vec2, packKey, unpackKey } from '../../types';
import { thingDef } from '../../content';
import { REGION_SIZE } from './sites';
import type { Terrain } from './terrain';
import type { WorldTiles } from './worldTiles';
import { emptyRealm } from './realms';
import { generateLatticeChunk, roofLatticeChunk } from './underworld';

/** A vast place goes up in squares this wide (by where each building's corner stands); its ground loads this far round a square's middle. */
export const PATCH = 64;
export const PATCH_LOAD = PATCH / 2 + 40;

/** What a step may still build (chunk rows), and the land whose costly pieces come first (none below). */
export interface Budget {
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

/** Loads ground round the players, nearest first; `lastPos` (where each stood last step) gives where they are heading. */
export function loadAhead(state: SimState, players: readonly Entity[], tiles: WorldTiles, ahead: number, lead: number, budget: Budget, lastPos: Map<number, Vec2>): void {
  // Each player's spot, then where they will be `lead` seconds on (no further than the kept ground reaches past `ahead`).
  const spots: { x: number; y: number; now: boolean }[] = [];
  const most = (UNLOAD_KEEP - ahead - 1) * CHUNK_SIZE;
  for (const p of players) {
    const was = lastPos.get(p.id);
    lastPos.set(p.id, { x: p.pos.x, y: p.pos.y });
    spots.push({ x: p.pos.x, y: p.pos.y, now: true });
    if (!was) continue;
    const dx = (p.pos.x - was.x) * 20 * lead;
    const dy = (p.pos.y - was.y) * 20 * lead;
    const k = Math.min(1, most / Math.max(1e-6, Math.hypot(dx, dy)));
    // A jump (a load, a fall through a pit, a realm) is not a heading.
    if (Math.hypot(dx, dy) > 4 && Math.hypot(p.pos.x - was.x, p.pos.y - was.y) < 8) spots.push({ x: p.pos.x + dx * k, y: p.pos.y + dy * k, now: false });
  }
  for (let r = 0; r <= ahead && budget.left > 0; r++) {
    for (const p of spots) {
      const pcx = Math.floor(p.x / CHUNK_SIZE);
      const pcy = Math.floor(p.y / CHUNK_SIZE);
      // Ring r (square), so nearer chunks always come first.
      for (let j = -r; j <= r && budget.left > 0; j++) {
        for (let i = -r; i <= r && budget.left > 0; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r || state.chunks.has(packKey(pcx + i, pcy + j))) continue;
          // The ground right round a traveller cannot wait (they jumped here): it is built at once, like a load.
          build(tiles, pcx + i, pcy + j, r <= 1 && p.now ? { left: Infinity, warm: budget.warm } : budget);
        }
      }
    }
  }
}

/** Builds missing chunks under a circle within the step's budget; true once all of them are in memory. */
export function loadArea(state: SimState, tiles: WorldTiles, at: Vec2, radius: number, budget: Budget): boolean {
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

/** How near a way into a realm of halls someone must stand for the halls below it to be made ahead. */
const WAY_NEAR = 24;

/** Makes the halls round a way down in the realm it leads to (set aside, ready), one chunk a step while a player is near it. */
export function warmWaysDown(ctx: SimContext, players: readonly Entity[]): void {
  const { state } = ctx;
  for (const p of players) {
    for (const e of ctx.query.near(p.pos.x, p.pos.y, WAY_NEAR)) {
      const to = thingDef(ctx.content, e.def).portal?.to;
      if (!to || to === state.realm || ctx.content.realms[to]?.ground !== 'lattice') continue;
      const there = (state.stash[to] ??= emptyRealm(state.tick));
      const pcx = Math.floor(e.pos.x / CHUNK_SIZE);
      const pcy = Math.floor(e.pos.y / CHUNK_SIZE);
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const key = packKey(pcx + i, pcy + j);
          if (there.chunks.has(key)) continue;
          there.chunks.set(key, generateLatticeChunk(state.seed, pcx + i, pcy + j));
          roofLatticeChunk(there.volume, state.seed, pcx + i, pcy + j);
          return;
        }
      }
    }
  }
}

/**
 * Forgets untouched chunks far from everyone (they regrow from the seed when needed). Also run by
 * guests on their copy of the world, around themselves, so a long session does not fill memory.
 */
/** Chunks this far (in chunks) from every player may be forgotten. */
const UNLOAD_KEEP = 7;

export function unloadFarChunks(state: SimState, centres: readonly Vec2[], tiles: WorldTiles): void {
  const keep = UNLOAD_KEEP;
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
