// The runebook held open on the spells you cast lately, heard by you alone: things lifting off the page, a leaf stirred as the finger goes from spell to spell, and the spell shown there working, small and close
import type { SpellId, SpellPagesView } from '../types';
import { CONTENT, spellDemo, spellKey } from '../content';
import type { DemoBody, SpellDemo } from '../content/spellDemo';
import type { AudioEngine } from './engine';
import type { GameAudio } from './gameAudio';
import { RUNS } from './magicSounds';
import { burstSpell, castSpell, jit, rnd, runSpell, runeStrike } from './sfx';

/** The little spell against one cast for real: the first time round, how much of that is left each time after, and the least; a rune touched. */
const LEVEL = { first: 0.42, again: 0.6, least: 0.18, rune: 0.2 };
/** What is left of one spell fades this fast (s) as another is touched. */
const FADE = 0.05;

/** Lifting off the page: air drawn up out of the spine, a leaf or two, and each line's small flick as it comes to its place. */
function rises(e: AudioEngine, out: AudioNode, t: number, rows: number): void {
  e.burst(out, t, 0.42, 0.1, 'bandpass', jit(420, 0.1), { q: 1.3, to: 2300, attack: 0.16 });
  e.burst(out, t + 0.05, 0.3, 0.045, 'highpass', jit(3000, 0.1), { q: 0.7, attack: 0.12 });
  e.tone(out, 'sine', jit(92, 0.05), t, 0.4, 0.05, { to: 150, attack: 0.12 });
  for (let i = 0; i < 5; i++) e.burst(out, t + i * jit(0.045, 0.2), rnd(0.025, 0.05), rnd(0.05, 0.09), 'bandpass', rnd(1700, 4200), { q: 1.5, attack: 0.005 });
  for (let i = 0; i < rows; i++) e.burst(out, t + 0.24 + i * 0.03, 0.05, 0.035, 'bandpass', jit(1500 + i * 210, 0.06), { q: 3, to: 2600 + i * 210, attack: 0.012 });
}

/** The finger on another line: a leaf's edge under it and a breath of air. */
function stirs(e: AudioEngine, out: AudioNode, t: number, row: number): void {
  e.burst(out, t, 0.035, 0.1, 'bandpass', jit(2500 - row * 110, 0.08), { q: 1.8, attack: 0.002 });
  e.burst(out, t + 0.012, 0.11, 0.05, 'bandpass', jit(900, 0.1), { q: 1.2, to: 1700, attack: 0.03 });
}

export class PageSounds {
  private shown = -2;
  private id: SpellId = '';
  private last = -1;
  private rounds = 0;
  private out: GainNode | null = null;
  private due = new Map<DemoBody, number>();

  private hush(e: AudioEngine): void {
    const o = this.out;
    this.out = null;
    if (!o) return;
    o.gain.setTargetAtTime(0, e.now, FADE);
    setTimeout(() => o.disconnect(), FADE * 8000);
  }

  follow(a: GameAudio, v: SpellPagesView | null): void {
    const e = a.e;
    if (!e) return;
    const t = e.now;
    if (!v) {
      if (this.shown !== -2) this.hush(e);
      this.shown = -2;
      return;
    }
    if (this.shown === -2) rises(e, e.sfx, t, v.rows.length);
    else if (v.shown !== this.shown) stirs(e, e.sfx, t, v.shown);
    if (v.shown !== this.shown) {
      this.hush(e);
      this.shown = v.shown;
      this.id = spellKey(v.rows[v.shown] ?? []);
      this.last = -1;
      this.rounds = 0;
      this.due.clear();
    }
    const demo = this.id ? spellDemo(CONTENT, this.id) : null;
    if (demo && !v.picked) this.play(e, demo, v.since % demo.loop);
  }

  /** What lies between the last look and this one is heard, as the page shows it (render/vfx/spellMini.ts). */
  private play(e: AudioEngine, d: SpellDemo, t: number): void {
    const round = t < this.last;
    if (round) {
      this.rounds++;
      this.due.clear();
    }
    if (!this.out) {
      this.out = e.ctx.createGain();
      this.out.connect(e.sfx);
    }
    const out = this.out;
    const loud = Math.max(LEVEL.least, LEVEL.first * LEVEL.again ** this.rounds);
    out.gain.setTargetAtTime(loud, e.now, 0.01);
    const met = (at: number): boolean => (round ? at > this.last || at <= t : at > this.last && at <= t);
    // A fan of bolts bursts as one, as far as the ear can tell.
    let bursts = 0;
    for (const q of d.cues) {
      if (!met(q.at)) continue;
      if (q.what === 'cast') castSpell(e, out, e.now, CONTENT, q.spell);
      else if (q.what === 'burst' && bursts++ < 2) burstSpell(e, out, e.now, CONTENT, q.spell);
    }
    d.touches.forEach((at, i) => met(at) && runeStrike(e, out, e.now, CONTENT, d.spell.runes[i] ?? '', LEVEL.rune / LEVEL.first, 0.22));
    let heard = 0;
    for (const b of d.bodies) {
      if (t < b.from || t >= b.to || heard++ > 1) continue;
      if (e.now < (this.due.get(b) ?? 0)) continue;
      const R = RUNS[b.as];
      this.due.set(b, e.now + jit(R.every, 0.12));
      runSpell(e, out, e.now, CONTENT, b.spell, Math.min(R.breath, b.to - t + 0.1), R.level);
    }
    this.last = t;
  }
}
