// Headless checks: bodies turn and gather speed at the rates of their body type (content/motion.ts), step sideways and back slower
// than ahead, still run their prey down, and their pictures turn head first, then chest, then hips, with a guard stance squared up
// to a foe; on the ground and on a 3D floor
import type { Entity } from '../src/types';
import { shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { CONTENT, motionOf } from '../src/content';
import { drive } from '../src/sim/ai/gait';
import type { SimContext } from '../src/types';
import { turnBody } from '../src/render/entities/bodyTurn';
import { bodyCues, postureFor } from '../src/render/entities/bodyCues';
import { assemble, poseFrames, poseSolids } from '../src/render/entities/assembler';
import { outfitted } from '../src/render/entities/gearArt';
import type { ArtDef } from '../src/types';
import { check, failures, run, spawner, world } from './smokeKit';

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : ' on the ground';
  const { sim, me } = world();
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  let z = me.z;
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    z = z0 + 1;
    me.z = me.prevZ = z;
  }
  me.hp = me.maxHp = 1e7;
  const clear = (): void => {
    for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
  };
  const make = (thing: string, x: number, y: number, angle = 0): Entity => spawner(sim).spawn(thing, me.pos.x + x, me.pos.y + y, { z, prevZ: z, angle });

  // A body cannot spin round on the spot: told to face behind it, it comes round over several steps, at its body's rate.
  clear();
  sim.state.cheats = { ...sim.state.cheats, stopAi: true };
  const wolf = make('wolf', 6, 0);
  run(sim, 2);
  let ticks = 0;
  let most = 0;
  for (; ticks < 60 && Math.abs(wrap(wolf.angle - Math.PI)) > 0.05; ticks++) {
    const was = wolf.angle;
    wolf.angle = Math.PI;
    run(sim, 1);
    most = Math.max(most, Math.abs(wrap(wolf.angle - was)));
  }
  check(`a wolf told to face behind it comes round over several steps, not at once${where}`, ticks >= 5 && ticks < 30 && most < 0.5, `${ticks} steps, at most ${(most * 57.3).toFixed(0)} degrees a step`);

  // Speed is gathered, not had at once; sideways and backwards a person goes slower than ahead.
  const man = make('villager', -4, 0);
  run(sim, 1);
  man.angle = 0;
  if (man.ai) man.ai.yaw = 0;
  man.vel.x = man.vel.y = 0;
  drive(ctx, man as Parameters<typeof drive>[1], 3, 0);
  const first = Math.hypot(man.vel.x, man.vel.y);
  const top = (wx: number, wy: number): number => {
    man.vel.x = man.vel.y = 0;
    for (let i = 0; i < 60; i++) drive(ctx, man as Parameters<typeof drive>[1], wx, wy);
    return Math.hypot(man.vel.x, man.vel.y);
  };
  const ahead = top(3, 0);
  const aside = top(0, 3);
  const backing = top(-3, 0);
  check(`a person gathers speed from a stand${where}`, first > 0 && first < ahead * 0.4, `${first.toFixed(2)} after one step of ${ahead.toFixed(2)}`);
  check(`a person steps sideways and backs off slower than walking ahead${where}`, aside < ahead * 0.95 && backing < aside && backing > ahead * 0.5, `ahead ${ahead.toFixed(2)}, aside ${aside.toFixed(2)}, back ${backing.toFixed(2)}`);
  wolf.angle = 0;
  if (wolf.ai) wolf.ai.yaw = 0;
  wolf.vel.x = wolf.vel.y = 0;
  for (let i = 0; i < 60; i++) drive(ctx, wolf as Parameters<typeof drive>[1], 0, 3);
  check(`a four-legged body barely sidesteps: it turns to go${where}`, Math.hypot(wolf.vel.x, wolf.vel.y) < aside * 0.6, `${Math.hypot(wolf.vel.x, wolf.vel.y).toFixed(2)} m/s sideways`);

  // Turning limits do not cost the hunt: a wolf facing away still runs down someone standing behind it.
  clear();
  sim.state.cheats = { ...sim.state.cheats, stopAi: false };
  const hunter = make('wolf', 10, 0, 0);
  run(sim, 2);
  hunter.angle = 0;
  // (It saw you a moment ago: what it knows is about it keeps track of behind it.)
  if (hunter.ai) Object.assign(hunter.ai, { yaw: 0, aware: { [me.id]: sim.state.tick } });
  let got = false;
  let turnMost = 0;
  for (let i = 0; i < 400 && !got; i++) {
    const was = hunter.angle;
    run(sim, 1);
    turnMost = Math.max(turnMost, Math.abs(wrap(hunter.angle - was)));
    got = Math.hypot(hunter.pos.x - me.pos.x, hunter.pos.y - me.pos.y) < 2.5;
  }
  check(`a wolf facing away still runs down someone behind it, turning no faster than its body allows${where}`, got && turnMost < 0.7, `${got ? 'caught up' : 'never closed'}, at most ${(turnMost * 57.3).toFixed(0)} degrees a step`);

  // Pictures: the head turns toward a foe first, the chest after it, the hips and legs last.
  clear();
  const guard = make('guard', 4, 0, 0);
  const foe = { x: guard.pos.x + Math.cos(1.2) * 3, y: guard.pos.y + Math.sin(1.2) * 3 };
  const m = motionOf(CONTENT, CONTENT.things[guard.def]!);
  guard.vel.x = guard.vel.y = 0;
  let [t, now] = turnBody(undefined, guard, m, 1 / 60, undefined);
  const hipsAt = now.facing;
  // Turning round on the spot at its body's rate (a sim step every third picture): note when each part has turned 40 degrees.
  const crossed = { head: -1, chest: -1, hips: -1 };
  let headMost = 0;
  let chestMost = 0;
  const rate = (m.turn * Math.PI) / 180 / 20;
  for (let f = 0; f < 150; f++) {
    if (f % 3 === 0) {
      guard.angle = Math.min(Math.PI, guard.angle + rate);
      guard.age++;
    }
    [t, now] = turnBody(t, guard, m, 1 / 60, undefined);
    const chestAt = now.facing - (now.twist.torso ?? 0) / 57.3;
    const headAt = chestAt - (now.twist.head ?? 0) / 57.3;
    headMost = Math.max(headMost, Math.abs(now.twist.head ?? 0));
    chestMost = Math.max(chestMost, Math.abs(now.twist.torso ?? 0));
    const past = (k: 'head' | 'chest' | 'hips', at: number): void => {
      if (crossed[k] < 0 && wrap(at - hipsAt) > 0.7) crossed[k] = f;
    };
    past('head', headAt);
    past('chest', chestAt);
    past('hips', now.facing);
  }
  check(`turning round, a person's head comes round first, the chest next, the hips and legs last${where}`, crossed.head >= 0 && crossed.head < crossed.chest && crossed.chest < crossed.hips, `40 degrees round at pictures head ${crossed.head}, chest ${crossed.chest}, hips ${crossed.hips}`);
  check(`the head and chest turn far enough to see (head 40+ degrees over the chest, chest 30+ over the hips)${where}`, headMost >= 40 && chestMost >= 30, `head ${headMost}, chest ${chestMost}`);
  check(`then the hips and legs come round under it and the twist settles${where}`, Math.abs(wrap(now.facing - Math.PI)) < 0.12 && !now.key, `hips ${(now.facing * 57.3).toFixed(0)}, key '${now.key}'`);
  // Its head watches a foe off to the side before the rest of it turns.
  guard.angle = 0;
  guard.age++;
  t = undefined as unknown as typeof t;
  [t, now] = turnBody(undefined, guard, m, 1 / 60, undefined);
  for (let i = 0; i < 20; i++) [t, now] = turnBody(t, guard, m, 1 / 60, foe);
  check(`a person's head turns to watch a foe off to the side while its body stays${where}`, Math.abs(now.twist.head ?? 0) >= 40 && Math.abs(wrap(now.facing)) < 0.05, `head ${now.twist.head ?? 0}, hips ${(now.facing * 57.3).toFixed(0)}`);
  // Walking one way while facing another is a sidestep or a backstep in the picture.
  guard.angle = 0;
  guard.age++;
  guard.vel.x = 0;
  guard.vel.y = 2;
  for (let i = 0; i < 30; i++) [t, now] = turnBody(t, guard, m, 1 / 60, foe);
  const sideNow = now.side;
  guard.angle = Math.PI / 2 + Math.PI;
  guard.age++;
  for (let i = 0; i < 60; i++) [t, now] = turnBody(t, guard, m, 1 / 60, undefined);
  check(`going sideways while facing ahead is a sidestep, going the other way a backstep${where}`, sideNow && now.back, `sidestep ${sideNow}, backstep ${now.back}`);

  // Squared up to a foe, a person stands in a guard (feet apart, weapon up) and a beast crouches low.
  const raider = make('raider', 6, 0);
  guard.vel.x = guard.vel.y = 0;
  if (guard.ai && guard.actor) {
    guard.ai.mode = 'attack';
    guard.ai.target = raider.id;
    guard.actor.swing = null;
  }
  const things = sim.state.entities;
  const look = (e: Entity): [string | undefined, string | undefined] => {
    const id = CONTENT.things[e.def]!.sprite as string;
    const bare = CONTENT.art[id] as ArtDef;
    const asm = assemble(id, outfitted(id, bare, e)?.def ?? bare, 0);
    const cues = bodyCues(e, { tiles: sim.tiles, wind: sim.state.weather.wind, things }, 0);
    return [postureFor(asm, cues, false), postureFor(asm, cues, true)];
  };
  const armsFor = (e: Entity): string => (e.actor?.weapon ? 'ready' : 'fists');
  const [stand, arms] = look(guard);
  check(`a person squared up to a foe stands in a guard, weapon or fists up${where}`, stand === 'stance' && arms === armsFor(guard), `${stand} + ${arms}, holding ${guard.actor?.weapon ?? 'nothing'}`);
  if (guard.actor) guard.actor.swing = { dir: 'overhead', t: 2, strikeAt: 6, recover: 12, power: 0, struck: false } as never;
  check(`swinging squared up, its feet keep the guard's footing${where}`, look(guard)[0] === 'stance', `${look(guard).join(' + ')}`);
  if (guard.actor) guard.actor.swing = null;
  guard.vel.x = 2;
  check(`stepping in to fight keeps the guard up but the feet walk${where}`, look(guard)[0] !== 'stance' && look(guard)[1] === armsFor(guard), `${look(guard).join(' + ')}`);
  const beast = make('wolf', 2, 2);
  beast.vel.x = beast.vel.y = 0;
  if (beast.ai && beast.actor) {
    beast.ai.mode = 'attack';
    beast.ai.target = me.id;
    beast.actor.swing = null;
  }
  check(`a wolf squared up to its prey crouches, head low${where}`, look(beast)[0] === 'crouch' && look(beast)[1] === 'prowl', `${look(beast).join(' + ')}`);
  if (guard.ai) guard.ai.mode = 'idle';
  guard.vel.x = 0;
  check(`out of a fight a person stands as before${where}`, look(guard)[0] !== 'stance' && look(guard)[1] !== armsFor(guard), `${look(guard).join(' + ')}`);
}

