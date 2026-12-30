// SOUND: what a traveller standing there would hear is really played (steps of every kind of body, fires, bells, healing, news), through an engine that writes down each sound instead of making it.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT } from '../src/content';
import { audio, engine, hear, type Heard } from './soundKit';
import { Emitters } from '../src/audio/emitters';
import { AudioEngine } from '../src/audio/engine';
import { shares } from '../src/audio/speakers';
import { tileCode } from '../src/content/tiles';
import { StrideSounds } from '../src/audio/strideSounds';
import { treadOn } from '../src/audio/struck';
import { surroundings } from '../src/audio/surroundings';
import { AMBIENT_SOUNDS } from '../src/audio/ambientSounds';
import { worldSounds } from '../src/audio/worldSounds';
import { SelfSounds } from '../src/audio/selfSounds';
import { CUE_TABLE } from '../src/audio/music/cues';
import { MOMENTS, reactionFor } from '../src/audio/music/reactions';
import { bodyCues, postureFor } from '../src/render/entities/bodyCues';
import { storyOf } from '../src/render/entities/storyDress';
import { raid } from '../src/sim/world';
import type { Entity, SimContext, SimEvent } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;

audio.tiles = sim.tiles;
const loud = (p: Heard[]): number => p.reduce((n, s) => n + s.level, 0);

// --- Steps ----------------------------------------------------------------------------------------
const listen = (): void => {
  audio.listener = { x: me.pos.x, y: me.pos.y, angle: me.angle, z: me.z };
};
listen();
/** What `secs` of this body going at `speed` beside you sounds like. */
function walks(kind: string, speed: number, secs = 3, tweak?: (e: Entity) => void): Heard[] {
  for (const o of [...sim.state.entities.values()]) if (o !== me) sim.state.entities.delete(o.id);
  const e = ctx.spawn(kind, me.pos.x + 3, me.pos.y, { z: me.z, prevZ: me.z });
  if (e.actor) e.actor.onGround = true;
  e.vel = { x: speed, y: 0 };
  tweak?.(e);
  const st = new StrideSounds();
  return hear(() => {
    for (let t = 0; t < secs * 30; t++) {
      engine.now += 1 / 30;
      st.update(audio, sim.state, me, 1 / 30);
    }
  });
}
for (const kind of ['wolf', 'horse', 'villager']) check(`a ${kind} going by is heard to step`, walks(kind, 2).length > 4, `in 3 s`);
check('  ... and is silent standing still', walks('horse', 0).length === 0);
const [paw, hoof] = [loud(walks('wolf', 2)), loud(walks('horse', 2))];
check('hooves are louder than paws', hoof > paw * 1.5, `${hoof.toFixed(2)} against ${paw.toFixed(2)}`);
check('crouching is quieter', loud(walks('villager', 1.5, 3, (e) => e.actor && (e.actor.crouch = true))) < loud(walks('villager', 1.5)));

const [fx, fy, fz] = [Math.floor(me.pos.x + 3), Math.floor(me.pos.y), Math.ceil(me.z) + 4];
sim.state.volume.set(fx, fy, fz, 1, tileCode('woodFloor'));
const over = treadOn(sim.state, sim.tiles, fx + 0.5, fy + 0.5, fz + 1)?.material;
check('feet on an upper floor tread its boards, not the ground below', over === 'wood' && treadOn(sim.state, sim.tiles, fx + 0.5, fy + 0.5, sim.tiles.ground(fx, fy))?.material !== 'wood', `${over}`);
sim.state.volume.set(fx, fy, fz, 0, 0);

// --- Fires ----------------------------------------------------------------------------------------
const round = (): ReturnType<typeof surroundings> => surroundings(sim.state, sim.tiles, me, () => null, () => 1);
for (const o of [...sim.state.entities.values()]) if (o !== me) sim.state.entities.delete(o.id);
const bare = round().around.fire;
const fire = ctx.spawn('campfire', me.pos.x + 2.5, me.pos.y, { z: me.z, prevZ: me.z });
const lit = round();
check('a campfire near by crackles', lit.around.fire > bare + 0.05, `${bare.toFixed(2)} -> ${lit.around.fire.toFixed(2)}`);
check('  ... from where it is', lit.fireDir.x > 0 && Math.abs(lit.fireDir.y) < 0.01);
check('  ... and hardly through a wall', surroundings(sim.state, sim.tiles, me, () => null, () => 0.05).around.fire < lit.around.fire * 0.2);
sim.state.entities.delete(fire.id);
const cold = Object.values(AMBIENT_SOUNDS).filter((s) => s.where === 'sky');
check('no sound asks for more than it allows', cold.every((s) => Object.entries(s.below ?? {}).every(([k, v]) => ((s.needs ?? {}) as Record<string, number>)[k] === undefined || (((s.needs ?? {}) as Record<string, number>)[k] ?? 0) < v)));
check('deep cold leaves birdsong silent and has its own', cold.filter((s) => (s.below?.cold ?? 1) < 0.6 && s.time === 'day').length >= 4 && cold.filter((s) => (s.needs?.cold ?? 0) >= 0.45).length >= 3);

