// A spell being cast, heard: the caster speaks each rune's word as its stuff is caught in the hand, the form's wind-up under it all, cut short if the spell is lost
import { TICK_RATE, type CastBeat, type Entity, type RuneId, type SimEvent, type SimState, type SpellDef } from '../types';
import { CONTENT, castBeats, castManner, composeSpell, isMute, soundShare, spellFor } from '../content';
import type { GameAudio } from './gameAudio';
import { chant, runeStrike, windUp } from './sfx';

/** How far a caster at work is heard (m), and how much louder a friend's or foe's mouth is than your own. */
const FAR = 32;
const MINE = 0.75;
/** Seconds a guest may hear the words before the caster's state shows them at it. */
const GRACE = 0.3;
/** Tones each word stands above the one before, until it starts over. */
const CLIMB = [0, 2, 3, 5];

interface Casting {
  spell: SpellDef;
  beats: readonly CastBeat[];
  from: number;
  next: number;
  seen: boolean;
  out: AudioNode;
}

export class CastSounds {
  private readonly on = new Map<number, Casting>();

  private word(a: GameAudio, o: Entity, out: AudioNode, t: number, spell: SpellDef, rune: RuneId, secs: number, step: number, loud: boolean, level: number): void {
    const pv = a.personOf(o);
    const word = CONTENT.runes[rune]?.word;
    if (!a.e || !pv || !word || isMute(CONTENT, o.status)) return;
    chant(a.e, out, t, pv, castManner(CONTENT, spell).voice, word, secs, level * soundShare(CONTENT, o.status, 'quiet'), step, loud);
  }

  onEvent(a: GameAudio, ev: SimEvent, state: SimState, localId: number): void {
    const e = a.e;
    if (!e) return;
    if (ev.type === 'chant') {
      const o = state.entities.get(ev.entity);
      const spell = spellFor(CONTENT, ev.spell);
      const out = spell ? a.at(ev.x, ev.y, FAR, o?.z, 1.4, o) : null;
      if (!spell || !out) return;
      const secs = spell.channel / TICK_RATE;
      e.emitters.hold(out, e.now + secs + 0.8);
      windUp(e, out, e.now, spell, secs);
      this.on.set(ev.entity, { spell, beats: castBeats(CONTENT, spell), from: e.now, next: 0, seen: false, out });
      if (o) this.play(a, o, ev.entity === localId);
    } else if (ev.type === 'fizzle') {
      const c = this.on.get(ev.entity);
      if (c && typeof GainNode !== 'undefined' && c.out instanceof GainNode) c.out.gain.setTargetAtTime(0, e.now, 0.03);
      this.on.delete(ev.entity);
    } else if (ev.type === 'runeLinked') {
      // Drawn in the air: its stuff caught, its word said at an easy pace, as the spell so far would have it said.
      const o = state.entities.get(ev.entity);
      const out = a.at(ev.x, ev.y, 18, ev.z, 1.2, o);
      if (!out) return;
      const mine = ev.entity === localId;
      runeStrike(e, out, e.now, CONTENT, ev.rune, mine ? 0.55 : 0.7, 0.42);
      const drawn = o?.actor?.sheet.drawing ?? [];
      const sofar = composeSpell(CONTENT, drawn.some((r) => CONTENT.runes[r]?.essence) ? drawn : [...drawn, CONTENT.runeOrder.find((r) => CONTENT.runes[r]?.essence) ?? '']);
      if (o && sofar.ok) this.word(a, o, out, e.now + 0.03, sofar.spell, ev.rune, 0.34 * castManner(CONTENT, sofar.spell).voice.slow, CLIMB[Math.max(0, drawn.length - 1) % CLIMB.length] ?? 0, false, mine ? 0.55 : 0.8);
    }
  }

  private play(a: GameAudio, o: Entity, mine: boolean): void {
    const e = a.e;
    const c = this.on.get(o.id);
    if (!e || !c) return;
    // A little ahead, so a word is never late for its beat.
    for (let b = c.beats[c.next]; b && e.now + 0.03 >= c.from + b.at; b = c.beats[++c.next]) {
      const t = Math.max(e.now, c.from + b.at);
      const build = 0.6 + 0.4 * (c.next / Math.max(1, c.beats.length - 1));
      if (!b.loud) runeStrike(e, c.out, t, CONTENT, b.rune, build * (mine ? 0.8 : 1), Math.max(0.16, Math.min(0.5, b.secs * 1.3)));
      this.word(a, o, c.out, t, c.spell, b.rune, b.secs, b.loud ? 2 : (CLIMB[c.next % CLIMB.length] ?? 0), b.loud, (mine ? MINE : 1) * build);
    }
  }

  update(a: GameAudio, state: SimState, me: Entity): void {
    const e = a.e;
    if (!e) return;
    for (const [id, c] of this.on) {
      const o = state.entities.get(id);
      const at = o?.actor?.sheet.channel?.spell === c.spell.id;
      c.seen ||= at;
      if (!o || c.next >= c.beats.length || (!at && (c.seen || e.now - c.from > GRACE))) this.on.delete(id);
      else this.play(a, o, o === me);
    }
  }
}
