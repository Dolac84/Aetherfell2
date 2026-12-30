// HOW RIVALS COME: lying in wait (hidden, called out by a follower, found out by a look, or sprung), and keeping to a way until it fails; on the ground and on a 3D floor.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT } from '../src/content';
import { hideFrom } from '../src/sim/ambush';
import { wayOf } from '../src/sim/comings';
import { bindTo } from '../src/sim/social/bonds';
import { inGrass } from '../src/sim/sight';
import { heatOf, markScore } from '../src/sim/scoreMarks';
import { CUBE, STONE } from './matterKit';
import type { Entity, SimContext, SimEvent } from '../src/types';

const { sim, me } = world(4242);
me.hp = me.maxHp = 1e6;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const C = CONTENT.scores.comings;
const evs: SimEvent[] = [];
const step = sim.step.bind(sim);
sim.step = (): SimEvent[] => {
  const out = step();
  evs.push(...out);
  return out;
};
const saw = <T extends SimEvent['type']>(type: T): Extract<SimEvent, { type: T }>[] => evs.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
const said = (l: readonly string[]): boolean => saw('say').some((e) => l.some((t) => e.text.startsWith(t.split('{')[0] ?? '-')));
const v = find(sim, 'village');
if (!v) throw new Error('no village');
visit(sim, me, v);
const field = { x: v.cx + 0.5, y: v.cy + v.radius + 110 };

/** An empty stage: just the traveller, facing east. */
function stage(z?: number): void {
  me.pos = { ...field };
  me.vel = { x: 0, y: 0 };
  me.z = me.prevZ = z ?? sim.tiles.ground(field.x, field.y);
  run(sim, 3);
  for (const e of [...sim.state.entities.values()]) if (e.ai && e !== me && Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 90) sim.state.entities.delete(e.id);
  me.angle = 0;
  evs.length = 0;
}
function rival(way: string, dx: number, dy: number): Entity {
  const e = ctx.spawn('raider', me.pos.x + dx, me.pos.y + dy, { z: me.z, prevZ: me.z });
  markScore(ctx, e, me, CONTENT.scores.fled, {}, true);
  const s = e.scores?.[0];
  if (s) s.way = way;
  return e;
}
/** Down in cover at a set spot, as they are once they have run there. */
function lying(dx: number, dy: number): Entity {
  const e = rival('ambush', dx, dy);
  const t = sim.state.tick;
  if (e.ai) e.ai.lurk = { who: me.id, x: e.pos.x, y: e.pos.y, since: t, until: t + 2400, least: Infinity, eyed: 0 };
  return e;
}
function scenes(where: string, z?: number): void {
  // Into cover. A wall to get behind.
  stage(z);
  const base = Math.floor(me.z) - 1;
  for (let dx = 14; dx <= 17; dx++) for (let h = 1; h <= 3; h++) sim.state.volume.set(Math.floor(me.pos.x) + dx, Math.floor(me.pos.y) + 3, base + h, CUBE, STONE);
  const hider = rival('ambush', 22, 3);
  run(sim, 1);
  const took = hider.ai?.lurk !== undefined || hideFrom(ctx, hider, me);
  check(`${where}: they find cover ahead of you`, took && !!hider.ai?.lurk);
  for (let i = 0; i < 200 && !(hider.actor?.crouch && hider.ai?.mode === 'idle'); i++) run(sim, 1);
  const eye = me.z + 1.6;
  check(`${where}: and are down in it, out of your sight`, hider.actor?.crouch === true && (inGrass(ctx, hider) < 1 || !ctx.matter.clearLine(me.pos.x, me.pos.y, eye, hider.pos.x, hider.pos.y, hider.z + 0.8)), `${inGrass(ctx, hider)} ${(hider.pos.x - me.pos.x).toFixed(1)} ${(hider.pos.y - me.pos.y).toFixed(1)}`);
  run(sim, C.ambush.stirs * 2);
  check(`${where}: they are heard shifting`, saw('rustled').some((e) => e.entity === hider.id));
  for (let dx = 14; dx <= 17; dx++) for (let h = 1; h <= 3; h++) sim.state.volume.set(Math.floor(me.pos.x) + dx, Math.floor(me.pos.y) + 3, base + h, 0, 0);

  // Walked past unseen.
  stage(z);
  const a = lying(7, 5);
  run(sim, 10);
  check(`${where}: they keep still while you are off`, !!a.ai?.lurk && !saw('sprung').length);
  for (let i = 0; i < 40 && a.ai?.lurk; i++) {
    me.pos.x += 0.2;
    run(sim, 1);
  }
  run(sim, 2);
  const up = saw('sprung')[0];
  check(`${where}: walk past and they are on you, shouting`, up?.seen === false && a.ai?.target === me.id && said(CONTENT.scores.marks[C.ambush.marks.sprung]?.vows ?? []), JSON.stringify(up));
  check(`${where}: remembered as that`, a.scores?.[0]?.marks.at(-1)?.what === C.ambush.marks.sprung && a.scores[0].way !== 'ambush');

  // Looked straight at.
  stage(z);
  // (From where no swell of the ground is in the way.)
  const clear = (): boolean => [-0.3, 0, 0.3].every((o) => ctx.matter.clearLine(me.pos.x, me.pos.y, me.z + 1.4, me.pos.x + 9 + o, me.pos.y + o, (z ?? sim.tiles.ground(me.pos.x + 9, me.pos.y)) + 0.2));
  for (let i = 0; i < 40 && z === undefined && !clear(); i++) {
    me.pos.y += 1;
    me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  }
  check(`${where}: a spot in plain view`, clear());
  const b = lying(9, 0);
  const before = b.scores?.[0] ? heatOf(ctx, b, b.scores[0]) : 0;
  for (let i = 0; i < 60 && b.ai?.lurk; i++) {
    me.angle = Math.atan2(b.pos.y - me.pos.y, b.pos.x - me.pos.x);
    run(sim, 1);
  }
  const s = b.scores?.[0];
  check(`${where}: looked straight at, they stand up found out`, saw('sprung')[0]?.seen === true && said([C.ambush.seen]) && !b.actor?.crouch);
  check(`${where}: and it is talk now, with less in them`, !!s && s.stand !== undefined && heatOf(ctx, b, s) < before && b.ai?.target !== me.id, `${before} ${s && heatOf(ctx, b, s)}`);

  // One of yours makes them out first.
  stage(z);
  const d = lying(12, 4);
  const pal = ctx.spawn('raider', me.pos.x + 2, me.pos.y + 1, { z: me.z, prevZ: me.z });
  bindTo(ctx, pal, me);
  for (let i = 0; i < 40 && !d.ai?.lurk?.told; i++) run(sim, 1);
  check(`${where}: someone walking with you calls it out`, !!d.ai?.lurk?.told && saw('say').some((e) => e.speaker === pal.id));

  // Struck in the grass.
  stage(z);
  const f = lying(12, 6);
  run(sim, 2);
  sim.state.queues.effects.push({ target: { kind: 'entity', id: f.id }, effects: [{ type: 'damage', amount: 3, kind: 'cut' }], source: me.id, from: { ...me.pos } });
  run(sim, 2);
  check(`${where}: hit in their cover, they are up`, !f.ai?.lurk && !f.actor?.crouch);

  stage(z);
}

