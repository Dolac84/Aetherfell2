// Every way down a place rolls is raised as a walk-in barrow: the place's own buildings give way to it, and water moves it.
import type { PlannedStructure } from '../../types';
import { turnCell } from '../../types';
import { CONTENT } from '../../content';
import { hash2 } from './noise';
import type { SiteLayout } from './sites';
import { featureRoll } from './siteKinds';
import { indexPlan, structuresIn } from './siteIndex';

/** How far (cells) the mouth may move off its spot when water leaves no dry way to turn there, and the step of that search. */
const SHIFT = 12;
const STEP = 2;

/**
 * A population entry with `build` (a stair down raised as a barrow) joins the plan with its mouth at the entry's spot,
 * turned whichever way first keeps it clear of the other buildings and within the place. Where every way it can turn
 * meets a building, the turn that meets the least gives way: those buildings (and the homes in them) leave the plan.
 * Only where water lies under every turn does the mouth move, to the nearest dry spot (reaching as much further past the
 * place's edge as it moved). A place all but drowned gets no way down at all. All of it from the seed.
 */
export function withPassages(seed: number, site: SiteLayout, wet: (x: number, y: number) => boolean): SiteLayout {
  const extra: PlannedStructure[] = [];
  const gone = new Set<PlannedStructure>();
  const pop = CONTENT.sites[site.kind]?.population ?? [];
  pop.forEach((e, k) => {
    const def = e.build ? CONTENT.structures[e.build] : undefined;
    if (!e.build || !def || e.place.at !== 'centre') return;
    for (let n = 0; n < e.count; n++) {
      if (!featureRoll(seed, site.rx, site.ry, k, n, e.chance)) continue;
      const W = def.width[0];
      const D = def.depth[0];
      const mx = site.cx + (e.place.offset?.[0] ?? 0);
      const my = site.cy + (e.place.offset?.[1] ?? 0);
      const r0 = Math.floor(hash2(seed % 1000003, site.rx * 7 + k, site.ry * 13 + n) * 4);
      /** The best turn with its mouth at (px, py), `out` m further than it may reach past the place: none in the way first, else the fewest cells of building to clear. */
      const fit = (px: number, py: number, out = 0): { s: PlannedStructure; hits: PlannedStructure[] } | undefined => {
        let best: { s: PlannedStructure; hits: PlannedStructure[]; cost: number } | undefined;
        for (let t = 0; t < 4; t++) {
          const rot = (r0 + t) & 3;
          const [ox, oy] = turnCell(1, -1, W, D, rot);
          const fx = rot & 1 ? D : W;
          const fy = rot & 1 ? W : D;
          // The lowest corner: the mouth's cell less its turned offset, then the box's own corner.
          const ax = px - ox;
          const ay = py - oy;
          const far = Math.max(Math.hypot(ax - site.cx, ay - site.cy), Math.hypot(ax + fx - site.cx, ay - site.cy), Math.hypot(ax - site.cx, ay + fy - site.cy), Math.hypot(ax + fx - site.cx, ay + fy - site.cy));
          if (far > site.radius + 2 + out || inWater(wet, ax - 1, ay - 1, ax + fx, ay + fy)) continue;
          if (extra.some((o) => o.x <= ax + fx && o.x + o.fx >= ax && o.y <= ay + fy && o.y + o.fy >= ay)) continue;
          const hits = structuresIn(site, ax - 1, ay - 1, ax + fx, ay + fy).filter((h) => !gone.has(h));
          const cost = hits.reduce((c, h) => c + h.fx * h.fy, 0);
          if (!best || cost < best.cost) best = { s: { id: e.build ?? '', x: ax, y: ay, rot, w: W, d: D, seed: Math.floor(hash2(seed % 1000003, ax, ay) * 1e9), fx, fy }, hits, cost };
          if (cost === 0) break;
        }
        return best;
      };
      let got = fit(mx, my);
      // Nearest dry spots first, ring by ring, each ring in a fixed order.
      for (let r = STEP; !got && r <= SHIFT; r += STEP) {
        for (let i = -r; i <= r && !got; i += STEP) for (const [dx, dy] of [[i, -r], [r, i], [-i, r], [-r, -i]] as const) if (!got) got = fit(mx + dx, my + dy, r);
      }
      if (!got) continue;
      for (const h of got.hits) gone.add(h);
      extra.push(got.s);
    }
  });
  if (extra.length === 0) return site;
  const plan = [...site.plan.filter((s) => !gone.has(s)), ...extra];
  const houses = gone.size ? site.houses.filter((h) => !gone.has(h.structure)) : site.houses;
  return { ...site, plan, houses, index: indexPlan(plan) };
}

/** Any cell of the box (x0, y0)..(x1, y1) in a river or lake: a barrow sunk there would be drawn under its water. */
function inWater(wet: (x: number, y: number) => boolean, x0: number, y0: number, x1: number, y1: number): boolean {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (wet(x + 0.5, y + 0.5)) return true;
  return false;
}
