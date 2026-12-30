// Lays out a village-shaped place (houses round a square, along lanes, or scattered) from its layout data and styles.
import type { PlannedStructure, SiteLayoutDef, TileKind, VillageStyle } from '../../types';
import { tileCode } from '../../content/tiles';
import { CONTENT } from '../../content';
import { doorOnLand, structuredHouse } from './cityParts';
import { hash2 } from './noise';
import type { House, Rect } from './sites';

type VillageDef = Extract<SiteLayoutDef, { shape: 'village' }>;

/** The buildings of a village in region (rx, ry) round (cx, cy); nothing is raised where `wet` says water lies. */
export function villageLayout(seed: number, l: VillageDef, rx: number, ry: number, cx: number, cy: number, wet: (x: number, y: number) => boolean): { houses: House[]; plan: PlannedStructure[] } {
  const houses: House[] = [];
  const plan: PlannedStructure[] = [];
  const taken: Rect[] = [];
  // The village rolls one of its layout styles by weight; a style can change the pattern, size and building mix.
  const style = pickStyle(l.styles, hash2(seed + 9, rx, ry));
  const [lo, hi] = style?.houses ?? l.houses;
  const n = lo + Math.floor(hash2(seed + 6, rx, ry) * (hi - lo + 1));
  const [rin, rout] = style?.ring ?? l.ring ?? [14, 22];
  const mix = style?.buildings ?? l.buildings;
  const pattern = style?.pattern ?? 'ring';
  const axis = hash2(seed + 10, rx, ry) * Math.PI;
  // Each house gets a few tries at a free spot, so a big village fills up instead of losing houses to overlaps.
  let placed = 0;
  // Every kind the mix names is raised at least once (a village that lists a smithy has one), then the rest by weight.
  const owed = Object.keys(mix).filter((k) => (mix[k] ?? 0) > 0);
  const last = [...(l.raises ?? [])];
  for (let t = 0; t < n * 6 + 40; t++) {
    const extra = placed >= n || t >= n * 6;
    if (extra && !last.length) break;
    const salt = seed + 1000 + t * 37;
    const id = extra ? (last[0] ?? null) : owed.length ? (owed[t % owed.length] ?? null) : pickBuilding(mix, hash2(salt, rx, ry));
    if (!id) continue;
    const u = hash2(seed + 7 + t * 5, rx, ry);
    const v = hash2(seed + 8 + t * 3, rx, ry);
    // Where it goes, and the spot its front faces (the square, or the lane).
    let mx: number;
    let my: number;
    let fx = cx;
    let fy = cy;
    if (pattern === 'street' || pattern === 'cross') {
      const a0 = axis + (pattern === 'cross' && t % 2 === 1 ? Math.PI / 2 : 0);
      const s = u * 2 - 1;
      const along = s * rout;
      const side = (t % 4 < 2 ? -1 : 1) * (rin + v * 4);
      // A curved lane bows out `curve` of its reach at the middle; houses turn with it.
      const bow = (style?.curve ?? 0) * rout * (1 - s * s);
      const a = a0 + Math.atan(-2 * (style?.curve ?? 0) * s);
      fx = cx + Math.cos(a0) * along - Math.sin(a0) * bow;
      fy = cy + Math.sin(a0) * along + Math.cos(a0) * bow;
      mx = fx - Math.sin(a) * side;
      my = fy + Math.cos(a) * side;
    } else {
      const d = pattern === 'scatter' ? Math.sqrt(v) * rout : rin + Math.sqrt(v) * (rout - rin);
      mx = cx + Math.cos(u * Math.PI * 2) * d;
      my = cy + Math.sin(u * Math.PI * 2) * d;
    }
    const sdef = CONTENT.structures[id];
    if (!sdef) continue;
    const h = structuredHouse(id, sdef, (k) => hash2(salt + k, rx, ry), mx, my, fx, fy);
    // Leave room: nothing built on top of an earlier house, or in a river or lake.
    if (taken.some((o) => h.bounds.x0 <= o.x1 && h.bounds.x1 >= o.x0 && h.bounds.y0 <= o.y1 && h.bounds.y1 >= o.y0)) continue;
    if (wet(mx, my) || wet(h.x0, h.y0) || wet(h.x1, h.y1) || !doorOnLand(h.structure, wet)) continue;
    taken.push(h.bounds);
    plan.push(h.structure);
    placed++;
    if (extra) last.shift();
    else owed.splice(owed.indexOf(id), 1);
    if (sdef.dwelling !== false) houses.push(h);
  }
  return { houses, plan };
}

/** Picks one layout style by weight from a roll in 0..1 (none: the layout's own numbers). */
function pickStyle(styles: readonly VillageStyle[] | undefined, roll: number): VillageStyle | undefined {
  if (!styles || styles.length === 0) return undefined;
  const id = pickBuilding(Object.fromEntries(styles.map((st, i) => [String(i), st.weight])), roll);
  return id !== null ? styles[Number(id)] : undefined;
}

