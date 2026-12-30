// Where things of the world stand in the view, for the hands that go to them (entities/viewDeed.ts)
import type { Entity, SimState } from '../types';
import { CONTENT, thingDef } from '../content';
import type { ViewFrame } from './entities/viewFrame';
import { toScreen, type Projection } from './raycaster/camera';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Where a place in the world is seen, for the hands to go to (viewFrame.ts `place`). */
export function placer(p: Projection): NonNullable<ViewFrame['place']> {
  const s = { sx: 0, sy: 0, depth: 0 };
  return (x, y, z) => (toScreen(p, x, y, z, s) ? { x: (s.sx - p.W / 2) / p.H, y: (p.H / 2 - s.sy) / p.H, depth: s.depth, focal: p.F / p.H } : null);
}

/** The big thing in your arms, where it is drawn now. */
export function loadOf(state: SimState, me: Entity, alphaOf: (e: Entity) => number): ViewFrame['load'] {
  const o = me.actor?.holding != null ? state.entities.get(me.actor.holding) : undefined;
  if (!o) return null;
  const a = alphaOf(o);
  const { radius, height } = thingDef(CONTENT, o.def).body;
  return { x: lerp(o.prev.x, o.pos.x, a), y: lerp(o.prev.y, o.pos.y, a), z: lerp(o.prevZ, o.z, a), radius, height };
}
