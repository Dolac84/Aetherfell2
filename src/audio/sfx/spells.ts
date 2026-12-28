import type { Content, Effect, RuneId, SpellDef, StatusDef } from '../../types';
import type { AudioEngine } from '../engine';
import { clamp, hashString, jit, rint, rnd, stable } from './vary';
import { ELEMENT_RUNS } from './spellRuns';
import { DIAL_SOUNDS, ELEMENT_STRIKES, FORM_WINDS } from './runeStrikes';
import { DELIVERY_SOUNDS, ELEMENT_SOUNDS, type Element, type SoundLayer } from './spellVoices';

/**
 * Spell and status sounds, built from what the magic actually does.
 *
 * A spell is a list of effects (damage of a kind, heat, soak, chill, push, heal, status…). Each
 * effect adds a sonic ingredient (an "element"): heat crackles and roars, soak bubbles, chill
 * tinkles, push whooshes, blunt force rumbles, healing chimes. The delivery shapes the sound
 * (a fast bolt is short and bright, a lobbed orb thumps, a wave sweeps, a nova blooms outward, a
 * ward swells inward), power makes it deeper and louder, and the spell colour tints it.
 * Nothing in a cast is a note for its own sake: every rune is heard as what it is (runeStrikes.ts), and spoken (chant.ts).
 *
 * A new rune or status needs no audio code: its effects already say how it sounds. The recipes
 * themselves are data in spellVoices.ts.
 */
export type { Element };

type Mix = Map<Element, number>;

/** Status tags that name a feeling the sound palette knows. Unknown tags fall back to 'arcane'. */
const TAG_ELEMENT: Readonly<Record<string, Element>> = {
  fire: 'flame',
  cold: 'frost',
  water: 'water',
  poison: 'venom',
  stun: 'daze',
  warm: 'warmth',
  haste: 'storm',
  cheer: 'warmth',
  hurt: 'daze',
  drink: 'daze',
  down: 'earth',
  hush: 'hush',
};

function add(m: Mix, el: Element, w: number): void {
  if (w > 0) m.set(el, (m.get(el) ?? 0) + w);
}

/** Which elements a list of effects is made of, and how strongly. */
export function elementsOf(c: Content, effects: readonly Effect[], into: Mix = new Map(), depth = 0): Mix {
  for (const e of effects) {
    switch (e.type) {
      case 'damage': {
        const w = clamp(e.amount / 8, 0.2, 1.5);
        if (e.kind === 'fire') add(into, 'flame', w);
        else if (e.kind === 'cold') add(into, 'frost', w);
        else if (e.kind === 'poison') add(into, 'venom', w);
        else if (e.kind === 'shock') add(into, 'storm', w * 1.2);
        else if (e.kind === 'sonic') add(into, 'echo', w * 2);
        else if (e.kind === 'blunt' || e.kind === 'fall') add(into, 'earth', w * 1.2);
        else if (e.kind === 'cut' || e.kind === 'pierce') add(into, 'blade', w);
        else add(into, 'arcane', w);
        break;
      }
      case 'voice':
        add(into, 'echo', e.carry);
        break;
      case 'heat':
        add(into, 'flame', e.amount);
        break;
      case 'soak':
        add(into, 'water', e.amount * 1.2);
        break;
      case 'chill':
        add(into, 'frost', e.amount);
        break;
      case 'push':
        add(into, 'wind', clamp((e.force + (e.lift ?? 0)) / 10, 0.15, 1.4));
        break;
      case 'heal':
        add(into, 'life', clamp(e.amount / 12, 0.4, 1.5));
        break;
      case 'restore':
        add(into, 'life', 0.5);
        break;
      case 'knit':
      case 'cure':
        add(into, 'life', 0.35);
        break;
      case 'coat':
        add(into, 'oil', 1);
        break;
      case 'spawn':
        add(into, 'summon', 1);
        break;
      case 'status': {
        const s = c.statuses[e.id];
        if (s && depth < 2) statusElements(c, s, into, 0.35, depth + 1);
        else add(into, 'arcane', 0.4);
        break;
      }
    }
  }
  return into;
}

function statusElements(c: Content, s: StatusDef, into: Mix, w: number, depth: number): void {
  let known = false;
  for (const tag of s.tags) {
    const el = TAG_ELEMENT[tag];
    if (el) {
      add(into, el, w);
      known = true;
    }
  }
  if (s.disables) {
    add(into, 'daze', w * 0.6);
    known = true;
  }
  for (const ev of s.every) {
    const sub = elementsOf(c, ev.effects, new Map(), depth);
    for (const [el, v] of sub) add(into, el, v * w * 0.5);
    if (sub.size) known = true;
  }
  if (!known) add(into, 'arcane', w * 0.5);
}

