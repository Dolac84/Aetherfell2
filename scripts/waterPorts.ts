// Water checks, part three: places with water at their edge keep a port — every pier built and walkable, and the
// quay paved except where a building stands.
import { CONTENT } from '../src/content';
import { TILES, tileCode } from '../src/content/tiles';
import { REGION_SIZE } from '../src/sim/world/sites';
import { landOf } from '../src/sim/world/terrain';
import { harbourOf } from '../src/sim/world/crossings';
import { spanCell } from '../src/sim/world/decks';
import type { Span } from '../src/sim/world/decks';
import { SEEDS, check, load, walk } from './waterKit';

{
  let ports = 0;
  let quayOk = 0;
  let quayTotal = 0;
  let piersBuilt = 0;
  let piersTotal = 0;
  let piersWalk = 0;
  for (const seed of SEEDS) {
    const land = landOf(seed);
    const seen = new Set<string>();
    const spans: Span[] = [];
    const quays: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (let ry = -4; ry < 4; ry++) {
      for (let rx = -4; rx < 4; rx++) {
        for (const s of land.sitesNear(rx * REGION_SIZE + 128, ry * REGION_SIZE + 128)) {
          const k = `${s.rx},${s.ry}`;
          if (seen.has(k)) continue;
          seen.add(k);
          const h = harbourOf(land, s);
          if (!h) continue;
          ports++;
          if (spans.length < 6) {
            spans.push(...h.spans);
            quays.push(h.quay);
          }
        }
      }
    }
    if (spans.length === 0) continue;
    const sim = load(seed, spans);
    for (const s of spans) {
      piersTotal++;
      let ok = true;
      for (let c = s.c0; c <= s.c1; c++) {
        for (let l = s.l0; l <= s.l1; l++) {
          const [x, y] = spanCell(s, c, l);
          if (sim.state.volume.shapeAt(x, y, s.top - 1) === 0) ok = false;
        }
      }
      if (ok) piersBuilt++;
      const w = walk(sim, s);
      if (w.worst <= 0.56) piersWalk++;
    }
    for (const q of quays) {
      for (let y = q.y0; y <= q.y1; y++) {
        for (let x = q.x0; x <= q.x1; x++) {
          const k = sim.tiles.kind(x, y);
          if (TILES[k]?.liquid) continue;
          if (sim.tiles.waterLevel(x, y) > 0) continue;
          quayTotal++;
          if (k === tileCode(CONTENT.world.water.harbour.quay) || TILES[k]?.solid) quayOk++;
        }
      }
    }
  }
  check('places with water at their edge keep a port', ports > 3, `${ports} ports`);
  check('every pier is built in the 3D layer', piersTotal > 0 && piersBuilt === piersTotal, `${piersBuilt}/${piersTotal}`);
  check('a body can walk out along every pier from the shore', piersTotal > 0 && piersWalk === piersTotal, `${piersWalk}/${piersTotal}`);
  check('the quay is paved (except where a building stands)', quayTotal > 0 && quayOk / quayTotal > 0.9, `${quayOk}/${quayTotal}`);
}