scenes('on the ground');
const floorZ = Math.floor(sim.tiles.ground(field.x, field.y)) + 4;
for (let dy = -14; dy <= 14; dy++) for (let dx = -14; dx <= 32; dx++) sim.state.volume.set(Math.floor(field.x) + dx, Math.floor(field.y) + dy, floorZ, CUBE, STONE);
scenes('on a 3D floor', floorZ + 1);

// A way is kept to until it fails; both turn up among many people.
stage();
{
  const e = rival('', 30, 0);
  const s = e.scores?.[0];
  if (!s) throw new Error('no score');
  const kept = wayOf(ctx, e, s);
  check('a way is kept to until it fails', wayOf(ctx, e, s) === kept);
  markScore(ctx, e, me, CONTENT.scores.maimed, { part: 'arms' }, true);
  check('and then another is tried', wayOf(ctx, e, s) !== kept, `${kept} ${s.way}`);
  const n: Record<string, number> = {};
  for (let i = 0; i < 90; i++) {
    const e = rival('', 40, 0);
    const x = e.scores?.[0];
    if (x) n[wayOf(ctx, e, x)] = (n[wayOf(ctx, e, x)] ?? 0) + 1;
    sim.state.entities.delete(e.id);
  }
  check('both ways turn up', Object.keys(C.ways).every((k) => (n[k] ?? 0) >= 12), JSON.stringify(n));
}
if (failures()) throw new Error(`${failures()} coming check(s) failed`);
