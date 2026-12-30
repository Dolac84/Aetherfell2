// Traced room sound checks: open ground is dry, walls on the ground and a roofed 3D-cell room close in and ring, the deep is shut in, walls muffle
import { Tile } from '../src/types';
import { Acoustics, type Space } from '../src/audio/acoustics';
import { hear, openness } from '../src/audio/soundPaths';
import { CUBE, STONE, check, failures, flatten, gz, world } from './matterKit';

const { sim, me } = world();
const X = 7000;
const Y = 7000;
const at = (x: number, y: number): void => {
  me.pos.x = x + 0.5;
  me.pos.y = y + 0.5;
  me.z = sim.tiles.ground(me.pos.x, me.pos.y);
};

const probe = (closed: boolean): Space => {
  const a = new Acoustics();
  a.update(0, me.pos.x, me.pos.y, me.z, sim.matter, closed);
  return a.space();
};
const brief = (s: Space): string => JSON.stringify({ enclosed: s.enclosed, size: s.size, t60: s.t60, early: s.early.length });

flatten(sim, X, Y, 45, Tile.Flagstone);
at(X, Y);
const open = probe(false);
check('open ground has little echo', open.enclosed < 0.3 && open.t60 < 0.5, brief(open));
check('the same spot below the world counts as shut in', probe(true).enclosed > 0.9);
const g0 = sim.tiles.ground(X + 0.5, Y + 0.5);
check('a sound across open ground reaches the ear clear', openness(sim.matter, X + 0.5, Y + 0.5, g0, X + 8.5, Y + 0.5, sim.tiles.ground(X + 8.5, Y + 0.5)) === 1);

// A ring of ground walls, no roof: walled in around, open above.
const R = 4;
for (let i = -R; i <= R; i++) for (const [x, y] of [[X + i, Y - R], [X + i, Y + R], [X - R, Y + i], [X + R, Y + i]] as const) sim.tiles.setKind(x, y, Tile.StoneWall);
const yard = probe(false);
check('a walled yard on the ground echoes some, a small space', yard.enclosed > 0.1 && yard.enclosed < 0.8 && yard.size < 12, brief(yard));
check('the yard walls give early echoes from where they stand', yard.early.length >= 4 && yard.early.every((e) => e.delay < 0.06), brief(yard));
const behind = openness(sim.matter, X + 0.5, Y + 0.5, g0, X + 9.5, Y + 0.5, sim.tiles.ground(X + 9.5, Y + 0.5));
check('a sound outside the yard wall is muffled, not cut off', behind < 1 && behind >= 0, `${behind}`);

// A roofed stone room of 3D cells elsewhere.
const X2 = X + 20;
const z = gz(sim, X2, Y);
for (let j = -3; j <= 3; j++) {
  for (let i = -3; i <= 3; i++) {
    const edge = Math.abs(i) === 3 || Math.abs(j) === 3;
    for (let k = 0; k < 4; k++) if (edge || k === 3) sim.state.volume.set(X2 + i, Y + j, z + k, CUBE, STONE);
  }
}
at(X2, Y);
const room = probe(false);
check('a roofed room of 3D cells is shut in, small and rings longer than the yard', room.enclosed > 0.9 && room.size < 5 && room.t60 > yard.t60 && room.t60 < 3, brief(room));
check('a sound outside the 3D-cell room is muffled', openness(sim.matter, X2 + 0.5, Y + 0.5, z, X2 + 8.5, Y + 0.5, sim.tiles.ground(X2 + 8.5, Y + 0.5), room.points) < 0.5);

// A shut stone hut with one doorway: a sound inside is heard from the door, its lows through the wall.
const X3 = X + 40;
flatten(sim, X3, Y, 12, Tile.Flagstone);
for (let i = -3; i <= 3; i++) for (const [x, y] of [[X3 + i, Y - 3], [X3 + i, Y + 3], [X3 - 3, Y + i], [X3 + 3, Y + i]] as const) if (!(x === X3 + 3 && y === Y)) sim.tiles.setKind(x, y, Tile.StoneWall);
const g3 = sim.tiles.ground(X3 + 0.5, Y + 0.5);
const hut = hear(sim.matter, X3 + 6.5, Y - 6.5, g3, X3 + 0.5, Y + 0.5, g3);
check('a sound in a hut is heard from its doorway', !!hut.from && hut.gain > 0.2 && Math.abs(hut.from.x - (X3 + 3.5)) < 2.5 && Math.abs(hut.from.y - (Y + 0.5)) < 2.5, JSON.stringify(hut));

if (failures()) throw new Error(`${failures()} room check(s) failed`);
