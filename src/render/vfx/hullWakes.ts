// The water a hull shoulders aside: her bow, middle and stern press it as she goes, spray off the bow at speed, a burst of it when she comes down hard on a wave; and as she goes under, the sea closing over her and boiling with the air she gives up
import type { Entity, SimEvent } from '../../types';
import { CONTENT, thingDef } from '../../content';
import type { Ripples } from '../gpu/gpuWater';
import { emitSplash } from './splashEmitter';
import type { MoteSink } from './thingEmitters';

/** Speeds (m/s): from which she throws spray, and the drop that slams. */
const HULL_WAKE = { spray: 1.8, every: 0.16, slam: 0.7 };
/** Air out of a hull going down: bursts a second at her length in metres / 10, and metres down at which it has fallen to a third. */
const BOIL = { rate: 9, deep: 6, most: 16 };

interface Track {
  sprayIn: number;
  boilIn: number;
  fell: number;
}
const drop: Extract<SimEvent, { type: 'splash' }> = { type: 'splash', x: 0, y: 0, z: 0, force: 0, r: 0, vx: 0, vy: 0, vz: 0 };

export class HullWakes {
  private readonly tracks = new Map<number, Track>();

  /** One hull this frame, at its drawn place with its smoothed velocity, in water standing at `lvl`. */
  step(e: Entity, x: number, y: number, vx: number, vy: number, lvl: number, dt: number, time: number, out: Ripples, spray: Pick<MoteSink, 'one'>): void {
    const cd = thingDef(CONTENT, e.def).craft;
    const f = cd?.float;
    if (!cd || !f || !e.craft) return;
    const half = (f.keel[3] - f.keel[1]) / 2;
    const [cos, sin] = [Math.cos(e.angle), Math.sin(e.angle)];
    let t = this.tracks.get(e.id);
    if (!t) this.tracks.set(e.id, (t = { sprayIn: 0, boilIn: 0, fell: 0 }));
    if ((e.craft.flood ?? 0) >= 1) {
      this.boil(e, t, x, y, f.keel, cd.pivot, lvl - e.z - f.rim, lvl, dt, time, out, spray);
      return;
    }
    const v = Math.hypot(vx, vy);
    const way = vx * cos + vy * sin >= 0 ? 1 : -1;
    // Her stem, whichever way she is going, her middle and her stern.
    const lead = (way > 0 ? f.keel[2] : f.keel[0]) - cd.pivot[0] - way * half * 0.9;
    const tail = (way > 0 ? f.keel[0] : f.keel[2]) - cd.pivot[0] + way * half * 0.9;
    [lead, (lead + tail) / 2, tail].forEach((u, i) => out.wade(e.id * 4 + 1 + i, x + cos * u, y + sin * u, vx, vy, half * (i === 1 ? 0.9 : 0.7), 1));
    const [bx, by] = [x + cos * (lead + way * half * 0.7), y + sin * (lead + way * half * 0.7)];
    t.sprayIn -= dt;
    if (v > HULL_WAKE.spray && t.sprayIn <= 0) {
      t.sprayIn = HULL_WAKE.every / Math.min(2.5, v / HULL_WAKE.spray);
      const s = Math.random() < 0.5 ? 1 : -1;
      emitSplash(spray, Object.assign(drop, { x: bx - sin * s * half * 0.4, y: by + cos * s * half * 0.4, z: lvl, force: Math.min(0.3, v * 0.03), r: 0.2, vx: vx * 0.6 - sin * s * v * 0.5, vy: vy * 0.6 + cos * s * v * 0.5, vz: 0 }));
    }
    t.fell = Math.min(t.fell, e.craft.vz);
    if (e.craft.vz >= -0.05) {
      const hard = Math.min(1, -t.fell / 2.5);
      if (-t.fell > HULL_WAKE.slam) {
        emitSplash(spray, Object.assign(drop, { x: bx, y: by, z: lvl, force: hard * 0.7, r: half * 0.6, vx, vy, vz: -3 - hard * 4 }));
        out.add(bx, by, hard * 0.6, half * 0.6, vx, vy, time);
      }
      t.fell = 0;
    }
  }

  /** The sea shut over her: air bursts up through it all along her, less and nearer her middle the deeper she is. */
  private boil(e: Entity, t: Track, x: number, y: number, keel: readonly [number, number, number, number], pivot: readonly number[], deep: number, lvl: number, dt: number, time: number, out: Ripples, spray: Pick<MoteSink, 'one'>): void {
    if ((e.craft?.vz ?? 0) > -0.05 || deep > BOIL.most) return;
    const left = Math.exp(-Math.max(0, deep) / BOIL.deep);
    const long = keel[2] - keel[0];
    t.boilIn -= dt * BOIL.rate * left * (long / 10);
    for (let n = 0; t.boilIn <= 0 && n < 6; n++) {
      t.boilIn += 0.4 + Math.random() * 1.2;
      const wide = 0.35 + 0.65 * left;
      const u = ((keel[0] + keel[2]) / 2 - (pivot[0] ?? 0)) + (Math.random() - 0.5) * long * wide;
      const w = (Math.random() - 0.5) * (keel[3] - keel[1]) * wide;
      const [px, py] = [x + Math.cos(e.angle) * u - Math.sin(e.angle) * w, y + Math.sin(e.angle) * u + Math.cos(e.angle) * w];
      const force = (0.1 + Math.random() * 0.35) * (0.4 + 0.6 * left);
      emitSplash(spray, Object.assign(drop, { x: px, y: py, z: lvl, force, r: 0.25 + force, vx: 0, vy: 0, vz: -1 - force * 7 }));
      out.add(px, py, force * 0.5, 0.2 + force, 0, 0, time);
    }
  }

  forget(near: ReadonlySet<number>): void {
    for (const id of this.tracks.keys()) if (!near.has(id)) this.tracks.delete(id);
  }
}
