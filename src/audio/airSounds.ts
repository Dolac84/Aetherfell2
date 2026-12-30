// Things through the air, read from state: an arrow's hiss as it goes by, a stone's hum, a barrel tumbling end over end, each followed along its way
import type { Entity, SimState } from '../types';
import { CONTENT, itemDef, thingDef } from '../content';
import type { GameAudio } from './gameAudio';
import { whir } from './sfx';
import { thingsNear } from '../nearby';

/** Slower than `from` m/s nothing is heard; breaths of air `every` s; the nearest `most` within `far` m. */
const AIR = { from: 7, every: 0.12, far: 16, most: 4, level: 0.1 };

export class AirSounds {
  private due = new Map<number, number>();
  private timer = 0;

  update(a: GameAudio, state: SimState, me: Entity, dt: number): void {
    const e = a.e;
    this.timer -= dt;
    if (!e || this.timer > 0) return;
    this.timer = 0.05;
    const near: { o: Entity; d: number; v: number }[] = [];
    for (const o of thingsNear(state, me.pos.x, me.pos.y, AIR.far)) {
      if (o.actor || o.projectile || o.dead || o.stuck || o.craft || o.heldBy !== null || o.towedBy !== undefined || o.aboard !== undefined) continue;
      const def = thingDef(CONTENT, o.def);
      // Sparks and the like weigh nothing on the air.
      if (def.mote || def.body.ghost) continue;
      const v = Math.hypot(o.vel.x, o.vel.y, o.vz);
      if (v < AIR.from) continue;
      const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, o.z - me.z);
      if (d < AIR.far) near.push({ o, d, v });
    }
    const seen = new Map<number, number>();
    for (const { o, v } of near.sort((x, y) => x.d - y.d).slice(0, AIR.most)) {
      const due = this.due.get(o.id) ?? 0;
      seen.set(o.id, due);
      if (e.now < due) continue;
      seen.set(o.id, e.now + AIR.every);
      const out = a.at(o.pos.x, o.pos.y, AIR.far, o.z, 0.8, o);
      const kg = (o.item ? itemDef(CONTENT, o.item.id)?.weight : undefined) ?? thingDef(CONTENT, o.def).body.mass;
      if (out) whir(e, out, e.now, kg, v, AIR.level);
    }
    this.due = seen;
  }
}
