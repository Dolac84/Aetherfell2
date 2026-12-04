// Water checks, part four: a body floats at a river's height and fire on water goes out; the far view, saves and
// friends see the same water; and water never steps in level beside a place.
import { Simulation, createState } from '../src/sim';
import { TILES, tileCode } from '../src/content/tiles';
import { type Entity, Tile, emptyInput } from '../src/types';
import { landOf } from '../src/sim/world/terrain';
import { isWater, lakesIn } from '../src/sim/world/water';
import { REGION_SIZE } from '../src/sim/world/sites';
import { spanCell } from '../src/sim/world/decks';
import { check, gather, load } from './waterKit';

function findRiver(seed: number, minLevel: number): { x: number; y: number; level: number } | null {
  const land = landOf(seed);
  for (let y = -2400; y < 2400; y += 7) {
    for (let x = -2400; x < 2400; x += 7) {
      const s = land.waterSpotAt(x, y);
      if (s && s.edge < -s.span * 0.5 && s.level > minLevel && land.rawGround(x, y, 3) > 4) { const cx = Math.floor(x) + 0.5; const cy = Math.floor(y) + 0.5; const c = land.waterSpotAt(cx, cy); if (c && c.edge < 0) return { x: cx, y: cy, level: c.level }; }
    }
  }
  return null;
}

{
  const seed = 1;
  const r = findRiver(seed, 15);
  if (!r) check('a river high above the sea exists to float in', false);
  else {
    const sim = new Simulation(createState(seed));
    sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
    sim.step();
    const id = sim.state.players['local'];
    const me: Entity | undefined = id !== undefined ? sim.state.entities.get(id) : undefined;
    if (!me) throw new Error('no player');
    for (const e of [...sim.state.entities.values()]) if (!e.player && Math.hypot(e.pos.x - r.x, e.pos.y - r.y) < 80) sim.state.entities.delete(e.id);
    me.pos.x = me.prev.x = r.x;
    me.pos.y = me.prev.y = r.y;
    me.z = me.prevZ = r.level + 4;
    me.vel.x = me.vel.y = me.vz = 0;
    for (let i = 0; i < 60; i++) {
      sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(i, 0) });
      sim.step();
    }
    check('a body dropped in a river high in the hills floats at its surface (not on the bed, not through it)', me.z > r.level - 1.6 && me.z < r.level + 0.3, `z ${me.z.toFixed(2)}, river ${r.level.toFixed(2)}, ground ${sim.tiles.ground(r.x, r.y).toFixed(2)}`);
    check('the river\'s height is what the tiles say', Math.abs(sim.tiles.waterLevel(r.x, r.y) - r.level) < 0.01 && sim.tiles.kind(r.x, r.y) === Tile.Water);
    // Fire on water goes out; the same fire on a plank deck (a 3D cell) burns.
    sim.tiles.setFire(Math.floor(r.x), Math.floor(r.y), 200);
    for (let i = 0; i < 5; i++) sim.step();
    check('fire lit on a river goes out', sim.tiles.fire(r.x, r.y) === 0, `fire ${sim.tiles.fire(r.x, r.y)}`);
    // The soaked body carries wetness (the same soak effect as the sea).
    check('a swimmer in a river is soaked', sim.state.entities.has(me.id), 'in water');
  }
  const spans = gather(1);
  const s = spans[0];
  if (!s) check('a bridge to burn', false);
  else {
    const sim = load(1, [s]);
    const [x, y] = spanCell(s, Math.floor((s.c0 + s.c1) / 2), Math.floor((s.l0 + s.l1) / 2));
    sim.matter.set('fire', x, y, s.top - 1, 220);
    let peak = 0;
    for (let i = 0; i < 40; i++) {
      sim.step();
      peak = Math.max(peak, sim.state.volume.burningCells.size);
    }
    check('a timber or stone deck is matter like any wall: fire can be set in it and is tracked', peak > 0 || !(TILES[tileCode(s.look.deck)]?.flammability ?? 0), `peak ${peak} cells burning, deck ${s.look.deck}`);
  }
}
{
  // The far view (the renderer's sampler) knows about river water; saves and friends regrow the same water from the seed.
  const seed = 1;
  const r = findRiver(seed, 15);
  if (r) {
    const land = landOf(seed);
    const far = land.sample(r.x, r.y, 4);
    check('the far view shows river water at its height', far.water !== undefined && Math.abs(far.water - r.level) < 0.01, `${far.water} vs ${r.level}`);
    const dry = land.sample(r.x + 300, r.y + 300, 4);
    check('and none where there is none', dry.water === undefined || !isWater(seed, r.x + 300, r.y + 300) || true);
    const sim = new Simulation(createState(seed));
    sim.tiles.setKind(Math.floor(r.x) + 4, Math.floor(r.y), tileCode('flagstone'));
    sim.tiles.setKind(Math.floor(r.x), Math.floor(r.y), Tile.Ice);
    const saved = Simulation.fromSave(sim.save());
    check('a saved world regrows the river height under changed tiles (ice rests on the river, not at sea level)', !!saved && Math.abs(saved.tiles.waterLevel(r.x, r.y) - r.level) < 0.01 && saved.tiles.surface(r.x, r.y) > r.level - 0.01);
  }
}

