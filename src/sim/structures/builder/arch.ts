// The arch and wall forms (gateways, ramparts) and the decay that turns any structure into a ruin
import { ARCH, type Info, type Mats, PARAPET, Placer, SLAB, STAIR_FINE, hash2, outward, plinth } from './placer';
import type { Rng, StructureDef } from '../../../types';
import { formRoll, wallRise } from '../../buildRolls';
import { shapeId } from '../../../content/shapes';
import { tileCode } from '../../../content/tiles';

/** A battlement cell: merlons (whole blocks) and crenels (a low parapet on the edge facing `turns`) in turn. */
function merlon(p: Placer, lx: number, ly: number, lz: number, n: number, turns: number, mat: number): void {
  if (n % 2 === 0) p.cube(lx, ly, lz, mat);
  else p.put(lx, ly, lz, PARAPET, turns, mat);
}


/** A passage through a pair of thick piers with an arched ceiling, and a walkway over the top. */
export function buildArch(def: StructureDef, p: Placer, rng: Rng, m: { wall: number; floor: number; roof: number; base: number }): Info {
  const { W, D } = p;
  const pier = def.pier ?? 2;
  const H = formRoll(def, rng, W, D);
  for (let ly = 0; ly < D; ly++) {
    for (let lx = 0; lx < W; lx++) {
      const inPier = lx < pier || lx >= W - pier;
      if (inPier) {
        plinth(p, lx, ly, -1, m.base);
        for (let lz = 0; lz <= H; lz++) p.cube(lx, ly, lz, m.wall);
        continue;
      }
      p.put(lx, ly, -1, SLAB, 0, m.floor);
      p.cube(lx, ly, H, m.wall);
      // A round arch springing from each pier (two halves meet in a full round over a two-metre opening).
      if (lx === pier) p.put(lx, ly, H - 1, ARCH, 0, m.wall);
      if (lx === W - pier - 1) p.put(lx, ly, H - 1, ARCH, 2, m.wall);
    }
  }
  let stairs: Info['stairs'] = null;
  let height = H + 1;
  // A gate across the opening one row in from the front (a portcullis, say), built in its open shape.
  const door = def.leaf && def.materials.door?.length ? tileCode(def.materials.door[rng.int(def.materials.door.length)] ?? 'door') : 0;
  if (door && def.leaf) {
    const leaf = shapeId(def.leaf);
    const top = shapeId(def.leafTop ?? def.leaf);
    for (let lx = pier; lx < W - pier; lx++) {
      for (let lz = 0; lz < H; lz++) if (lz < H - 1 || (lx !== pier && lx !== W - pier - 1)) p.put(lx, 1, lz, lz === H - 2 || lz === H - 1 ? top : leaf, 0, door);
    }
  }
  if (def.deck) {
    // Battlements along the front and back (the long edges); the walkway runs on along its length, onto a wall either side.
    for (let lx = 0; lx < W; lx++) {
      merlon(p, lx, 0, H + 1, lx, 0, m.wall);
      merlon(p, lx, D - 1, H + 1, lx, 2, m.wall);
    }
    const sy = Math.floor(D / 2);
    const rise = def.stairs === false ? 0 : H + 1;
    for (let i = 0; i < rise; i++) {
      const lx = -rise + i;
      p.put(lx, sy, i, STAIR_FINE, 0, m.floor);
      for (let lz = 0; lz < i; lz++) p.cube(lx, sy, lz, m.floor);
    }
    if (rise > 0) stairs = { x: -rise, y: sy, z: 0 };
    height = H + 2;
  }
  // The "door" of an arch is its middle, facing the front.
  return { storeys: 1, doorX: Math.floor(W / 2), stairs, height, stairRows: null, floors: 0 };
}

/**
 * A rampart: a thick wall with a walkway on top, merlons along the outer edge (local y 0) and, if asked, a stair up the inner
 * side. With `rise` it is a tower on the wall: as high again as that, the walkway running through it at walk level under a
 * roof held by the outer wall and two inner corners (open at both ends and inward, so a wall meeting it from any side walks
 * on in), merlons all round its top.
 */
export function buildWall(def: StructureDef, p: Placer, rng: Rng, m: Mats): Info {
  const { W, D } = p;
  const H = formRoll(def, rng, W, D);
  const rise = wallRise(def, rng);
  const thick = def.stairs ? D - 1 : D;
  const top = H + rise;
  for (let lx = 0; lx < W; lx++) {
    for (let ly = 0; ly < thick; ly++) {
      plinth(p, lx, ly, -1, m.base);
      for (let lz = 0; lz < H - 1; lz++) p.cube(lx, ly, lz, m.wall);
      p.cube(lx, ly, H - 1, ly === 0 ? m.wall : m.floor);
      if (rise === 0) {
        if (ly === 0) merlon(p, lx, ly, H, lx, 0, m.trim);
        continue;
      }
      const pillar = ly === 0 || ((lx === 0 || lx === W - 1) && ly === thick - 1);
      for (let lz = pillar ? H : H + 3; lz < top; lz++) p.cube(lx, ly, lz, m.wall);
      if (lx === 0 || ly === 0 || lx === W - 1 || ly === thick - 1) merlon(p, lx, ly, top, lx + ly, outward(lx, ly, W, thick), m.trim);
    }
  }
  let stairs: Info['stairs'] = null;
  if (def.stairs && W > H + 3) {
    // A flight of half-metre steps climbing along the inner face, ending level with the walkway.
    const sy = D - 1;
    for (let i = 0; i < H; i++) {
      const lx = 1 + i;
      p.put(lx, sy, i, STAIR_FINE, 0, m.floor);
      plinth(p, lx, sy, i - 1, m.base);
    }
    stairs = { x: 1, y: sy, z: 0 };
  }
  return { storeys: 1, doorX: Math.floor(W / 2), stairs, height: (rise > 0 ? top : H) + 1, stairRows: null, floors: 0 };
}

/** Lets time knock the top off: roofs go first, then walls to uneven heights, with a few holes. */
export function decay(p: Placer, amount: number, seed: number, height: number): void {
  const a = Math.min(1, Math.max(0, amount));
  for (const [k, c] of [...p.cells]) {
    const col = hash2(c.lx, c.ly, seed);
    // How tall this column still stands (column noise, smoothed a little by neighbours).
    const smooth = (col + hash2(c.lx >> 1, c.ly >> 1, seed + 1)) / 2;
    const standing = height * (1 - a * (0.25 + 0.75 * smooth));
    if (c.lz >= standing && c.lz > 0) {
      p.cells.delete(k);
      continue;
    }
    if (c.lz > 1 && hash2(c.lx * 3 + c.lz, c.ly, seed + 2) < a * 0.12) p.cells.delete(k);
  }
}
