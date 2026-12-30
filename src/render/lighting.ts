import type { Entity, ReadonlyTiles, SimState } from '../types';
import { unpackKey, unpackSpot } from '../types';
import type { LightDef, SpellDef } from '../types';
import { CONTENT, heldLight, thingDef, spellFor } from '../content';

export { computeEnv } from './env';
import { realmEase } from './env';
import type { Env } from './env';
export type { Env } from './env';

/** One light in the world this frame (a torch, a flame, a spell, a lamp): the one list every renderer lights from. */
export interface PointLight {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  radius: number;
  shadow: boolean;
}

/** Lights are gathered this far around the eye (m, square); `WALL` = how high walls stand over the ground. */
export const LM_SIZE = 96;
/**
 * Far lights: past `near[0]` m a light's traced light fades out (gone by `near[1]`) while its cheap glow (gpu/gpuFarLights.ts)
 * fades in; glows are kept out to `reach` m (where far buildings' own glows take over). `stride`: floats per glow.
 */
export const FAR_LIGHT = { near: [30, 44], reach: 180, stride: 8 } as const;
const WALL = 4;

/**
 * Gathers every light near the camera from shared data: a thing's `light`, a bolt's spell light, what an actor holds,
 * the realm's carried lamp, and anything burning (the `fire` matter state's `light`, on ground, cells and bodies).
 * `lights` is that list (the GPU lights each pixel from it); `sample` lights the held item from it.
 */
export class LightMap {
  readonly lights: PointLight[] = [];
  /** The glows of lights too far to trace: x, y, z, radius, r, g, b, 0 each (`FAR_LIGHT.stride`); `farCount` of them. */
  far = new Float32Array(FAR_LIGHT.stride * 256);
  farCount = 0;
  private tiles: ReadonlyTiles | null = null;

  private givers: { e: Entity; L: LightDef | undefined; fixed: boolean }[] = [];
  /** Spells gathering in a hand light the caster and what stands by, brighter as they ready. */
  private casters: { e: Entity; ch: { t: number }; spell: SpellDef }[] = [];
  private readonly asOf: { of: unknown; tick: number; size: number } = { of: null, tick: -1, size: -1 };

  /** All that gives light (its own, a bolt's, what it holds, or by burning): it changes only as the world steps, so it is found once a step, not every frame. */
  private giving(state: SimState): readonly { e: Entity; L: LightDef | undefined; fixed: boolean }[] {
    const was = this.asOf;
    if (was.of === state.entities && was.tick === state.tick && was.size === state.entities.size) return this.givers;
    was.of = state.entities;
    was.tick = state.tick;
    was.size = state.entities.size;
    this.givers = [];
    this.casters = [];
    const fire = CONTENT.matterStates.fire.light;
    for (const e of state.entities.values()) {
      const ch = e.actor?.sheet.channel;
      const spell = ch ? spellFor(CONTENT, ch.spell) : null;
      if (ch && spell) this.casters.push({ e, ch, spell });
      const d = thingDef(CONTENT, e.def);
      const held = e.projectile || d.light ? undefined : heldLight(CONTENT, e);
      const L = e.projectile ? spellFor(CONTENT, e.projectile.spell)?.light : d.light ?? held;
      if (L || (fire && (e.status.burning ?? 0) > 0)) this.givers.push({ e, L, fixed: !!d.body.anchored || !!held });
    }
    return this.givers;
  }

