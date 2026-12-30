// The passage form: a mouth, a stair down, a square S of hallway and a stair on down to a way out (a barrow's).
import type { Furnishing, StructureDef } from '../../../types';
import { CUBE, type Info, type Mats, Placer, RAMP, STAIR_FINE } from './placer';

/** One open cell column of the hallway: its walk floor (the stair cell's foot where a stair) and its clear top (over a stair, `height` over its upper edge). */
interface Bay {
  low: number;
  top: number;
  stair: boolean;
}

export interface PassageInfo extends Info {
  way: { x: number; y: number; z: number; angle: number };
  lights: Furnishing[];
}

/**
 * Legs, in the passage's own frame (front = local y 0): down from the mouth along +y, across +x, on along +y and down
 * again to the back. Every cell from under the lowest floor to the mound's top is solid except the hallway, which is
 * emptied (so a twin raised into rock is hollow); cells wholly under the ground are left out (it is solid there).
 */
export function buildPassage(def: StructureDef, p: Placer, m: Mats, open: 'top' | 'bottom', light?: string): PassageInfo {
  const P = def.passage!;
  const { W, D } = p;
  const w = P.width;
  const h = P.height;
  const [d1, d2] = P.down;
  const a = d1 + 1;
  const x3 = W - 1 - w;
  const s0 = D - 2 - d2;
  const f1 = -d1;
  const f2 = -d1 - d2;
  const bay = (lx: number, ly: number): Bay | null => {
    if (lx < 1 || lx > W - 2 || ly < 0 || ly > D - 1) return null;
    if (lx <= w && ly < a) {
      if (ly === 0) return open === 'top' ? { low: 0, top: h, stair: false } : null;
      return { low: -ly, top: -ly + 1 + h, stair: true };
    }
    if (ly >= a && ly < a + w) return { low: f1, top: f1 + h, stair: false };
    if (lx < x3) return null;
    if (ly < s0) return { low: f1, top: f1 + h, stair: false };
    if (ly < D - 2) return { low: f1 - 1 - (ly - s0), top: f1 - (ly - s0) + h, stair: true };
    if (ly === D - 2 || open === 'bottom') return { low: f2, top: f2 + h, stair: false };
    return null;
  };
  // The mound: a stone roof over the highest hallway top in each row and turf over that, at least a metre over the ground.
  const rowTop: number[] = [];
  for (let ly = 0; ly < D; ly++) {
    let t = 1;
    for (let lx = 0; lx < W; lx++) {
      const b = bay(lx, ly);
      if (b) t = Math.max(t, b.top + 2);
    }
    rowTop.push(t);
  }
  const under = (lx: number, ly: number, lz: number): boolean => {
    const g = p.site.ground;
    if (!g) return false;
    const [x, y] = p.world(lx, ly);
    return p.site.z + lz + 1 <= Math.min(g(x, y), g(x + 1, y), g(x, y + 1), g(x + 1, y + 1)) + 0.01;
  };
  const inside = (lx: number, ly: number, lz: number): boolean => {
    const b = bay(lx, ly);
    return !!b && lz >= b.low && lz < b.top;
  };
  const lined = (lx: number, ly: number, lz: number): boolean =>
    inside(lx - 1, ly, lz) || inside(lx + 1, ly, lz) || inside(lx, ly - 1, lz) || inside(lx, ly + 1, lz) || inside(lx, ly, lz + 1) || inside(lx, ly, lz - 1);
  for (let ly = 0; ly < D; ly++) {
    const top = rowTop[ly] ?? 0;
    for (let lx = 0; lx < W; lx++) {
      const b = bay(lx, ly);
      for (let lz = f2 - 1; lz < top; lz++) {
        if (b && lz >= b.low && lz < b.top) {
          // Stairs rise toward the mouth (-y).
          if (b.stair && lz === b.low) p.put(lx, ly, lz, STAIR_FINE, 3, m.floor);
          else p.clear(lx, ly, lz);
          continue;
        }
        if (under(lx, ly, lz)) continue;
        const crest = lz === top - 1;
        if (crest && (lx === 0 || lx === W - 1)) p.put(lx, ly, lz, RAMP, lx === 0 ? 0 : 2, m.roof);
        else if (crest && ly > 0 && (rowTop[ly + 1] ?? 0) < top) p.put(lx, ly, lz, RAMP, 3, m.roof);
        else if (ly === 0 && lz >= 0) p.put(lx, ly, lz, CUBE, 0, m.wall);
        else if (crest) p.put(lx, ly, lz, CUBE, 0, m.roof);
        else p.put(lx, ly, lz, CUBE, 0, lined(lx, ly, lz) ? (b && lz === b.low - 1 ? m.floor : m.wall) : m.base);
      }
    }
  }
  const centre = (lx: number, ly: number): [number, number] => {
    const [x, y] = p.world(lx, ly);
    return [x + 0.5, y + 0.5];
  };
  const facing = (lx: number, ly: number, dx: number, dy: number): number => {
    const [x0, y0] = p.world(lx, ly);
    const [x1, y1] = p.world(lx + dx, ly + dy);
    return Math.atan2(y1 - y0, x1 - x0);
  };
  const mid = Math.floor((W - 1) / 2);
  const [ax, ay] = centre(mid, a);
  const [bx, by] = centre(mid, a + w - 1);
  const lights: Furnishing[] = [];
  if (light) {
    // At the foot of each stair, on the wall it runs into.
    const [lx1, ly1] = centre(1, a + w - 1);
    lights.push({ thing: light, x: lx1, y: ly1, z: p.site.z + f1, angle: facing(1, a + w - 1, 0, -1) });
    const [lx2, ly2] = centre(x3, D - 2);
    lights.push({ thing: light, x: lx2, y: ly2, z: p.site.z + f2, angle: facing(x3, D - 2, 1, 0) });
  }
  return { storeys: 1, doorX: 1, stairs: null, height: rowTop[0] ?? 0, stairRows: null, floors: 0, way: { x: (ax + bx) / 2, y: (ay + by) / 2, z: p.site.z + f1, angle: facing(mid, a, 1, 0) }, lights };
}
