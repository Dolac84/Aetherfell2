// Where a city's districts lie: by distance from the plaza and side (a plain city), plus a megacity's quarters on winding borders.
import type { CityLayout, CompassSide, DistrictDef, StreetStyle, TileKind, WardDef } from '../../types';
import { CONTENT } from '../../content';
import { type Outline, at, radiusAt } from './cityLines';
import { weighted } from './cityParts';
import { hash2, valueNoise } from './noise';
import { sideOf } from './siteFeatures';

/** One quarter of a megacity: its middle (and plaza), kind and street pattern. */
export interface Quarter {
  x: number;
  y: number;
  kind: WardDef;
  streets: StreetStyle;
  /** Noise salt for its border. */
  salt: number;
}

/** What lies at a spot: its district (or none) and the street pattern there. */
export interface DistrictMap {
  quarters: Quarter[];
  /** The district at a cell (memoised over the city's box). */
  at(x: number, y: number): DistrictDef | undefined;
  /** The quarter a spot lies in (null in the heart, or in a city without quarters). */
  quarterAt(x: number, y: number): Quarter | null;
  streetsAt(x: number, y: number): StreetStyle;
  /** Paving of the district at a cell. */
  paving(x: number, y: number): { street: TileKind; ground: TileKind };
}

/** Keeps this far in from the wall's face: the wall itself and the street along it. */
export const BUILD_IN = 11;

export function districtMap(l: CityLayout, o: Outline, roll: (k: number) => number, salt: number, wet: (x: number, y: number) => boolean, box: { x0: number; y0: number; w: number; h: number }): DistrictMap {
  const styleFor = (r: number): StreetStyle => {
    const styles = l.streetStyles ?? [];
    const id = weighted(Object.fromEntries(styles.map((st, i) => [String(i), st.weight])), r);
    return (id !== null ? styles[Number(id)] : undefined) ?? l.streets;
  };
  const own = styleFor(roll(1));
  const qd = l.quarters;
  const quarters: Quarter[] = [];
  if (qd) {
    // Quarter middles scattered over the ground beyond the heart, never closer than `spacing`, never on water.
    const totalWeight = qd.kinds.reduce((t, k) => t + Math.max(0, k.weight), 0) || 1;
    for (let t = 0; t < 600 && quarters.length < 64; t++) {
      const th = roll(100 + t * 3) * Math.PI * 2;
      const lo = qd.heart + qd.spacing * 0.45;
      const hi = radiusAt(o, th) - BUILD_IN - 20;
      if (hi <= lo) continue;
      const p = at(o, th, lo + roll(101 + t * 3) * (hi - lo));
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      if (wet(x, y) || quarters.some((q) => Math.hypot(q.x - x, q.y - y) < qd.spacing)) continue;
      let pick = roll(102 + t * 3) * totalWeight;
      let kind = qd.kinds[0];
      for (const k of qd.kinds) {
        pick -= Math.max(0, k.weight);
        if (pick < 0) {
          kind = k;
          break;
        }
      }
      if (kind) quarters.push({ x, y, kind, streets: kind.streets ?? styleFor(hash2(salt + 7, x, y)), salt: salt + 31 * quarters.length });
    }
  }
  const quarterAt = (x: number, y: number): Quarter | null => {
    if (!qd || quarters.length === 0) return null;
    const d = Math.hypot(x - o.cx, y - o.cy);
    // Borders wind: each distance is bent by its own slow noise.
    if (d < qd.heart + 14 * (valueNoise(salt + 3, x / 37, y / 37) * 2 - 1)) return null;
    let best: Quarter | null = null;
    let bd = Infinity;
    for (const q of quarters) {
      const e = Math.hypot(x - q.x, y - q.y) + 16 * (valueNoise(q.salt, x / 41, y / 41) * 2 - 1);
      if (e < bd) (bd = e), (best = q);
    }
    return best;
  };
  const pick = (list: readonly DistrictDef[], u: number, side: CompassSide): DistrictDef | undefined =>
    list.find((d) => u >= d.from && u < d.to && (!d.sides || d.sides.includes(side))) ?? list[list.length - 1];
  const find = (x: number, y: number): DistrictDef | undefined => {
    const dx = x - o.cx;
    const dy = y - o.cy;
    const q = quarterAt(x, y);
    if (q && qd) return pick(q.kind.districts, Math.hypot(x - q.x, y - q.y) / (qd.spacing * 0.55), sideOf(x - q.x, y - q.y));
    const d = Math.hypot(dx, dy);
    const u = qd ? (d / qd.heart) * 0.85 : d / Math.max(1, radiusAt(o, Math.atan2(dy, dx)) - BUILD_IN);
    return l.districts.find((k) => u >= k.from && u < k.to && (!k.sides || k.sides.includes(sideOf(dx, dy))));
  };
  // Every district this city can hold, so a cell remembers its own as one byte.
  const all = [...l.districts, ...(qd?.kinds ?? []).flatMap((k) => k.districts)];
  const index = new Map(all.map((d, i) => [d, i]));
  const memo = new Uint8Array(box.w * box.h);
  const at2 = (x: number, y: number): DistrictDef | undefined => {
    const i = x - box.x0;
    const j = y - box.y0;
    if (i < 0 || j < 0 || i >= box.w || j >= box.h) return find(x, y);
    const k = j * box.w + i;
    const m = memo[k] ?? 0;
    if (m === 0) {
      const d = find(x, y);
      memo[k] = d ? (index.get(d) ?? 0) + 2 : 1;
      return d;
    }
    return m === 1 ? undefined : all[m - 2];
  };
  const tileOf = (id: string | undefined, dflt: TileKind): TileKind => (id !== undefined ? CONTENT.tileIds[id] : undefined) ?? dflt;
  const paving = new Map(all.map((d) => [d, { street: tileOf(d.tiles?.street, l.tiles.street), ground: tileOf(d.tiles?.ground, l.tiles.ground) }]));
  const plain = { street: l.tiles.street, ground: l.tiles.ground };
  return {
    quarters,
    at: at2,
    quarterAt,
    streetsAt: (x, y) => quarterAt(x, y)?.streets ?? own,
    paving: (x, y) => {
      const d = at2(x, y);
      return (d && paving.get(d)) ?? plain;
    },
  };
}