/** The strongest elements first, with weights normalised so the loudest is 1. */
function ranked(m: Mix, max = 3): [Element, number][] {
  const list = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, max);
  const top = list[0]?.[1] ?? 1;
  return list.map(([el, w]) => [el, clamp(w / top, 0.25, 1)]);
}

/** How a spell colour tints its sound: brighter, bluer colours sound higher and clearer. */
function brightness(color: { r: number; g: number; b: number }): number {
  const lum = (0.3 * color.r + 0.59 * color.g + 0.11 * color.b) / 255;
  const cool = (color.b - color.r) / 255;
  return 0.8 + lum * 0.35 + cool * 0.2;
}

interface Shape {
  dur: number;
  attack: number;
  /** Multiplies every pitch. */
  p: number;
  level: number;
  /** Filter sweep direction: 1 rising (outward), -1 falling. */
  sweep: number;
}

function shapeOf(s: SpellDef): Shape {
  const d = s.delivery;
  const p = brightness(s.color) / Math.sqrt(Math.max(0.3, s.power));
  const level = clamp(0.75 + s.cost / 60, 0.7, 1.4);
  switch (d.type) {
    case 'bolt':
      return { dur: clamp(8 / d.speed, 0.25, 0.8), attack: 0.01, p: p * clamp(Math.sqrt(d.speed / 15), 0.8, 1.3), level, sweep: 1 };
    case 'cone':
      return { dur: clamp(d.range / 11, 0.4, 1.1), attack: 0.06, p, level, sweep: -1 };
    case 'nova':
      return { dur: clamp(0.35 + d.radius * 0.08, 0.5, 1.4), attack: 0.03, p: p * 0.9, level: level * 1.15, sweep: 1 };
    case 'beam':
      return { dur: 0.45, attack: 0.005, p: p * 1.1, level, sweep: 1 };
    case 'body':
      return { dur: 0.7, attack: 0.35, p: p * 1.05, level: level * 0.85, sweep: 1 };
    case 'brand':
      return { dur: 0.6, attack: 0.2, p, level: level * 0.9, sweep: -1 };
    case 'glyph':
      return { dur: 0.5, attack: 0.02, p: p * 0.9, level, sweep: 1 };
    case 'sprite':
      return { dur: 0.9, attack: 0.25, p: p * 1.1, level, sweep: 1 };
  }
}

/** Plays a list of sound layers: pitch scale `P`, level `L`, length `D`, default attack, sweep direction and burst size. */
function playLayers(e: AudioEngine, out: AudioNode, t: number, layers: readonly SoundLayer[], P: number, L: number, D: number, attack: number, sweep: number, big: number): void {
  for (const ly of layers) {
    if (ly.chance !== undefined && Math.random() >= ly.chance) continue;
    // Fire never catches twice the same way: which part of it leads, how far it sweeps and how sharp it is are new each time.
    const lead = jit(1, 0.35);
    const bend = ly.chord ? 1 : jit(1, 0.2);
    const n = ly.chord ? ly.chord.length : ly.count ? rint(ly.count[0], ly.count[1]) : 1;
    for (let i = 0; i < n; i++) {
      let f = rnd(ly.hz[0], ly.hz[1]) * (ly.fixed ? 1 : P) * (ly.chord?.[i] ?? 1);
      let to = ly.to === undefined ? undefined : f * ly.to * bend;
      // Inward spells run the sweep the other way.
      if (to !== undefined && ly.follow && sweep < 0) [f, to] = [to, f];
      const tt = t + (ly.delay ?? 0) * D + (ly.chord ? i * jit(ly.step ?? 0.06, 0.3) : rnd(0, (ly.scatter ?? 0) * D));
      const dur = Math.max(0.01, jit(ly.dur * D, 0.18));
      const lv = L * ly.level * Math.sqrt(big) * lead * (n > 1 && !ly.chord ? jit(1, 0.4) : 1);
      const att = ly.attack ?? attack;
      if (ly.src === 'noise') e.burst(out, tt, dur, lv, ly.filter ?? 'bandpass', f, { q: jit(ly.q ?? 0.7, 0.25), to, attack: att, hold: ly.hold });
      else {
        e.tone(out, ly.src, f, tt, dur, lv, {
          to,
          from: ly.from === undefined ? undefined : f * ly.from,
          glide: ly.glide,
          attack: att,
          hold: ly.hold,
          vibrato: ly.vibrato,
          vibratoRate: ly.rate && jit(ly.rate, 0.15),
          tremolo: ly.tremolo,
          tremoloRate: ly.trem && jit(ly.trem, 0.15),
          band: ly.band ? { freq: f * ly.band.at, q: ly.band.q } : undefined,
        });
      }
    }
  }
}

