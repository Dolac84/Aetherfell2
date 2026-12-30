// BREATH: warm-blooded bodies puff mist from the mouth in cold air (faster at a run), on the ground and standing on a 3D cell; none without a sky
import { CONTENT, thingDef } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import { shapeByte } from '../src/types';
import { breathe, chillAt } from '../src/render/vfx/breath';
import type { KindMote } from '../src/render/vfx/particleKinds';
import { check, failures, world } from './smokeKit';

for (const onCell of [false, true]) {
  const { sim, me } = world();
  const at = onCell ? ' (3D cell)' : '';
  const def = thingDef(CONTENT, me.def);
  let z = me.z;
  if (onCell) {
    const z0 = Math.floor(sim.tiles.ground(me.pos.x, me.pos.y)) + 3;
    sim.state.volume.set(Math.floor(me.pos.x), Math.floor(me.pos.y), z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    z = z0 + 1;
  }
  const cold = { open: true, night: 1 };
  const camX = me.pos.x + 4, camY = me.pos.y;
  const got: KindMote[] = [];
  const sink = { spawn: (p: KindMote): void => void got.push(p) };
  const run = (vx: number, env: { open: boolean; night: number }): number => {
    got.length = 0;
    const body = [{ id: me.id, x: me.pos.x, y: me.pos.y, z, vx, vy: 0, radius: def.body.radius }];
    for (let t = 0; t < 240; t++) breathe(sink, sim.state, sim.tiles, env, body, camX, camY, 20 + t / 60, 1 / 60);
    return got.length;
  };
  check(`the air where the test stands is cold enough to see breath${at}`, chillAt(sim.state, sim.tiles, cold, camX, camY) > 0);
  const still = run(0, cold);
  const mouth = got.every((p) => Math.hypot(p.x - me.pos.x, p.y - me.pos.y) < 0.4 && p.z > z + def.body.height * 0.7 && p.z < z + def.body.height);
  check(`a person standing in the cold breathes out a puff at the mouth every few seconds${at}`, still > 0 && still <= 3 * 8 && mouth, `${still} motes, at mouth ${mouth}`);
  check(`  ... faint smoke that the wind and the air's pushes carry${at}`, got.every((p) => p.kind === 'smoke' && (p.opacity ?? 1) < 1));
  const running = run(6, cold);
  check(`  ... and faster at a run${at}`, running > still, `${running} vs ${still}`);
  check(`under a roof the air is less cold, but without a fire not warm${at}`, chillAt(sim.state, sim.tiles, { open: false, night: 1 }, camX, camY) < chillAt(sim.state, sim.tiles, cold, camX, camY) && run(0, { open: false, night: 1 }) > 0);
  const hearth = { ...me, id: 1e6, def: 'hearth', pos: { x: me.pos.x + 1, y: me.pos.y }, z, prevZ: z, status: {} };
  sim.state.entities.set(hearth.id, hearth);
  me.z = z;
  sim.state.tick += 20;
  check(`by a lit hearth no breath shows${at}`, run(0, { open: false, night: 1 }) === 0);
  sim.state.entities.delete(hearth.id);
}
check('flesh and fur breathe, stone and bone never', CONTENT.materials['flesh']?.breath === true && CONTENT.materials['fur']?.breath === true && !CONTENT.materials['bone']?.breath && !CONTENT.materials['stone']?.breath);
if (failures()) throw new Error(`${failures()} breath check(s) failed`);
console.log('all breath checks passed');
