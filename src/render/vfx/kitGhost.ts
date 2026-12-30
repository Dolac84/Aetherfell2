// Ghosts of building pieces held in the hands, in faint motes laid again and again so they follow the view (sim/rpg/pieces keeps the aim): the cell in its own shape and turn, paving or thing spot, or a kit's whole outline (and a rising kit's); red where it cannot go
import type { SimState } from '../../types';
import { shapeByte } from '../../types';
import { SHAPE_CUBE, insideShape, shapeId } from '../../content/shapes';
import { CONTENT } from '../../content';
import { fx } from './particleKinds';
import type { MoteSink } from './thingEmitters';

/** Metres: gap between motes on a kit's outline, height of its corner posts, how far off a ghost is drawn; seconds between lays (each lay lives `pieceGhost`'s life). */
const GHOST = { gap: 0.5, post: 2.6, range: 60, every: 0.07 } as const;

let wait = 0;

type Look = ReturnType<typeof fx>;

export function emitKitGhosts(out: MoteSink, state: SimState, camX: number, camY: number, dt: number): void {
  wait -= dt;
  if (wait > 0) return;
  wait = GHOST.every;
  for (const id of Object.values(state.players)) {
    const e = state.entities.get(id);
    const g = e?.actor?.raising;
    if (g && e && Math.hypot(e.pos.x - camX, e.pos.y - camY) < GHOST.range) kitGhost(out, fx('pieceGhost'), g.x0, g.y0, g.x1 + 1, g.y1 + 1, g.z + 0.05);
    const aim = e?.actor?.aim;
    const made = aim ? CONTENT.recipes[aim.recipe]?.makes : undefined;
    if (!e || e.dead || !aim || !made || Math.hypot(e.pos.x - camX, e.pos.y - camY) > GHOST.range) continue;
    const look = fx(aim.ok ? 'pieceGhost' : 'pieceGhostBad');
    if (aim.x1 !== undefined && aim.y1 !== undefined) kitGhost(out, look, aim.x, aim.y, aim.x1 + 1, aim.y1 + 1, e.z + 0.05);
    else if (made.thing) thingGhost(out, look, aim, aim.turn ?? 0);
    else if (made.ground) cellGhost(out, look, aim, 0, 0.06);
    else {
      const shape = shapeId(made.shape ?? 'cube');
      if (shape === SHAPE_CUBE) cellGhost(out, look, aim, made.tall ?? 1, 0);
      else for (let k = 0; k < (made.tall ?? 1); k++) shapeGhost(out, look, aim.x, aim.y, aim.z + k, shapeByte(shape, aim.turn ?? 0));
    }
  }
}

/** A kit's ground as a ring of motes with posts at the corners. */
function kitGhost(out: MoteSink, look: Look, x0: number, y0: number, x1: number, y1: number, z: number): void {
  const edge = (ax: number, ay: number, bx: number, by: number): void => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / GHOST.gap));
    for (let i = 0; i <= n; i++) out.one(look, ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, z, 0, 0, 0);
  };
  edge(x0, y0, x1, y0);
  edge(x1, y0, x1, y1);
  edge(x1, y1, x0, y1);
  edge(x0, y1, x0, y0);
  for (const [cx, cy] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) for (let h = GHOST.gap; h <= GHOST.post; h += GHOST.gap) out.one(look, cx, cy, z + h, 0, 0, 0);
}

/** A thing's footing: a square on the floor and a short line out of its front (the way it will face). */
function thingGhost(out: MoteSink, look: Look, c: { x: number; y: number; z: number }, turn: number): void {
  cellGhost(out, look, c, 0, 0.06);
  const a = (turn - 1) * (Math.PI / 2);
  for (let t = 0; t <= 0.5; t += 0.125) out.one(look, c.x + 0.5 + Math.cos(a) * t, c.y + 0.5 + Math.sin(a) * t, c.z + 0.3, 0, 0, 0);
}

/** A box's edges in motes a quarter metre apart: the cell to be laid (`tall` cells high), or a flat square for paving and a thing's footing. */
function cellGhost(out: MoteSink, look: Look, c: { x: number; y: number; z: number }, tall: number, lift: number): void {
  const step = 0.25;
  const z0 = c.z + lift;
  const zs = tall > 0 ? [z0, z0 + tall] : [z0];
  for (const z of zs) {
    for (let t = 0; t < 1; t += step) {
      out.one(look, c.x + t, c.y, z, 0, 0, 0);
      out.one(look, c.x + 1, c.y + t, z, 0, 0, 0);
      out.one(look, c.x + 1 - t, c.y + 1, z, 0, 0, 0);
      out.one(look, c.x, c.y + 1 - t, z, 0, 0, 0);
    }
  }
  for (let h = step; h < tall; h += step) for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) out.one(look, c.x + x, c.y + y, z0 + h, 0, 0, 0);
}

/** Samples a shape a fifth of a metre apart for each cell it fills. */
const FIFTH = [0.1, 0.3, 0.5, 0.7, 0.9] as const;

/** A shaped cell (stair, ramp, panel…) as motes over its own surface, turned as it will be laid, so you see which way it climbs or faces. */
function shapeGhost(out: MoteSink, look: Look, x: number, y: number, z: number, byte: number): void {
  const n = FIFTH.length;
  const inside = (i: number, j: number, k: number): boolean => i >= 0 && j >= 0 && k >= 0 && i < n && j < n && k < n && insideShape(byte, FIFTH[i] ?? 0, FIFTH[j] ?? 0, FIFTH[k] ?? 0);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    if (!inside(i, j, k)) continue;
    if (inside(i - 1, j, k) && inside(i + 1, j, k) && inside(i, j - 1, k) && inside(i, j + 1, k) && inside(i, j, k - 1) && inside(i, j, k + 1)) continue;
    out.one(look, x + (FIFTH[i] ?? 0), y + (FIFTH[j] ?? 0), z + (FIFTH[k] ?? 0), 0, 0, 0);
  }
}
