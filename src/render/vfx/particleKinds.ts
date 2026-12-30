// Effect bursts by name and the shape of one world mote an emitter asks for
import type { BurstDef, ParticleKind } from '../../types';
import { CONTENT } from '../../content';


export const FX = CONTENT.effects;
export const NO_FX: BurstDef = { kind: 'dust', count: 0, speed: 0, colour: 0, life: 1, size: 0.1 };
/** A burst by its content/effects.ts name (a missing name shows nothing rather than failing). */
export const fx = (id: string): BurstDef => FX[id] ?? NO_FX;

export const TAU = Math.PI * 2;

/** Optional extra parameters for a world-kind mote (ones not given come from its kind). */
export interface KindMote {
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  size: number;
  r: number;
  g: number;
  b: number;
  glow: boolean;
  /** 0..1, how much it hides what is behind it (else its kind's). */
  opacity?: number;
}
