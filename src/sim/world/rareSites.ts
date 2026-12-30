// Rare great places (the wonders): one to each vast square of the world, on the highest spot that suits it; pure rolls of the seed.
import type { LocationKind, SiteDef } from '../../types';
import { CONTENT, biomeShare } from '../../content';
import { biomeOf } from './climate';
import { hash2 } from './noise';

export interface RareSpot {
  kind: LocationKind;
  rx: number;
  ry: number;
  cx: number;
  cy: number;
}
type Probe = (x: number, y: number) => number;

/** A region is 256 m (siteKinds.ts, which reads this file). */
const REGION = 256;
/** Spots looked at for each kind before another kind gets the square. */
const TRIES = 48;
/** Regions kept free along a square's edge, so two never stand side by side. */
const RIM = 3;

interface Group {
  salt: number;
  every: number;
  clear: number;
  kinds: [string, SiteDef][];
}
let groups: Group[] | undefined;
/** The families of rare places (sites with the same `rare.of` share the squares between them). */
function families(): Group[] {
  if (groups) return groups;
  const m = new Map<string, Group>();
  for (const [id, d] of Object.entries(CONTENT.sites)) {
    if (!d.rare) continue;
    const g = m.get(d.rare.of);
    if (g) g.kinds.push([id, d]);
    else m.set(d.rare.of, { salt: 7001 + m.size * 97, every: d.rare.every, clear: d.rare.clear, kinds: [[id, d]] });
  }
  return (groups = [...m.values()]);
}

const found = new Map<number, RareSpot | null>();
let foundSeed = NaN;

function inSquare(seed: number, n: number, g: Group, gx: number, gy: number, probe: Probe): RareSpot | null {
  if (seed !== foundSeed) (found.clear(), (foundSeed = seed));
  const key = ((gx + 32768) * 65536 + gy + 32768) * 8 + n;
  const hit = found.get(key);
  if (hit !== undefined) return hit;
  if (found.size > 4096) found.clear();
  // Neighbouring squares want different kinds (their order turns as you go), so the horizon is never three of the same.
  const first = (((gx + 2 * gy + seed) % g.kinds.length) + g.kinds.length) % g.kinds.length;
  let out: RareSpot | null = null;
  for (let k = 0; k < g.kinds.length && !out; k++) {
    const [id, def] = g.kinds[(first + k) % g.kinds.length] as [string, SiteDef];
    let best = -Infinity;
    for (let t = 0; t < TRIES; t++) {
      const roll = (q: number): number => hash2(seed + g.salt + t * 5 + q + k * 911, gx, gy);
      const span = g.every - 2 * RIM;
      const rx = gx * g.every + RIM + Math.floor(roll(0) * span);
      const ry = gy * g.every + RIM + Math.floor(roll(1) * span);
      // On the 16 m squares its parts are raised in.
      const cx = rx * REGION + 64 + 16 * Math.floor(roll(2) * 8);
      const cy = ry * REGION + 64 + 16 * Math.floor(roll(3) * 8);
      if (Math.hypot(cx, cy) < g.clear) continue;
      const z = probe(cx, cy);
      if (z <= best || z <= def.ground[0] || z >= def.ground[1]) continue;
      if (def.biomes && biomeShare(def.biomes, biomeOf(seed, cx, cy, z)) <= 0) continue;
      best = z;
      out = { kind: id, rx, ry, cx, cy };
    }
  }
  found.set(key, out);
  return out;
}

/** The rare place whose middle lies in region (rx, ry), if there is one. */
export function rareAt(seed: number, rx: number, ry: number, probe: Probe): RareSpot | null {
  for (const [n, g] of families().entries()) {
    const s = inSquare(seed, n, g, Math.floor(rx / g.every), Math.floor(ry / g.every), probe);
    if (s && s.rx === rx && s.ry === ry) return s;
  }
  return null;
}

/** Every rare place with its middle in the box (world metres). */
export function raresIn(seed: number, x0: number, y0: number, x1: number, y1: number, probe: Probe): RareSpot[] {
  const out: RareSpot[] = [];
  for (const [n, g] of families().entries()) {
    const m = g.every * REGION;
    for (let gy = Math.floor(y0 / m); gy <= Math.floor(y1 / m); gy++) for (let gx = Math.floor(x0 / m); gx <= Math.floor(x1 / m); gx++) {
      const s = inSquare(seed, n, g, gx, gy, probe);
      if (s && s.cx >= x0 && s.cx <= x1 && s.cy >= y0 && s.cy <= y1) out.push(s);
    }
  }
  return out;
}

/** Does a rare place's ground cover a place `radius` m wide at (cx, cy)? Everything else gives way to them. */
export function rareCovers(seed: number, cx: number, cy: number, radius: number, probe: Probe): boolean {
  const far = radius + 200;
  return raresIn(seed, cx - far, cy - far, cx + far, cy + far, probe).some((s) => Math.hypot(s.cx - cx, s.cy - cy) < (CONTENT.sites[s.kind]?.radius ?? 0) + radius + 30);
}
