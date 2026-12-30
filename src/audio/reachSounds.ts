// A hand put to something: the sleeve going out, the palm meeting it, and the thing's own stuff answering, timed to the reach (content/handDeeds.ts)
import type { SimEvent, SimState } from '../types';
import { HAND_DEEDS } from '../content/handDeeds';
import { reachOf, workOf } from '../content/handTime';
import type { GameAudio } from './gameAudio';
import { jit, leather, rustle, strike } from './sfx';

const FAR = 14;

export function reachSounds(a: GameAudio, ev: Extract<SimEvent, { type: 'handled' }>, state: SimState, localId: number | null, lag: number): void {
  const e = a.e;
  if (!e) return;
  const d = HAND_DEEDS[ev.how];
  const own = ev.entity === localId;
  const out = own ? e.sfx : a.at(ev.x, ev.y, FAR, ev.z, 0.5);
  if (!out) return;
  const { cloth, palm, knock } = d.sound;
  const meets = e.now + lag;
  const reach = reachOf(d);
  if (cloth > 0) {
    rustle(e, out, Math.max(e.now, meets - reach), jit(cloth, 0.2), reach * 1.5);
    // And back, softer, once the hand is done there.
    rustle(e, out, meets + workOf(d) + 0.05, jit(cloth * 0.45, 0.25), 0.22);
  }
  if (palm > 0) {
    // A gloved hand: the pat of the palm, then the leather taking the strain.
    e.burst(out, meets, jit(0.045, 0.2), palm, 'lowpass', jit(520, 0.15), { q: 0.8, attack: 0.002 });
    e.burst(out, meets, jit(0.03, 0.2), palm * 0.45, 'bandpass', jit(1700, 0.2), { q: 0.9, attack: 0.002 });
    if (palm >= 0.1) leather(e, out, meets + 0.03, Math.min(0.045, palm * 0.35));
  }
  if (knock <= 0) return;
  const thing = ev.thing !== undefined ? state.entities.get(ev.thing) : undefined;
  const what = thing ? a.thing(thing) : a.wall(ev.x, ev.y, ev.z);
  strike(e, out, meets, what, { strength: jit(knock, 0.15) });
  // A thing that will not give knocks in its frame each time it is hauled.
  if (ev.how === 'rattle') for (const [i, k] of d.keys.slice(1, 5).entries()) strike(e, out, meets + d.keys.slice(1, i + 2).reduce((n, q) => n + q.secs, 0), what, { strength: jit(knock * (1 - i * 0.18), 0.2) * (k.z < 0 ? 1 : 0.7) });
}
