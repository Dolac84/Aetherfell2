// Makes the costly cached parts of the land (city shapes and plans, the ways between places) one piece at a time, ahead of whoever reads that ground.
/**
 * Chunks and far terrain read place plans and ways that are worked out once and cached; the first read of a new
 * region used to work them all out at once (tens of milliseconds a way), stalling that frame. `warmLand` makes at
 * most one missing piece per call, so the world (a few a step) and the far terrain (inside its frame budget) get
 * them ready piece by piece. Order never changes a result: each piece is the same whenever it is made.
 */
import { REGION_SIZE, greatAround, siteStep } from './sites';
import { CONTENT } from '../../content';
import { type SiteShape, shapeReady, siteShape } from './siteShape';
import { type Land, SPAN, cellKey, chosen, netOf, siteKey, shapesAround, warmShapes } from './wayParts';
import { wayKey, wayStep } from './wayRoute';

/** Makes at most one missing piece for the ground in the box; true when everything there is ready. `places`: also
 * the finished plans of the places in reach (only what reads ground closely needs them). */
export function warmLand(land: Land, x0: number, y0: number, x1: number, y1: number, places: boolean): boolean {
  const net = netOf(land.seed);
  const probe = (x: number, y: number): number => land.rawGround(x, y, 3);
  for (let ry = Math.floor(y0 / REGION_SIZE); ry <= Math.floor(y1 / REGION_SIZE); ry++) {
    for (let rx = Math.floor(x0 / REGION_SIZE); rx <= Math.floor(x1 / REGION_SIZE); rx++) {
      if (!net.regions.has(cellKey(rx, ry))) {
        if (!warmShapes(land, rx, ry, SPAN + 1)) return false;
        const sites = shapesAround(land, rx, ry, SPAN + 1);
        const byKey = new Map<string, SiteShape>(sites.map((s) => [siteKey(s), s]));
        for (const a of sites) {
          for (const bk of chosen(land, a)) {
            const b = byKey.get(bk);
            if (!b || net.ways.has(wayKey(a, b))) continue;
            // A route is checked against the walls round its ends, which reach past the shapes made ready above.
            if (!warmShapes(land, a.rx, a.ry, SPAN) || !warmShapes(land, b.rx, b.ry, SPAN)) return false;
            wayStep(land, a, b);
            return false;
          }
        }
      }
      if (!places) continue;
      const near: [number, number][] = greatAround(land.seed, rx, ry, 1, probe).map((s) => [s.rx, s.ry]);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) near.push([rx + i, ry + j]);
      // A city's plan is worked a few streets a step, so even a megacity never stalls one.
      for (const [x, y] of near) if (!siteStep(land.seed, x, y, probe)) return false;
    }
  }
  return true;
}

/**
 * Works a little at the plans of the cities whose ground shapes the shore about a place of `kind` in region (rx, ry);
 * true once none is missing, so looking for its harbour or beach lays no city out in one step.
 */
export function shoreKnown(land: Land, kind: string, rx: number, ry: number): boolean {
  const { seed } = land;
  const probe = (x: number, y: number): number => land.rawGround(x, y, 3);
  // Great cities count from as far off as its shore is looked for and its way out dredged (from a megacity's edge: far out); smaller places only close by.
  const H = CONTENT.world.water.harbour;
  const far = 2 + Math.ceil(Math.max(0, (CONTENT.sites[kind]?.radius ?? 0) + H.reach + H.channel.far - 2 * REGION_SIZE) / REGION_SIZE);
  const by: (readonly [number, number])[] = greatAround(seed, rx, ry, far, probe).map((g) => [g.rx, g.ry]);
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) by.push([rx + i, ry + j]);
  // Its shape is kept as soon as its plan is done: only a few plans are remembered.
  if (!by.every(([x, y]) => shapeReady(seed, x, y, probe) || (siteStep(seed, x, y, probe, false) && !!siteShape(seed, x, y, probe)))) return false;
  // The shore asks for the ground a city stands on, and that for its finished plan: the ways to its gates and all.
  return greatAround(seed, rx, ry, 2, probe).every((g) => siteStep(seed, g.rx, g.ry, probe));
}
