// Furnishes underworld halls, corridors and old roads near the party, once per chunk: realm, biome and room scatter, wall mounts, road lamps
import { CHUNK_SIZE, type Entity, type ScatterDef, type SimContext, packKey } from '../../types';
import { thingDef } from '../../content';
import { hash2 } from './noise';
import { hallsInChunk, latticeSpot, PITCH, type HallSpot } from './underworld';
import { underDepth } from './underDepth';
import { linkedDoorOf } from './underRooms';
import { underAt } from './underSpot';
import { tileCode } from '../../content/tiles';

/**
 * What lies in each hall is the realm's `scatter`, then its biome's, then its room's (content/underBiomes.ts), each
 * entry rolled from the hall's own number so every machine furnishes alike. Things that `mount` are hung on a real wall
 * face found by feeling outward from the hall (never in a doorway or the air); 'path' things (traps) wait out in a
 * corridor leading off. Old roads get a lamp on their walls now and then. Done chunks live in `state.regions` (the realm's).
 */
export function furnishHalls(ctx: SimContext, players: Entity[]): void {
  const { state } = ctx;
  const realm = ctx.content.realms[state.realm];
  if (!realm) return;
  // One chunk a step, nearest first, and only once its ground is in (furnishing reads it; making it here would stall).
  for (let r = 0; r <= 2; r++) for (const p of players) {
    const pcx = Math.floor(p.pos.x / CHUNK_SIZE);
    const pcy = Math.floor(p.pos.y / CHUNK_SIZE);
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        const key = packKey(pcx + i, pcy + j);
        if (Math.max(Math.abs(i), Math.abs(j)) !== r || state.regions.has(key) || !state.chunks.has(key)) continue;
        state.regions.add(key);
        for (const h of hallsInChunk(state.seed, pcx + i, pcy + j)) {
          const biome = realm.lattice?.biomes?.[h.biome];
          const lists: (readonly ScatterDef[])[] = [realm.scatter ?? [], biome?.scatter ?? [], biome?.rooms[h.room]?.scatter ?? []];
          const deep = underDepth(state.seed, h.cx, h.cy, state.realm);
          lists.forEach((list, k) => list.forEach((s, n) => put(ctx, h, s, n + k * 64, deep)));
          linkDoors(ctx, h, deep);
        }
        roadLamps(ctx, pcx + i, pcy + j);
        riverBoats(ctx, pcx + i, pcy + j);
        return;
      }
    }
  }
}

const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

/** Nothing solid here at standing height, no water: a thing can be set down. */
function free(ctx: SimContext, x: number, y: number): boolean {
  const g = ctx.tiles.ground(x, y);
  return !ctx.tiles.blocked(x, y) && !ctx.tiles.info(x, y).liquid && !ctx.state.volume.solidBetween(x, y, g + 0.1, g + 1.2);
}

const NUDGE = [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [1.5, 1.5], [-1.5, -1.5]] as const;

/** No other thing's body overlaps this thing's footprint here. */
function clear(ctx: SimContext, thing: string, x: number, y: number): boolean {
  const r = thingDef(ctx.content, thing).body?.radius ?? 0.3;
  return ctx.query.near(x, y, r + 1).every((e) => {
    const o = thingDef(ctx.content, e.def).body?.radius ?? 0;
    return Math.hypot(e.pos.x - x, e.pos.y - y) >= r + o;
  });
}

/** A door spot on a hall's side and the way out of the hall through it. */
interface DoorSpot {
  x: number;
  y: number;
  ux: number;
  uy: number;
}

/** Floor open from (x, y) with every linked door shut must run on at least this far (tiles) to be somewhere the party can come from, not a sealed pocket. */
const ROAM = 1300;

/** Whether this side of a linked door is joined to the rest of the underworld with all linked doors shut. */
function joined(ctx: SimContext, x: number, y: number): boolean {
  const seed = ctx.state.seed;
  const open = (px: number, py: number): boolean => {
    const u = underAt(seed, px, py);
    return u.spot !== 'rock' && !(u.tile !== null && ctx.content.tiles[u.tile]?.linked);
  };
  if (!open(x, y)) return false;
  const seen = new Set([packKey(x, y)]);
  const todo = [[x, y]];
  while (todo.length && seen.size < ROAM) {
    const [px = 0, py = 0] = todo.pop() ?? [];
    for (const [dx, dy] of SIDES) {
      const k = packKey(px + dx, py + dy);
      if (seen.has(k) || !open(px + dx, py + dy)) continue;
      seen.add(k);
      todo.push([px + dx, py + dy]);
    }
  }
  return seen.size >= ROAM;
}

/**
 * Each linked door on the hall's sides (`doors.linked`, underRooms.ts) gets one of its `by` things (the one the hall's
 * roll picks, else the next that fits), linked to the door's spot, on a side of it the party can come from. A door
 * nothing can be set to work is a plain one: no way is sealed for good.
 */
