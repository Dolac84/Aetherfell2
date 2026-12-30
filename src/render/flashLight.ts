// Lightning lights the open world for a split second: the bolt takes the sun's place with hard shadows from where it fell, flickering stroke by stroke.
import { FLASH_LIGHT } from '../content/flashLight';
import type { ReadonlyTiles } from '../types';
import type { Env } from './env';

const F = FLASH_LIGHT;
interface Strike { x: number; y: number; at: number; power: number; strokes: number }

/** How much of the sun's light is the bolt's at this flash brightness (0..1): the light pass skips cloud shade by it. */
export const boltShare = (flash: number): number => Math.min(1, flash * F.share);

export class FlashLight {
  private readonly strikes: Strike[] = [];

  /** A strike at (x, y) seen from (eyeX, eyeY) at `time` s: too far off and it lights nothing. */
  strike(x: number, y: number, time: number, eyeX: number, eyeY: number): void {
    const power = 1 - Math.hypot(x - eyeX, y - eyeY) / F.reach;
    if (power <= 0) return;
    const h = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1; // its flicker, the same for everyone who sees it
    this.strikes.push({ x, y, at: time, power, strokes: 1 + Math.floor(h * F.strokes.length) });
    if (this.strikes.length > 4) this.strikes.shift();
  }

  /** The brightest strike's light now (0..1) and that strike, or null. */
  private now(time: number): { level: number; s: Strike | null } {
    let level = 0;
    let s: Strike | null = null;
    for (const k of this.strikes) {
      let v = 0;
      for (let i = 0; i < k.strokes; i++) {
        const [at, b] = F.strokes[i] ?? [0, 0];
        const t = time - k.at - at;
        if (t >= 0) v = Math.max(v, b * Math.exp(-t * F.fade));
      }
      v *= k.power;
      if (v > level) (level = v), (s = k);
    }
    return { level, s };
  }

  /** The flash's brightness now (0..1), for the sky light's flat fill. */
  level(time: number): number {
    return this.now(time).level;
  }

  /** `env` with the bolt in the sun's place while a near strike flashes under open sky (shadows fall away from it), else as it was. */
  light(env: Env, time: number, eye: { x: number; y: number; z: number }, land: Pick<ReadonlyTiles, 'ground'>): Env {
    const { level, s } = this.now(time);
    if (!s || level < 0.01 || !env.open) return env;
    const dx = s.x - eye.x;
    const dy = s.y - eye.y;
    const dz = land.ground(s.x, s.y) + F.base - eye.z;
    const l = Math.hypot(dx, dy, Math.max(dz, 1)) || 1;
    const k = boltShare(level);
    const c = F.colour;
    return {
      ...env,
      flash: level,
      lx: dx / l,
      ly: dy / l,
      lz: Math.max(dz, 1) / l,
      sunR: env.sunR * (1 - k) + c[0] * level,
      sunG: env.sunG * (1 - k) + c[1] * level,
      sunB: env.sunB * (1 - k) + c[2] * level,
    };
  }
}
