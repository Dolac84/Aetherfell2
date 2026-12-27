// FOLEY: nothing a traveller sees done is silent: spells at work, things thrown past, plants picked, guards, saddles, beds, doors, pots on the boil, on the ground and up on a floor.
import { MEALS } from '../src/audio/beatSounds';
import { check, failures, world } from './siteKit';
import { audio, engine, hear } from './soundKit';
import { CONTENT, handTaken, spellFor } from '../src/content';
import { TILES } from '../src/content/tiles';
import { AirSounds } from '../src/audio/airSounds';
import { bodySounds } from '../src/audio/bodySounds';
import { asItem } from '../src/audio/struck';
import { speciesVoice, step, strike, type Struck } from '../src/audio/sfx';
import { TIMBRES } from '../src/audio/sfx/timbres';
import { GROUND_Z } from '../src/types/matter';
import { door } from '../src/audio/doorSounds';
import { MagicSounds } from '../src/audio/magicSounds';
import { PoseSounds } from '../src/audio/poseSounds';
import { ThingSounds } from '../src/audio/thingSounds';
import { STANDING_SOUNDS } from '../src/audio/standingSounds';
import { worldSounds } from '../src/audio/worldSounds';
import type { AudioEngine } from '../src/audio/engine';
import type { Entity, SimContext, SimEvent, TileInfo } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
audio.tiles = sim.tiles;
audio.listener = { x: me.pos.x, y: me.pos.y, angle: me.angle, z: me.z };
for (const o of [...sim.state.entities.values()]) if (o !== me) sim.state.entities.delete(o.id);
const put = (def: string, up = 0, o: Partial<Entity> = {}): Entity => ctx.spawn(def, me.pos.x + 2, me.pos.y, { z: me.z + up, prevZ: me.z + up, ...o });
const FOR = 2;
/** Everything heard over a couple of seconds of these listening. */
const over = (part: { update(a: typeof audio, s: typeof sim.state, me: Entity, dt: number): void }): number => hear(() => {
  for (let t = 0; t < FOR * 30; t++) {
    engine.now += 1 / 30;
    part.update(audio, sim.state, me, 1 / 30);
  }
}).length;
const at = { x: me.pos.x + 2, y: me.pos.y, z: me.z + 1 };
const hears = (ev: SimEvent): ReturnType<typeof hear> => hear(() => bodySounds(audio, ev, sim.state, me.id) || worldSounds(audio, ev, sim.state, me.id));

const form = Object.entries(CONTENT.runes).find(([, r]) => r.form)?.[0] ?? '';
const spells = Object.entries(CONTENT.runes).filter(([, r]) => r.essence).map(([id]) => `${id}+${form}`).filter((id) => spellFor(CONTENT, id));
for (const mode of ['fly', 'zone', 'rest', 'sprite'] as const) {
  const mute = spells.filter((spell) => {
    const b = put('bolt', 1, { projectile: { owner: me.id, spell, life: 99, mode } });
    const n = over(new MagicSounds());
    sim.state.entities.delete(b.id);
    return n === 0;
  });
  check(`every spell is heard while it is at work (${mode})`, spells.length > 4 && mute.length === 0, mute.join(' '));
}
check('nothing at work is silence', over(new MagicSounds()) === 0);

const crate = put('crate', 1);
check('a crate at rest is silent', over(new AirSounds()) === 0);
crate.vel = { x: 14, y: 0 };
check('thrown past, it is heard to go by', over(new AirSounds()) > 0);
sim.state.entities.delete(crate.id);

const poses = new PoseSounds();
const folk = put('villager');
over(poses);
const turns = (what: string, fn: () => void): void => {
  fn();
  check(`${what} is heard once, then still`, over(poses) > 0 && over(poses) === 0);
};
const act = folk.actor;
if (act) {
  turns('a guard brought up', () => { act.guard = 'left'; });
  turns('someone crouching', () => { act.crouch = true; });
  turns('someone lying down', () => { if (folk.ai) folk.ai.asleep = { bed: null, since: 0, hour: 0 }; });
  turns('a load taken up', () => { act.holding = put('barrel').id; });
}
sim.state.entities.delete(folk.id);

