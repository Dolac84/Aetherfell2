// Flames that burn on without burning anything down (campfires, hearths, forges, torches on walls and in hands), as the ear and the score count them
import { thingsNear } from '../nearby';
import type { Entity, SimState } from '../types';
import { CONTENT, heldLight, thingDef } from '../content';

export interface Flame {
  x: number;
  y: number;
  z: number;
  d: number;
  /** 0..1 against a burning tile. */
  size: number;
  mine: boolean;
}

/** Radius of light (m) at which a fire is as loud as a burning tile; how much a torch, thin as it is, makes of its light. */
const FULL = 10;
const THIN = 0.3;

/** Every flame within `far` metres of `me`, nearest first. */
export function flamesNear(state: SimState, me: Entity, far: number): Flame[] {
  const out: Flame[] = [];
  for (const o of thingsNear(state, me.pos.x, me.pos.y, far)) {
    const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, o.z - me.z);
    if (d > far || o.dead) continue;
    const def = thingDef(CONTENT, o.def);
    const L = def.light;
    let size = L && L.flame !== false && !def.body.ghost ? Math.min(1, L.radius / FULL) * (def.body.radius > THIN ? 1 : THIN) : 0;
    const held = o.actor?.weapon ? heldLight(CONTENT, o) : undefined;
    if (held?.flame) size = Math.max(size, Math.min(1, held.radius / FULL) * THIN);
    if (o.alight) size = Math.max(size, THIN);
    if (size > 0) out.push({ x: o.pos.x, y: o.pos.y, z: o.z + (L?.at ?? 0.6), d, size, mine: o === me });
  }
  return out.sort((a, b) => a.d - b.d);
}
