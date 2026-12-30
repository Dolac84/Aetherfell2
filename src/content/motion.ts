// How each kind of body turns and gathers speed (sim/ai/gait.ts), and how its parts turn one after another in its pictures
import type { Content, MotionDef, ThingDef } from '../types';

/**
 * A creature names its row (`actor.motion`, people and anything unnamed: 'biped'). Numbers are for a body of `mass`:
 * a heavier one turns and gathers speed a little slower, a lighter one quicker (`motionScale`).
 */
export const MOTIONS: Readonly<Record<string, MotionDef>> = {
  // Can sidestep and back off at a fair pace; the head leads a turn, the chest follows, the hips last.
  biped: { turn: 540, turnRun: 260, accel: 9, brake: 13, side: 0.85, back: 0.75, mass: 70, twist: { torso: 0.4, head: 0.6 }, reach: 80, hips: 50, lag: 0.22, lead: 0.16, fall: { safe: 11.5, share: 0.042 } },
  // Goes where it faces: to go aside it must turn, so it swings round in an arc. The neck turns first.
  quadruped: { turn: 380, turnRun: 170, accel: 10, brake: 12, side: 0.3, back: 0.15, mass: 50, twist: { neck: 1 }, reach: 50, hips: 15, lag: 0.14, lead: 0.12, fall: { safe: 12, share: 0.045 } },
  // Squat and springy: turns on the spot in a hop, slow to go sideways.
  hopper: { turn: 420, turnRun: 220, accel: 9, brake: 12, side: 0.35, back: 0.15, mass: 18, twist: { neck: 1 }, reach: 40, hips: 0, lag: 0.08, lead: 0.08, fall: { safe: 13, share: 0.04 } },
  // Built for the water: ashore it drags itself round and along.
  swimmer: { turn: 150, turnRun: 110, accel: 5, brake: 8, side: 0.15, back: 0.1, mass: 100, twist: { neck: 1 }, reach: 50, hips: 0, lag: 0.12, lead: 0.1, fall: { safe: 8, share: 0.05 } },
  // A bird on the ground: quick little turns of the head and the body after it.
  bird: { turn: 720, turnRun: 480, accel: 12, brake: 16, side: 0.5, back: 0.2, mass: 0.5, twist: { neck: 1 }, reach: 70, hips: 0, lag: 0.05, lead: 0.05, fall: { safe: 8, share: 0.06 } },
};

/** Its motion row (unnamed: 'biped'). */
export function motionOf(c: Content, def: ThingDef): MotionDef {
  return c.motions[def.actor?.motion ?? 'biped'] ?? c.motions.biped ?? MOTIONS.biped!;
}

/** How much quicker than its row's numbers this body turns and gathers speed, by its mass. */
export function motionScale(m: MotionDef, mass: number): number {
  return Math.min(1.3, Math.max(0.7, Math.pow(m.mass / Math.max(0.01, mass), 0.2)));
}

/** Share of its speed a body keeps going `rel` radians off the way it faces: all of it ahead, `side` across, `back` behind. */
export function headingShare(m: MotionDef, rel: number): number {
  const c = Math.cos(rel);
  return c >= 0 ? m.side + (1 - m.side) * c : m.side + (m.back - m.side) * -c;
}