const kindOf = (is: (t: TileInfo) => boolean): number => Number(Object.entries(TILES).find(([, t]) => is(t))?.[0] ?? -1);
const plant = kindOf((t) => handTaken(t));
const tree = kindOf((t) => t.material === 'wood' && t.solid && t.durability !== undefined);
const loudest = (ev: SimEvent): number => Math.max(0, ...hears(ev).map((s) => s.level));
const picked: SimEvent = { type: 'tileBroken', ...at, tile: plant, by: me.id };
check('a plant picked is a small sound, not a crash', plant >= 0 && loudest(picked) > 0 && loudest(picked) < loudest({ type: 'tileBroken', ...at, tile: tree, by: me.id }) * 0.7);
check('a bucket flung splashes', hears({ type: 'poured', ...at }).length > 8);
check('hunger is the belly\'s to tell, not a spell\'s', hears({ type: 'statusOn', entity: me.id, status: 'hungry' }).length === 0);
check('a wound opening is heard', hears({ type: 'statusOn', entity: me.id, status: 'bleeding' }).length > 0);
for (const how of ['turn', 'lift', 'part'] as const) check(`a door that goes by '${how}' sounds`, hear(() => door(audio, engine as unknown as AudioEngine, 0, { type: 'doorToggled', x: at.x, y: at.y, open: false, how, secs: 1 })).length > 4);

