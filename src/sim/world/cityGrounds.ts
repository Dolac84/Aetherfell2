// Open grounds among a city's houses (parks, commons, a cathedral's close), each suited to how well off its district is.
import type { GroundDef, PlannedStructure, TileKind } from '../../types';
import { turnToward } from '../../types';
import { CONTENT } from '../../content';
import { hash2 } from './noise';
import { at, radiusAt } from './cityLines';
import { type Lots, MAIN, PLAZA, STREET, inside, landmarks } from './cityLots';
import { weighted } from './cityParts';
import type { GatherSpot } from './sites';

/** A ground as laid: its cells (whole, inclusive), its middle, and the building in it, if any. */
export interface LaidGround {
  def: GroundDef;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  mx: number;
  my: number;
  building: PlannedStructure | null;
}

/** Grounds per 32 m square, so painting a cell looks at only the few near it. */
const CELL = 32;

/**
 * Lays `count` grounds over the city: each try picks a spot between the heart and the wall, a kind that suits the
 * district there (and has not reached its `most`), and keeps it only where it stays clear of main streets, plazas,
 * water, buildings already set and the wall. `used` counts buildings already raised (the heart's centrepiece).
 */
export function layGrounds(L: Lots, kinds: readonly GroundDef[], count: number, heart: { x: number; y: number; r: number }, wet: (x: number, y: number, margin?: number) => boolean, used: Readonly<Record<string, number>>): LaidGround[] {
  const out: LaidGround[] = [];
  const made = new Map<GroundDef, number>();
  const raised: Record<string, number> = { ...used };
  // The great landmarks first (`first`), each try for one of them, then every kind until the count is laid.
  const great = kinds.some((k) => k.first) ? 12 : 0;
  const greatMost = Math.ceil(count / 8);
  let greats = 0;
  for (let t = 0; t < count * 14 + great && out.length < count; t++) {
    if (t < great && greats >= greatMost) t = great;
    const r = (k: number): number => L.roll(700 + k, t);
    const th = r(1) * Math.PI * 2;
    const far = radiusAt(L.o, th) - L.keepIn;
    const near = heart.r + 14;
    if (far <= near + 10) continue;
    const p = at(L.o, th, near + r(2) * (far - near));
    const wealth = L.district(Math.floor(p.x), Math.floor(p.y))?.wealth ?? 0.5;
    const fits: Record<number, number> = {};
    kinds.forEach((k, i) => {
      const most = (made.get(k) ?? 0) >= (k.most ?? Infinity) || (k.structure !== undefined && (raised[k.structure] ?? 0) >= (k.most ?? Infinity));
      if (!most && (t >= great || k.first) && wealth >= k.wealth[0] && wealth <= k.wealth[1]) fits[i] = k.weight;
    });
    const pick = weighted(fits, r(3));
    const def = pick === null ? undefined : kinds[Number(pick)];
    if (!def) continue;
    const w = Math.round(def.size[0] + r(4) * (def.size[1] - def.size[0]));
    const d = Math.round(def.size[0] + r(5) * (def.size[1] - def.size[0]));
    const x0 = Math.round(p.x - w / 2);
    const y0 = Math.round(p.y - d / 2);
    const x1 = x0 + w - 1;
    const y1 = y0 + d - 1;
    // Side lanes may cross it (a park with a lane through it), main streets and plazas may not.
    if (!inside(L, x0, y0, x1, y1) || L.grid.any(x0, y0, x1, y1, MAIN) || L.taken.any(x0, y0, x1, y1, 1)) continue;
    if (plazaIn(L, x0, y0, x1, y1) || wetIn(wet, x0, y0, x1, y1)) continue;
    const mx = Math.floor((x0 + x1) / 2);
    const my = Math.floor((y0 + y1) / 2);
    let building: PlannedStructure | null = null;
    if (def.structure) {
      // Lanes that ran across give way to it: they end at its edge, so the building has room in its middle.
      const lanes = lanesIn(L, x0, y0, x1, y1);
      for (const i of lanes) L.grid.data[i] = 0;
      building = landmarks(L, mx, my, [{ structure: def.structure, at: [0, 0], rot: turnToward(mx, my, heart.x, heart.y) }], 800 + t)[0] ?? null;
      if (!building) {
        for (const i of lanes) L.grid.data[i] = STREET;
        continue;
      }
      raised[def.structure] = (raised[def.structure] ?? 0) + 1;
    }
    L.taken.fill(x0, y0, x1, y1, 1);
    made.set(def, (made.get(def) ?? 0) + 1);
    out.push({ def, x0, y0, x1, y1, mx, my, building });
    if (def.first) greats++;
  }
  return out;
}

