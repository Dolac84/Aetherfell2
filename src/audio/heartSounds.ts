// The hearts of the wonders heard: the wonder's own note when its heart is taken or put back, and the heart's as you step into its reach, out of it, and as its gift does its work
import type { Entity, Heart, HeartDef, SimEvent, SimState } from '../types';
import { CONTENT, thingDef } from '../content';
import { heartDef, heartReach } from '../sim/hearts';
import type { AudioEngine } from './engine';
import type { GameAudio } from './gameAudio';

/** A bell's own partials (times its note): their loudness, and how long each rings (s). */
export const TOLL = [[0.5, 0.7, 9], [1, 1, 7], [1.19, 0.5, 5], [1.5, 0.35, 4], [2, 0.4, 3], [2.74, 0.2, 1.6]] as const;
/** Loudness of the wonder's own toll, and of the heart's note at each act: how long it rings (share of the bell's) and where its pitch ends. */
const LOUD = 0.3;
const ACTS = { enter: { level: 0.16, rings: 0.45, to: 1.03 }, leave: { level: 0.11, rings: 0.4, to: 0.94 }, act: { level: 0.2, rings: 0.18, to: 1 } } as const;
/** One heart's work is not heard again within this (s), nor farther than this (m). */
const GAP = 0.5;
const FAR = 60;

/** One stroke of a bell of this note: any bell in the world rings by it. */
export function ringBell(e: AudioEngine, out: AudioNode, note: number, at: number, loud: number, rings = 1, to = 1): void {
  for (const [k, level, dur] of TOLL) e.tone(out, 'sine', note * k, at, dur * rings, loud * level, { attack: 0.02, to: note * k * to });
}

export class HeartSounds {
  private readonly seated = new Map<string, boolean>();
  private readonly acted = new Map<string, number>();

  /** The wonder itself is heard, a long way off, when what lived in it goes or comes back. */
  private toll(e: AudioEngine, s: NonNullable<Heart['seat']>, home: boolean, def: HeartDef, me: Entity): void {
    const key = `${s.cx}:${s.cy}`;
    const was = this.seated.get(key);
    this.seated.set(key, home);
    const d = Math.hypot(s.x - me.pos.x, s.y - me.pos.y);
    const reach = heartReach(def, s.high);
    if (was === undefined || was === home || d > reach) return;
    ringBell(e, e.sfx, def.toll, e.now + Math.min(4, d / 340), LOUD * (0.25 + 0.75 * (1 - d / reach)), 1, home ? 1 : 0.985);
  }

  onEvent(a: GameAudio, ev: SimEvent, localId: number | null): void {
    const e = a.e;
    if (ev.type !== 'heart' || !e) return;
    const note = thingDef(CONTENT, ev.thing).heart?.toll;
    const own = ev.entity === localId;
    if (!note || (ev.act !== 'act' && !own)) return;
    const key = `${ev.thing}:${ev.act}`;
    if (e.now - (this.acted.get(key) ?? -GAP) < GAP) return;
    const out = own ? e.sfx : a.at(ev.x, ev.y, FAR, ev.z);
    if (!out) return;
    this.acted.set(key, e.now);
    // Raised to where small speakers carry it: a heart's note is low, a wonder's tower gives it its depth.
    const k = ACTS[ev.act];
    ringBell(e, out, note * (note < 120 ? 4 : 2), e.now, k.level, k.rings, k.to);
  }

  update(a: GameAudio, state: SimState, me: Entity): void {
    const e = a.e;
    if (!e || !state.hearts?.length || CONTENT.realms[state.realm]?.ground !== 'surface') return;
    for (const h of state.hearts) {
      const def = heartDef(CONTENT, h);
      if (def && h.seat) this.toll(e, h.seat, !h.away && !h.lost, def, me);
    }
  }
}
