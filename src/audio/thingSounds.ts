// Plays what standing things are heard doing (standingSounds.ts) for the few nearest, each in its own time
import type { Entity, SimState } from '../types';
import { CONTENT, thingDef } from '../content';
import type { GameAudio } from './gameAudio';
import { rnd, stable } from './sfx';
import { playPart } from './sfx/part';
import { STANDING_SOUNDS } from './standingSounds';
import { thingsNear } from '../nearby';

/** Looked over this often (s); the nearest this many are heard; wind twice what stirs a thing makes it sound twice as often, up to `gale` times, and louder up to `loud`; each is up to `own` off its kind's pitch. */
const STAND = { look: 0.2, most: 5, gale: 3, own: 0.18, loud: 1.6 };

/** As far as the loudest of them is heard (m). */
const FAR = Math.max(...Object.values(STANDING_SOUNDS).map((s) => s.far));

export class ThingSounds {
  private due = new Map<number, number>();
  private timer = 0;

  update(a: GameAudio, state: SimState, me: Entity, dt: number): void {
    const e = a.e;
    this.timer -= dt;
    if (!e || this.timer > 0) return;
    this.timer = STAND.look;
    const blow = CONTENT.realms[state.realm]?.sky === false ? 0 : Math.hypot(state.weather.wind.x, state.weather.wind.y);
    const near: { o: Entity; id: string; d: number }[] = [];
    for (const o of thingsNear(state, me.pos.x, me.pos.y, FAR)) {
      if (o.actor || o.dead || o.heldBy !== null) continue;
      const id = thingDef(CONTENT, o.def).sounds;
      const s = id ? STANDING_SOUNDS[id] : undefined;
      if (!id || !s || blow < (s.wind ?? 0)) continue;
      const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, o.z - me.z);
      if (d < s.far) near.push({ o, id, d });
    }
    const seen = new Map<number, number>();
    for (const { o, id } of near.sort((x, y) => x.d - y.d).slice(0, STAND.most)) {
      const s = STANDING_SOUNDS[id];
      if (!s) continue;
      const wait = rnd(s.every[0], s.every[1]) / (s.wind ? Math.min(STAND.gale, blow / s.wind) : 1);
      const due = this.due.get(o.id);
      if (due !== undefined && e.now < due) {
        seen.set(o.id, due);
        continue;
      }
      seen.set(o.id, e.now + wait);
      // Just come near: it starts at its own moment, not all at once.
      if (due === undefined && s.every[0] > 1) continue;
      const out = a.at(o.pos.x, o.pos.y, s.far, o.z + thingDef(CONTENT, o.def).body.height * 0.8, 0.5, o);
      if (out) for (const p of s.parts) playPart(e, out, p, e.now + (p.at ?? 0), { pitch: 1 + STAND.own * stable(o.id, 1), force: s.wind ? Math.min(STAND.loud, Math.sqrt(blow / s.wind)) : 1 });
    }
    this.due = seen;
  }
}
