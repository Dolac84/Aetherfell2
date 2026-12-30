// NIGHT LIGHTS: one of a group carries a real torch in the dark, stows it by day and when hiding, loses it to water, lets it fall burning to fight, and a stolen torch leaves them dark (ground and 3D floor)
import { CUBE, STONE } from './matterKit';
import { check, failures, run, spawner, world } from './smokeKit';
import { CONTENT, heldLight } from '../src/content';
import { lightAt } from '../src/sim/lightAt';
import { emptyHand, takeInHand } from '../src/sim/ai/chores';
import { tileCode } from '../src/content/tiles';
import { GROUND_Z, bagOf, type Entity, type SimContext } from '../src/types';

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const s = sim.state;
  const { spawn } = spawner(sim);
  s.weather.hold = 0;
  s.weather.day = 8;
  const night = (): void => void (s.weather.time = 0.95);
  const day = (): void => void (s.weather.time = 0.5);
  if (raised) {
    // Over the highest ground under it, so no hill stands through the floor.
    let top = me.z;
    for (let j = -48; j <= 48; j += 6) for (let i = -48; i <= 48; i += 6) top = Math.max(top, sim.tiles.ground(me.pos.x + i, me.pos.y + j));
    const z0 = Math.floor(top) + 8;
    for (let j = -40; j <= 40; j++) for (let i = -40; i <= 40; i++) s.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  } else {
    // Level dry ground, so nobody stands behind a slope.
    const rough = (x: number, y: number): number => {
      const hs = [-12, 0, 12].flatMap((i) => [-12, 0, 12].map((j) => sim.tiles.ground(x + i, y + j)));
      const wet = [-20, -12, 0, 12].some((i) => [-12, 0, 8, 12].some((j) => sim.tiles.info(x + i, y + j).liquid));
      return wet ? Infinity : Math.max(...hs) - Math.min(...hs);
    };
    let best = me.pos;
    for (let j = -50; j <= 50; j += 10) for (let i = -50; i <= 50; i += 10) if (rough(me.pos.x + i, me.pos.y + j) < rough(best.x, best.y)) best = { x: me.pos.x + i, y: me.pos.y + j };
    me.pos = { x: best.x, y: best.y };
    me.z = me.prevZ = sim.tiles.ground(best.x, best.y);
    run(sim, 2);
  }
  const at = raised ? { z: me.z, prevZ: me.z } : {};
  if (me.actor) me.actor.weapon = null;
  const watch = [0, 1, 2].map((i) => spawn('guard', me.pos.x + 4 + i * 1.5, me.pos.y + i, { ...at }));
  for (const g of watch) if (g.actor) g.actor.inventory = [{ id: 'torch', count: 2 }];
  const lights = (): Entity[] => watch.filter((g) => !g.dead && heldLight(CONTENT, g)?.flame);
  const steps = (n: number, hold: () => void, until?: () => boolean): boolean => {
    for (let i = 0; i < n; i++) {
      hold();
      // Nothing out there may kill the watcher: with nobody by, the world stands still.
      me.hp = me.maxHp;
      run(sim, 1);
      if (until?.()) return true;
    }
    return false;
  };
  steps(60, day);
  check(`by day nobody carries a light${where}`, lights().length === 0);
  steps(100, night);
  const bearer = lights()[0];
  check(`in the dark one of them carries a torch, not all${where}`, lights().length === 1, `${lights().length}`);
  if (!bearer?.actor || !bearer.ai) continue;
  check(`it lights the ground round them, so they are seen from afar${where}`, lightAt(ctx, bearer.pos.x + 2, bearer.pos.y, bearer.z + 1) > 0.4 && lightAt(ctx, bearer.pos.x + 14, bearer.pos.y, bearer.z + 1) < 0.1);
  check(`their weapon is at the hip meanwhile${where}`, !!bearer.actor.sheathed);

  // Put out by a splash of water: dark for a while.
  for (const g of watch) if (g !== bearer && g.actor) g.actor.inventory = [];
  s.queues.effects.push({ target: { kind: 'entity', id: bearer.id }, effects: [{ type: 'soak', amount: 1 }], source: bearer.id, from: null });
  steps(40, night);
  check(`water thrown at it puts them in the dark${where}`, lights().length === 0);
  check(`they get another lit after a while${where}`, steps(900, night, () => lights().length === 1));

  // A foe comes close: the torch falls and burns where it lies, the weapon is out.
  const lit = lights()[0];
  if (lit) lit.pos = { x: me.pos.x + 4, y: me.pos.y };
  const foe = spawn('raider', (lit?.pos.x ?? 0) + 6, lit?.pos.y ?? 0, { ...at });
  if (foe.ai) foe.ai.think = 9999;
  if (lit) lit.angle = 0;
  // Whatever noise it was off to look at would turn its back on the foe.
  if (lit?.ai) Object.assign(lit.ai, { heard: undefined, goal: null, path: undefined, mode: 'idle', think: 0 });
  const lying = (): Entity | undefined => [...s.entities.values()].find((e) => e.alight && !e.dead);
  check(`a foe close by: the torch falls burning and the weapon is drawn${where}`, steps(120, night, () => !!lying()) && !!lit?.actor?.weapon && !heldLight(CONTENT, lit), `${lit?.actor?.weapon}`);
  const t = lying();
  if (t) check(`the fallen torch lights the fight${where}`, lightAt(ctx, t.pos.x + 1, t.pos.y, t.z + 1) > 0.4);
  s.entities.delete(foe.id);
  check(`the fight over, it is taken up again${where}`, steps(300, night, () => lights().length === 1 && !lying()));
  steps(60, day);
  check(`by day it is put away${where}`, lights().length === 0);
  // Work that needs the hands comes before the light: what it takes stays in hand.
  steps(900, night, () => lights().length === 1);
  const worker = lights()[0];
  if (worker?.actor) {
    worker.actor.inventory.push({ id: 'plank', count: 1 });
    takeInHand(ctx, worker, 'plank');
    steps(80, night);
    check(`one with work in hand keeps hold of it, the torch in the bag${where}`, worker.actor.weapon === 'plank' && bagOf(worker).some((x) => x.id.startsWith('torch')), `${worker.actor.weapon}`);
    emptyHand(ctx, worker);
  } else check(`one of them is lit again${where}`, false);
  steps(60, day);
  // Taken from the bag, there is nothing to light.
  for (const g of watch) if (g.actor) g.actor.inventory = bagOf(g).filter((x) => !x.id.startsWith('torch'));
  steps(200, night);
  check(`robbed of their torches they walk in the dark${where}`, lights().length === 0);

  // A torch let fall on dry stuff can set it alight; on stone it only burns down.
  if (!raised) {
    const [x, y] = [Math.floor(me.pos.x) - 20, Math.floor(me.pos.y)];
    const lay = (dy: number): Entity => spawn('looseItem', x + 0.5, y + dy + 0.5, { item: { id: 'torch', count: 1 }, alight: true, litBy: me.id });
    sim.tiles.setKind(x, y + 8, tileCode('brush'));
    const stone = lay(0);
    const dry = lay(8);
    let caught = false;
    steps(20 * 50, day, () => (caught ||= ctx.matter.get('fire', x, y + 8, GROUND_Z) > 0) && false);
    check('let fall on dry grass it sets it alight, in the name of whoever dropped it', caught, `${dry.item?.id}`);
    check('on stone it burns down and goes out', !stone.alight && ctx.matter.get('fire', x, y, GROUND_Z) === 0, `${stone.item?.id}`);
  }
}

console.log(failures() === 0 ? 'nightLightSmoke: all passed' : `nightLightSmoke: ${failures()} failed`);
if (failures() > 0) (globalThis as unknown as { process: { exit: (n: number) => void } }).process.exit(1);