/** Picks a building kind by weight from a roll in 0..1. */
function pickBuilding(weights: Readonly<Record<string, number>>, roll: number): string | null {
  let total = 0;
  for (const w of Object.values(weights)) total += Math.max(0, w);
  let upto = 0;
  for (const [id, w] of Object.entries(weights)) {
    upto += Math.max(0, w) / (total || 1);
    if (roll < upto) return id;
  }
  return Object.keys(weights)[0] ?? null;
}

/** The ground a village lays (plots, the square, paths bowing out to each door), for the ground underfoot and its far print alike. */
/** A village's worked fields: plots out past the houses, clear of them, of each other and of water, inside the place. */
export function villageFields(seed: number, l: VillageDef, cx: number, cy: number, radius: number, houses: readonly House[], wet: (x: number, y: number) => boolean): Rect[] {
  const F = l.fields;
  if (!F) return [];
  const out: Rect[] = [];
  const n = F.count[0] + Math.floor(hash2(seed + 300, cx, cy) * (F.count[1] - F.count[0] + 1));
  const clear = (a: Rect, b: Rect, gap: number): boolean => a.x1 + gap < b.x0 || b.x1 + gap < a.x0 || a.y1 + gap < b.y0 || b.y1 + gap < a.y0;
  for (let t = 0; out.length < n && t < n * 8; t++) {
    const h = (k: number): number => hash2(seed + 301 + t * 13 + k, cx, cy);
    const a = h(0) * Math.PI * 2;
    const r = F.ring[0] + h(1) * (F.ring[1] - F.ring[0]);
    const [w, d] = h(2) < 0.5 ? [F.size[1], F.size[0]] : [F.size[0], F.size[1]];
    const x0 = Math.round(cx + Math.cos(a) * r - w / 2);
    const y0 = Math.round(cy + Math.sin(a) * r - d / 2);
    const f = { x0, y0, x1: x0 + w - 1, y1: y0 + d - 1 };
    const corners = [[f.x0, f.y0], [f.x1, f.y0], [f.x0, f.y1], [f.x1, f.y1]] as const;
    if (corners.some(([x, y]) => Math.hypot(x - cx, y - cy) > radius || wet(x, y))) continue;
    if (houses.some((o) => !clear(f, o.bounds, 2)) || out.some((o) => !clear(f, o, 3))) continue;
    out.push(f);
  }
  return out;
}

export function villagePaint(seed: number, l: VillageDef, cx: number, cy: number, radius: number, houses: readonly House[], fields: readonly Rect[] = []): (x: number, y: number) => TileKind | null {
  const centre = l.centre !== undefined ? tileCode(l.centre) : null;
  const crop = l.fields ? tileCode(l.fields.crop) : null;
  const between = l.fields ? tileCode(l.fields.between) : null;
  return (x, y) => {
    const d = Math.hypot(x - cx, y - cy);
    if (d > radius + 2) return null;
    // Buildings are raised in the 3D layer; their plots are cleared and levelled here.
    for (const h of houses) {
      const b = h.bounds;
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return l.ground;
    }
    if (centre !== null && x === cx && y === cy) return centre;
    if (d < l.square) return l.path;
    for (const h of houses) if (onPath(x, y, cx, cy, h.doorX, h.doorY, (l.bend ?? 0) * (hash2(seed + 92, h.doorX, h.doorY) * 2 - 1))) return l.path;
    // Rows of crop with a furrow between, along the field's long side.
    for (const f of fields) {
      if (x < f.x0 || x > f.x1 || y < f.y0 || y > f.y1 || crop === null || between === null) continue;
      return ((f.x1 - f.x0 >= f.y1 - f.y0 ? y - f.y0 : x - f.x0) % 2 === 0 ? crop : between);
    }
    return d < radius ? l.ground : null;
  };
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

/** On a path from (ax, ay) to (bx, by) that bows sideways by `bend` of its length (a curve walked as six straight steps). */
function onPath(x: number, y: number, ax: number, ay: number, bx: number, by: number, bend: number): boolean {
  if (bend === 0) return distToSegment(x, y, ax, ay, bx, by) < 0.9;
  const qx = (ax + bx) / 2 - (by - ay) * bend;
  const qy = (ay + by) / 2 + (bx - ax) * bend;
  if (x < Math.min(ax, bx, qx) - 1 || x > Math.max(ax, bx, qx) + 1 || y < Math.min(ay, by, qy) - 1 || y > Math.max(ay, by, qy) + 1) return false;
  let px = ax;
  let py = ay;
  for (let k = 1; k <= 6; k++) {
    const t = k / 6;
    const nx = (1 - t) * (1 - t) * ax + 2 * t * (1 - t) * qx + t * t * bx;
    const ny = (1 - t) * (1 - t) * ay + 2 * t * (1 - t) * qy + t * t * by;
    if (distToSegment(x, y, px, py, nx, ny) < 0.9) return true;
    px = nx;
    py = ny;
  }
  return false;
}
