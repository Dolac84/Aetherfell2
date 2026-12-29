// Body states as data: gliding, climbing, swimming, jumping and casting (left hand) show on any body that does them, player or not, on ground and on a 3D cell; cloth and hair move in the air
import { CONTENT } from '../src/content';
import { ArtSprites } from '../src/render/entities/artSprites';
import { artPaintBudget, assemble, poseSolids, solidBox } from '../src/render/entities/assembler';
import { bodyCues } from '../src/render/entities/bodyCues';
import { shapeByte, type ArtDef, type Entity, type ReadonlyTiles, type SpellId } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { check, run, spawner, world } from './smokeKit';

const { sim, me } = world();
const { spawn } = spawner(sim);
artPaintBudget(1e9);
const art = new ArtSprites();
const wind = { x: 0, y: 0 };
const dry = { tiles: { waterLevel: () => -1e9, ground: () => 0 } as unknown as ReadonlyTiles, wind };
const wet = { tiles: { waterLevel: () => 1e9, ground: () => -1e9 } as unknown as ReadonlyTiles, wind };
const picture = (e: Entity, t = 0, w: typeof dry = dry) => {
  const id = CONTENT.things[e.def]?.sprite as string;
  return art.pick(e, id, CONTENT.art[id] as ArtDef, { dir: 2 }, t, w).sprite;
};

for (const who of ['player', 'villager'] as const) {
  const e = who === 'player' ? me : spawn('villager', me.pos.x + 4, me.pos.y, {});
  if (e.ai) e.ai.think = 1e9;
  const a = e.actor!;
  e.vel.x = e.vel.y = e.vz = 0;
  a.onGround = true;
  const idle = picture(e);
  const pics = new Map<string, unknown>();
  // Each state shows, from the body's own state alone (what a guest sees of it too).
  if (e.player) {
    e.player.gliding = true;
    a.onGround = false;
    pics.set('glide', picture(e, 1));
    e.player.gliding = false;
    e.player.climbing = true;
    pics.set('climb', picture(e, 2));
    e.player.climbing = false;
  }
  a.onGround = true;
  e.vel.x = 1.2;
  pics.set('swim', picture(e, 3, wet));
  e.vel.x = 0;
  pics.set('tread', picture(e, 4, wet));
  a.onGround = false;
  e.vz = 4;
  picture(e, 5);
  pics.set('jump', picture(e, 5.5));
  e.vz = -6;
  pics.set('fall', picture(e, 5.6));
  a.onGround = true;
  e.vz = 0;
  a.sheet.channel = { spell: 'spark' as SpellId, t: 0 };
  pics.set('cast', picture(e, 6));
  e.vel.x = 1.4;
  pics.set('castWalk', picture(e, 6.1));
  a.sheet.channel = undefined;
  e.vel.x = 0;
  const all = [idle, ...pics.values()];
  check(`a ${who} shows every body state its own way (${[...pics.keys()].join(', ')})`, new Set(all).size === all.length);
  // Cloth and hair: a strong wind gives a different picture than still air.
  const calm = picture(e, 7);
  wind.x = 6;
  const blown = picture(e, 7);
  wind.x = 0;
  check(`a ${who}'s hair and clothes move in the wind`, calm !== blown);
}

// A wolf has no arms or legs that take part, so it never lies down to swim like a person.
{
  const w = spawn('wolf', me.pos.x - 4, me.pos.y, {});
  w.vel.x = 1;
  const id = CONTENT.things[w.def]?.sprite as string;
  const dryPic = art.pick(w, id, CONTENT.art[id] as ArtDef, { dir: 2 }, 8.3, dry).sprite;
  const wetPic = art.pick(w, id, CONTENT.art[id] as ArtDef, { dir: 2 }, 8.3, wet).sprite;
  check('a four-legged beast keeps its own walk in deep water (no person poses forced on it)', dryPic === wetPic);
}

// In the air from the sim itself, on open ground and on a 3D floor: standing is not jumping, a drop is.
for (const onCell of [false, true]) {
  const x = Math.floor(me.pos.x);
  const y = Math.floor(me.pos.y);
  let fz = sim.tiles.ground(x, y);
  if (onCell) {
    const z0 = Math.floor(fz) + 3;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) sim.state.volume.set(x + i, y + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    fz = z0 + 1;
  }
  me.z = me.prevZ = fz + 0.01;
  me.vz = 0;
  run(sim, 20);
  const standing = bodyCues(me, dry, 1).has('airborne');
  me.z = me.prevZ = fz + 4;
  run(sim, 4);
  const falling = bodyCues(me, dry, 1).has('airborne');
  check(`standing ${onCell ? 'on a 3D floor' : 'on the ground'} is not a jump, dropping from above is`, !standing && falling, `${standing} ${falling}`);
}

// Whoever kneels, sits, crouches or sleeps is down on the ground, whatever their size: none hover, none sink in.
for (const who of ['villager', 'child']) {
  const id = CONTENT.things[who]?.sprite as string;
  const asm = assemble(id, CONTENT.art[id] as ArtDef, 0);
  const off = Object.entries(CONTENT.postures).filter(([, p]) => p.drive === 'time' && !p.over && !p.hangs && (p.rise?.[0] ?? 0) <= -0.3 && !p.when.includes('swimming'))
    .map(([pose]) => [pose, solidBox(poseSolids(asm, pose, 0)).min[1]] as const).filter(([, low]) => Math.abs(low) > 0.03);
  check(`a ${who} who is down rests on the ground`, off.length === 0, off.map(([pose, low]) => `${pose} ${low.toFixed(2)}`).join(', '));
}
