// Headless checks: a traveller struck down is reached, lifted and told so by somebody near who means well, on the ground and on a 3D floor;
// thanks are owed, paid or held against them; the blow leaves a scar that shows; woken in a town, one of its people says it was them. Prints PASS/FAIL per check.
import { CONTENT, ticksPerHour } from '../src/content';
import type { Entity, SimEvent } from '../src/types';
import { shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { giveThanks, thanksOwed } from '../src/sim/rescue';
import { storyOf } from '../src/render/entities/storyDress';
import { check, failures, spawner, world } from './smokeKit';

const R = CONTENT.rules.after.rescue;
for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';
  const { sim, me } = world();
  let z = me.z;
  if (raised) {
    const z0 = Math.floor(me.z) + 7;
    for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    z = z0 + 1;
    me.z = me.prevZ = z;
  }
  const at = { x: me.pos.x + 10, y: me.pos.y };
  const tess: Entity = spawner(sim).spawn('villager', at.x, at.y, { z, prevZ: z, npc: { name: 'Tess', role: 'farmer', home: at, haunts: {}, locationId: 999, questId: null, stock: [] } });
  sim.state.weather.time = 0.5;
  const strike = (): void => { sim.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'damage', amount: 500, kind: 'cut' }], source: null, from: { x: me.pos.x - 1, y: me.pos.y }, aim: 'arms' }); };
  me.hp = 3;
  strike();
  sim.step();
  const down = (me.player?.downed ?? 0) > 0;
  let ran = false;
  let knelt = false;
  const said: string[] = [];
  let ticks = 0;
  for (; ticks < 900 && (me.player?.downed ?? 0) > 0; ticks++) {
    for (const ev of sim.step() as SimEvent[]) if (ev.type === 'say' && ev.speaker === tess.id) said.push(ev.text);
    ran ||= tess.ai?.tend?.job === 'rescue' && Math.hypot(tess.vel.x, tess.vel.y) > 1.5;
    knelt ||= tess.actor?.act?.stance === 'uplift';
  }
  check(`somebody near runs over, kneels and gets a fallen traveller up (${where})`, down && ran && knelt && (me.player?.downed ?? 1) === 0 && me.hp > 0 && ticks < 600, `${ticks} ticks, ${said.length} lines`);
  check(`they say so aloud, and expect thanks (${where})`, said.length >= 2 && me.player?.saved?.name === 'Tess' && thanksOwed((sim as never as { ctx: never }).ctx, tess, me) > 0);
  check(`the blow leaves a scar that shows (${where})`, me.player?.scars?.[0]?.part === 'arms' && storyOf({ ...me, severed: {} }).features.includes('wrapArms'));
  const ctx = (sim as unknown as { ctx: Parameters<typeof giveThanks>[0] }).ctx;
  const before = tess.ai?.feels?.[me.id] ?? 0;
  if (raised) {
    if (me.actor) me.actor.inventory = [{ id: CONTENT.rules.currency, count: 40 }];
    giveThanks(ctx, tess, me);
    check('thanked with silver, they like the traveller better', (tess.ai?.feels?.[me.id] ?? 0) > before && thanksOwed(ctx, tess, me) === 0);
  } else {
    if (me.player?.saved) me.player.saved.at -= (R.days * 24 + 1) * ticksPerHour(CONTENT);
    for (let i = 0; i < R.every + 1; i++) sim.step();
    check('never thanked, they hold it against them', (tess.ai?.feels?.[me.id] ?? 0) < before && thanksOwed(ctx, tess, me) === 0);
  }
  // Woken in a town: one of its people comes over and says who found them.
  if (me.player) me.player.saved = { place: 999, at: sim.state.tick };
  me.hp = me.maxHp;
  if (tess.ai) tess.ai.feels = {};
  tess.pos.x = tess.prev.x = me.pos.x + 9;
  said.length = 0;
  for (let i = 0; i < 400 && !said.some((l) => CONTENT.talk.after.rescue.found.some((f) => l.startsWith(f.slice(0, 8)))); i++) for (const ev of sim.step() as SimEvent[]) if (ev.type === 'say' && ev.speaker === tess.id) said.push(ev.text);
  check(`brought in to a town, one of its own comes over to say it was them (${where})`, me.player?.saved?.name === 'Tess' && said.length > 0 && Math.hypot(tess.pos.x - me.pos.x, tess.pos.y - me.pos.y) < 3, said.join(' | '));
}

if (failures()) throw new Error(`${failures()} rescue check(s) failed`);
console.log('all rescue checks passed');
