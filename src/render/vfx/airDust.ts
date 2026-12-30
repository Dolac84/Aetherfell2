// Dust motes hanging in sheltered air near the eye and in sky shafts; the one light pass lights only those in a beam
import type { ReadonlyTiles, ReadonlyVolume } from '../../types';
import { AIR_DUST as A } from '../../content/airDust';
import type { Env } from '../env';
import type { KindMote } from './particleKinds';

const R = (A.colour >> 16) & 255;
const G = (A.colour >> 8) & 255;
const B = A.colour & 255;

/** Is this spot open air (no cell, above the ground)? */
function air(tiles: ReadonlyTiles, volume: ReadonlyVolume, x: number, y: number, z: number): boolean {
  return z > tiles.ground(x, y) + 0.05 && volume.shapeAt(Math.floor(x), Math.floor(y), Math.floor(z)) === 0;
}

export class AirDust {
  private owed = 0;
  private shaftOwed = 0;

  /** Keeps the dust topped up around the eye (none out under the open sky) and in the shafts of light coming down nearby. */
  emit(out: { spawn(p: KindMote): void }, tiles: ReadonlyTiles, volume: ReadonlyVolume, env: Env, eye: { x: number; y: number; z: number }, dt: number): void {
    const sheltered = !env.open || !volume.openSky(eye.x, eye.y, eye.z);
    const life = (A.life[0] + A.life[1]) / 2;
    if (sheltered) {
      this.owed = Math.min(A.count, this.owed + (A.count / life) * dt);
      const floor = Math.max(tiles.ground(eye.x, eye.y), volume.floorBelow(eye.x, eye.y, eye.z + 0.1));
      for (; this.owed >= 1; this.owed--) {
        for (let t = 0; t < A.tries; t++) {
          const x = eye.x + (Math.random() * 2 - 1) * A.reach;
          const y = eye.y + (Math.random() * 2 - 1) * A.reach;
          const z = floor + 0.1 + Math.random() * A.high;
          if (air(tiles, volume, x, y, z) && !volume.openSky(x, y, z)) {
            this.one(out, x, y, z);
            break;
          }
        }
      }
    } else this.owed = 0;
    const holes = env.holes;
    this.shaftOwed += A.shaft * dt;
    for (; this.shaftOwed >= 1; this.shaftOwed--) {
      for (const h of holes) {
        if (Math.hypot(h.x - eye.x, h.y - eye.y) > A.shaftReach) continue;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * h.radius * A.wide;
        const x = h.x + Math.cos(a) * r;
        const y = h.y + Math.sin(a) * r;
        const g = Math.max(tiles.ground(x, y), volume.floorBelow(x, y, h.z));
        const z = g + 0.1 + Math.random() * Math.max(0.5, h.z - g);
        if (air(tiles, volume, x, y, z)) this.one(out, x, y, z);
      }
    }
  }

  private one(out: { spawn(p: KindMote): void }, x: number, y: number, z: number): void {
    const d = A.drift;
    const l = 0.85 + Math.random() * 0.3;
    out.spawn({
      kind: 'mote', x, y, z, vx: (Math.random() * 2 - 1) * d, vy: (Math.random() * 2 - 1) * d, vz: (Math.random() * 2 - 1) * d * 0.5,
      life: A.life[0] + Math.random() * (A.life[1] - A.life[0]), size: A.size, r: R * l, g: G * l, b: B * l, glow: false,
    });
  }
}