// --- News, deals, healing -------------------------------------------------------------------------
const hears = (ev: SimEvent): number => hear(() => worldSounds(audio, ev, sim.state, me.id)).length;
check('every turn in the story has its phrase', Object.values(MOMENTS).every((c) => !!CUE_TABLE[c]));
check('small news is only a pen on paper', hears({ type: 'journal', text: 'x' }) > 3 && reactionFor({ type: 'journal', text: 'x' }, me.id, () => true) === null);
check('  ... a job done is the music\'s', hears({ type: 'journal', text: 'x', moment: 'done' }) === 0 && reactionFor({ type: 'journal', text: 'x', moment: 'done' }, me.id, () => true) === 'jobDone');
check('  ... and what was meant for a friend is not yours', reactionFor({ type: 'notice', player: me.id + 1, text: 'x', moment: 'learned' }, me.id, () => true) === null);
check('silver clinks as a deal is struck', hears({ type: 'dealt', a: 1, b: me.id, coin: true, x: me.pos.x, y: me.pos.y, z: me.z }) > 0 && hears({ type: 'dealt', a: 1, b: me.id, coin: false, x: me.pos.x, y: me.pos.y, z: me.z }) === 0);
me.hp = me.maxHp / 2;
sim.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'heal', amount: 10 }], source: null, from: null });
const mended = sim.step().find((e) => e.type === 'healed');
const self = new SelfSounds();
check('healing is told and sings', !!mended && hear(() => self.onEvent(audio, mended, sim.state, me.id)).length > 0);

// --- Looks ----------------------------------------------------------------------------------------
const lame = ctx.spawn('raider', me.pos.x + 4, me.pos.y, { z: me.z, prevZ: me.z });
lame.vel = { x: 1, y: 0 };
if (lame.actor) lame.actor.onGround = true;
const walk = (): string => {
  const c = bodyCues(lame, undefined, 0);
  return [...c].includes('lame') ? 'lame' : '';
};
check('a sound leg does not limp', walk() === '');
lame.status.lame = 100;
check('a lame one does', walk() === 'lame' && !!postureFor);
check('nobody wears a mark they were not given', storyOf(lame).features.length === 0);
lame.scores = [{ with: 'Tester', marks: [{ what: 'fled', tick: 0, day: 1, place: '', part: 'arms', harm: 'fire' }] }];
check('one you burnt comes back with the burn wrapped', storyOf(lame).features.includes('wrapArms') && storyOf(lame).colors.wrap?.[0] === CONTENT.scores.scars.fire?.[0]);
if (me.player) me.player.guilds = { watch: 0 };
check('a member of the Watch wears its sash', storyOf(me).colors.sash?.[0] === CONTENT.guilds.watch?.sash);
sim.state.entities.delete(lame.id);

