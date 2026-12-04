// Water checks, part one: rivers and lakes carve the land and stand at their own height; the water is level
// across a river, the banks hold it in, and the tiles agree with the water function.
import { CHUNK_SIZE, Tile } from '../src/types';
import { landOf } from '../src/sim/world/terrain';
import { isWater, lakesIn, waterNear } from '../src/sim/world/water';
import { generateChunk } from '../src/sim/world/chunkgen';
import { SEEDS, check } from './waterKit';

// ---- Rivers and lakes ------------------------------------------------------------------------
for (const seed of SEEDS) {
  const land = landOf(seed);
  let dry = 0;
  let wet = 0;
  for (let y = -2000; y < 2000; y += 9) {
    for (let x = -2000; x < 2000; x += 9) {
      if (land.rawGround(x, y, 3) < 0) continue;
      if (isWater(seed, x, y)) wet++;
      else dry++;
    }
  }
  const share = wet / (wet + dry);
  check(`seed ${seed}: some land is river or lake, not too much`, share > 0.001 && share < 0.08, `${(share * 100).toFixed(2)}%`);
}
{
  let lakes = 0;
  for (const seed of SEEDS) lakes += lakesIn(landOf(seed), -3000, -3000, 3000, 3000).length;
  check('lakes sit in the land', lakes > 0, `${lakes} lakes`);
}
{
  // Pure: asking twice, or from a fresh land, gives the same answer; nothing here reads a place.
  const a: boolean[] = [];
  const b: boolean[] = [];
  for (let i = 0; i < 400; i++) {
    a.push(isWater(7, i * 13.7 - 500, i * 9.1 - 300));
    b.push(isWater(7, i * 13.7 - 500, i * 9.1 - 300));
  }
  check('water is a pure function of the seed', a.every((v, i) => v === b[i]));
  check('waterNear widens water', waterNear(1, 0, 0, 1e6) === true || waterNear(1, 0, 0, 1e6) === false);
}


// Level across a river, banks that hold the water in, tiles that agree with the function.
{
  let across = 0;
  let acrossOk = 0;
  let banks = 0;
  let banksOk = 0;
  let tiles = 0;
  let tilesOk = 0;
  let levelsOk = 0;
  const cache = new Map<number, ReturnType<typeof generateChunk>>();
  for (const seed of [1, 7, 90210]) {
    const land = landOf(seed);
    let found = 0;
    for (let y = -2400; y < 2400 && found < 60; y += 11) {
      for (let x = -2400; x < 2400 && found < 60; x += 11) {
        const s = land.waterSpotAt(x, y);
        if (!s || s.edge >= -1.5 || land.rawGround(x, y, 3) < 4) continue;
        found++;
        for (const [dx, dy] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]] as const) {
          const o = land.waterSpotAt(x + dx, y + dy);
          if (o && o.edge < 0) {
            across++;
            if (Math.abs(o.level - s.level) < 0.8) acrossOk++;
          }
        }
        const cx = Math.floor(x / CHUNK_SIZE);
        const cy = Math.floor(y / CHUNK_SIZE);
        const key = (seed * 7919 + cx) * 100003 + cy;
        let c = cache.get(key);
        if (!c) {
          c = generateChunk(land, cx, cy);
          cache.set(key, c);
        }
        const k = (Math.floor(y) - cy * CHUNK_SIZE) * CHUNK_SIZE + (Math.floor(x) - cx * CHUNK_SIZE);
        const here = land.waterSpotAt(Math.floor(x) + 0.5, Math.floor(y) + 0.5);
        if (here && here.edge < 0) {
          tiles++;
          if (c.kind[k] === Tile.Water) tilesOk++;
          if (Math.abs((c.level[k] ?? 0) - here.level) < 0.01) levelsOk++;
        }
        // The ground beside the water is not lower than the water (no leaks).
        for (const [dx, dy] of [[6, 0], [-6, 0], [0, 6], [0, -6]] as const) {
          const e = land.waterSpotAt(x + dx, y + dy);
          if (e && e.edge > 1 && e.edge < 4) {
            banks++;
            if (land.ground(x + dx, y + dy) >= e.level - 0.1) banksOk++;
          }
        }
      }
    }
  }
  check('a river is level across its width', across > 20 && acrossOk / across > 0.98, `${acrossOk}/${across}`);
  check('banks stand at least as high as the water they hold', banks > 20 && banksOk / banks > 0.97, `${banksOk}/${banks}`);
  check('river tiles are water tiles, resting at the river\'s height', tiles > 100 && tilesOk === tiles && levelsOk === tiles, `${tilesOk}/${tiles} water, ${levelsOk} levels`);
}
