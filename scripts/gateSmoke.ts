// CITY WALLS AND GATES: the walkway runs on over gate, tower and wall alike; a gate's portcullis drops as one, the watch bars it at night
import { check, failures, flatten, gz, run, world } from './matterKit';
import { CONTENT } from '../src/content';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { buildStructure } from '../src/sim/structures';
import { makeRng } from '../src/sim/simState';
import { cityWall } from '../src/sim/world/cityWall';
import { outline } from '../src/sim/world/cityLines';
import { GROUND_Z } from '../src/types';
import { spawner } from './smokeKit';

const { sim, me } = world();
const s = sim.state;
const X = 6300;
const Y = 6300;
flatten(sim, X + 12, Y, 20, tileCode('flagstone'));
// (A city levels its ground, so its wall pieces stand at one height; here the test ground slopes, so set it.)
const build = (id: string, x: number, w: number, d: number, z?: number): number => {
  const def = CONTENT.structures[id];
  if (!def) throw new Error(`no ${id}`);
  return buildStructure(def, s.volume, { x, y: Y, ...(z !== undefined ? { z } : {}), rot: 0, size: [w, d], ground: (gx, gy) => sim.tiles.ground(gx, gy) }, makeRng({ rng: 7 })).floor;
};
// Gate, tower, wall run and a run with a stair, side by side along one line, fronts north.
const z0 = build('cityGate', X, 9, 6);
build('wallTower', X + 9, 6, 6, z0);
build('cityWall', X + 15, 10, 4, z0);
build('cityWallStair', X + 25, 12, 5, z0);
const walk = z0 + 6;
const blocked: number[] = [];
for (let x = X; x < X + 37; x++) {
  const top = s.volume.floorBelow(x + 0.5, Y + 2.5, walk + 0.6, walk - 1);
  if (Math.abs(top - walk) > 0.05 || s.volume.solidBetween(x + 0.5, Y + 2.5, walk + 0.1, walk + 1.9)) blocked.push(x - X);
}
check('the walkway runs on over gate, through the tower and along the wall', blocked.length === 0, `blocked at ${blocked.join(',')}`);
check('the tower rises over the walkway', s.volume.solidBetween(X + 11.5, Y + 0.5, walk + 3, walk + 4));
const sx = X + 26.5;
check('a stair climbs the inner side of the stair run', s.volume.floorBelow(sx + 2, Y + 4.5, z0 + 4, z0) > z0 + 1);

// The portcullis: built drawn up, one leaf across the whole opening.
const UP = shapeId('portcullisUp');
const DOWN = shapeId('portcullis');
const leaf = (): number[] => { const v: number[] = []; for (let x = X + 2; x < X + 7; x++) for (let z = z0; z < z0 + 3; z++) v.push(s.volume.shapeAt(x, Y + 1, z) & 63); return v; };
check('drawn up, it leaves the way clear', !s.volume.solidBetween(X + 4.5, Y + 1.5, z0 + 0.1, z0 + 1.9) && !s.volume.solidBetween(X + 4.25, Y + 1.5, z0 + 0.1, z0 + 1.9));
const hung = (): number => s.volume.shapeAt(X + 4, Y + 1, z0 + 4) & 63;
check('drawn up, it hangs whole in the top of the arch, nothing of it left floating in the way', hung() === shapeId('portcullisHighUp') && [...Array(3).keys()].every((k) => !s.volume.solidBetween(X + 2.5 + k * 2, Y + 1.5, z0 + 0.05, z0 + 2.9)), String(hung()));
check('a city gate is built with its portcullis drawn up', leaf().every((v) => v === UP) && s.volume.matAt(X + 4, Y + 1, z0) === tileCode('portcullis'), leaf().join(','));
const use = (x: number, y: number, z: number): void => {
  s.queues.use.push({ player: me.id, tileX: x, tileY: y, z, entity: null });
  run(sim, 1);
};
me.pos.x = X + 4.5;
me.pos.y = Y - 2;
s.weather.time = 0.5;
use(X + 4, Y + 1, z0);
check('using it lets the whole portcullis down at once', hung() === shapeId('portcullisHigh') && leaf().every((v) => v === DOWN), leaf().join(','));
check('let down, it bars the way', s.volume.solidBetween(X + 4.5, Y + 1.5, z0 + 0.1, z0 + 1.9) || s.volume.solidBetween(X + 4.14, Y + 1.5, z0 + 0.1, z0 + 1.9));
s.weather.time = 0;
use(X + 4, Y + 1, z0 + 2);
check('at night only the watch may draw it up: you are told to ask a guard', leaf().every((v) => v === DOWN));
s.weather.time = 0.5;
use(X + 4, Y + 1, z0 + 2);
check('by day anyone draws it up', leaf().every((v) => v === UP));