// A blow plays on the arms, chest and head over legs that go on walking or stepping: the feet move through the blow,
// the arms swing as in the blow alone.
{
  const def = CONTENT.art['raider'] as ArtDef;
  const asm = assemble('raider', def, 0);
  const of = (act: string): number[] => asm.joints.flatMap((j, i) => (j.part.act === act ? [i] : []));
  const at = (pose: string, frame: number, joints: number[]): string =>
    poseSolids(asm, pose, frame).filter((q) => joints.includes(q.joint)).map((q) => q.c.map((v) => v.toFixed(2)).join(',')).join(' ');
  const legs = [...of('leg'), ...of('shin')];
  const arm = [...of('arm'), ...of('fore')];
  check('a blow over walking legs has a picture for each step of the legs and of the blow', poseFrames(def, 'walk*overhead') === 4 * 6 && poseFrames(def, 'sidestep*thrust') === 4 * 6, `${poseFrames(def, 'walk*overhead')}, ${poseFrames(def, 'sidestep*thrust')}`);
  check('through a blow over walking legs the feet keep stepping', at('walk*overhead', 0 * 6 + 2, legs) !== at('walk*overhead', 2 * 6 + 2, legs));
  const swing = (pose: string, f: number): string => poseSolids(asm, pose, f).filter((q) => arm.includes(q.joint)).length.toString();
  check('over walking legs the arms swing the blow, not the walk', at('walk*overhead', 6 + 0, arm) !== at('walk*overhead', 6 + 2, arm) && swing('walk*overhead', 8) === swing('overhead', 2) && at('walk*overhead', 6 + 2, arm) !== at('walk', 2, arm));
}

// A cape hangs behind: whatever way the wind comes, standing or walking, its hem never blows out through the front of the body.
{
  const asm = assemble('villager', CONTENT.art['villager'] as ArtDef, 0, { features: ['cape'] });
  const cape = asm.joints.findIndex((j) => j.part.feature === 'cape' && j.part.flow);
  let far = -Infinity;
  for (const pose of ['idle', 'walk'] as const) for (let air = 0; air <= 8; air++) for (let f = 0; f < poseFrames(asm.def, pose); f++) {
    for (const q of poseSolids(asm, pose, f, air)) if (q.joint === cape) far = Math.max(far, q.c[0] - (q.a[1] ?? 0) * q.size[1]);
  }
  check('a cape is never blown through the body', cape >= 0 && far < 0.08, `its hem ${far.toFixed(2)} m to the front`);
}

if (failures()) throw new Error(`${failures()} motion check(s) failed`);
console.log('all motion checks passed');
