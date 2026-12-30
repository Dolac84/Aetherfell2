// Headless checks: a blow lands where the look and the way it is swung bring the blade (legs, arms, body, head; over or under a body it misses), creatures aim theirs and tire as travellers do; on the ground and on a 3D floor
import { CONTENT, dirAngle, offHanded } from '../src/content';
import type { Entity, SwingDir } from '../src/types';
import { emptyInput, shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { check, failures, nextSeq, sheetOf, spawner, world } from './smokeKit';

for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';
  const { sim, me } = world();
  let z = me.z;
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    z = z0 + 1;
    me.z = me.prevZ = z;
  }
  const stand = { x: me.pos.x, y: me.pos.y };
  if (me.actor) me.actor.weapon = 'gear:sword:iron:common';
  let mark: Entity | null = null;
  const foe = (thing: string, d: number): Entity => {
    for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
    const e = spawner(sim).spawn(thing, stand.x + d, stand.y, { z, prevZ: z, worn: {} });
    e.angle = Math.PI;
    e.hp = e.maxHp = 1e6;
    if (e.ai) e.ai.think = 1e9;
    mark = e;
    return e;
  };
  /** The arena lies on a slope: looks are told as on the level, tipped to follow the ground to the foe. */
  const along = (tilt: number): number => (mark ? Math.atan(Math.tan(tilt) + (mark.z - me.z) / Math.max(1, mark.pos.x - stand.x)) : tilt);
  const step = (tilt: number, attack: boolean): ReturnType<typeof sim.step> => {
    me.pos.x = me.prev.x = stand.x;
    me.pos.y = me.prev.y = stand.y;
    me.hp = me.maxHp = 1e7;
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(nextSeq(), 0), tilt: along(tilt), attack } });
    return sim.step();
  };
  /** Which limbs of a part carry harm, and those the last blow left so (hurts this small knit within the second). */
  const limbsOf = (region = ''): string => (mark?.limbHarm?.[region] ?? []).flatMap((n, k) => (n > 0 ? [k] : [])).join();
  let struck = '';
  /** The part a traveller's blow the way of `dir` lands on, looking `tilt` above level; null for a miss. */
  const land = (thing: string, dir: SwingDir, tilt: number, d = 1.3): string | null => {
    const e = foe(thing, d);
    step(tilt, false);
    if (me.actor) {
      me.actor.charge = null;
      me.actor.swing = { dir, angle: dirAngle(dir), t: 0, strikeAt: 1, recover: 2, struck: false, power: 0 };
    }
    let part: string | null = null;
    for (let t = 0; t < 4; t++) for (const ev of step(tilt, false)) if (ev.type === 'hit' && ev.source === me.id && ev.target === e.id) [part, struck] = [ev.region ?? 'whole', limbsOf(ev.region)];
    return part;
  };
  const at = (dir: SwingDir, tilt: number, want: string, thing = 'raider'): void => {
    const got = land(thing, dir, tilt);
    check(`${dir} looking ${tilt} lands on the ${want} of a ${thing} (${where})`, got === want, `${got}`);
  };
  at('thrust', 0.02, 'head');
  at('thrust', -0.35, 'torso');
  at('thrust', -0.75, 'legs');
  at('left', -0.75, 'legs');
  at('right', -0.75, 'legs');
  at('left', -0.32, 'arms');
  at('left', 0.02, 'head');
  at('overhead', -0.75, 'head');
  at('overhead', -0.3, 'head');
  // Facing you, their left arm is on your right: a sweep to the left meets it first, one to the right the weapon arm.
  for (const [dir, tilt, region, limb] of [['left', -0.32, 'arms', '0'], ['right', -0.32, 'arms', '1'], ['left', -0.75, 'legs', '0'], ['right', -0.75, 'legs', '1']] as const) {
    const got = land('raider', dir, tilt);
    check(`a sweep to the ${dir} harms the one of their ${region} on that way in, and no other (${where})`, got === region && struck === limb, `${got} ${struck}`);
  }
  const fore = land('wolf', 'left', -0.6);
  check(`a wolf met head on never takes it on a back leg (${where})`, fore !== null && (fore !== 'legs' || ['0', '1'].includes(struck)), `${fore} ${struck}`);
  // An arrow goes into the limb it flies at.
  const shot = foe('raider', 3);
  step(0, false);
  spawner(sim).spawn('looseItem', shot.pos.x - 1.2, shot.pos.y + 0.09, { z: shot.z + 0.45, prevZ: shot.z + 0.45, vel: { x: 40, y: 0 }, vz: 0, item: { id: 'gear:arrow:iron:common', count: 1 }, thrownBy: me.id });
  let pierced = '';
  for (let t = 0; t < 4; t++) for (const ev of step(0, false)) if (ev.type === 'hit' && ev.target === shot.id) pierced = `${ev.region} ${limbsOf(ev.region)}`;
  check(`an arrow harms the leg it goes into (${where})`, pierced === 'legs 0', pierced);
  check(`a rising cut meets the body before the head it is aimed at (${where})`, ['legs', 'arms', 'torso'].includes(land('raider', 'upRight', 0) ?? ''));
  check(`a blow over a body's head misses it (${where})`, land('raider', 'left', 0.6) === null);
  check(`a level sweep goes over a wolf, one aimed down at it lands (${where})`, land('wolf', 'left', 0.1) === null && land('wolf', 'left', -0.6) !== null);
  const low = foe('raider', 1.3);
  if (low.actor) low.actor.crouch = true;
  step(0, false);
  const ducks = ((): boolean => {
    if (me.actor) me.actor.swing = { dir: 'left', angle: dirAngle('left'), t: 0, strikeAt: 1, recover: 2, struck: false, power: 0 };
    return !step(0.12, false).concat(step(0.12, false)).some((ev) => ev.type === 'hit' && ev.target === low.id);
  })();
  check(`a sweep at head height passes over one who ducks (${where})`, ducks);

  // Creatures aim theirs too, and not always at one spot.
  const parts = new Set<string>();
  const r = foe('raider', 2);
  if (r.actor) r.actor.lastAttacker = me.id;
  if (r.ai) r.ai.think = 0;
  let aimed = 0;
  for (let t = 0; t < 700; t++) {
    delete me.severed;
    for (const ev of step(0, false)) if (ev.type === 'hit' && ev.source === r.id && ev.region) parts.add(ev.region);
    if (r.actor?.swing?.aim) aimed++;
  }
  check(`a raider aims its blows, now here now there (${where})`, aimed > 0 && parts.size >= 3, [...parts].join(' '));

  // Its weapon arm gone, a raider goes for the sword that fell and fights on with the other hand.
  delete me.severed;
  const maimed = foe('raider', 2.5);
  if (maimed.actor) Object.assign(maimed.actor, { weapon: 'gear:sword:iron:common', lastAttacker: me.id });
  maimed.maxHp = maimed.hp = 1000;
  maimed.limbHarm = { arms: [0, 1000] };
  for (let i = 0; i < 40 && !maimed.severed; i++) {
    maimed.invuln = 0;
    maimed.limbHarm = { arms: [0, 1000] };
    sim.state.queues.effects.push({ target: { kind: 'entity', id: maimed.id }, effects: [{ type: 'damage', amount: 9, kind: 'cut' }], source: me.id, from: { x: me.pos.x, y: me.pos.y }, aim: 'arms', limb: 1, full: 1 });
    step(0, false);
  }
  const fell = maimed.severed?.arms?.join() === '1' && !maimed.actor?.weapon;
  maimed.hp = 1000;
  if (maimed.ai) maimed.ai.think = 0;
  let again = false;
  for (let t = 0; t < 400 && !again; t++) {
    step(0, false);
    again = !!maimed.actor?.weapon && !!maimed.actor.swing;
  }
  check(`its weapon arm cut off, a raider takes its sword up in the other hand and strikes with it (${where})`, fell && again && offHanded(CONTENT, maimed), `${maimed.actor?.weapon} ${maimed.ai?.mode} ${maimed.hp}`);

  // Wind: winding a blow up costs a creature what it costs a traveller, a body blow knocks it out, and one who is spent stands off heaving.
  const w = foe('raider', 8);
  step(0, false);
  if (w.actor) Object.assign(w.actor, { wantSwing: dirAngle('right'), wantCharge: 16 });
  for (let t = 0; t < 14; t++) step(0, false);
  check(`a raider holding a blow wound up spends stamina (${where})`, sheetOf(w).stamina < sheetOf(w).maxStamina - 6, sheetOf(w).stamina.toFixed(1));
  const wind = (tilt: number): number => {
    const e = foe('raider', 1.3);
    step(tilt, false);
    if (me.actor) me.actor.swing = { dir: 'thrust', angle: dirAngle('thrust'), t: 0, strikeAt: 1, recover: 2, struck: false, power: 1 };
    step(tilt, false);
    return sheetOf(e).maxStamina - sheetOf(e).stamina;
  };
  check(`a blow to the body knocks the wind out, one to the legs does not (${where})`, wind(-0.35) > 4 && wind(-0.75) < 1);
  const s = foe('raider', 2);
  if (s.actor) s.actor.lastAttacker = me.id;
  if (s.ai) s.ai.think = 0;
  for (let t = 0; t < 40; t++) step(0, false);
  sheetOf(s).stamina = 5;
  let swung = 0;
  let off = 0;
  for (let t = 0; t < 40; t++) {
    const had = s.actor?.swing;
    step(0, false);
    if (s.actor?.swing && s.actor.swing !== had && t > 12) swung++;
    off = Math.hypot(s.pos.x - stand.x, s.pos.y - stand.y);
  }
  check(`a raider out of breath stands off instead of striking (${where})`, swung === 0 && off > 2 && (s.status[CONTENT.rules.wind.status] ?? 0) > 0, `${swung} blows, ${off.toFixed(1)} m off`);
}
if (failures()) throw new Error(`${failures()} aim check(s) failed`);