/** One element's voice. `big` (0.3..1.6) scales size for bursts. */
function playElement(e: AudioEngine, out: AudioNode, t: number, el: Element, w: number, sh: Shape, mode: 'cast' | 'burst', big = 1): void {
  const cast = mode === 'cast';
  playLayers(e, out, t, ELEMENT_SOUNDS[el][mode], sh.p * jit(1, 0.06), sh.level * w, cast ? sh.dur : 0.4 + big * 0.4, cast ? sh.attack : 0.004, sh.sweep, cast ? 1 : big);
}

const PENTATONIC = [0, 2, 4, 7, 9];

/** A rune's own note: a stable degree of the pentatonic scale chosen from its spoken word. */
function runeSemitone(c: Content, id: RuneId): number {
  const r = c.runes[id];
  const h = hashString(r?.word ?? id);
  const degree = PENTATONIC[h % PENTATONIC.length] ?? 0;
  // Elements sit in the middle, forms above them, augments below.
  const octave = r?.form ? 12 : r?.augment ? -12 : 0;
  return degree + octave;
}

/** Letting go: the elements in the spell's shape, and what its augments do to them. `own`: the caster's seed, for every hand shapes magic a little its own way. */
export function castSpell(e: AudioEngine, out: AudioNode, t: number, c: Content, s: SpellDef, own = 0): void {
  const sh = shapeOf(s);
  sh.p *= 1 + 0.12 * stable(own, 1);
  sh.dur *= 1 + 0.15 * stable(own, 2);
  const mix = elementsOf(c, s.hit);
  if (s.delivery.type !== 'body') elementsOf(c, s.burst.effects, mix);
  const els = ranked(mix);
  if (els.length === 0) els.push(['arcane', 1]);
  for (const [el, w] of els) playElement(e, out, t + rnd(0, 0.02), el, w, sh, 'cast');
  playLayers(e, out, t, DELIVERY_SOUNDS[s.delivery.type], sh.p, sh.level, sh.dur, sh.attack, sh.sweep, 1);
  // A lobbed orb leaves the hand with a soft thump.
  if (s.delivery.type === 'bolt' && s.delivery.gravity > 5) e.tone(out, 'sine', 90 * sh.p, t, 0.2, 0.08, { from: 160 * sh.p, glide: 0.08 });
  // Waves and novas strike at once, so they bloom where they land as part of the cast.
  if (s.delivery.type === 'nova' || s.delivery.type === 'cone') {
    const big = clamp((s.delivery.type === 'nova' ? s.delivery.radius : s.delivery.range) / 5, 0.5, 1.6);
    const top = els[0];
    if (top) playElement(e, out, t + sh.dur * 0.4, top[0], top[1] * 0.6, sh, 'burst', big);
  }
  for (const id of new Set(s.runes)) dialSounds(e, out, t, c, id, sh.level * 0.4, clamp(sh.dur, 0.35, 0.8));
  // Each one more leaves on the heels of the last, a little higher and fainter.
  const lead = els[0];
  for (let k = 1; k < Math.min(3, s.copies) && lead; k++) playElement(e, out, t + 0.09 * k, lead[0], lead[1] * (0.6 - k * 0.15), { ...sh, p: sh.p * (1 + 0.12 * k), dur: sh.dur * 0.7 }, 'cast');
}

/** What an augment does, heard; false for a rune that turns no dial. */
function dialSounds(e: AudioEngine, out: AudioNode, t: number, c: Content, id: RuneId, level: number, dur: number): boolean {
  const a = c.runes[id]?.augment;
  if (!a) return false;
  for (const d of DIAL_SOUNDS) if (a[d.dial] > d.over) playLayers(e, out, t, d.layers, 1, level, dur, 0.02, 1, 1);
  return true;
}

/** One rune worked in, `dur` s long: an element's stuff caught in the hand, a form's stir of the air, an augment's push. */
export function runeStrike(e: AudioEngine, out: AudioNode, t: number, c: Content, id: RuneId, level: number, dur: number): void {
  const r = c.runes[id];
  if (!r || dialSounds(e, out, t, c, id, level * 0.4, dur)) return;
  if (r.form) return playLayers(e, out, t, FORM_WINDS[r.form.delivery.type], 1, level * 0.9, dur * 1.2, 0.03, 1, 1);
  const top = ranked(elementsOf(c, r.essence?.hit ?? []), 1)[0]?.[0] ?? 'arcane';
  const rows = ELEMENT_STRIKES[top];
  playLayers(e, out, t, rows ?? ELEMENT_SOUNDS[top].cast, jit(1, 0.06), level * (rows ? 0.4 : 1), dur, 0.01, 1, 1);
}

