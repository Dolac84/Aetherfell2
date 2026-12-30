// What flies up on the strokes of what bodies near are at (posture beats): earth off a spade, seed from a fist, dust from a mallet; in step with the picture and the sound
import type { SimState } from '../../types';
import { CONTENT, beatRow, beatsBy } from '../../content';
import { fx } from './particleKinds';
import type { MoteSink } from './thingEmitters';
import { bodiesNear } from '../../nearby';

const RANGE = 50;

export class BeatMotes {
  private seen = new Map<number, string>();

  emit(out: MoteSink, state: SimState, camX: number, camY: number): void {
    const now = new Map<number, string>();
    for (const o of bodiesNear(state, camX, camY, RANGE)) {
      if (!o.actor || o.dead || Math.hypot(o.pos.x - camX, o.pos.y - camY) > RANGE) continue;
      const on = beatRow(CONTENT, o);
      const m = on?.row.beat?.motes;
      if (!on || !m) continue;
      const mark = `${on.since}:${beatsBy(on.row, on.since, state.tick)}`;
      now.set(o.id, mark);
      const was = this.seen.get(o.id);
      if (was === undefined || was === mark) continue;
      const stuff = CONTENT.materials[o.actor.act?.of ?? '']?.debris?.colour;
      const base = fx(m.burst);
      const d = stuff === undefined ? base : { ...base, colour: stuff, colourTo: stuff };
      const [c, s] = [Math.cos(o.angle), Math.sin(o.angle)];
      const [x, y, z] = [o.pos.x + c * m.ahead, o.pos.y + s * m.ahead, o.z + m.up];
      const n = Math.max(1, Math.round(d.count * (0.6 + Math.random() * 0.8)));
      for (let i = 0; i < n; i++) {
        // Mostly the way it faces, spread to both sides, and up.
        const f = Math.random() * d.speed * 0.8;
        const w = (Math.random() - 0.5) * d.speed;
        out.one(d, x, y, z, c * f - s * w, s * f + c * w, (0.2 + Math.random() * 0.8) * d.speed, 0.7 + Math.random() * 0.6, 0.6 + Math.random() * 0.8);
      }
    }
    this.seen = now;
  }
}
