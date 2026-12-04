// Water checks, part two: every bridge is laid in the 3D layer cell by cell, railed, walkable and standing just
// over the water; and no road tile is ever laid over water.
import { CONTENT } from '../src/content';
import { TILES, tileCode } from '../src/content/tiles';
import { shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { spanBox, spanCell, spanCells, spanLocal } from '../src/sim/world/decks';
import { waysTouching } from '../src/sim/world/roads';
import { landOf } from '../src/sim/world/terrain';
import { Simulation, createState } from '../src/sim';
import { SEEDS, check, gather, load, walk } from './waterKit';

{
  let bridges = 0;
  let built = 0;
  let railed = 0;
  let railWanted = 0;
  let steps = 0;
  let decks = 0;
  let worst = 0;
  let flat = 0;
  let seeds = 0;
  let piers = 0;
  let pinned = 0;
  const kinds = new Set<string>();
  const cube = shapeByte(shapeId('cube'), 0);
  for (const seed of SEEDS) {
    const spans = gather(seed);
    for (const s of spans) kinds.add(JSON.stringify(s.look));
    bridges += spans.length;
    if (spans.length === 0) continue;
    seeds++;
    const pick = spans.slice(0, 5);
    const sim = load(seed, pick);
    for (const s of pick) {
      const slab = sim.state.volume;
      let ok = true;
      const cells = spanCells(s, spanBox(s)).filter((k) => k.c >= s.c0 && k.c <= s.c1);
      for (const { x, y } of cells) {
        if (slab.shapeAt(x, y, s.top - 1) === 0 || ![tileCode(s.look.deck), tileCode(s.look.post)].includes(slab.matAt(x, y, s.top - 1))) ok = false;
      }
      built += ok ? 1 : 0;
      // A pier under the deck meets it: the cell over a pier's top is a solid cross beam or stone, never a half-height slab.
      for (const { x, y } of cells.filter((k) => k.l === s.l0)) {
        if (slab.shapeAt(x, y, s.top - 2) === 0 || slab.shapeAt(x, y, s.top - 1) === 0) continue;
        if (s.look.arches && slab.shapeAt(x, y, s.top - 2) !== cube) continue;
        piers++;
        if (slab.shapeAt(x, y, s.top - 1) === cube) pinned++;
      }
      // Every deck cell that looks off the side of the deck carries a rail or low wall (a slanted deck's edge steps).
      for (const { x, y } of cells) {
        const off = [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => {
          const v = Math.floor(spanLocal(s, x + (dx ?? 0) + 0.5, y + (dy ?? 0) + 0.5).v);
          return v < s.l0 || v > s.l1;
        });
        if (!off) continue;
        railWanted++;
        if (slab.shapeAt(x, y, s.top) !== 0) railed++;
      }
      const w = walk(sim, s);
      steps++;
      worst = Math.max(worst, w.worst);
      if (w.onDeck) decks++;
      // The deck stands over the water, a step above it.
      const mid = spanCell(s, Math.floor((s.c0 + s.c1) / 2), Math.floor((s.l0 + s.l1) / 2));
      const lvl = sim.tiles.waterLevel(mid[0] + 0.5, mid[1] + 0.5);
      if (s.top >= lvl + CONTENT.world.water.lip - 1e-6 && s.top <= lvl + 5.01) flat++;
    }
  }
  check('some ways cross water on bridges', bridges > 5, `${bridges} bridges over ${seeds} worlds`);
  check('every bridge is laid in the 3D layer, deck cell by deck cell', steps > 0 && built === steps, `${built}/${steps}`);
  check('every bridge has its rails', railWanted > 0 && railed === railWanted, `${railed}/${railWanted}`);
  check('a body walks onto, across and off every bridge (no step over 0.55 m)', steps > 0 && worst <= 0.56 && decks === steps, `worst step ${worst.toFixed(2)} m, ${decks}/${steps} stood on the deck`);
  check('piers meet the deck with no gap', piers > 0 && pinned === piers, `${pinned}/${piers}`);
  check('bridges come in several kinds', kinds.size >= 3, `${kinds.size} kinds`);
  check('a deck lies just over the water', steps > 0 && flat === steps, `${flat}/${steps}`);
}

// Ways follow their bridges, and no road is laid over water.
{
  let bad = 0;
  let road = 0;
  for (const seed of [1, 4242]) {
    const land = landOf(seed);
    const sim = new Simulation(createState(seed));
    for (let ry = -2; ry < 2; ry++) {
      for (let rx = -2; rx < 2; rx++) {
        for (const w of waysTouching(land, rx, ry)) {
          for (let i = 0; i + 1 < w.pts.length; i++) {
            const p = w.pts[i];
            const q = w.pts[i + 1];
            if (!p || !q) continue;
            const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 5));
            for (let t = 0; t < n; t++) {
              const x = p.x + ((q.x - p.x) * t) / n;
              const y = p.y + ((q.y - p.y) * t) / n;
              const kind = sim.tiles.kind(x, y);
              const grade = CONTENT.world.roads.grades[w.grade];
              if (grade && kind === tileCode(grade.tile)) road++;
              if (TILES[kind]?.liquid && !w.spans.some((s) => { const b = spanBox(s); return x >= b.x0 - 1 && x <= b.x1 + 2 && y >= b.y0 - 1 && y <= b.y1 + 2; })) bad++;
            }
          }
        }
      }
    }
  }
  check('ways are laid as road tiles on land', road > 100, `${road} road tiles`);
  check('no road tile lies in water', bad === 0, `${bad}`);
}
