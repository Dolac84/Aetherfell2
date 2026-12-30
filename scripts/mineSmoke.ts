// Checks: a miner at their errand's spot takes the pick in hand, strikes the ore vein before plain rock beside it, and picks up the ore it gives; on ground tiles and on 3D cells
import { CONTENT, itemDef } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { pickErrand } from '../src/content/needs';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import type { Entity, ErrandDef, Location, SimContext } from '../src/types';
import { shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { CUBE, STONE, check, failures, flatten, run, world } from './matterKit';
import { spawner } from './smokeKit';

const VEIN = tileCode('oreVein');
const ROCK = tileCode('caveRock');
const errands = CONTENT.errands as Record<string, ErrandDef>;
const mine = errands['mine'];
if (!mine?.dig) throw new Error('the mine errand digs nothing');
// The same work on this side of the stair, so the scene needs no realm swap.
errands['digHere'] = { ...mine, to: 'wild', realm: undefined };
const ores = (e: Entity): number => (e.actor?.inventory ?? []).filter((st) => itemDef(CONTENT, st.id)?.tags?.includes('ore')).reduce((n, st) => n + st.count, 0);

for (const raised of [false, true]) {
  const where = raised ? ' on 3D cells' : ' in the ground';
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  const X = Math.floor(me.pos.x);
  const Y = Math.floor(me.pos.y);
  flatten(sim, X, Y, 24, tileCode('grass'));
  lookAtGroups((sim as unknown as { ctx: SimContext }).ctx, GROUP_WAYS);
  for (const g of s.groups?.list ?? []) g.home = g.from = g.to = { x: X + 9000, y: Y };
  let z = sim.tiles.ground(X + 0.5, Y + 0.5);
  const z0 = Math.floor(z) + 2;
  if (raised) {
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) s.volume.set(X + i, Y + j, z0, CUBE, STONE);
    z = z0 + 1;
  }
  me.pos.x = me.prev.x = X - 12;
  me.z = me.prevZ = z;
  me.hp = me.maxHp = 99999;
  // A face of plain rock right by the spot, and an ore vein a little further on.
  const put = (x: number, y: number, kind: number): void => {
    if (!raised) sim.tiles.setKind(x, y, kind);
    else for (let k = 1; k <= 2; k++) s.volume.set(x, y, z0 + k, shapeByte(shapeId('cube'), 0), kind);
  };
  put(X + 2, Y, ROCK);
  put(X + 5, Y, VEIN);
  const loc: Location = { id: s.locations.length, kind: 'village', name: 'Testby', pos: { x: X, y: Y }, radius: 20, discovered: true, populated: true };
  s.locations.push(loc);
  const v = spawn('villager', X, Y - 2, { z, prevZ: z, site: loc.id, npc: { name: 'Bram', role: 'smith', home: { x: X, y: Y - 2 }, haunts: { home: { x: X, y: Y - 2 } }, locationId: loc.id, questId: null, stock: [], seat: 0 } });
  if (!v.actor) throw new Error('no body');
  const needs = (v.actor.sheet.needs ??= {});
  needs['coin'] = 1;
  check(`someone without a pick never sets out to mine${where}`, pickErrand(CONTENT, v)?.[0] !== 'mine', `${pickErrand(CONTENT, v)?.[0]}`);
  v.actor.inventory.push({ id: 'pick', count: 1 });
  check(`a smith with a pick may set out to mine${where}`, Object.values(errands).some((d) => d === mine) && mine.jobs?.smith !== undefined);
  v.errand = { kind: 'digHere', stage: 'there', way: [{ x: X, y: Y - 2 }, { x: X + 1, y: Y - 1 }], start: s.tick, end: s.tick + 99999, next: 1 };
  // Struck at chest height, so on cells the upper of the two gives first.
  const kindAt = (x: number, y: number): number => (raised ? s.volume.matAt(x, y, z0 + 2) : sim.tiles.kind(x + 0.5, y + 0.5));
  let held = false;
  // Now and then a vein gives nothing (yield.ore): then another one stands there.
  const gave = (): boolean => ores(v) > 0 || [...s.entities.values()].some((e) => e.item?.id.includes('Ore') && Math.hypot(e.pos.x - X, e.pos.y - Y) < 12);
  for (let k = 0; k < 4 && !gave(); k++) {
    if (k) put(X + 5, Y, VEIN);
    for (let t = 0; t < 3000 && kindAt(X + 5, Y) === VEIN; t++) {
      run(sim, 1);
      held ||= v.actor.weapon === 'pick';
    }
    run(sim, 2);
  }
  check(`the miner takes the pick in hand${where}`, held);
  check(`the ore vein gives way to the pick${where}`, kindAt(X + 5, Y) !== VEIN, `${CONTENT.tiles[kindAt(X + 5, Y)]?.name}`);
  check(`the vein is struck before the plain rock beside the spot${where}`, kindAt(X + 2, Y) === ROCK, `${CONTENT.tiles[kindAt(X + 2, Y)]?.name}`);
  run(sim, 600);
  check(`the miner picks up the ore it gave${where}`, ores(v) > 0, (v.actor.inventory.map((st) => `${st.id}x${st.count}`).join(', ') || 'empty bag') + ` / hand ${v.actor.weapon}`);
}

console.log(failures() === 0 ? 'mining checks passed' : `${failures()} mining checks FAILED`);
if (failures() > 0) throw new Error('mining checks failed');
