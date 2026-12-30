// Headless checks: the distant wonders are found, look from afar as they are up close, can be climbed, and their hearts turn the land wherever they are carried.
import { CONTENT } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { SharedLogTracker, applySharedLog } from '../src/net/messages';
import { Simulation, createState } from '../src/sim';
import { heartsAt } from '../src/sim/hearts';
import { farBlocks, fillTile } from '../src/sim/massFill';
import { MASS_TILE, type Ledge, onLedge } from '../src/sim/massPlan';
import { serialize } from '../src/sim/persistence/persistence';
import { FAR_FORM_STRIDE } from '../src/render/gpu/gpuFarForms';
import { type Outline, outlineOf } from '../src/render/gpu/gpuWonderShade';
import { shapeId } from '../src/content/shapes';
import { reply } from '../src/sim/social/answers';
import type { InputSnapshot, SimContext, SimState } from '../src/types';
import { shapeByte } from '../src/types';
import { check, failures, find, run, visit, world } from './siteKit';
import { at, clear, count, face, ledgeWay, near, planOf, walk } from './wonderKit';

/** Whether a heart of this kind reaches a spot. */
const felt = (state: Pick<SimState, 'hearts' | 'realm'>, thing: string, x: number, y: number): boolean => heartsAt(state, CONTENT, x, y).some((h) => h.thing === thing);

declare const process: { exit(code: number): never };
// Where they are: some way off, in every world, one of each shape somewhere about.
{
  const seeds = [1, 2, 3, 77, 4242, 99999];
  const all = seeds.map((s) => near(s, 9000));
  const first = all.map((l) => Math.hypot(l[0]?.cx ?? 1e9, l[0]?.cy ?? 1e9));
  check('every world has a wonder within a day or two on foot, and none on the doorstep', first.every((d) => d > 1000 && d < 8000), first.map((d) => (d / 1000).toFixed(1)).join(' '));
  const kinds = new Set(all.flat().map((s) => s.kind));
  check('all five stand somewhere', kinds.size === 5, [...kinds].join());
  check('the same world has them in the same places', JSON.stringify(near(77, 9000)) === JSON.stringify(all[3]));
}

