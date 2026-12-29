// MOSS: cave tiles carry glowing moss (surface ground none); whatever strikes or shakes it (steps, blows, thrown things, spells) sends a ring of light out, on the ground and on a 3D floor; bodies light it as they pass; soot and frost put it out
import { GLOW_MOSS } from '../src/content/glowMoss';
import { tileCode } from '../src/content/tiles';
import { MossRings, MOSS_SHADER, tileMoss } from '../src/render/gpu/gpuMoss';
import { FogStirs } from '../src/render/vfx/fogStirs';
import { shapeId } from '../src/content/shapes';
import { shapeByte } from '../src/types';
import { arena, check, failures, spawner, world } from './smokeKit';

check('cave floor and cave rock grow glowing moss', tileMoss(tileCode('caveFloor')) > 0.3 && tileMoss(tileCode('caveRock')) > 0.3);
check('grass, sand and plain flagstones grow none', ['grass', 'sand', 'flagstone'].every((t) => tileMoss(tileCode(t)) === 0));
const { sim, me } = world();
const rings = new MossRings();
const at = (i: number): number[] => Array.from(rings.list.subarray(i * 4, i * 4 + 4));
check('no rings before anyone steps', at(0)[3]! < -1e8);
rings.onEvent({ type: 'footstep', entity: me.id, x: me.pos.x + 0.2, y: me.pos.y, surface: 'rock' }, sim.state, 5);
check('a footstep starts a ring at the foot, at the height the walker stands', at(0)[0] === Math.fround(me.pos.x + 0.2) && at(0)[2] === Math.fround(me.z) && at(0)[3] === 5);
me.z += 4; // as if on a 3D floor above
rings.onEvent({ type: 'footstep', entity: me.id, x: me.pos.x, y: me.pos.y, surface: 'planks' }, sim.state, 6);
check('on a 3D floor the ring starts up there, not on the ground below', at(1)[2] === Math.fround(me.z));
const newest = (): { x: number; z: number; t: number; pow: number } => { let b = 0; for (let i = 0; i < GLOW_MOSS.rings; i++) if (at(i)[3]! > at(b)[3]!) b = i; return { x: at(b)[0]!, z: at(b)[2]!, t: at(b)[3]!, pow: rings.felt.power[b]! }; };
rings.onEvent({ type: 'land', entity: me.id, speed: 14 }, sim.state, 7);
check('a hard landing sends a stronger ring than a step', newest().t === 7 && newest().pow > 2, newest().pow.toFixed(2));
rings.onEvent({ type: 'impact', entity: 999999, x: 5, y: 6, z: 1.5, strength: 0.6 }, sim.state, 8);
check('a thrown thing striking the floor or a wall sends one from where it struck', newest().t === 8 && newest().x === 5 && newest().z === 1.5);
rings.onEvent({ type: 'tileBroken', x: 9, y: 9, tile: 1 }, sim.state, 9, { x: 9, y: 9 }, { ground: () => 3 });
check('one with no height of its own starts on the ground there', newest().t === 9 && newest().x === 9.5 && newest().z === 3);
rings.onEvent({ type: 'footstep', entity: me.id, x: 500, y: 500, surface: 'rock' }, sim.state, 9.5, { x: 9, y: 9 });
check('steps far out of sight take no ring from near ones', newest().t === 9);
const strong = new MossRings();
strong.add(1, 1, 1, 20, 3);
for (let i = 0; i < GLOW_MOSS.rings + 6; i++) strong.add(0, 0, 0, 20.1 + i * 0.01, 1);
check('a crowd of steps never puts out a blast', Array.from(strong.felt.power).includes(3));
rings.onEvent({ type: 'notice', player: me.id, text: '' }, sim.state, 30);
check('other events start no ring', newest().t < 30);
// Real play, on the ground and up on a 3D floor: a crate thrown down is felt where it lands.
for (const up of [0, 3]) {
  arena(sim, me);
  const top = sim.tiles.ground(18003, 18000) + up;
  if (up) for (let j = -2; j <= 2; j++) for (let i = 1; i <= 6; i++) sim.state.volume.set(18000 + i, 18000 + j, Math.floor(top) - 1, shapeByte(shapeId('cube'), 0), tileCode('caveRock'));
  const floor = up ? Math.floor(top) : top;
  const c = spawner(sim).spawn('crate', 18003.5, 18000.5, { z: floor + 5, prevZ: floor + 5 });
  const felt = new MossRings();
  for (let i = 0; i < 40; i++) for (const e of sim.step()) if ('entity' in e && e.entity === c.id) felt.onEvent(e, sim.state, i);
  const k = felt.felt.power.findIndex((p) => p > 0);
  check(`a crate falling on ${up ? 'a 3D floor' : 'the ground'} sends a ring from there`, k >= 0 && Math.abs(felt.list[k * 4 + 2]! - floor) < 1.2, k >= 0 ? `${felt.list[k * 4 + 2]!.toFixed(2)} over ${floor.toFixed(2)}` : 'none');
}
const stirs = new FogStirs();
const body = { id: 1, x: 2, y: 3, z: 7, vx: 3, vy: 0, radius: 0.35 };
stirs.collect([body], { ground: () => 0 } as never, null, 0);
rings.brush(stirs.gusts);
check('a body going by lights the moss beside it, at its own height', rings.felt.touches === 1 && rings.felt.touch[0] === 2 && rings.felt.touch[2]! >= 7);
stirs.collect([{ ...body, vx: 0 }], { ground: () => 0 } as never, null, 0);
rings.brush(stirs.gusts);
check('and it goes dark again when nothing moves', rings.felt.touches === 0);
const rat = spawner(sim).spawn('caveRat', me.pos.x + 3, me.pos.y);
const paws = new MossRings();
const eye = { x: me.pos.x, y: me.pos.y };
for (let i = 0; i <= 40; i++) paws.walk([{ id: rat.id, x: 1 + i * 0.05, y: 2, z: 3, vx: 1, vy: 0, radius: 0.3 }].map((b) => ({ ...b, x: eye.x + b.x, y: eye.y })), sim.state, eye, i * 0.05);
check('a creature walking by sends rings from its own steps', Array.from(paws.felt.power).filter((p) => p > 0).length === 2, `${Array.from(paws.felt.power).filter((p) => p > 0).length} in 2 m`);
check('soot, frost and snow put it out', ['soot', 'frost', 'snow', 'fire'].every((k) => (GLOW_MOSS.dead[k] ?? 0) > 0.5) && MOSS_SHADER.includes('mossAlive'));
check('the moss shader reads each tile\'s moss and the rings', MOSS_SHADER.includes('surfMossOf(mat)') && MOSS_SHADER.includes('uMossRing'));
failures();
