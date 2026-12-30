// DOORS AND PROPS IN MOTION: a door used on the ground or in a wall is seen to swing all the way, each thing rocks and hangs its own way, and work never keeps clockwork time
import { check, failures, flatten, gz, run, world } from './matterKit';
import { CONTENT, thingDef } from '../src/content';
import { actTime } from '../src/content/beats';
import { MANNERS, mannerOf } from '../src/content/manners';
import { PROP_ROCKS } from '../src/content/propRocks';
import { shapeId, SHAPES } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { DoorSwings, movedPiece, MOVING_SHAPE } from '../src/render/doorSwings';
import { PropRocks } from '../src/render/entities/propRocks';
import type { SimEvent } from '../src/types';
import { spawner } from './smokeKit';

const { sim, me } = world();
const s = sim.state;
const [X, Y] = [6300, 6300];
flatten(sim, X, Y, 12, tileCode('flagstone'));
[me.pos.x, me.pos.y, me.z] = [X + 0.5, Y - 2.5, gz(sim, X, Y)];
const g = Math.floor(gz(sim, X, Y));
sim.tiles.setKind(X - 4, Y, tileCode('door'));
for (const z of [g, g + 1]) s.volume.set(X, Y, z, shapeId('panelMid'), tileCode('door'));
for (let z = g; z < g + 3; z++) s.volume.set(X + 4, Y, z, shapeId('portcullis'), tileCode('portcullis'));

/** Uses the door there and gives what everyone hears of it. */
const use = (x: number, z: number): SimEvent & { type: 'doorToggled' } => {
  s.queues.use.push({ player: me.id, tileX: x, tileY: Y, z, entity: null });
  const e = run(sim, 2).find((h) => h.type === 'doorToggled');
  if (e?.type !== 'doorToggled') throw new Error(`no door moved at ${x}`);
  return e;
};
let motes = 0;
const sink = { one: (): void => void motes++ };
for (const [name, x, z, secs] of [['a ground door', X - 4, -2048, 0.5], ['a door in a wall', X, g, 0.5], ['a gate in a wall', X + 4, g, 1.8]] as const) {
  const e = use(x, z);
  const wall = z !== -2048;
  check(`${name}: everyone is told how it goes and how long`, e.open && e.secs === secs && (e.cells?.length ?? 0) > 0 === wall, JSON.stringify(e));
  const d = new DoorSwings();
  d.onEvent(e, sim.tiles, me.pos.x, me.pos.y, 10);
  const seen: number[] = [];
  for (let i = 0; i <= 10; i++) {
    d.step(10 + (secs * i) / 10.01, sink);
    seen.push(wall ? d.table.reduce((n, v) => n + Math.abs(v), 0) : d.openness(x, Y, true));
  }
  check(`${name}: seen at every stage between shut and open`, new Set(seen.map((v) => v.toFixed(3))).size >= 9, seen.map((v) => v.toFixed(2)).join(' '));
  if (wall) check(`${name}: its cells are drawn as a moving leaf`, (d.byteAt(x, Y, g, 1) & 63) >= MOVING_SHAPE);
  d.step(10 + secs + 0.1, sink);
  check(`${name}: at rest it is an ordinary door again`, !d.moving && d.byteAt(x, Y, g, 7) === 7);
}
check('a gate sheds rust and dust on its way', motes > 5, String(motes));

const leaf = SHAPES['panelMid'];
const [piece, open] = [leaf?.pieces[0], SHAPES['doorOpen']?.pieces[0]];
if (!leaf?.move || !piece || !open) throw new Error('no leaf');
const corner = (p: number): number[] => {
  const q = movedPiece(leaf.move as NonNullable<typeof leaf.move>, 0, piece, p, 0, 1);
  // The furthest the cuts let it reach along x and y.
  const at = (x: number, y: number): boolean => !!q && (q.cuts ?? []).every(([a, b, , c]) => a * x + b * y <= c + 1e-6);
  let [far, deep] = [0, 0];
  for (let i = 0; i <= 50; i++) for (let j = 0; j <= 50; j++) if (at(i / 50, j / 50)) [far, deep] = [Math.max(far, i / 50), Math.max(deep, j / 50)];
  return [far, deep];
};
check('the leaf sets out from where it hangs shut and ends where it stands open', (corner(0)[0] ?? 0) >= 0.98 && (corner(0)[1] ?? 1) <= 0.2 && (corner(1)[0] ?? 1) <= 0.2 && (corner(1)[1] ?? 0) >= 0.98, `${corner(0).join()} ${corner(1).join()}`);

// Props rock when struck, and hung things swing.
const { spawn } = spawner(sim);
for (const r of PROP_ROCKS) check(`a thing rocks when ${r.on}: its lean and time are sane`, r.lean > 0 && r.lean < 0.2 && r.secs > 0.1);
const barrel = spawn('barrel', X + 2, Y - 3, {});
const rocks = new PropRocks();
const def = thingDef(CONTENT, 'barrel');
const calm = { x: 0, y: 0 };
check('a barrel left alone stands still', rocks.lean(barrel, def, calm, () => true, 5) === null);
s.queues.effects.push({ target: { kind: 'entity', id: barrel.id }, effects: [{ type: 'damage', amount: 2, kind: 'blunt' }], source: me.id, from: null });
for (const e of run(sim, 2)) rocks.onEvent(e, s, 5);
let most = 0;
for (let t = 5; t < 5.6; t += 0.02) most = Math.max(most, Math.hypot(rocks.lean(barrel, def, calm, () => true, t)?.x ?? 0, 0));
check('struck, it rocks, then stands still again', most > 0.01 && most < 0.3 && rocks.lean(barrel, def, calm, () => true, 9) === null, most.toFixed(3));
const lamps = [spawn('mineLamp', X + 1, Y - 3, {}), spawn('mineLamp', X + 1.5, Y - 3, {})];
const ld = thingDef(CONTENT, 'mineLamp');
const swings = (wind: { x: number; y: number }, i = 0): number[] => Array.from({ length: 60 }, (_, k) => rocks.lean(lamps[i] ?? barrel, ld, wind, () => true, k / 5)?.x ?? 0);
const reach = (v: number[]): number => Math.max(...v.map(Math.abs));
check('a hung lamp swings far in a gale, a little in still air', reach(swings({ x: 14, y: 0 })) > reach(swings(calm)) * 3 && reach(swings(calm)) > 0);
check('two lamps never swing together', swings({ x: 9, y: 0 }).some((v, i) => Math.abs(v - (swings({ x: 9, y: 0 }, 1)[i] ?? 0)) > 0.02));

// Strokes keep uneven time, the same for all who watch.
let back = 0;
for (let since = 0; since < 300; since += 7) for (let t = 0; t < 600; t++) if (actTime(since, since + t + 1) < actTime(since, since + t)) back++;
check('uneven work never runs backwards', back === 0, String(back));
check('two spells of work keep different time', Math.abs(actTime(100, 300) - actTime(137, 337)) > 0.05);
const [low, high] = [mannerOf(() => 0), mannerOf(() => 1)];
check('every body has a manner of its own', (Object.keys(MANNERS) as (keyof typeof MANNERS)[]).every((k) => low[k] < high[k]));
if (failures()) throw new Error(`${failures()} swing checks failed`);