  /** `alphaOf` = how far between its last two ticks each thing is drawn (lights stay with their sprites). */
  build(state: SimState, tiles: ReadonlyTiles, camX: number, camY: number, time: number, alphaOf: (e: Entity) => number, env?: Env): void {
    this.tiles = tiles;
    const lights = this.lights;
    const givers = this.giving(state);
    lights.length = 0;
    this.farCount = 0;
    const fire = CONTENT.matterStates.fire.light;
    const near = (x: number, y: number, pad: number): boolean => Math.abs(x - camX) <= LM_SIZE / 2 + pad && Math.abs(y - camY) <= LM_SIZE / 2 + pad;
    const add = (L: LightDef, k: number, x: number, y: number, z: number, seed: number, shadow: boolean): void => {
      const fl = k * (1 - L.flicker * 0.5 + Math.sin(time * 17 + seed * 3.1) * L.flicker * 0.25 + Math.sin(time * 29 + seed) * L.flicker * 0.25);
      lights.push({ x, y, z, r: L.r * fl, g: L.g * fl, b: L.b * fl, radius: L.radius, shadow });
    };
    for (const { e, ch, spell } of this.casters) {
      if (near(e.pos.x, e.pos.y, 10)) add(spell.light, 0.25 + 0.6 * Math.min(1, ch.t / spell.channel), e.pos.x + Math.cos(e.angle) * 0.6, e.pos.y + Math.sin(e.angle) * 0.6, e.z + 1.3, e.id, false);
    }
    for (const { e, L, fixed } of givers) {
      const alpha = alphaOf(e);
      const x = lerp(e.prev.x, e.pos.x, alpha);
      const y = lerp(e.prev.y, e.pos.y, alpha);
      const dist = Math.hypot(x - camX, y - camY);
      if (dist > FAR_LIGHT.reach) continue;
      // Between ticks like its sprite, so a lamp on a climbing ship stays where it is drawn.
      const z = lerp(e.prevZ, e.z, alpha);
      const lit = L ?? fire;
      if (!lit) continue;
      const lz = z + (L ? L.at ?? 1 : 1);
      if (dist > FAR_LIGHT.near[0]) this.glow(lit, x, y, lz);
      // Traced light fades out as its glow fades in.
      const k = 1 - smooth(FAR_LIGHT.near[0], FAR_LIGHT.near[1], dist);
      if (k <= 0 || !near(x, y, 10)) continue;
      if (L) add(L, k, x, y, lz, e.id, fixed);
      else add(lit, k, x, y, lz, e.id, false);
    }
    // Where the sky is rock, every traveller carries a lamp.
    const glow = CONTENT.realms[state.realm]?.glow;
    if (glow) {
      for (const pid of Object.values(state.players)) {
        const e = state.entities.get(pid);
        if (e) add(glow, realmEase.share, lerp(e.prev.x, e.pos.x, alphaOf(e)), lerp(e.prev.y, e.pos.y, alphaOf(e)), e.z + 1.4, e.id, true);
      }
    }
    // Under rock, the sky's soft light spills round the foot of each skylight's shaft (env.ts `holes`).
    if (env && env.fill[0] + env.fill[1] + env.fill[2] > 0.002) {
      const [r, g, b] = env.fill;
      for (const h of env.holes) if (near(h.x, h.y, h.radius)) lights.push({ x: h.x, y: h.y, z: h.z, r, g, b, radius: h.radius, shadow: true });
    }
    let n = 0;
    if (fire) {
      for (const key of state.burning) {
        if (n > 400) break;
        const { x, y } = unpackKey(key);
        if (!near(x, y, 6)) continue;
        add(fire, tiles.fire(x, y) / 255, x + 0.5, y + 0.5, tiles.ground(x + 0.5, y + 0.5) + 1, x * 1.7 + y * 2.3, false);
        n++;
      }
      // Fire in the walls, floors and roofs of the 3D layer lights the room like any other fire.
      for (const key of state.volume.burningCells) {
        if (n > 400) break;
        const { x, y, z } = unpackSpot(key);
        const at = state.volume.placeOf(x, y, z);
        if (!near(at.x - 0.5, at.y - 0.5, 6)) continue;
        add(fire, state.volume.cellGet('fire', x, y, z) / 255, at.x, at.y, at.z + 0.5, x * 1.7 + y * 2.3 + z, false);
        n++;
      }
    }
  }

  /** Adds one far glow (the shader fades it by distance). */
  private glow(L: LightDef, x: number, y: number, z: number): void {
    const S = FAR_LIGHT.stride;
    if ((this.farCount + 1) * S > this.far.length) {
      const bigger = new Float32Array(this.far.length * 2);
      bigger.set(this.far);
      this.far = bigger;
    }
    const f = this.far;
    const o = this.farCount++ * S;
    f[o] = x;
    f[o + 1] = y;
    f[o + 2] = z;
    f[o + 3] = L.radius;
    f[o + 4] = L.r;
    f[o + 5] = L.g;
    f[o + 6] = L.b;
    f[o + 7] = 0;
  }

  /**
   * Light at a world point from every light in reach (the held item): nearer is brighter, and a light that casts
   * shadows is hidden by walls only where both stand down among them, never across the open air (an airship's lamps).
   */
  sample(x: number, y: number, z: number, out: Float32Array): void {
    out[0] = 0;
    out[1] = 0;
    out[2] = 0;
    const tiles = this.tiles;
    for (const l of this.lights) {
      const d = Math.hypot(l.x - x, l.y - y, l.z - z);
      if (d > l.radius) continue;
      if (tiles && l.shadow && d > 1.5 && l.z - tiles.ground(l.x, l.y) < WALL && z - tiles.ground(x, y) < WALL && !visible(tiles, l.x, l.y, x, y)) continue;
      const f = 1 - d / l.radius;
      out[0] += l.r * f * f;
      out[1] += l.g * f * f;
      out[2] += l.b * f * f;
    }
  }
}

/** Is the straight line between two spots on the ground free of walls and shut doors? */
function visible(tiles: ReadonlyTiles, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 1.5);
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const x = x0 + dx * t;
    const y = y0 + dy * t;
    if (Math.floor(x) === Math.floor(x1) && Math.floor(y) === Math.floor(y1)) return true;
    const inf = tiles.info(x, y);
    if (inf.shape === 'block' || (inf.shape === 'door' && tiles.door(x, y) < 128)) return false;
  }
  return true;
}

const LEVEL = [0, 0] as const;

/** Where a thing is drawn between two ticks: its place and, for a craft, its heading and how it leans. */
export function poseBetween(e: Entity, a: number): { x: number; y: number; z: number; yaw: number; bow: number; side: number } {
  const from = e.craft ? e.craft.prevYaw : e.angle;
  const turn = Math.atan2(Math.sin(e.angle - from), Math.cos(e.angle - from));
  const [t0, t1] = e.craft?.tilt ?? LEVEL;
  const [w0, w1] = e.craft?.wasTilt ?? LEVEL;
  return { x: lerp(e.prev.x, e.pos.x, a), y: lerp(e.prev.y, e.pos.y, a), z: lerp(e.prevZ, e.z, a), yaw: from + turn * a, bow: lerp(w0, t0, a), side: lerp(w1, t1, a) };
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
