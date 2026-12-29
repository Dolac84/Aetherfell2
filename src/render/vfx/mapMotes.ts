// Dust and sparks where the full map's blocks land and lift off again, and a ring of light as the last of them stand
import { CONTENT } from '../../content';
import type { MapPour } from '../../types';
import type { Particles } from './particles';
import { fx } from './particleKinds';

/** Puffs for the whole of the land, the share of them sparks, and those round the rim as it is done. */
const PUFFS = { all: 90, sparks: 0.35, rim: 36 };

export class MapMotes {
  private due = 0;
  private built = false;

  step(to: Particles, p: MapPour | null, dt: number): void {
    if (!p) {
      this.due = 0;
      this.built = false;
      return;
    }
    const D = CONTENT.miniMap;
    const puff = (what: 'mapGrit' | 'mapSpark', r: number, up: number): void => {
      const a = Math.random() * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const v = p.back ? -0.7 : 0.5;
      to.one(fx(what), p.x + c * r, p.y + s * r, p.z - D.island.rim, c * v, s * v, up * (0.6 + Math.random() * 0.8), 0.6 + Math.random() * 0.5, 0.7);
    };
    this.due += Math.abs(p.rate) * dt * PUFFS.all;
    for (; this.due >= 1; this.due--) puff(Math.random() < PUFFS.sparks ? 'mapSpark' : 'mapGrit', p.front * (0.75 + 0.25 * Math.random()), p.back ? 1.1 : 0.5);
    if (p.built && !this.built) for (let i = 0; i < PUFFS.rim; i++) puff('mapSpark', D.radius * D.runes.radius, 0.7);
    this.built = p.built;
  }
}
