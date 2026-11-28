// Lays out a village-shaped place (houses round a square, along lanes, or scattered) from its layout data and styles.
import type { PlannedStructure, SiteLayoutDef, VillageStyle } from '../../types';
import { CONTENT } from '../../content';
import { structuredHouse } from './cityParts';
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
  for (let t = 0; placed < n && t < n * 6; t++) {
    const salt = seed + 1000 + t * 37;
    const id = owed.length ? (owed[t % owed.length] ?? null) : pickBuilding(mix, hash2(salt, rx, ry));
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
    if (wet(mx, my) || wet(h.x0, h.y0) || wet(h.x1, h.y1)) continue;
    taken.push(h.bounds);
    plan.push(h.structure);
    placed++;
    owed.splice(owed.indexOf(id), 1);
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

