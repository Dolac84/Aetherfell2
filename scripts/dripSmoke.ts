// Checks: a seep under a roof lets drops fall that splash (heard, rings on water) and wet the floor below, on the ground and on a floor of 3D cells; they put out a fire, come oftener while it rains above, never under open sky; seeps are found in the halls below
import { check, CUBE, failures, flatSpot, run, STONE, WOOD, world } from './matterKit';
import { tileCode } from '../src/content/tiles';
import { arena, spawner } from './smokeKit';
import { CONTENT, rainAt } from '../src/content';
import { GROUND_Z } from '../src/types';
import type { SimEvent } from '../src/types';

type Scene = { drops: number; splashes: number; wet: number; doused: boolean };

/** A seep under a stone roof 4 m up (or none), over the ground or over a floor of cells, run for `ticks`. */
function scene(raised: boolean, roof: boolean, rain: boolean, ticks: number, fire = false): Scene {
  const { sim, me } = world();
  const { x: X, y: Y } = flatSpot(sim, me);
  arena(sim, me, X, Y, 20);
  run(sim, 5);
  me.pos.x = me.prev.x = X + 15;
  (CONTENT.habitats as unknown[]).length = 0;
  const g = sim.tiles.ground(X, Y);
  const fz = Math.floor(g) + 1;
  let floor = g;
  if (raised) {
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) sim.state.volume.set(X + i, Y + j, fz, CUBE, STONE);
    floor = fz + 1;
  }
  if (roof) for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) sim.state.volume.set(X + i, Y + j, fz + 5, CUBE, STONE);
  const w = sim.state.weather;
  w.hold = rain ? 1 : 0;
  if (rain) {
    // Slide the drifting clouds so a raining one hangs over the scene.
    let best = { x: X, y: Y, r: rainAt(CONTENT.sky, w, X, Y) };
    for (let k = 0; k < 3000 && best.r < 0.5; k++) {
      const p = { x: X + ((k * 37) % 120) * 25 - 1500, y: Y + Math.floor(k / 120) * 25 - 300 };
      const r = rainAt(CONTENT.sky, w, p.x, p.y);
      if (r > best.r) best = { ...p, r };
    }
    w.drift = { x: (w.drift?.x ?? 0) + X - best.x, y: (w.drift?.y ?? 0) + Y - best.y };
  }
  spawner(sim).spawn('seep', X, Y, { z: floor, prevZ: floor });
  const m = (sim as unknown as { ctx: { matter: { get: (f: string, x: number, y: number, z: number) => number; set: (f: string, x: number, y: number, z: number, v: number) => void } } }).ctx.matter;
  const cz = raised ? fz : GROUND_Z;
  if (fire) {
    // Something that keeps burning: a plank floor under the seep.
    if (raised) sim.state.volume.set(X, Y, fz, CUBE, WOOD);
    else sim.tiles.setKind(X, Y, tileCode('woodFloor'));
    m.set('fire', Math.floor(X), Math.floor(Y), cz, 200);
  }
  let drops = 0;
  let doused = false;
  let landed = false;
  let before = 0;
  let splashes = 0;
  for (let t = 0; t < ticks; t++) {
    const ev: SimEvent[] = run(sim, 1);
    splashes += ev.filter((e) => e.type === 'splash' && e.vz < -1).length;
    drops += ev.filter((e) => e.type === 'drip').length;
    const burns = m.get('fire', Math.floor(X), Math.floor(Y), cz);
    if (fire && !landed && ev.some((e) => e.type === 'splash')) {
      landed = true;
      doused = before > 0 && burns === 0;
    }
    before = burns;
    }
  let wet = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) wet = Math.max(wet, m.get('wet', Math.floor(X) + i, Math.floor(Y) + j, cz));
  return { drops, splashes, wet, doused };
}

for (const raised of [false, true]) {
  const where = raised ? ' on a floor of cells' : ' on the ground';
  const dry = scene(raised, true, false, 600);
  check(`drops fall from a seep's roof${where}`, dry.drops >= 4, `${dry.drops} drops in 30 s`);
  check(`each drop is heard landing${where}`, dry.splashes >= dry.drops - 2 && dry.splashes > 0, `${dry.splashes} splashes`);
  check(`the floor under a seep is wet${where}`, dry.wet > 100, `wet ${dry.wet}`);
  const wetDay = scene(raised, true, true, 600);
  check(`it drips oftener while it rains on the land above${where}`, wetDay.drops > dry.drops * 1.5, `${wetDay.drops} in rain, ${dry.drops} dry`);
  const open = scene(raised, false, false, 400);
  check(`no drops under open sky${where}`, open.drops === 0, `${open.drops}`);
  const burning = scene(raised, true, false, 200, true);
  check(`the first drop puts out the fire it falls in${where}`, burning.doused);
}

// ---- Below, seeps are placed in the halls: some lie near wherever you go ----------------------------------------------------------
{
  const { sim, me } = world();
  sim.state.queues.travel.push({ to: 'underworld', x: 400, y: 400, by: me.id });
  run(sim, 2);
  me.hp = me.maxHp = 1e9;
  let seeps = 0;
  for (let k = 0; k < 4 && seeps === 0; k++) {
    me.pos.x = me.prev.x = 400 + k * 700;
    run(sim, 200);
    seeps = [...sim.state.entities.values()].filter((e) => e.def === 'seep').length;
  }
  check('seeps drip in the halls below', seeps > 0, `${seeps} seeps loaded`);
}

console.log(failures() === 0 ? 'drip checks passed' : `${failures()} drip checks FAILED`);
if (failures() > 0) throw new Error('drip checks failed');