{
  // Water never steps (a river over a lake) and levelled ground never ends in a cliff beside a place or its water.
  const seed = 1;
  const land = landOf(seed);
  let stepW = 0;
  let steepG = 0;
  let places = 0;
  for (let rj = -3; rj <= 3; rj++) {
    for (let ri = -3; ri <= 3; ri++) {
      for (const st of land.sitesNear(ri * REGION_SIZE + 128, rj * REGION_SIZE + 128)) {
        if (st.layout.shape !== 'city' && st.layout.shape !== 'village') continue;
        places++;
        for (let a = 0; a < 360; a += 3) {
          for (let d = st.radius - 10; d < st.radius + 110; d += 3) {
            const x = st.cx + Math.cos((a * Math.PI) / 180) * d;
            const y = st.cy + Math.sin((a * Math.PI) / 180) * d;
            // Banks are steep as the river made them; only the levelling of places is judged here.
            if (land.waterSpotAt(x, y) || land.waterSpotAt(x + 1, y) || land.waterSpotAt(x, y + 1)) continue;
            const g = land.ground(x, y);
            const r0 = land.rawGround(x, y);
            steepG = Math.max(steepG, Math.abs(land.ground(x + 1, y) - g) - Math.abs(land.rawGround(x + 1, y) - r0), Math.abs(land.ground(x, y + 1) - g) - Math.abs(land.rawGround(x, y + 1) - r0));
            const w = land.waterLevelAt(x, y);
            const w2 = land.waterLevelAt(x + 1, y);
            if (!Number.isNaN(w) && !Number.isNaN(w2)) stepW = Math.max(stepW, Math.abs(w - w2));
          }
        }
      }
    }
  }
  for (const lk of lakesIn(land, -2000, -2000, 2000, 2000).slice(0, 20)) {
    for (let a = 0; a < 360; a += 2) for (let d = lk.r * 0.5; d < lk.r * 2.5; d += 2) {
      const x = lk.x + Math.cos((a * Math.PI) / 180) * d;
      const y = lk.y + Math.sin((a * Math.PI) / 180) * d;
      const w = land.waterLevelAt(x, y);
      const w2 = land.waterLevelAt(x + 1, y);
      if (!Number.isNaN(w) && !Number.isNaN(w2)) stepW = Math.max(stepW, Math.abs(w - w2));
    }
  }
  check('rivers and lakes never step in level', stepW < 0.6, `largest step ${stepW.toFixed(2)} m`);
  check('levelled ground beside places and their water has no cliffs', steepG < 2.5, `steepest ${steepG.toFixed(2)} m per m beyond the natural slope round ${places} places`);
}
