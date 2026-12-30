// Where a craft's hull is and what it would touch: spots aboard in the world, the bottom and walls round its keel, and the water a boat can be launched on
import type { CraftDef, Entity, FloatDef, SimContext, Vec2 } from '../types';
import { turned, turnOf } from '../types';

/** A point in craft metres (x forward, y across from the box corner) -> the world. */
export function aboard(e: Pick<Entity, 'pos' | 'angle'>, cd: CraftDef, x: number, y: number): { x: number; y: number } {
  const c = Math.cos(e.angle);
  const s = Math.sin(e.angle);
  const dx = x - cd.pivot[0];
  const dy = y - cd.pivot[1];
  return { x: e.pos.x + dx * c - dy * s, y: e.pos.y + dx * s + dy * c };
}

/** A point in craft metres, `z` over its keel, as the craft lies now (leaning, going down) -> the world. */
export function fittedAt(e: Pick<Entity, 'pos' | 'angle' | 'z' | 'craft'>, cd: CraftDef, x: number, y: number, z: number): { x: number; y: number; z: number } {
  const p = turned(turnOf(e.angle, ...(e.craft?.tilt ?? [])), x - cd.pivot[0], y - cd.pivot[1], z);
  return { x: e.pos.x + p.x, y: e.pos.y + p.y, z: e.z + p.z };
}

/** Metres from a spot to the hull seen from above (0: over it). */
export function offHull(e: Entity, cd: CraftDef, x: number, y: number): number {
  const k = cd.float?.keel ?? [0, 0, cd.size[0], cd.size[1]];
  const [c, s] = [Math.cos(e.angle), Math.sin(e.angle)];
  const u = cd.pivot[0] + (x - e.pos.x) * c + (y - e.pos.y) * s;
  const v = cd.pivot[1] - (x - e.pos.x) * s + (y - e.pos.y) * c;
  return Math.hypot(Math.max(k[0] - u, 0, u - k[2]), Math.max(k[1] - v, 0, v - k[3]));
}

export interface Touch {
  /** The highest bottom under the hull, and whether something it cannot ride over (a pier, a wall, ice) is in the way. */
  g: number;
  hard: boolean;
  ice: boolean;
  x: number;
  y: number;
}

/** What the hull would touch, were it at (x, y) turned to `yaw` with its keel at `z`: read every metre round its edge. */
export function touch(ctx: SimContext, cd: CraftDef, f: FloatDef, x: number, y: number, yaw: number, z: number): Touch {
  const { tiles, state } = ctx;
  const at = { pos: { x, y }, angle: yaw };
  const [x0, y0, x1, y1] = f.keel;
  const nx = Math.ceil(x1 - x0);
  const ny = Math.ceil(y1 - y0);
  const t: Touch = { g: -Infinity, hard: false, ice: false, x, y };
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= ny; j += i === 0 || i === nx ? 1 : ny) {
      const p = aboard(at, cd, x0 + ((x1 - x0) * i) / nx, y0 + ((y1 - y0) * j) / ny);
      const info = tiles.info(p.x, p.y);
      const ice = info.level && !info.liquid;
      const g = ice ? tiles.waterLevel(p.x, p.y) : tiles.ground(p.x, p.y);
      const hard = ice || tiles.blocked(p.x, p.y) || state.volume.rawSolid(p.x, p.y, z + 0.2, z + cd.size[2]);
      if ((hard && !t.hard) || (g > t.g && !t.hard)) {
        t.x = p.x;
        t.y = p.y;
      }
      t.hard ||= hard;
      t.ice ||= ice;
      t.g = Math.max(t.g, g);
    }
  }
  return t;
}

/** Water ahead of someone that a boat of this kind can be let down on: its middle, turned `turn` quarters from the way they face. Null: nowhere within reach. */
export function launchSpot(ctx: SimContext, by: Entity, cd: CraftDef, turn: number): { x: number; y: number; z: number; yaw: number } | null {
  const f = cd.float;
  if (!f) return null;
  const yaw = by.angle + turn * (Math.PI / 2);
  const half = (turn & 1 ? f.keel[3] - f.keel[1] : f.keel[2] - f.keel[0]) / 2;
  for (let d = half + 0.8; d <= half + 5; d += 0.6) {
    const x = by.pos.x + Math.cos(by.angle) * d;
    const y = by.pos.y + Math.sin(by.angle) * d;
    const lvl = ctx.tiles.waterLevel(x, y);
    if (!(ctx.tiles.ground(x, y) < lvl)) continue;
    const z = lvl - f.draught;
    if (roomFor(ctx, cd, f, x, y, yaw, z)) return { x, y, z, yaw };
  }
  return null;
}

/** Whether a hull lies there free of walls, piers, ice and the bottom. */
export function roomFor(ctx: SimContext, cd: CraftDef, f: FloatDef, x: number, y: number, yaw: number, z: number): boolean {
  const t = touch(ctx, cd, f, x, y, yaw, z);
  return !t.hard && t.g + cd.clearance <= z;
}

/** Water left between a pier's edge and the hull lying at it. */
const GAP = 0.4;
const turnTo = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Where a boat lies at a post: side on to the pier's edge (the post faces the pier, the water is behind it), her bow the
 * way it points already, the post somewhere along her side as near `from` as she can lie. Null: no room or water.
 */
export function berthAt(ctx: SimContext, post: { pos: Vec2; angle: number }, heading: number, cd: CraftDef, z: number, from: Vec2): { x: number; y: number; yaw: number } | null {
  const f = cd.float;
  if (!f) return null;
  const out = post.angle + Math.PI;
  const [wx, wy] = [Math.cos(out), Math.sin(out)];
  const side = turnTo(heading - (out + Math.PI / 2));
  const yaw = turnTo(out + Math.PI / 2 + (Math.abs(side) > Math.PI / 2 ? Math.PI : 0));
  const [ax, ay] = [Math.cos(yaw), Math.sin(yaw)];
  // The ladder by the post always comes down amidships, never over a narrow bow or past an end.
  const half = Math.max(0, (f.keel[2] - f.keel[0]) * 0.2 - 1.2);
  const off = GAP + (f.keel[3] - f.keel[1]) / 2;
  const want = Math.max(-half, Math.min(half, (from.x - post.pos.x) * ax + (from.y - post.pos.y) * ay));
  for (const k of [1, 0.5, 0, -0.5, -1]) {
    const x = post.pos.x + wx * off + ax * want * k;
    const y = post.pos.y + wy * off + ay * want * k;
    if (roomFor(ctx, cd, f, x, y, yaw, z)) return { x, y, yaw };
  }
  return null;
}
