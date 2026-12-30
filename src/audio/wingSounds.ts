// Wing sounds read from state: a flurry when a flyer lifts off, a flutter as it settles, flap-and-glide bursts as it passes close
import type { Entity, SimState } from '../types';
import { CONTENT, thingDef } from '../content';
import { fatigue, rnd, wings } from './sfx';
import type { GameAudio } from './gameAudio';
import { bodiesNear } from '../nearby';

export class WingSounds {
  private aloft = new Map<number, boolean>();
  private nextFlap = new Map<number, number>();
  private timer = 0;

  update(a: GameAudio, state: SimState, me: Entity, dt: number): void {
    const e = a.e;
    this.timer -= dt;
    if (!e || this.timer > 0) return;
    this.timer = 0.1;
    const t = e.now;
    const seen = new Map<number, boolean>();
    for (const o of bodiesNear(state, me.pos.x, me.pos.y, 60)) {
      if (o.dead || !o.actor) continue;
      const def = thingDef(CONTENT, o.def);
      if (!def.actor?.fly) continue;
      const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y);
      if (d > 60) continue;
      const up = o.actor.aloft === true;
      seen.set(o.id, up);
      const was = this.aloft.get(o.id);
      const mass = def.body.mass;
      if (was !== undefined && was !== up) {
        const out = a.at(o.pos.x, o.pos.y, 45, o.z);
        // A whole flock bursting up at once is one roar, not twenty stacked flurries.
        const n = a.recent.hit('wings', t, 0.25);
        if (out) wings(e, out, t + rnd(0, 0.05), mass, up ? rnd(0.5, 0.9) : rnd(0.25, 0.4), (up ? 0.3 : 0.15) * fatigue(n), up ? 1 : -1);
        this.nextFlap.set(o.id, t + rnd(1, 2.5));
      } else if (up && d < 18 && t > (this.nextFlap.get(o.id) ?? 0)) {
        // In the air: a few beats, then a glide.
        const out = a.at(o.pos.x, o.pos.y, 25, o.z, 0.6);
        if (out) wings(e, out, t, mass, rnd(0.3, 0.6), 0.1);
        this.nextFlap.set(o.id, t + rnd(0.8, 2.5));
      }
    }
    this.aloft = seen;
    if (this.nextFlap.size > 256) this.nextFlap.clear();
  }
}