// --- The bell -------------------------------------------------------------------------------------
const v = find(sim, 'village');
check('a village', !!v);
if (v) {
  visit(sim, me, v);
  const loc = () => sim.state.locations.find((l) => l.name === v.name);
  for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
  const l = loc();
  const bell = [...sim.state.entities.values()].find((e) => e.def === 'alarmBell' && Math.hypot(e.pos.x - v.cx, e.pos.y - v.cy) < v.radius);
  check('its bell stands in the open', !!bell && !!CONTENT.art.alarmBell && !!CONTENT.art.alarmBellOn);
  if (l && bell) {
    listen();
    me.pos = { x: bell.pos.x - 1.2, y: bell.pos.y };
    me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
    me.angle = 0;
    listen();
    sim.state.queues.use.push({ player: me.id, tileX: 0, tileY: 0, entity: bell.id });
    let rung: SimEvent | undefined;
    for (let t = 0; t < 3 && !rung; t++) rung = sim.step().find((e) => e.type === 'rung');
    check('struck by hand it swings', rung?.type === 'rung' && rung.alarm && bell.on === true);
    check('  ... and tolls', !!rung && hears(rung) >= 6);
    run(sim, 20);
    check('  ... and hangs still again', !bell.on);
    let came = false;
    for (let t = 0; t < 20 * 30 && !came; t++) {
      run(sim, 1);
      came = [...sim.state.entities.values()].some((e) => e.ai?.tend?.job === 'look');
    }
    check('rung for nothing, someone comes to see why', came);
    me.pos = { x: v.cx, y: v.cy + v.radius + 45 };
    me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
    const def = CONTENT.raids.find((r) => r.name === 'village raid');
    if (def) raid(ctx, def, l);
    let strokes = 0;
    let by: Entity | undefined;
    let stood = false;
    let out = false;
    for (let t = 0; t < 20 * 60 && strokes < 6; t++) {
      for (const ev of sim.step()) if (ev.type === 'rung') {
        strokes++;
        by = sim.state.entities.get(ev.entity);
        out ||= [...sim.state.entities.values()].some((e) => e.npc?.role === 'guard' && !!(e.ai?.heard || e.ai?.target));
      }
      stood ||= !!by && Math.hypot(by.pos.x - bell.pos.x, by.pos.y - bell.pos.y) < 3.5;
    }
    check('raiders at the edge: one of the folk runs to the bell and rings it', strokes >= 3 && !!by?.npc && stood, `${strokes} strokes by ${by?.npc?.role}`);
    check('  ... and the watch is off to meet them', out || ![...sim.state.entities.values()].some((e) => e.npc?.role === 'guard'));
  }
  // Up on a deck of the 3D layer it rings the same.
  const high = ctx.spawn('shipBell', me.pos.x + 1, me.pos.y, { z: me.z + 6, prevZ: me.z + 6 });
  sim.state.queues.use.push({ player: me.id, tileX: 0, tileY: 0, entity: high.id });
  let up = false;
  for (let t = 0; t < 3; t++) up ||= sim.step().some((e) => e.type === 'rung' && e.bell === high.id && e.z > me.z + 3);
  check('a bell up on a deck rings too', up);
}
// --- A crowd of sounds ------------------------------------------------------------------------------
{
  // A sound system whose every knob does nothing, but whose fades are counted.
  let cut = 0;
  const knob = { value: 0, setValueAtTime: () => 0, setTargetAtTime: () => 0, linearRampToValueAtTime: () => cut++ };
  const node = (): unknown => ({ connect: () => 0, disconnect: () => 0, gain: knob, frequency: knob, Q: { value: 0 }, positionX: knob, positionY: knob, positionZ: knob });
  const sound = { currentTime: 0, createGain: node, createBiquadFilter: node, createPanner: node };
  let floor = 0;
  const out = {} as AudioNode;
  const em = new Emitters(sound as unknown as AudioContext, out, out, 0.01, () => floor);
  const at = (prio: number): AudioNode | null => em.take({ right: 2, up: 0, ahead: 2, open: 1, prio });
  const line = at(1.4);
  em.hold(line as AudioNode, 5);
  for (let i = 0; i < 300; i++) {
    const o = at(1);
    if (o) em.hold(o, 2);
  }
  check('a crowd of small sounds never cuts off one still ringing', cut === 0 && em.dropped > 0, `${cut} cut, ${em.dropped} never begun`);
  at(4);
  check('  ... but a great blow beside you is always heard', cut === 1);
  floor = Infinity;
  check('past the budget no new sound begins, and one that has begun still plays whole', at(9) === null && em.has(line as AudioNode));
}
// --- Where sounds are heard from ---------------------------------------------------------------------
{
  // All round the head and up and down, the shares two neighbours take keep a sound as loud, and a small turn never jumps.
  let [least, most, jump, taps] = [9, 0, 0, 0];
  let was = new Map(shares(0, 0, 1));
  for (let i = 1; i <= 720; i++) {
    const a = (i / 360) * Math.PI;
    const now = shares(Math.sin(a), 0, Math.cos(a));
    const power = Math.hypot(...now.map(([, g]) => g));
    [least, most, taps] = [Math.min(least, power), Math.max(most, power), Math.max(taps, now.length)];
    const next = new Map(now);
    for (const k of new Set([...was.keys(), ...next.keys()])) jump = Math.max(jump, Math.abs((next.get(k) ?? 0) - (was.get(k) ?? 0)));
    was = next;
  }
  check('a sound keeps its loudness as you turn, and glides from one virtual speaker to the next', least > 0.8 && most < 1.1 && jump < 0.15 && taps <= 2, `${least.toFixed(2)} to ${most.toFixed(2)}, step ${jump.toFixed(2)}`);
  check('one overhead is heard from above, one to the right from the right', shares(0, 5, 0).every(([i]) => i === 24) && shares(5, 0, 0)[0]?.[0] === 6 + 3);
}
{
  // A machine that cannot keep up carries fewer sounds, then gets them back.
  const stats = { underrunEvents: 0 };
  const ctx = { currentTime: 0, playbackStats: stats };
  const e: AudioEngine = Object.assign(Object.create(AudioEngine.prototype), { ctx, capacity: 1, lateSeen: 0, tendAt: 0, emitters: { follow: () => 0 } });
  const after = (secs: number, late: number): number => {
    for (let t = 0; t < secs; t += 0.5) { ctx.currentTime += 0.5; stats.underrunEvents += late; e.tend(); }
    return e.strain.budget;
  };
  const strained = after(3, 5);
  const eased = after(60, 0);
  check('when the output runs dry fewer sounds are let in, and all of them again once it keeps up', strained < 0.5 && strained >= 0.3 && eased === 1, `${strained.toFixed(2)} then ${eased}`);
}
if (failures() > 0) throw new Error(`${failures()} failed`);
