// FAST TRAVEL: flying at speed, the ground made by the job pool is the seed's own and in memory well before the traveller is over it, and the far view's fine land is there ahead of the eye.
import { JobPool } from '../src/jobs/jobPool';
import { groundMaker } from '../src/jobs/groundMaker';
import { TerrainLod } from '../src/render/raycaster/terrainLod';
import { generateChunk } from '../src/sim/world/chunkgen';
import { check, failures, run, world } from './siteKit';

declare const process: { exit(code: number): never };
const { sim, me } = world(4242);
const pool = new JobPool(null);
sim.tiles.maker = groundMaker(pool, sim.state.seed);
const lod = new TerrainLod(sim.sampler, sim.tiles, pool);
const SPEED = 25;
let bare = 0;
let coarse = 0;
let looks = 0;
for (let i = 0; i < 20 * 14; i++) {
  me.pos.x += SPEED / 20;
  me.vel.x = me.vel.y = 0;
  me.z = Math.max(0, sim.terrain.rawGround(me.pos.x, me.pos.y, 3)) + 40;
  run(sim, 1);
  // Two drawn frames' worth of the other cores' work a step, given generously: what is checked is what is asked for, and when.
  lod.beginFrame(4, me.pos.x, me.pos.y);
  pool.pump(60);
  if (i < 80) continue;
  looks++;
  if (!sim.tiles.loaded(me.pos.x + 90, me.pos.y)) bare++;
  if (lod.get(0, me.pos.x + 60, me.pos.y).level !== 0) coarse++;
}
check('at 25 m/s the ground 90 m ahead is made', bare < looks * 0.05, `${bare} of ${looks} steps bare`);
check('...and the finest far land 60 m ahead', coarse < looks * 0.05, `${coarse} of ${looks} steps coarse`);
let differs = 0;
let seen = 0;
for (const c of sim.state.chunks.values()) {
  if (c.dirty || c.version > 0 || seen >= 24) continue;
  seen++;
  const own = generateChunk(sim.terrain, c.cx, c.cy);
  if (own.kind.some((v, k) => v !== c.kind[k]) || own.height.some((v, k) => v !== c.height[k])) differs++;
}
check('ground made by a job is the ground the seed lays', seen > 10 && differs === 0, `${differs} of ${seen} differ`);
process.exit(failures() > 0 ? 1 : 0);
