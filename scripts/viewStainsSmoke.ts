// VIEW STAINS: your blows leave blood (on what bleeds) or grime on the held blade, thickest at the tip; rain under the sky and water wash it off
import { CONTENT, itemDef, thingDef } from '../src/content';
import { heldSprite, alongOf, VIEW_ART } from '../src/render/entities/spriteWarp';
import { ViewStains } from '../src/render/entities/viewStains';
import { check, failures, spawner, world } from './smokeKit';

const { sim, me } = world();
const axe = 'gear:axe:iron:common';
if (me.actor) me.actor.weapon = axe;
const st = sim.state;
const { spawn } = spawner(sim);
const deer = spawn('deer', me.pos.x + 1, me.pos.y, {});
const still = Object.keys(CONTENT.things).find((k) => !thingDef(CONTENT, k).bleeds && thingDef(CONTENT, k).body.solid) ?? '';
const post = spawn(still, me.pos.x - 1, me.pos.y, {});
const hit = (target: number, killed = false) => ({ type: 'hit', target, source: me.id, damage: 10, blocked: false, parried: false, x: 0, y: 0, z: 0, dir: 'left', killed } as const);

const s = new ViewStains();
const clean = heldSprite(axe, itemDef(CONTENT, axe));
check('a clean axe shows clean', s.sprite(axe, clean) === clean);
s.onEvent(hit(deer.id), st, me.id);
const [b1] = s.shown(axe);
s.onEvent(hit(deer.id, true), st, me.id);
const [b2, g2] = s.shown(axe);
check('a blow that lands on something that bleeds leaves blood on the blade, a kill more', b1 > 0 && b2 > b1 && g2 === 0, `${b1} then ${b2}`);
const dirty = s.sprite(axe, heldSprite(axe, itemDef(CONTENT, axe)));
let grip = 0;
let near = 0;
let tip = 0;
const span = clean.tipLen - clean.hold;
for (let y = 0; y < VIEW_ART; y++) for (let x = 0; x < VIEW_ART; x++) {
  const i = y * VIEW_ART + x;
  if (dirty.px[i] === clean.px[i]) continue;
  const t = (alongOf(x, y) - clean.hold) / span;
  if (t <= 0) grip++;
  else if (t < 0.5) near++;
  else tip++;
}
check('  ... only past the hand, thickest toward the tip', grip === 0 && tip > near && tip > 0, `grip ${grip}, near half ${near}, far half ${tip}`);
s.step(axe, 5, false, false);
check('  ... and it stays on in dry weather and under a roof', s.shown(axe)[0] === b2);
for (let i = 0; i < 60; i++) s.step(axe, 1, true, false);
check('  ... rain under the open sky washes it off within a minute', s.shown(axe)[0] === 0);
s.onEvent(hit(deer.id, true), st, me.id);
s.step(axe, 2, false, true);
check('  ... water washes it off in a moment', s.shown(axe)[0] === 0);
s.onEvent(hit(post.id), st, me.id);
check(`a blow on what doesn't bleed (${still}) leaves grime, not blood`, s.shown(axe)[0] === 0 && s.shown(axe)[1] > 0);
const g0 = s.shown(axe)[1];
s.onEvent({ type: 'strike', source: me.id, x: 0, y: 0, z: 0, tile: 0, material: 'earth', weapon: 'cut', power: 1, recoil: false }, st, me.id);
s.onEvent({ type: 'strike', source: me.id, x: 0, y: 0, z: 0, tile: 0, material: 'earth', weapon: 'cut', power: 1, recoil: false }, st, me.id);
check('driving the blade into earth dirties it', s.shown(axe)[1] > g0);
const before = s.shown(axe)[1];
s.onEvent({ type: 'strike', source: me.id, x: 0, y: 0, z: 0, tile: 0, material: 'stone', weapon: 'cut', power: 1, recoil: false }, st, me.id);
check('  ... striking stone does not', s.shown(axe)[1] === before);
if (failures()) throw new Error(`${failures()} view stain check(s) failed`);
console.log('all view stain checks passed');