function linkDoors(ctx: SimContext, h: HallSpot, deep: number): void {
  const seed = ctx.state.seed;
  const i = Math.floor(h.cx / PITCH);
  const j = Math.floor(h.cy / PITCH);
  const mx = i * PITCH + 8;
  const my = j * PITCH + 8;
  const doors: DoorSpot[] = [
    { x: h.cx - h.hx - 1, y: my, ux: -1, uy: 0 },
    { x: h.cx + h.hx + 1, y: my, ux: 1, uy: 0 },
    { x: mx, y: h.cy - h.hy - 1, ux: 0, uy: -1 },
    { x: mx, y: h.cy + h.hy + 1, ux: 0, uy: 1 },
  ];
  doors.forEach((d, side) => {
    const ln = linkedDoorOf(seed, i, j, side);
    if (!ln || underAt(seed, d.x, d.y).tile !== tileCode(ln.tile)) return;
    const ways = [-1, 1].filter((w) => joined(ctx, d.x + d.ux * w, d.y + d.uy * w));
    let total = 0;
    for (const b of ln.by) total += b.chance;
    let r = hash2(seed + 4503 + side, i, j) * total;
    const first = Math.max(0, ln.by.findIndex((b) => (r -= b.chance) < 0));
    for (const b of [...ln.by.slice(first), ...ln.by.slice(0, first)]) {
      // By nature a lever hangs within the hall (-1) and a plate lies out in the corridor (1).
      for (const w of b.at === 'door' ? [...ways].reverse() : ways) {
        const e = opener(ctx, d, w, b, hash2(seed + 4504 + side, i, j), w < 0 ? Math.max(h.hx, h.hy) * 2 : 4, deep);
        if (!e) continue;
        e.link = [{ kind: 'tile', x: d.x, y: d.y }];
        return;
      }
    }
    const plain = ctx.content.realms[ctx.state.realm]?.lattice?.biomes?.[h.biome]?.doors?.tile;
    if (plain) ctx.tiles.setKind(d.x, d.y, tileCode(plain));
  });
}

/** Sets a door's worker down a few steps from it on its `w` side: on the floor there, or on a wall felt for (within `reach`) to either hand. */
function opener(ctx: SimContext, d: DoorSpot, w: number, b: ScatterDef, roll: number, reach: number, deep: number): Entity | undefined {
  const from = Math.floor(roll * 3);
  for (let n = 0; n < 6; n++) {
    const out = (2 + ((from + n) % 6)) * w;
    const x = d.x + d.ux * out + 0.5;
    const y = d.y + d.uy * out + 0.5;
    if (!free(ctx, x, y)) continue;
    if (b.at === 'door') {
      if (!clear(ctx, b.thing, x, y)) continue;
      const z = ctx.tiles.ground(x, y);
      return ctx.spawn(b.thing, x, y, { z, prevZ: z, deep });
    }
    for (const hand of roll < 0.5 ? [1, -1] : [-1, 1]) {
      const e = onWall(ctx, b.thing, x, y, d.uy * hand, d.ux * hand, reach, deep);
      if (e) return e;
    }
  }
  return undefined;
}

function put(ctx: SimContext, h: HallSpot, s: ScatterDef, n: number, deep: number): Entity | undefined {
  if (s.deep !== undefined && deep < s.deep) return;
  if (s.shallow !== undefined && deep >= s.shallow) return;
  if (s.under && !(h.site !== undefined && s.under.includes(h.site))) return;
  if (s.at === 'wall' && !h.walled) return;
  const roll = (h.roll * 9973 + n * 0.6180339) % 1;
  if (!(roll < s.chance)) return;
  const seed = ctx.state.seed;
  const rx = hash2(seed + 4501 + n, h.cx, h.cy);
  const ry = hash2(seed + 4502 + n, h.cx, h.cy);
  let x = h.cx + 0.5;
  let y = h.cy + 0.5;
  if (s.at === 'corner') {
    x += (n % 2 === 0 ? -1 : 1) * (h.hx - 1);
    y += (n % 4 < 2 ? -1 : 1) * (h.hy - 1);
  } else if (s.at === 'any') {
    x += Math.round((rx * 2 - 1) * (h.hx - 1));
    y += Math.round((ry * 2 - 1) * (h.hy - 1));
  } else if (s.at === 'wall') {
    const side = SIDES[(n * 7 + Math.floor(h.roll * 8)) % 4] ?? SIDES[0];
    const along = Math.round((rx - 0.5) * 2 * ((side[0] !== 0 ? h.hy : h.hx) - 1));
    return onWall(ctx, s.thing, x + (side[0] === 0 ? along : 0), y + (side[1] === 0 ? along : 0), side[0], side[1], Math.max(h.hx, h.hy) + 2, deep);
  } else if (s.at === 'path') {
    // Out along one of the hall's corridors, a few steps past its mouth, on the corridor's middle line.
    const side = SIDES[Math.floor(rx * 4)] ?? SIDES[0];
    const mx = Math.floor(h.cx / PITCH) * PITCH + 8;
    const my = Math.floor(h.cy / PITCH) * PITCH + 8;
    const out = 2 + Math.floor(ry * 3);
    x = side[0] !== 0 ? h.cx + side[0] * (h.hx + out) + 0.5 : mx + 0.5;
    y = side[1] !== 0 ? h.cy + side[1] * (h.hy + out) + 0.5 : my + 0.5;
    if (latticeSpot(seed, Math.floor(x), Math.floor(y)) !== 'corridor') return;
  }
  // Shifted a little when another thing already stands there (a chest and a sarcophagus both want the middle).
  const spot = NUDGE.map(([dx, dy]) => [x + dx, y + dy] as const).find(([px, py]) => free(ctx, px, py) && clear(ctx, s.thing, px, py));
  if (!spot) return;
  const z = ctx.tiles.ground(spot[0], spot[1]);
  return robbed(ctx, s, h, n, ctx.spawn(s.thing, spot[0], spot[1], { z, prevZ: z, deep }));
}