// What is seen from afar is what is there: the far blocks hold the cells, and nothing but.
for (const kind of ['lampTower', 'titan', 'greatKiln']) {
  const def = CONTENT.structures[kind]?.mass;
  if (!def) continue;
  const plan = planOf(kind, 5, { cx: 0, cy: 0 });
  const g = def.grain;
  const far = new Set<string>();
  for (const b of [...drain(farBlocks(plan, def))]) for (let x = b.x; x < b.x + b.w; x += g) for (let y = b.y; y < b.y + b.d; y += g) for (let z = b.z; z < b.z + b.h; z += g) far.add(`${x},${y},${z}`);
  let [blocks, held, high, top] = [0, 0, 0, -1e9];
  for (const [tx, ty] of plan.tiles) {
    const c = fillTile(plan, tx, ty);
    const seen = new Set<string>();
    for (let i = 0; i < c.shape.length; i++) {
      if (!c.mat[i]) continue;
      const z = plan.z0 + Math.floor(i / (MASS_TILE * MASS_TILE));
      top = Math.max(top, z);
      const x = tx * MASS_TILE + (i % MASS_TILE);
      const y = ty * MASS_TILE + (Math.floor(i / MASS_TILE) % MASS_TILE);
      const at = (v: number, o: number): number => o + Math.floor((v - o) / g) * g;
      seen.add(`${at(x, 0)},${at(y, 0)},${at(z, 0)}`);
    }
    for (const k of seen) blocks++, (held += far.has(k) ? 1 : 0);
  }
  for (const k of far) high = Math.max(high, Number(k.split(',')[2]));
  check(`from afar the ${kind} is as tall as it is up close, and every far block of it is one that stands there`, Math.abs(high - top) <= g * 2 && held >= far.size * 0.97, `far top ${high}, real top ${top}, ${held} of ${far.size} far blocks met in ${blocks}`);
}
// The shadow it throws is its own outline: a tree's is widest in its crown, and thin once its leaves are gone.
{
  const def = CONTENT.structures.greatTree?.mass;
  const blocks = def ? drain(farBlocks(planOf('greatTree', 5, { cx: 0, cy: 0 }), def)) : [];
  const forms = new Float32Array(blocks.length * FAR_FORM_STRIDE);
  blocks.forEach((b, i) => forms.set([b.x, b.y, b.w, b.d, b.z, b.h, b.h, b.live ? 2.75 : 2.5], i * FAR_FORM_STRIDE));
  const [full, bare] = [outlineOf(forms, false), outlineOf(forms, true)];
  const wide = (o: Outline | null, k: number): number => (o?.bands[k * 4 + 2] ?? 0) * (o?.bands[k * 4 + 3] ?? 0);
  check('its long shadow has a crown on a trunk, and is bare once its heart is gone', wide(full, 5) > wide(full, 2) * 2 && wide(bare, 6) < wide(full, 6) * 0.7, `trunk ${wide(full, 2).toFixed(0)} m, crown ${wide(full, 5).toFixed(0)} m; ${wide(full, 6).toFixed(0)} -> ${wide(bare, 6).toFixed(0)}`);
}
function drain<T>(g: Generator<void, T>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

// The titan: walk its spine to the heart, lift it, and the wonder dies as it goes.
{
  const { sim, me, s, h, heart, stand, base } = at('titan', 43);
  const { state } = sim;
  const plan = planOf('titan', 43, s);
  const stair = plan.prims.find((p) => p.k === 'ledge') as Ledge;
  const way: [number, number][] = [];
  for (let z = 86; z <= 99.5; z += 0.5) way.push(onLedge(stair, z).slice(0, 2) as [number, number]);
  way.push([0, -13], [0, -1.6]);
  const [fx, fy] = way[0] ?? [0, 0];
  clear(sim, me);
  stand(s.cx + fx, s.cy + fy, base + 86.2);
  let k = 1;
  for (let i = 0; i < 1500 && k < way.length; i++) {
    const [x, y] = way[k] ?? [0, 0];
    if (Math.hypot(s.cx + x - me.pos.x, s.cy + y - me.pos.y) < 1) k++;
    else run(sim, 1, () => ({ yaw: face(me, s.cx + x, s.cy + y), forward: 1 }));
    clear(sim, me);
  }
  check('the stair up the titan’s spine leads to its heart', k === way.length && Math.abs(me.z - heart.z) < 1, `${k}/${way.length}, ${(me.z - base).toFixed(1)} m up`);
  check('high in its ribs its heart is felt for a kilometre and more', felt(state, 'titanHeart', s.cx + 900, s.cy) && !felt(state, 'titanHeart', s.cx + 1600, s.cy));
  const sinew = (): number => count(sim, s.cx, s.cy, base + 80, base + 116, 'oldSinew');
  const before = sinew();
  const lines = state.journal.length;
  run(sim, 1, () => ({ yaw: face(me, heart.pos.x, heart.pos.y), pitch: -0.4, grab: true } as Partial<InputSnapshot>));
  run(sim, 3);
  check('the heart comes up in both hands', heart.heldBy === me.id, `held by ${heart.heldBy}`);
  for (let i = 0; i < 90; i++) stand(s.cx + 60, s.cy + 90), run(sim, 1);
  check('carried off, it is told of, and the sinew that held it is gone', state.journal.length > lines && before > 40 && sinew() === 0 && !!h.bare, `${before} cells -> ${sinew()}; ${state.journal.at(-1)?.text}`);
  check('its reach goes with it, and is short on the ground', !felt(state, 'titanHeart', s.cx + 900, s.cy) && felt(state, 'titanHeart', me.pos.x + 60, me.pos.y) && !felt(state, 'titanHeart', me.pos.x + 160, me.pos.y));
  // Raised on a tower of stone it holds the land again: on the 3D cells as on the ground.
  const [tx, ty] = [Math.floor(me.pos.x) + 6, Math.floor(me.pos.y)];
  const g = Math.floor(sim.tiles.ground(tx, ty));
  for (let z = 0; z < 24; z++) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) state.volume.set(tx + i, ty + j, g + z, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
  if (me.actor) me.actor.holding = null;
  heart.heldBy = null;
  Object.assign(heart.pos, { x: tx + 0.5, y: ty + 0.5 });
  heart.z = g + 24;
  heart.vz = 0;
  for (let i = 0; i < 30; i++) stand(s.cx + 60, s.cy + 90), run(sim, 1);
  check('set on a tower it reaches further than on the ground', felt(state, 'titanHeart', tx + 350, ty) && h.high > 20, `${h.high.toFixed(0)} m up`);
  // Saved, and shared with a friend.
  const back = Simulation.fromSave(serialize(state));
  check('the save knows where the heart is', JSON.stringify(back?.state.hearts) === JSON.stringify(state.hearts));
  // A save writes only the parts of the 3D layer that changed since the last: what changed must be in the next one.
  sim.state.volume.set(tx, ty, g + 40, shapeByte(shapeId('cube'), 0), tileCode('stone'));
  const next = Simulation.fromSave(serialize(state));
  check('a second save holds what changed since the first', next?.state.volume.worldTop(tx + 0.5, ty + 0.5) === g + 41, `${next?.state.volume.worldTop(tx + 0.5, ty + 0.5)} of ${g + 41}`);
  const friend = createState(43);
  const log = new SharedLogTracker().next(state);
  if (log) applySharedLog(friend, log);
  const theirs = friend.hearts?.find((q) => q.seat?.cx === s.cx);
  check('a friend’s world is told', !!theirs?.away && Math.abs(theirs.x - h.x) <= 2 && felt(friend, 'titanHeart', tx + 350, ty));
}

// The tree: without its heart it is bare, and with it again, green.
{
  const { sim, s, h, heart, stand, base } = at('greatTree', 37);
  const [fx, fy] = [s.cx + 420, s.cy + 60];
  const leaves = (): number => count(sim, s.cx, s.cy, base + 215, base + 250, 'greatLeaves', 30);
  const full = leaves();
  heart.heldBy = null;
  const away = (): void => {
    Object.assign(heart.pos, { x: fx + 3, y: fy });
    heart.z = sim.tiles.ground(fx + 3, fy);
  };
  away();
  for (let i = 0; i < 700 && !h.bare; i++) stand(s.cx + 80, s.cy + 90), run(sim, 1);
  check('the tree drops every leaf when its heart is taken', full > 2000 && leaves() === 0 && !!h.bare, `${full} -> ${leaves()}`);
  Object.assign(heart.pos, { x: s.cx + 1, y: s.cy + 3 });
  heart.z = base + 204.1;
  heart.vz = 0;
  for (let i = 0; i < 900 && (h.bare || h.away); i++) stand(s.cx + 80, s.cy + 90), run(sim, 1);
  check('set back in its hollow, it puts them out again', !h.away && !h.bare && leaves() === full, `${leaves()} of ${full}`);
}

// The lamp: on its own tower it calls nobody (its climb is its price); carried off, it does.
{
  const { sim, me, s, h, heart, stand } = at('lampTower', 3);
  const go = (sim.state.hearts?.indexOf(h) ?? 0) * 2;
  stand(s.cx + 120, s.cy);
  run(sim, 3);
  const was = { ...me.pos };
  run(sim, 3, (i) => ({ mapGo: i === 0 ? go : null }) as Partial<InputSnapshot>);
  const stayed = Math.hypot(me.pos.x - was.x, me.pos.y - was.y) < 3;
  Object.assign(heart.pos, { x: s.cx + 120, y: s.cy + 40 });
  heart.heldBy = null;
  heart.z = sim.tiles.ground(heart.pos.x, heart.pos.y);
  for (let i = 0; i < 40; i++) stand(was.x, was.y), run(sim, 1);
  run(sim, 6, (i) => ({ mapGo: i === 0 ? go : null }) as Partial<InputSnapshot>);
  check('the lamp calls nobody up its own tower, and brings you to it once it is yours', stayed && !!h.away && Math.hypot(me.pos.x - heart.pos.x, me.pos.y - heart.pos.y) < 8, `${Math.hypot(me.pos.x - heart.pos.x, me.pos.y - heart.pos.y).toFixed(1)} m from it`);
}

// Folk point the way to the wonder on their skyline, by name.
{
  const { sim, me } = world(4242);
  const v = find(sim, 'village');
  if (!v) throw new Error('no village');
  visit(sim, me, v);
  run(sim, 40);
  const place = sim.state.locations.find((l) => l.pos.x === v.cx && l.pos.y === v.cy);
  const far = sim.state.locations.filter((l) => CONTENT.sites[l.kind]?.rare).map((l) => l.name);
  const folk = [...sim.state.entities.values()].filter((e) => e.npc?.locationId === place?.id && !e.dead).slice(0, 4);
  for (const f of folk) for (let i = 0; i < 8; i++) reply((sim as unknown as { ctx: SimContext }).ctx, f, me, { label: '', action: 'rumour' }, 0.02 + i * 0.12);
  const heard = sim.state.journal.find((j) => j.text.startsWith('Rumour') && far.some((n) => j.text.includes(n)));
  check('villagers tell of the wonder on their skyline, and which way it lies', !!heard && / lies (north|south|east|west)/.test(heard.text), heard?.text ?? `${far.join(', ')}: ${sim.state.journal.length} lines`);
}

// The hanging mountain: stones hang all the way up to it, each a leap nobody could make where things weigh what they should.
{
  const { sim, me, s, heart, stand, base } = at('hangingMountain', 13);
  const stones = Array.from({ length: 72 }, (_, i): [number, number] => [58 * Math.cos(i * 0.029 * Math.PI * 2), 58 * Math.sin(i * 0.029 * Math.PI * 2)]);
  const edge = (d: number): boolean => d < 7.6 && d > 5.2;
  const climb = (): number => {
    stand(s.cx + 58, s.cy, base + 0.5);
    return stones.reduce((n, q, i) => n + (n === i ? walk(sim, me, s, [q], 120, edge) : 0), 0);
  };
  const k = climb();
  run(sim, 30);
  const on = walk(sim, me, s, [[31, 12]], 250, (d) => d > 20) + walk(sim, me, s, [[2, 0.6]], 300);
  check('its hanging stones can be leapt, one to the next, to the top of the mountain and its heart', k === stones.length && on === 2 && Math.abs(me.z - heart.z) < 1.2, `${k}/${stones.length}, ${on}, ${(me.z - base).toFixed(1)} m up`);
  sim.state.entities.delete(heart.id);
  run(sim, 20);
  const n = climb();
  check('without its heart nobody gets off the ground', n < 4, `${n} stones`);
}

// The kiln: in at a stoke hole, round the inside over the coals, out along an iron bridge; and the coals burn whoever drops into them.
{
  const { sim, me, s, heart, stand, base } = at('greatKiln', 35);
  const plan = planOf('greatKiln', 35, s);
  const door = (r: number): [number, number] => [r * Math.cos(0.395), r * Math.sin(0.395)];
  const up = ledgeWay(plan, 0, 0.5, 61.5);
  const near0 = up[0] ?? [0, 0];
  stand(s.cx + door(47)[0], s.cy + door(47)[1]);
  const inside = walk(sim, me, s, [door(40), door(31)], 400);
  const lap: [number, number][] = [];
  const [from, to] = [0.395, Math.atan2(near0[1], near0[0])];
  for (let i = 1; i <= 12; i++) lap.push([31 * Math.cos(from + ((to - from) * i) / 12), 31 * Math.sin(from + ((to - from) * i) / 12)]);
  const round = walk(sim, me, s, lap, 900);
  const k = walk(sim, me, s, up, 5000);
  const third = Math.PI * 2 / 3;
  const here = Math.atan2(me.pos.y - s.cy, me.pos.x - s.cx);
  const bridge = Math.round(here / third) * third;
  const ring: [number, number][] = [];
  for (let i = 0; i <= 8; i++) ring.push([20.5 * Math.cos(here + ((bridge - here) * i) / 8), 20.5 * Math.sin(here + ((bridge - here) * i) / 8)]);
  const on = walk(sim, me, s, [...ring, [2 * Math.cos(bridge), 2 * Math.sin(bridge)]], 900);
  check('a stoke hole, a stair round the inside and a bridge over the coals lead to the ember', inside === 2 && round === 12 && k === up.length && on === ring.length + 1 && Math.abs(me.z - heart.z) < 1.2, `${inside}/2, ${round}/12, ${k}/${up.length}, ${on}/${ring.length + 1}, ${(me.z - base).toFixed(1)} m up`);
  me.hp = me.maxHp;
  stand(s.cx + 16, s.cy + 3, base + 2);
  run(sim, 60);
  check('its coals burn whoever stands on them', me.hp < me.maxHp, `${me.hp.toFixed(0)} of ${me.maxHp}`);
}

process.exit(failures() ? 1 : 0);