// A guard by the gate lets it down at nightfall; asked, they draw it up and leave it up a while.
{
  const { spawn } = spawner(sim);
  const at = { x: X + 4.5, y: Y + 3.5 };
  const g = spawn('villager', at.x, at.y, { npc: { name: 'Odo', role: 'guard', home: at, haunts: { home: at, cityGate: at }, locationId: 999, questId: null, stock: [] } });
  g.z = z0;
  // A second guard at the same gate: keepers never undo one another.
  const b = spawn('villager', at.x + 2, at.y, { npc: { name: 'Bea', role: 'guard', home: at, haunts: { home: at, cityGate: at }, locationId: 999, questId: null, stock: [] } });
  b.z = z0;
  me.pos.x = X + 4.5;
  me.pos.y = Y + 4.8;
  me.z = z0;
  s.weather.time = 0;
  run(sim, 80);
  check('at night a guard by the gate lets the portcullis down', leaf().every((v) => v === DOWN), leaf().join(','));
  s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: g.id });
  run(sim, 1);
  const i = me.player?.dialogue?.options.findIndex((o) => o.action === 'letThrough') ?? -1;
  check('the guard offers to open the gate', i >= 0, me.player?.dialogue?.options.map((o) => o.label).join('|'));
  run(sim, 1, () => ({ choice: i }));
  check('asked, they draw it up', leaf().every((v) => v === UP), leaf().join(','));
  const bye = me.player?.dialogue?.options.findIndex((o) => o.action === 'farewell') ?? -1;
  run(sim, 1, () => ({ choice: bye }));
  run(sim, 200);
  check('and leave it up while you pass, the other guard leaving it be', leaf().every((v) => v === UP));
  // Wild beasts wandering in would draw the guards off their post; this check is about the gate alone.
  for (let t = CONTENT.talk.watch.seconds * 20 + 80; t > 0; t -= 20) {
    for (const o of [...s.entities.values()]) if (o.ai && !o.npc && !o.player) s.entities.delete(o.id);
    run(sim, 20);
  }
  check('then let it down again', leaf().every((v) => v === DOWN));
  s.weather.time = 0.4;
  run(sim, 80);
  check('by day the guard draws it up again', leaf().every((v) => v === UP));
  s.entities.delete(g.id);
  s.entities.delete(b.id);
}

// Wall pieces join along an edge everywhere, gates included (no corner-only touches, no gap beside a gate tower).
{
  let loose = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = makeRng({ rng: seed });
    const o = outline(0, 0, 60 + (seed % 5) * 30, 0.25, () => r.next());
    const n = 1 + (seed % 4);
    const gates = Array.from({ length: n }, (_, i) => ({ th: (i / n) * Math.PI * 2 + r.next(), open: i !== 2 }));
    const P = cityWall(o, gates, { run: 'r', stair: 's', tower: 't', gate: 'g', towerEvery: 30 }, seed).pieces;
    const joined = (a: (typeof P)[0], q: (typeof P)[0]): boolean => {
      const ox = Math.min(a.x + a.fx, q.x + q.fx) - Math.max(a.x, q.x);
      const oy = Math.min(a.y + a.fy, q.y + q.fy) - Math.max(a.y, q.y);
      return ox >= 0 && oy >= 0 && ox + oy > 0;
    };
    loose += P.filter((a) => P.filter((q) => q !== a && joined(a, q)).length < 2).length;
  }
  check('every wall piece joins the ones either side of it', loose === 0, `${loose} loose`);
}

// The same rule on the ground: a kept door tile.
const tx = X - 8;
const ty = Y - 8;
sim.tiles.setKind(tx, ty, tileCode('portcullis'));
sim.tiles.setDoor(tx, ty, 0);
s.weather.time = 0;
use(tx, ty, GROUND_Z);
check('a kept door tile stays shut at night', sim.tiles.door(tx, ty) < 128);
s.weather.time = 0.5;
use(tx, ty, GROUND_Z);
check('and opens by day', sim.tiles.door(tx, ty) > 128);
void gz;

console.log(failures() === 0 ? 'gate checks passed' : `${failures()} gate checks FAILED`);
if (failures() > 0) throw new Error('gate checks failed');