/** Long since emptied, by its hall's own dice: it stands open. */
function robbed(ctx: SimContext, s: ScatterDef, h: HallSpot, n: number, e: Entity | undefined): Entity | undefined {
  if (e?.container && s.robbed && hash2(ctx.state.seed + 4601 + n, h.cx, h.cy) < s.robbed) e.container = { ...e.container, opened: true, locked: false };
  return e;
}

/**
 * Feels from (x, y) along (ux, uy) for a wall within `reach` m and sets the thing against it: hung on the face at its
 * `mount` height when it mounts (only on a wall taller than that, never a door), else standing just in front of it.
 */
export function onWall(ctx: SimContext, thing: string, x: number, y: number, ux: number, uy: number, reach: number, deep?: number): Entity | undefined {
  const m = thingDef(ctx.content, thing).mount;
  for (let t = 0; t <= reach; t += 0.25) {
    const px = x + ux * t;
    const py = y + uy * t;
    if (!ctx.tiles.blocked(px, py)) continue;
    const info = ctx.tiles.info(px, py);
    if (info.shape === 'door' || (m && info.height < m.height + 0.3)) return undefined;
    // The face of the wall tile on the side we came from.
    const fx = ux > 0 ? Math.floor(px) : ux < 0 ? Math.floor(px) + 1 : x;
    const fy = uy > 0 ? Math.floor(py) : uy < 0 ? Math.floor(py) + 1 : y;
    const back = m ? m.flush : 0.6;
    const ax = fx - ux * back;
    const ay = fy - uy * back;
    if (!m && !(free(ctx, ax, ay) && clear(ctx, thing, ax, ay))) return undefined;
    const z = ctx.tiles.ground(ax, ay) + (m?.height ?? 0);
    // Facing back into the room.
    return ctx.spawn(thing, ax, ay, { z, prevZ: z, angle: Math.atan2(-uy, -ux), deep });
  }
  return undefined;
}

/** An old boat lying half full along a river bank now and then (realm `lattice.water.boats`): bail her out and she is yours. */
function riverBoats(ctx: SimContext, cx: number, cy: number): void {
  const b = ctx.content.realms[ctx.state.realm]?.lattice?.water.boats;
  const float = b && thingDef(ctx.content, b.thing).craft?.float;
  if (!b || !float) return;
  const seed = ctx.state.seed;
  for (let y = cy * CHUNK_SIZE; y < (cy + 1) * CHUNK_SIZE; y++) {
    for (let x = cx * CHUNK_SIZE; x < (cx + 1) * CHUNK_SIZE; x++) {
      if (hash2(seed + 4603, x, y) * b.every >= 1 || latticeSpot(seed, x, y) !== 'shore') continue;
      const side = SIDES.find(([dx, dy]) => [3, 5, 7].every((k) => latticeSpot(seed, x + dx * k, y + dy * k) === 'water'));
      if (!side) continue;
      const [bx, by] = [x + 0.5 + side[0] * 4.5, y + 0.5 + side[1] * 4.5];
      const level = ctx.tiles.waterLevel(bx, by);
      if (level - ctx.tiles.ground(bx, by) < float.draught * 2) continue;
      const boat = ctx.spawn(b.thing, bx, by, { z: level - float.draught, prevZ: level - float.draught, angle: Math.atan2(side[0], side[1]) });
      if (boat.craft) boat.craft.flood = b.flood;
    }
  }
}

/** A lamp on the wall of an old road now and then (realm `lattice.way.lamp`). */
function roadLamps(ctx: SimContext, cx: number, cy: number): void {
  const lamp = ctx.content.realms[ctx.state.realm]?.lattice?.way.lamp;
  if (!lamp) return;
  const seed = ctx.state.seed;
  for (let y = cy * CHUNK_SIZE; y < (cy + 1) * CHUNK_SIZE; y++) {
    for (let x = cx * CHUNK_SIZE; x < (cx + 1) * CHUNK_SIZE; x++) {
      if (hash2(seed + 4601, x, y) * lamp.every >= 1 || latticeSpot(seed, x, y) !== 'way') continue;
      const side = SIDES.find(([dx, dy]) => latticeSpot(seed, x + dx, y + dy) === 'rock');
      if (side) onWall(ctx, lamp.thing, x + 0.5, y + 0.5, side[0], side[1], 1);
    }
  }
}
