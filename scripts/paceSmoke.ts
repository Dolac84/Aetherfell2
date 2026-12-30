// Checks: one pace rule for every body: someone in town with a bag too heavy for them walks slower, on the ground and on a floor of 3D cells, as a traveller does
import { Simulation, createState } from '../src/sim';
import { CONTENT, bodyLoad, carryLimit } from '../src/content';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import type { Entity, SimContext } from '../src/types';
import { Tile, addItem, shapeByte } from '../src/types';
import { calmSkies } from './smokeKit';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const CUBE = shapeByte(shapeId('cube'), 0);
const STONE = tileCode('stoneWall');
const X = 18000;
const Y = 18000;

/** Metres a villager covers in 3 s walking to a noise 30 m off, with or without a crushing load. */
function walk(cell: boolean, loaded: boolean): { m: number; over: boolean } {
  const sim = new Simulation(createState(4242));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  calmSkies(sim);
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const me = sim.state.entities.get(sim.state.players['local'] ?? -1);
  if (!me) throw new Error('no player');
  for (let j = -3; j <= 3; j++) for (let i = -2; i <= 34; i++) sim.tiles.setKind(X + i, Y + j, Tile.Flagstone as 0);
  for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
  let top = 0;
  if (cell) {
    for (let i = -2; i <= 34; i++) top = Math.max(top, Math.ceil(sim.tiles.ground(X + i, Y)) + 1);
    for (let j = -3; j <= 3; j++) for (let i = -2; i <= 34; i++) sim.state.volume.set(X + i, Y + j, top, CUBE, STONE);
  }
  const z = (x: number): number => (cell ? top + 1 : sim.tiles.ground(x, Y + 0.5));
  me.pos.x = me.prev.x = X - 30;
  me.pos.y = me.prev.y = Y + 0.5;
  me.z = me.prevZ = sim.tiles.ground(X - 30, Y + 0.5);
  const v: Entity = ctx.spawn('villager', X + 0.5, Y + 0.5, { z: z(X + 0.5), prevZ: z(X + 0.5) });
  if (!v.actor || !v.ai) throw new Error('villager has no body or mind');
  if (loaded) while (bodyLoad(CONTENT, v, null) <= carryLimit(CONTENT, v.actor.sheet)) addItem(v.actor.inventory, 'plank', 5);
  const over = bodyLoad(CONTENT, v, null) > carryLimit(CONTENT, v.actor.sheet);
  const x0 = v.pos.x;
  for (let i = 0; i < 20 * 3; i++) {
    v.ai.heard = { x: X + 30.5, y: Y + 0.5, at: sim.state.tick };
    sim.step();
  }
  return { m: v.pos.x - x0, over };
}
for (const cell of [false, true]) {
  const free = walk(cell, false);
  const heavy = walk(cell, true);
  const where = cell ? 'on a floor of cells' : 'on the ground';
  check(`a villager walks off to see a noise ${where}`, free.m > 4, `${free.m.toFixed(1)} m in 3 s`);
  check(`loaded past what they can carry they are far slower ${where}`, heavy.over && heavy.m < free.m * 0.75, `${heavy.m.toFixed(1)} m against ${free.m.toFixed(1)} m`);
}

console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
if (failed > 0) throw new Error('paceSmoke failed');
