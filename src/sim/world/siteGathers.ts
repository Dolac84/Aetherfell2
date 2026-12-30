// Where a place's folk gather: its plazas or square, and the fronts of buildings whose recipe draws a crowd; each person picks one near home
import { CONTENT } from '../../content';
import { houseFor } from './cityParts';
import type { GatherSpot, SiteLayout } from './sites';
import { structuresIn } from './siteIndex';

/** The plan's gathering spots: the layout's own (plazas, the square) and a spot out in front of each building with `gather`. */
export function gathersOf(site: SiteLayout): GatherSpot[] {
  const out = [...site.gathers];
  for (const s of site.plan) {
    const g = CONTENT.structures[s.id]?.gather;
    if (!g || CONTENT.structures[s.id]?.form !== 'house') continue;
    const { out: o, in: i } = houseFor(s).geometry;
    const dx = o.x - i.x;
    const dy = o.y - i.y;
    out.push({ x: o.x + 0.5 + dx * (g.r + 1), y: o.y + 0.5 + dy * (g.r + 1), r: g.r, w: g.weight });
  }
  return out;
}

/** One gathering spot for someone living at `home`: any may be picked, the strong and the near far likelier (`near` m halves the pull). */
export function pickGather(site: SiteLayout, home: { x: number; y: number }, u: number, near: number): GatherSpot | null {
  let total = 0;
  const pulls = site.gathers.map((g) => {
    const d = Math.hypot(g.x - home.x, g.y - home.y) / near;
    const p = g.w / (1 + d * d);
    total += p;
    return p;
  });
  let left = u * total;
  for (let i = 0; i < pulls.length; i++) {
    left -= pulls[i] ?? 0;
    if (left < 0) return site.gathers[i] ?? null;
  }
  return site.gathers[site.gathers.length - 1] ?? null;
}

/** True where no planned building stands on the cell (so a spot never falls inside one not yet raised). */
export function offPlan(site: SiteLayout, x: number, y: number): boolean {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  return !structuresIn(site, cx, cy, cx, cy).some((s) => cx >= s.x && cx < s.x + s.fx && cy >= s.y && cy < s.y + s.fy);
}
