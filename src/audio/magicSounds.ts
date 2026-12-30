// Magic heard while it is at work, read from state: bolts hissing past, clouds seething, glyphs waiting, wisps, what clings to a body or blade, a spell gathering in the hand; and lightning leaping
import type { Entity, SimEvent, SimState, SpellId } from '../types';
import { CONTENT, spellFor } from '../content';
import type { GameAudio } from './gameAudio';
import { jit, runSpell, rnd } from './sfx';
import { thingsNear } from '../nearby';

/** Each state of a spell: loudness, one breath and the gap to the next (s), how far it is heard (m), its weight when channels run short. */
export const RUNS = {
  fly: { level: 1, breath: 0.4, every: 0.24, far: 45, prio: 1.1 },
  zone: { level: 0.9, breath: 1.1, every: 0.75, far: 30, prio: 0.8 },
  sprite: { level: 0.5, breath: 1, every: 0.8, far: 22, prio: 0.6 },
  rest: { level: 0.3, breath: 1.6, every: 2.6, far: 10, prio: 0.4 },
  aura: { level: 0.45, breath: 1.2, every: 1.5, far: 18, prio: 0.5 },
  brand: { level: 0.3, breath: 1.2, every: 1.9, far: 12, prio: 0.4 },
  gather: { level: 0.8, breath: 0.7, every: 0.45, far: 25, prio: 0.9 },
} as const;
type Run = keyof typeof RUNS;

/** The nearest this many are heard; how often they are looked over (s). */
const NEAREST = 8;
const LOOK = 0.08;

export class MagicSounds {
  private due = new Map<string, number>();
  private timer = 0;

  update(a: GameAudio, state: SimState, me: Entity, dt: number): void {
    const e = a.e;
    this.timer -= dt;
    if (!e || this.timer > 0) return;
    this.timer = LOOK;
    const on: { o: Entity; run: Run; spell: SpellId; d: number; k: number }[] = [];
    for (const o of thingsNear(state, me.pos.x, me.pos.y, RUNS.fly.far)) {
      if (o.dead || (!o.projectile && !o.actor)) continue;
      const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, o.z - me.z);
      const put = (run: Run, spell: SpellId, k = 1): void => {
        if (d < RUNS[run].far) on.push({ o, run, spell, d, k });
      };
      if (o.projectile) put(o.projectile.mode ?? 'fly', o.projectile.spell);
      const act = o.actor;
      if (!act) continue;
      if (act.aura) put('aura', act.aura.spell);
      if (act.brand) put('brand', act.brand.spell);
      const ch = act.sheet.channel;
      // It swells as it gathers, so you hear how near it is to being let go.
      if (ch) put('gather', ch.spell, 0.3 + 0.7 * Math.min(1, ch.t / Math.max(1, spellFor(CONTENT, ch.spell)?.channel ?? 1)));
    }
    const seen = new Map<string, number>();
    for (const { o, run, spell, k } of on.sort((x, y) => x.d - y.d).slice(0, NEAREST)) {
      const R = RUNS[run];
      const key = `${run}:${o.id}`;
      const due = this.due.get(key) ?? 0;
      seen.set(key, due);
      if (e.now < due) continue;
      seen.set(key, e.now + jit(R.every, 0.12));
      const s = spellFor(CONTENT, spell);
      const out = s ? a.at(o.pos.x, o.pos.y, R.far, o.z + (o.actor ? 1.1 : 0), R.prio, o) : null;
      if (s && out) runSpell(e, out, e.now, CONTENT, s, R.breath, R.level * k, run === 'gather' ? 0.8 + 0.4 * k : 1);
    }
    this.due = seen;
  }

  onEvent(a: GameAudio, ev: SimEvent): void {
    const e = a.e;
    if (ev.type !== 'spellBeam' || !e) return;
    const s = spellFor(CONTENT, ev.spell);
    const out = s && a.recent.hit('beam', e.now, 0.08) < 4 ? a.at(ev.tx, ev.ty, 60, ev.tz, 1.1) : null;
    // Its far end, spitting where it holds on; the hand it left has the cast's own sound.
    if (s && out) for (let i = 0; i < 3; i++) runSpell(e, out, e.now + i * 0.07 + rnd(0, 0.02), CONTENT, s, 0.25, 1.1 - i * 0.3, 1.2);
  }
}