/** The form's wind-up under the words, `secs` long. */
export function windUp(e: AudioEngine, out: AudioNode, t: number, s: SpellDef, secs: number): void {
  const sh = shapeOf(s);
  playLayers(e, out, t, FORM_WINDS[s.delivery.type], sh.p, sh.level * 0.5, Math.max(0.15, secs), 0.05, 1, 1);
}

/** One breath of a spell at work (flying, lingering, clinging, gathering): its elements' own hiss or hum, `dur` seconds long, `rise` its pitch. */
export function runSpell(e: AudioEngine, out: AudioNode, t: number, c: Content, s: SpellDef, dur: number, level: number, rise = 1): void {
  const sh = shapeOf(s);
  const mix = elementsOf(c, s.hit);
  elementsOf(c, s.burst.effects, mix);
  const els = ranked(mix, 2);
  if (els.length === 0) els.push(['arcane', 1]);
  for (const [el, w] of els) playLayers(e, out, t, ELEMENT_RUNS[el], sh.p * rise * jit(1, 0.05), sh.level * level * w, dur, dur * 0.2, 1, 1);
}

/** A bolt bursting where it lands: the burst effects (or the hit ones) at the size of the burst. */
export function burstSpell(e: AudioEngine, out: AudioNode, t: number, c: Content, s: SpellDef): void {
  const sh = shapeOf(s);
  const mix = elementsOf(c, s.burst.effects);
  if (mix.size === 0) elementsOf(c, s.hit, mix);
  const big = clamp(s.burst.radius / 2.5, 0.3, 1.6);
  const els = ranked(mix, 2);
  if (els.length === 0) els.push(['arcane', 1]);
  for (const [el, w] of els) playElement(e, out, t, el, w, sh, 'burst', big);
}

/** Runes sung as a quick rising figure in the current key (wounds closing; a cast has no tune). */
export function runeMotif(e: AudioEngine, out: AudioNode, t: number, c: Content, runes: readonly RuneId[], keyRoot: number, level: number): void {
  // keyRoot is a pitch class (0 = C); the figure sits around the octave above middle C.
  const base = 523.25 * Math.pow(2, keyRoot / 12);
  runes.forEach((id, i) => {
    const f = base * Math.pow(2, runeSemitone(c, id) / 12);
    const tt = t + i * jit(0.075, 0.25);
    e.tone(out, 'sine', f, tt, jit(0.8, 0.15), level * jit(1, 0.15), { attack: 0.01, detune: rnd(-6, 6) });
    e.tone(out, 'triangle', f * 2, tt, 0.4, level * 0.2, { attack: 0.005 });
  });
}

/**
 * A condition taking hold: its elements (from its tags and repeating effects) plus a short line
 * that falls for harmful conditions and rises for good ones, pitched from its tint.
 */
export function statusOn(e: AudioEngine, out: AudioNode, t: number, c: Content, s: StatusDef, level: number): void {
  const mix: Mix = new Map();
  statusElements(c, s, mix, 1, 1);
  const harmful = s.move < 1 || s.disables || s.panic || s.every.some((ev) => ev.effects.some((x) => x.type === 'damage'));
  const tint = s.tint ?? { r: 200, g: 200, b: 220 };
  const p = brightness(tint);
  const sh: Shape = { dur: 0.35, attack: 0.02, p, level: level * 0.6, sweep: harmful ? -1 : 1 };
  for (const [el, w] of ranked(mix, 2)) playElement(e, out, t, el, w * 0.7, sh, 'cast');
  const f = 500 * p * jit(1, 0.05);
  e.tone(out, 'sine', f, t, 0.45, level * 0.012, { to: harmful ? f * 0.7 : f * 1.35, attack: 0.02 });
  e.burst(out, t, 0.45, level * 0.12, 'bandpass', f, { q: 3, attack: 0.03, to: harmful ? f * 0.6 : f * 1.5 });
}

/** Any list of effects going off around a point (a trap, a thrown flask): its elements, sized by radius. */
export function effectBurst(e: AudioEngine, out: AudioNode, t: number, c: Content, effects: readonly Effect[], radius: number): void {
  const big = clamp(radius / 2.5, 0.3, 1.6);
  const sh: Shape = { dur: 0.6, attack: 0.02, p: 1, level: 1.1, sweep: 1 };
  const els = ranked(elementsOf(c, effects), 2);
  if (els.length === 0) els.push(['earth', 0.6]);
  for (const [el, w] of els) playElement(e, out, t, el, w, sh, 'burst', big);
}