/** The street grid's indices of side-lane cells in the box. */
function lanesIn(L: Lots, x0: number, y0: number, x1: number, y1: number): number[] {
  const out: number[] = [];
  const g = L.grid;
  for (let y = Math.max(y0, g.y0); y <= Math.min(y1, g.y0 + g.h - 1); y++) {
    for (let x = Math.max(x0, g.x0); x <= Math.min(x1, g.x0 + g.w - 1); x++) {
      const i = (y - g.y0) * g.w + (x - g.x0);
      if (g.data[i] === STREET) out.push(i);
    }
  }
  return out;
}

function plazaIn(L: Lots, x0: number, y0: number, x1: number, y1: number): boolean {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (L.grid.get(x, y) === PLAZA) return true;
  return false;
}

function wetIn(wet: (x: number, y: number, margin?: number) => boolean, x0: number, y0: number, x1: number, y1: number): boolean {
  for (let y = y0; y <= y1; y += 4) for (let x = x0; x <= x1; x += 4) if (wet(x, y, 2)) return true;
  return false;
}

/** The grounds sorted into 32 m squares. */
export function groundIndex(list: readonly LaidGround[]): Map<number, LaidGround[]> {
  const m = new Map<number, LaidGround[]>();
  for (const g of list) {
    for (let j = Math.floor(g.y0 / CELL); j <= Math.floor(g.y1 / CELL); j++) {
      for (let i = Math.floor(g.x0 / CELL); i <= Math.floor(g.x1 / CELL); i++) {
        const k = i * 65536 + j;
        const a = m.get(k);
        if (a) a.push(g);
        else m.set(k, [g]);
      }
    }
  }
  return m;
}

const tileOf = (id: string | undefined): TileKind | null => (id === undefined ? null : (CONTENT.tileIds[id] ?? null));

/**
 * The tile a ground lays at a cell (null: not in a ground). Streets crossing it keep their paving; a building's own cells
 * and a ring round them stay bare ground, so nothing grows in its walls or blocks its door.
 */
export function groundTileAt(index: Map<number, LaidGround[]>, seed: number, x: number, y: number, street: (x: number, y: number) => number): TileKind | null {
  const list = index.get(Math.floor(x / CELL) * 65536 + Math.floor(y / CELL));
  if (!list) return null;
  for (const g of list) {
    if (x < g.x0 || x > g.x1 || y < g.y0 || y > g.y1) continue;
    const t = g.def.tiles;
    const path = (x === g.mx || y === g.my) && t.path !== undefined;
    if (x === g.mx && y === g.my && t.middle !== undefined) return tileOf(t.middle);
    const b = g.building;
    const near = b && x >= b.x - 2 && x <= b.x + b.fx + 1 && y >= b.y - 2 && y <= b.y + b.fy + 1;
    if (path) return tileOf(t.path);
    if (near) return tileOf(t.ground);
    if (t.rim !== undefined && (x === g.x0 || x === g.x1 || y === g.y0 || y === g.y1)) {
      // Open where a lane runs in, and beside the path in each side's middle.
      const lane = street(x - 1, y) >= STREET || street(x + 1, y) >= STREET || street(x, y - 1) >= STREET || street(x, y + 1) >= STREET;
      const gate = Math.abs(x - g.mx) <= 1 || Math.abs(y - g.my) <= 1;
      if (!lane && !gate) return tileOf(t.rim);
    }
    // Strewn things keep a cell off the paths and the edge.
    const open = Math.abs(x - g.mx) > 1 && Math.abs(y - g.my) > 1 && x > g.x0 + 1 && x < g.x1 - 1 && y > g.y0 + 1 && y < g.y1 - 1;
    if (open && g.def.strew) {
      let h = hash2(seed + 7703, x, y);
      for (const s of g.def.strew) {
        if (h < s.share) return tileOf(s.tile);
        h -= s.share;
      }
    }
    return tileOf(t.ground);
  }
  return null;
}

/** Gathering spots of the open grounds that draw folk: their middles (a building in one draws folk to its own door). */
export function groundGathers(list: readonly LaidGround[]): GatherSpot[] {
  return list.filter((g) => g.def.gather && !g.building).map((g) => ({ x: g.mx + 0.5, y: g.my + 0.5, r: Math.max(3, Math.min(g.x1 - g.x0, g.y1 - g.y0) / 2 - 3), w: g.def.gather ?? 0 }));
}
