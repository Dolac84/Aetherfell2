// Where the full map stands: on the ground before you, leaning with it, made smaller where walls leave it no room; and what it shows of each realm
import type { MiniMapDef, ReadonlyTiles, ReadonlyVolume } from '../types';
import { CONTENT } from '../content';

export interface MapStand {
  /** Its middle, the ground's height there and rise a metre along x and y, and how much higher it hangs to clear a slope (m). */
  x: number;
  y: number;
  floor: number;
  lean: readonly [number, number];
  lift: number;
  /** Its size against the whole (1), so it fits between walls. */
  size: number;
}

/** The steepest ground it leans with, how far over and under your feet its ground is looked for (m), and the wall heights over your feet that leave it no room. */
const GROUND = { steep: 0.35, up: 1, down: 1.5, wall: [0.4, 1.2] } as const;
const ROUND = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)] as const);

type Tiles = Pick<ReadonlyTiles, 'ground' | 'waterLevel' | 'info' | 'blocked'>;
type Cells = Pick<ReadonlyVolume, 'floorBelow' | 'solidBetween'>;

/** Its middle's distance from you at a size. */
const ahead = (d: MiniMapDef, size: number): number => d.before.gap + d.radius * size;

export function flatStand(d: MiniMapDef, x: number, y: number, feet: number, yaw: number): MapStand {
  return { x: x + Math.cos(yaw) * ahead(d, 1), y: y + Math.sin(yaw) * ahead(d, 1), floor: feet, lean: [0, 0], lift: 0, size: 1 };
}

/** A wall (not a tree or a stone, which it stands round) at a spot. */
function walled(tiles: Tiles, cells: Cells, x: number, y: number, feet: number): boolean {
  if (tiles.blocked(x, y)) {
    const t = tiles.info(x, y);
    if (!t.sprite && tiles.ground(x, y) + t.height > feet + GROUND.wall[0]) return true;
  }
  return cells.solidBetween(x, y, feet + GROUND.wall[0], feet + GROUND.wall[1]);
}

/** Something solid between two points (names are not read through walls). */
export function screened(tiles: Tiles, cells: Cells, a: { x: number; y: number; z: number }, by: readonly [number, number, number]): boolean {
  const n = Math.ceil(Math.hypot(...by) / 0.3);
  for (let i = 1; i < n; i++) {
    const [x, y, z] = [a.x + (by[0] * i) / n, a.y + (by[1] * i) / n, a.z + (by[2] * i) / n];
    if (tiles.ground(x, y) > z || (tiles.blocked(x, y) && !tiles.info(x, y).sprite && tiles.ground(x, y) + tiles.info(x, y).height > z) || cells.solidBetween(x, y, z - 0.02, z + 0.02)) return true;
  }
  return false;
}

export function standBefore(tiles: Tiles, cells: Cells, d: MiniMapDef, x: number, y: number, feet: number, yaw: number): MapStand {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const free = (far: number, r: number): boolean => {
    for (let t = 0.3; t < far; t += 0.4) if (walled(tiles, cells, x + c * t, y + s * t, feet)) return false;
    for (const k of [0, 0.5, 1]) for (const [u, v] of ROUND) if (walled(tiles, cells, x + c * far + u * r * k, y + s * far + v * r * k, feet)) return false;
    return true;
  };
  let size = 1;
  while (size > d.before.least && !free(ahead(d, size), d.radius * size)) size = Math.max(d.before.least, size - 0.1);
  let far = ahead(d, size);
  while (far > 0 && !free(far, d.radius * size)) far = Math.max(0, far - 0.2);
  // Between walls too close for all of it: before you still, as far as the way is clear.
  if (far <= 0) for (far = ahead(d, size); far > 0 && !free(far, 0); ) far = Math.max(0, far - 0.2);
  const [mx, my] = [x + c * far, y + s * far];
  const R = d.radius * size;
  const high = (px: number, py: number): number => {
    const g = Math.max(tiles.ground(px, py), tiles.waterLevel(px, py), cells.floorBelow(px, py, feet + GROUND.up, feet - GROUND.down));
    return Math.max(feet - GROUND.down, Math.min(feet + GROUND.up, g));
  };
  const rim = ROUND.map(([u, v]) => high(mx + u * R, my + v * R));
  const slope = (i: 0 | 1): number => rim.reduce((n, h, j) => n + h * (ROUND[j]?.[i] ?? 0), 0) / (4 * R);
  const steep = Math.hypot(slope(0), slope(1));
  const k = steep > GROUND.steep ? GROUND.steep / steep : 1;
  const lean = [slope(0) * k, slope(1) * k] as const;
  // On the highest of it, so none of the ground stands up through the runes.
  const floor = Math.max(high(mx, my), ...rim.map((h, j) => h - R * ((ROUND[j]?.[0] ?? 0) * lean[0] + (ROUND[j]?.[1] ?? 0) * lean[1])));
  return { x: mx, y: my, floor, lean, lift: Math.max(0, steep * k * R + d.island.rim * 2 - d.height * size), size };
}

const dug = new WeakMap<MiniMapDef, MiniMapDef>();

/** The map as it is in a realm: the land, or the halls dug out of the rock under it. */
export function mapIn(d: MiniMapDef, realm: string): MiniMapDef {
  if ((CONTENT.realms[realm]?.ground ?? 'surface') === 'surface') return d;
  let b = dug.get(d);
  if (!b) {
    const { soil, glow, ...land } = d.below;
    dug.set(d, (b = { ...d, ...land, look: { ...d.look, soil, nightGlow: glow }, lights: { ...d.lights, share: 0 } }));
  }
  return b;
}

/** The same map at another size, as it stands (it shows the same land). */
export function fitted(d: MiniMapDef, k: number): MiniMapDef {
  if (k === 1) return d;
  const { look, island, runes, motes, marks, open, stream, sky } = d;
  return {
    ...d,
    radius: d.radius * k,
    height: d.height * k,
    up: d.up * k,
    down: d.down * k,
    look: { ...look, edgeWidth: look.edgeWidth * k },
    island: { ...island, depth: island.depth * k, rim: island.rim * k },
    runes: { ...runes, width: runes.width * k },
    motes: { ...motes, size: motes.size * k, height: motes.height * k },
    marks: { ...marks, beam: marks.beam * k, beamHeight: marks.beamHeight * k, orb: marks.orb * k, you: marks.you * k },
    open: { ...open, band: open.band * k },
    stream: { ...stream, spread: stream.spread * k, over: stream.over * k, twist: stream.twist * k },
    sky: { ...sky, gap: sky.gap * k, depth: sky.depth * k },
  };
}
