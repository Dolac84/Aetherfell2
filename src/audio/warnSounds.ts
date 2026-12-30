// What a listener is warned by: moods turning, war cries and horns, and blows being wound up, each louder when it is meant for you or comes from behind you
import { TICK_RATE, type Entity, type SimEvent, type SimState, ungraded } from '../types';
import { CONTENT, itemDef } from '../content';
import { asItem } from './struck';
import { clink } from './poseSounds';
import type { GameAudio } from './gameAudio';
import { creak, hashString, jit, leather, nockArrow, rustle, swing, warHorn } from './sfx';
import type { SwingOpts } from './sfx';

/** Louder for whoever it is meant for, more so out of sight; and what weight it has when channels run short. */
const MENACE = { you: 1.35, behind: 1.25, others: 0.8, prio: 2, near: 14 } as const;

/** How a threat from this one reaches you: is it set on you, how loud that makes it, how it is weighed. */
export function menace(a: GameAudio, ent: Entity | undefined, localId: number | null): { you: boolean; k: number; prio: number } {
  if (!ent?.ai) return { you: false, k: 1, prio: 1 };
  if (localId === null || ent.ai.target !== localId) return { you: false, k: MENACE.others, prio: 1 };
  return { you: true, k: MENACE.you * (a.where(ent.pos.x, ent.pos.y).ahead < 0 ? MENACE.behind : 1), prio: MENACE.prio };
}

/** How the thing in its hand cuts the air: its own note, its nicks, how thin its edge is. */
function edgeOf(o: Entity | undefined): Pick<SwingOpts, 'own' | 'worn' | 'edge'> {
  const id = o?.actor?.weapon;
  if (!id) return { own: o?.id ?? 0, edge: 0 };
  const it = itemDef(CONTENT, id);
  return { own: hashString(ungraded(id).replace(/@.*$/, '')), worn: asItem(id).worn, edge: it?.weapon?.kind === 'cut' ? 1 : it?.weapon?.kind === 'pierce' ? 0.5 : 0 };
}

const VOICE = { wary: ['wary', 0.9, 24], hail: ['call', 1.2, 45], roused: ['roused', 1.1, 60], lost: ['lost', 0.9, 28], afraid: ['afraid', 0.9, 34] } as const;

/** Plays this event's sound if it is one of these; false when it is not. */
export function warnSounds(a: GameAudio, ev: SimEvent, state: SimState, localId: number | null): boolean {
  const e = a.e;
  if (!e) return false;
  const t = e.now;
  switch (ev.type) {
    case 'mood': {
      const ent = state.entities.get(ev.entity);
      const m = menace(a, ent, localId);
      const [voice, level, far] = VOICE[ev.mood];
      if (ev.cry) a.say(ent, ev.cry === 'call' ? 'warcry' : 'answer', (ev.cry === 'call' ? 1.4 : 1.1) * m.k, ev.cry === 'call' ? 120 : 80, Math.max(1.6, m.prio));
      else a.say(ent, voice, level * m.k, far, Math.max(ev.mood === 'roused' ? 1.6 : 1, m.prio));
      return true;
    }
    case 'horn': {
      const d = a.where(ev.x, ev.y, ev.z).d;
      const out = a.at(ev.x, ev.y, CONTENT.rules.senses.loud.horn ? CONTENT.rules.senses.loud.horn * 2.5 : 200, ev.z, 2.2);
      if (!out) return true;
      const at = t + Math.min(1.5, d / 340);
      e.emitters.hold(out, at + 2.6);
      warHorn(e, out, at, ev.says, ev.entity, 0.075 * Math.min(18, 1 + d / 6));
      return true;
    }
    case 'swing': {
      const ent = state.entities.get(ev.entity);
      const m = menace(a, ent, localId);
      const out = a.at(ev.x, ev.y, 30, ent?.z, Math.max(1.1, m.prio));
      if (!out) return true;
      const w = a.weaponOf(ent);
      const mine = ent?.player !== undefined;
      const sw = ent?.actor?.swing;
      const lands = sw ? Math.max(0, (sw.strikeAt - sw.t) / TICK_RATE) : 0;
      // A wound-up blow is a deeper, louder whoosh, and it goes by as the blow does.
      swing(e, out, t, { reach: (w?.reach ?? 1.4) * (1 + ev.power * 0.5), speed: (w?.speed ?? 1) * (1 - ev.power * 0.35), level: (mine ? 0.15 : 0.1) * (1 + ev.power * 0.8) * m.k, lands, ...edgeOf(ent) });
      if (mine || !ent) {
        if (Math.random() < 0.35 + ev.power * 0.5) a.say(ent, 'attack', 0.5 * (0.7 + ev.power * 0.5), 30);
        return true;
      }
      // One about to strike is heard drawing breath for it; whoever it is meant for always hears it.
      if (lands > 0.15 && (m.you || (Math.random() < 0.4 && a.where(ev.x, ev.y).d < MENACE.near))) {
        a.say(ent, 'brace', 0.8 * m.k, MENACE.near, m.prio, lands * 0.85);
        rustle(e, out, t, 0.05 * m.k, lands * 0.6);
        clink(e, out, t + lands * 0.3, ent, 1.2);
      }
      if (Math.random() < (m.you ? 0.7 : 0.35) + ev.power * 0.5) a.say(ent, 'attack', 0.9 * (0.7 + ev.power * 0.5) * m.k, 30, m.prio, undefined, lands * 0.75);
      return true;
    }
    case 'charge': {
      const ent = state.entities.get(ev.entity);
      const m = menace(a, ent, localId);
      const own = ev.entity === localId;
      const shoots = ent?.actor?.weapon ? itemDef(CONTENT, ent.actor.weapon)?.weapon?.shoots : undefined;
      const out = a.at(ev.x, ev.y, shoots && m.you ? 40 : 25, ent?.z, m.prio);
      if (!out) return true;
      if (ev.stage === 'start' && shoots) {
        // The arrow is heard as the hand brings it and sets it; then the stave is drawn, wood and string creaking, slowing as it bends.
        const on = shoots.set / TICK_RATE;
        if (ent?.actor?.inventory.some((st) => st.count > 0 && itemDef(CONTENT, st.id)?.ammo === shoots.ammo)) nockArrow(e, out, t, 0.02, on * CONTENT.viewmodel.shoot.beats.seat, own ? 0.035 : m.you ? 0.05 : 0.02);
        creak(e, out, t + on, jit(0.7, 0.2), 0.022 * (m.you ? 2.2 : 1), jit(70, 0.2), 0.6);
      } else if (ev.stage === 'full') {
        // Fully wound: grip and leather creak under the strain.
        creak(e, out, t, jit(0.18, 0.2), 0.03 * (own ? 1 : m.k * 1.3), jit(90, 0.2), 1.3);
        if (!own) leather(e, out, t + 0.05, 0.03 * m.k);
      } else if (own) {
        e.burst(out, t, 0.12, 0.03, 'bandpass', jit(240, 0.15), { q: 2, to: 420, attack: 0.05 });
      } else {
        // Someone else's arm going back for a heavy one: cloth, gear, and a long breath filling them.
        rustle(e, out, t, 0.09 * m.k, 0.4);
        clink(e, out, t + 0.08, ent, 1.4);
        a.say(ent, 'brace', 1.1 * m.k, 25, m.prio, 0.7);
      }
      return true;
    }
    default:
      return false;
  }
}