const named = Object.entries(CONTENT.things).filter(([, d]) => d.sounds);
check('every standing sound named by a thing exists, and none is unused', named.every(([, d]) => !!STANDING_SOUNDS[d.sounds ?? '']) && Object.keys(STANDING_SOUNDS).every((k) => named.some(([, d]) => d.sounds === k)));
for (const up of [0, 6]) {
  const pot = put('cauldron', up);
  audio.listener.z = me.z = me.prevZ = pot.z;
  check(`a cauldron bubbles ${up ? 'on an upper floor' : 'on the ground'}`, over(new ThingSounds()) > 3);
  sim.state.entities.delete(pot.id);
}
const quiet = Object.entries(CONTENT.postures).filter(([, p]) => p.stance && p.beat && !p.beat.sound && !p.beat.voice && !MEALS.has(p.stance));
check('every deed with a beat has its sound', quiet.length === 0, quiet.map(([k]) => k).join(' '));
// VARIETY: stuff, which one it is and the state it is in shape every knock, and no knock is quite the last one.
const e = engine as unknown as AudioEngine;
const TAKES = 24;
/** What a blow on this is like on the whole: loudness-weighted pitch, and seconds of its longest ring. */
const mean = (what: Struck | string, o = { strength: 0.6 }): { hz: number; ring: number; n: number; boom: number } => {
  const all = Array.from({ length: TAKES }, () => hear(() => strike(e, engine.sfx as AudioNode, 0, what, o)));
  const flat = all.flat();
  const sum = flat.reduce((n, h) => n + h.level, 0);
  return { hz: flat.reduce((n, h) => n + h.freq * h.level, 0) / sum, ring: all.reduce((n, l) => n + Math.max(0, ...l.filter((h) => h.wet).map((h) => h.dur)), 0) / TAKES, n: flat.length / TAKES, boom: flat.filter((h) => !h.wet && h.freq < 420).reduce((n, h) => n + h.level, 0) / TAKES };
};
const apart = (a: number, b: number, by: number): boolean => Math.abs(Math.log(a / b)) > Math.log(by);
const print = (h: ReturnType<typeof hear>): string => h.map((s) => s.freq.toFixed(1)).join();
check('the same blow twice is never the same sound', new Set(Array.from({ length: 12 }, () => print(hear(() => strike(e, engine.sfx as AudioNode, 0, asItem('ironBar'), { strength: 0.5 }))))).size === 12);
const [iron, steel, bronze] = ['iron', 'steel', 'bronze'].map((m) => mean(asItem(`gear:sword:${m}:common`)));
check('iron, steel and bronze each ring their own way', !!iron && !!steel && !!bronze && apart(steel.ring, iron.ring, 1.3) && apart(steel.hz, bronze.hz, 1.3) && apart(iron.hz, steel.hz, 1.2));
const blade = 'gear:sword:steel:common';
check('a worn blade rings short', mean(asItem(`${blade}@3`)).ring < mean(asItem(blade)).ring * 0.6);
const lost = Object.keys(TIMBRES).filter((k) => !CONTENT.surfaces[k] && !CONTENT.materials[k] && !CONTENT.gear.materials[k.split('.').pop() ?? ''] && !CONTENT.things[k] && !CONTENT.items[k] && !Object.values(TILES).some((t) => t.id === k));
check('every row of stuff is stuff the game has', lost.length === 0, lost.join(' '));
const box = put('crate');
const bare = mean(audio.thing(box));
box.stored = Object.keys(CONTENT.items).slice(0, 12).map((id) => ({ id, count: 1 }));
check('an empty box booms and a full one thuds', bare.boom > mean(audio.thing(box)).boom * 1.2);
sim.state.entities.delete(box.id);
audio.matter = ctx.matter;
const wall = kindOf((t) => t.material === 'stone' && t.solid && t.shape === 'block' && (t.durability ?? 0) > 100);
const [wx, wy] = [Math.floor(me.pos.x) + 3, Math.floor(me.pos.y)];
for (const z of [GROUND_Z, Math.floor(me.z) + 8]) {
  const where = z === GROUND_Z ? 'on the ground' : 'high in the 3D layer';
  if (z === GROUND_Z) ctx.matter.setKind(wx, wy, z, wall);
  else ctx.matter.restore(wx, wy, z, 1, wall);
  const now = (): Struck => audio.wall(wx + 0.5, wy + 0.5, z === GROUND_Z ? undefined : z + 0.5, TILES[wall]);
  const sound = now();
  ctx.matter.set('wear', wx, wy, z, (TILES[wall]?.durability ?? 0) * 0.9);
  const tired = now();
  check(`a wall about to give sounds cracked ${where}`, (sound.worn ?? 1) < 0.1 && (tired.worn ?? 0) > 0.8 && mean(tired).n > mean(sound).n * 1.1, `${sound.worn} ${tired.worn} ${mean(sound).n} ${mean(tired).n}`);
}
/** Seconds are not written down, so a walker's manner shows in the weight of the heel against the ball. */
const tread = (o: object): number => Array.from({ length: TAKES }, () => hear(() => step(e, engine.sfx as AudioNode, 0, 'wood', { level: 0.09, mass: 70, wet: 0, foot: 1, ...o }))).flat().reduce((n, h) => n + h.freq * h.level, 0) / TAKES;
const walkers = Array.from({ length: 8 }, (_, own) => tread({ own }));
check('people are told apart by their tread', Math.max(...walkers) > Math.min(...walkers) * 1.25);
check('a lame foot drags', hear(() => step(e, engine.sfx as AudioNode, 0, 'wood', { level: 0.09, mass: 70, wet: 0, foot: 1, lame: true })).some((h) => !h.wet && h.dur > 0.18));
for (const up of [0, 6]) {
  const floor = Math.floor(me.z) + up;
  if (up) ctx.matter.restore(Math.floor(at.x), Math.floor(at.y), floor, 1, wall);
  const to = up ? floor + 1 : me.z;
  check(`a drop from the roof is heard landing ${up ? 'on an upper floor' : 'on the ground'}`, hears({ type: 'drip', x: at.x, y: at.y, z: to + 4, to }).length > 1);
}
const dumb = Object.entries(CONTENT.things).filter(([id, d]) => d.actor && !d.speech && !speciesVoice(CONTENT, id, d)).map(([id]) => id);
check('nothing alive takes a blow without a sound', dumb.length === 0, dumb.join(' '));
if (failures() > 0) throw new Error(`${failures()} failed`);
