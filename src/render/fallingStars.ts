// The falling stars crossing the sky right now: their paths and ages for the sky pass, and the light a fireball throws on the land
import { CONTENT } from '../content';
import type { SimEvent } from '../types';
import type { Env } from './env';

/** At most this many streak at once (the sky shader loops over them). */
export const FALLING_MAX = 6;
type Vec = readonly [number, number, number];
export interface FallingStar { from: Vec; way: Vec; reach: number; secs: number; bright: number; at: number }

const mix = (r: readonly [number, number], k: number): number => r[0] + (r[1] - r[0]) * k;

export class FallingStars {
  readonly list: FallingStar[] = [];

  add(e: Extract<SimEvent, { type: 'fallingStar' }>, time: number): void {
    const F = CONTENT.sky.nightSky.falling;
    const [ca, sa, ce, se] = [Math.cos(e.az), Math.sin(e.az), Math.cos(e.el), Math.sin(e.el)];
    const [up, side] = [Math.cos(e.way), Math.sin(e.way)];
    this.list.push({
      from: [ca * ce, sa * ce, se],
      way: [-ca * se * up - sa * side, -sa * se * up + ca * side, ce * up],
      reach: mix(F.reach, e.bright), secs: mix(F.secs, e.bright), bright: e.bright, at: time,
    });
    if (this.list.length > FALLING_MAX) this.list.shift();
  }

  /** `env` with a fireball's glow on the land while it burns; also lets go of those long gone. */
  light(env: Env, time: number): Env {
    const F = CONTENT.sky.nightSky.falling;
    while (this.list[0] && time - this.list[0].at > this.list[0].secs + F.trail) this.list.shift();
    if (!env.open) return env;
    let k = 0;
    for (const s of this.list) {
      const age = (time - s.at) / s.secs;
      if (s.bright >= F.fireball && age < 1.2) k += Math.sin((Math.min(1, age / 1.2) ** 2) * Math.PI) * s.bright;
    }
    k *= F.light * env.night * (1 - env.cloud);
    if (k <= 0) return env;
    const c = F.colour;
    return { ...env, ambR: env.ambR + (c[0] / 255) * k, ambG: env.ambG + (c[1] / 255) * k, ambB: env.ambB + (c[2] / 255) * k };
  }
}
