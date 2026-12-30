// The strokes and cries of what bodies near are at (posture beats): a spade biting, a mallet, clapping, laughter, sobs, a snore; read from state, in step with the picture
import type { Entity, SimState } from '../types';
import { CONTENT, beatRow, beatsBy, itemDef } from '../content';
import { chew, fatigue, gulp, jit, rnd, strike } from './sfx';
import { stable } from './sfx/vary';
import type { GameAudio } from './gameAudio';
import { asStuff } from './struck';
import { bodiesNear } from '../nearby';

/** Acts heard as chewing. */
export const MEALS: ReadonlySet<string> = new Set(['eat', 'supper']);

const FAR = 34;

export class BeatSounds {
  /** Each body's act and the beat last heard of it. */
  private heard = new Map<number, string>();

  update(a: GameAudio, state: SimState, me: Entity): void {
    const e = a.e;
    if (!e) return;
    const seen = new Map<number, string>();
    for (const o of bodiesNear(state, me.pos.x, me.pos.y, FAR)) {
      if (!o.actor || o.dead || Math.abs(o.pos.x - me.pos.x) > FAR || Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) > FAR) continue;
      const on = beatRow(CONTENT, o);
      const b = on?.row.beat;
      if (!on || !b || (!b.sound && !b.voice && !MEALS.has(on.id))) continue;
      const n = beatsBy(on.row, on.since, state.tick);
      const mark = `${on.id}:${on.since}:${n}`;
      seen.set(o.id, mark);
      const was = this.heard.get(o.id);
      // One already under way when first seen only sets the count; one that has just begun is heard from its first beat.
      if (was === mark || n < 1 || (was === undefined && n > 1) || n % (b.every ?? 1) !== 0) continue;
      if (b.share !== undefined && stable(o.id * 131 + 7, 3) * 0.5 + 0.5 > b.share) continue;
      if (b.voice) a.say(o, b.voice, 0.8, FAR);
      const eats = MEALS.has(on.id);
      if (!b.sound && !eats) continue;
      const out = a.at(o.pos.x, o.pos.y, FAR, o.z + 0.8, 0.7);
      if (!out) continue;
      const t = e.now + rnd(0, 0.03);
      const k = fatigue(a.recent.hit(`beat:${on.id}:${o.id}`, t, 0.3));
      if (eats) {
        // Only a traveller's meal is still in the hand to tell by; anyone else's was heard as they took it (`consumed`).
        const what = o.actor.using ? itemDef(CONTENT, o.actor.using.item)?.category : o.player ? undefined : 'food';
        if (what === 'potion') gulp(e, out, t, 0.12, 1 / n);
        else if (what === 'food') for (let i = 0; i < 2; i++) chew(e, out, t + i * 0.42, 0.13);
        continue;
      }
      if (!b.sound) continue;
      strike(e, out, t, asStuff(o.actor.act?.of ?? b.sound.hit), { strength: jit(b.sound.strength, 0.2) * k, mass: b.sound.mass, ...(b.sound.weapon ? { weapon: b.sound.weapon } : {}) });
    }
    this.heard = seen;
  }
}
