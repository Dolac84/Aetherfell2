// What a place gets once laid out: mounds under raised buildings, its workplaces (staffed), shop signs and a village signpost.
import type { CompassSide } from '../../types';
import { CONTENT } from '../../content';
import { houseFor } from './cityParts';
import { hash2 } from './noise';
import type { House, Mound, SiteLayout, Signpost } from './sites';
import { gathersOf } from './siteGathers';
import { withPassages } from './siteStairs';

const SIDE_NAMES: Record<CompassSide, string> = { n: 'north', e: 'east', s: 'south', w: 'west' };

/** The word for a compass side. */
export function sideName(s: CompassSide): string {
  return SIDE_NAMES[s];
}

/** Which compass side a direction points to (y grows south). */
export function sideOf(dx: number, dy: number): CompassSide {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n';
}

/**
 * Fills in what follows from the plan, all from recipe data: a mound under each building whose recipe stands on one
 * (and rolls it), the workplaces (recipes with `staff`, nearest the middle first, at most the site's `staffed`), a sign
 * beside each workplace's door (its trade's `sign`), and in a village a signpost by the square pointing the way to each of them.
 */
export function finish(seed: number, laid: SiteLayout, wet: (x: number, y: number) => boolean): SiteLayout {
  const site = withPassages(seed, laid, wet);
  const mounds: Mound[] = [];
  const work: House[] = [];
  for (const s of site.plan) {
    const def = CONTENT.structures[s.id];
    if (!def) continue;
    if (def.mound && hash2(s.seed % 1000003, 41, 7) < def.mound.chance) {
      const h = def.mound.height;
      mounds.push({ x0: s.x - 1, y0: s.y - 1, x1: s.x + s.fx, y1: s.y + s.fy, h, skirt: h * 3 + 2 });
    }
    if (def.staff) work.push(houseFor(s));
  }
  const mid = site.square;
  const far = (h: House): number => Math.hypot(h.doorX - mid.x, h.doorY - mid.y);
  work.sort((a, b) => far(a) - far(b));
  const workplaces = work.slice(0, CONTENT.sites[site.kind]?.staffed ?? work.length);
  const signs: Signpost[] = [...site.signs];
  const ways = new Map<CompassSide, string[]>();
  for (const h of workplaces) {
    // The sign is the trade of whoever works there first (worldPopulate picks staff the same way).
    const def = CONTENT.structures[h.building];
    const staff = def?.staff;
    const sign = staff ? CONTENT.roles[staff.roles[h.structure.seed % staff.roles.length] ?? '']?.sign : undefined;
    if (!def || !sign) continue;
    // Beside the door, against the wall, a step to the door's right.
    const g = h.geometry;
    const dx = g.in.x - g.out.x;
    const dy = g.in.y - g.out.y;
    signs.push({ thing: 'shopSign', x: g.out.x + 0.5 - dy * 1.5 - dx * 0.1, y: g.out.y + 0.5 + dx * 1.5 - dy * 0.1, text: sign });
    const side = sideOf(h.doorX - mid.x, h.doorY - mid.y);
    const list = ways.get(side) ?? [];
    if (!list.includes(def.name)) list.push(def.name);
    ways.set(side, list);
  }
  if (site.layout.shape === 'village' && (CONTENT.sites[site.kind]?.villagers?.length ?? 0) > 0 && site.houses.length >= 3) {
    const text = [...ways].map(([sd, names]) => `${sideName(sd).replace(/^./, (c) => c.toUpperCase())}: ${names.join(', ')}.`).join(' ');
    signs.push({ thing: 'signpost', x: mid.x + 3.5, y: mid.y + 3.5, text: `Welcome to {place}.${text ? ` ${text}` : ''}` });
  }
  return { ...site, mounds, workplaces, signs, gathers: gathersOf(site) };
}
