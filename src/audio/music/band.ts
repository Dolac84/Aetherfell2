// The band: turns one step of the current section into notes for every active layer (read by the conductor).
import { BassLines } from './bassLines';
import { VoiceTrims } from './levels';
import { INSTRUMENTS } from './instruments';
import type { InstrumentId } from './instruments';
import type { Synth } from './synth';
import type { Channel } from './mixer';
import type { LayerDef } from './styles';
import type { Section } from './composer';
import { FEEL, strumOf } from './phrasing';
import { MelodyLine, descant } from './melodyLine';
import { ORCHESTRA } from './orchestraData';
import { CHAOS } from './chaos';
import type { Chord } from './theory';
import { MusicRng, bassDegree, chordPitchClasses, degreeToSemis, mtof, voiceLead } from './theory';

export { PRIORITY, midiOf } from './beat';
export type { BarPlan, Beat } from './beat';
import { PRIORITY, midiOf } from './beat';
import type { Beat } from './beat';
import type { SwayNow } from './sway';
import type { LayerRole } from './styleTypes';

export class Band {
  readonly voicings = new Map<number, number[]>();
  private arpIndex = new Map<number, number>();
  private line = new MelodyLine();
  /** The melody note last sung and which way it moved (the descant answers it). */
  private heard = { midi: 0, dir: 0 };
  private lastPair: [number, number] | null = null;
  private bass: BassLines;
  private trims: VoiceTrims;

  constructor(
    private synth: Synth,
    private rng: MusicRng,
  ) {
    this.bass = new BassLines(rng);
    this.trims = new VoiceTrims(synth.ctx);
  }

  /** While a step plays: the role being played and how reactions bend it (never applied to the reactions' own notes). */
  private sw: SwayNow | null = null;
  private role: LayerRole | null = null;

  play(inst: InstrumentId, ch: Channel, t: number, midi: number, dur: number, vel: number, priority: number, bright?: number): void {
    // Nothing in the music sounds for sure (theory's chance is capped), so any note may go missing.
    if (!this.synth.allow(priority) || !this.rng.chance(1)) return;
    if (this.sw && this.role) {
      vel *= this.sw.gain(this.role);
      midi += 12 * this.sw.oct(this.role);
      dur *= this.sw.hold;
    }
    const freq = mtof(midi);
    if (!(freq > 15) || freq > this.synth.ctx.sampleRate * 0.4) return;
    try {
      this.synth.note(INSTRUMENTS[inst].patch, this.trims.into(ch.input, inst), { t, freq, dur, vel: Math.max(0, Math.min(1, vel)), bright });
    } catch {
      // A broken patch must not stop the rest of the band.
    }
  }

  chordNotes(sec: Section, chord: Chord, lo: number, hi: number): number[] {
    const pcs = chordPitchClasses(sec.key, sec.mode, chord);
    const out: number[] = [];
    for (let n = lo; n <= hi; n++) if (pcs.includes(((n % 12) + 12) % 12)) out.push(n);
    return out;
  }

  pad(b: Beat, i: number, l: LayerDef, chord: Chord, t: number, dur: number, energy: number): void {
    const pcs = chordPitchClasses(b.sec.key, b.sec.mode, chord);
    const voicing = voiceLead(pcs, this.voicings.get(i) ?? null, l.lo, l.hi, l.voices ?? 3);
    this.voicings.set(i, voicing);
    const vel = (l.vel ?? 0.8) * (0.7 + energy * 0.4);
    const strum = strumOf(l.instrument, this.rng, voicing.length);
    voicing.forEach((n, k) => this.play(l.instrument, b.channel(i, l), t + strum(k), n, dur, vel, PRIORITY.pad, (l.bright ?? 0.5) * (0.7 + energy * 0.5)));
  }

  /** A low held tone on the chord's root (or the chord itself, voice-led, when it has `voices`), so it moves with the chords. */
  drone(b: Beat, i: number, l: LayerDef, chord: Chord, t: number, dur: number, energy: number): void {
    const many = (l.voices ?? 1) > 1;
    const notes = many
      ? voiceLead(chordPitchClasses(b.sec.key, b.sec.mode, chord), this.voicings.get(i) ?? null, l.lo, l.hi, l.voices ?? 2)
      : [midiOf(b.sec, b.plan.pedal ?? bassDegree(chord), l.lo, l.hi)];
    if (many) this.voicings.set(i, notes);
    for (const n of notes) this.play(l.instrument, b.channel(i, l), t, n, dur, (l.vel ?? 0.8) * (0.7 + energy * 0.3), PRIORITY.drone, l.bright);
  }

  step(b: Beat, t0: number, stepDur: number): void {
    const { sec, plan, step } = b;
    const def = sec.def;
    const steps = sec.meter.steps;
    const isBeat = sec.meter.beats.includes(step);
    const isAccent = sec.meter.accents.includes(step);
    const { energy } = plan;
    this.sw = b.sway?.(t0) ?? null;
    const chord = this.sw?.lean ? { ...plan.chord, degree: plan.chord.degree + this.sw.lean } : plan.chord;
    const human = (): number => 0.88 + this.rng.next() * 0.2;
    const lift = (0.75 + energy * 0.35) * (FEEL.arch[b.bar % 4] ?? 1);

    def.layers.forEach((l, i) => {
      const t = t0 + this.rng.next() * (FEEL.lag[l.role] ?? 0);
      if (!plan.active[i] || b.quiet?.(l.role, t) === true) return;
      const ch = b.channel(i, l);
      this.role = l.role;
      const pri = PRIORITY[l.role];
      const inst = INSTRUMENTS[l.instrument];
      switch (l.role) {
        case 'perc': {
          let hit = sec.drums.get(i)?.[step] ?? 0;
          // Fills: rolls into the next section.
          const fillZone = plan.last && step >= steps - 4;
          if (fillZone && inst.roll === true && energy > 0.4 && hit < 0.5 && this.rng.chance(0.75)) hit = 0.6;
          if (this.sw?.fill && step % 2 === 0 && hit < 0.5) hit = 0.6;
          if (hit <= 0) return;
          // Ghosts only come in once the music has some drive.
          if (hit < 0.5 && energy < 0.35) return;
          if (l.chance !== undefined && hit >= 0.5 && !this.rng.chance(l.chance)) return;
          const accent = hit * (isAccent ? 1 : isBeat ? 0.92 : 0.82);
          const fillUp = fillZone ? 1 + (step - (steps - 4)) * 0.1 : 1;
          let midi = 60;
          if (l.pitch) midi = 69 + 12 * Math.log2(l.pitch / 440);
          else if (inst.kind === 'tuned') midi = midiOf(sec, isAccent && step !== 0 ? 4 : chord.degree, 38, 50);
          this.play(l.instrument, ch, t, midi, 0.2, (l.vel ?? 0.8) * accent * fillUp * human() * lift, pri, l.bright);
          break;
        }
        case 'bass': {
          const changes = sec.chordStarts[b.bar + 1] === true && this.rng.chance(FEEL.approach);
          const next = sec.chordAt[b.bar + 1];
          const h = this.bass.hit(sec, i, l, step, energy, chord.degree, changes && next ? bassDegree(next) : null);
          if (!h) return;
          // A pedal holds its note through every chord; an inverted chord stands on its third or fifth.
          const deg = plan.pedal ?? (h.deg === chord.degree ? bassDegree(chord) : h.deg);
          const low = midiOf(sec, deg, l.lo, l.hi);
          const midi = h.up && low + 12 <= l.hi + 5 ? low + 12 : low;
          this.play(l.instrument, ch, t, midi, stepDur * h.len * 0.92, (l.vel ?? 0.85) * h.vel * human() * lift, pri);
          break;
        }
        case 'arp':
        case 'ostinato': {
          const rate = l.rate ?? 2;
          if (step % rate !== 0) return;
          if (l.chance !== undefined && !this.rng.chance(l.chance)) return;
          const notes = l.role === 'ostinato' ? this.ostinatoNotes(sec, chord, l) : this.chordNotes(sec, chord, l.lo, Math.min(l.hi, l.lo + 19));
          if (notes.length === 0) return;
          const k = this.arpIndex.get(i) ?? 0;
          this.arpIndex.set(i, k + 1);
          const n = notes.length;
          let idx = k % n;
          if (l.shape === 'down') idx = n - 1 - (k % n);
          else if (l.shape === 'updown') {
            const period = Math.max(1, n * 2 - 2);
            const p = k % period;
            idx = p < n ? p : period - p;
          } else if (l.shape === 'random') idx = this.rng.int(n);
          const accent = isAccent ? 1.1 : isBeat ? 0.95 : 0.8;
          const len = stepDur * rate * (l.role === 'ostinato' ? 0.8 : 2.5);
          this.play(l.instrument, ch, t, notes[idx] ?? notes[0] ?? 60, len, (l.vel ?? 0.75) * accent * human() * lift, pri, (l.bright ?? 0.5) * (0.7 + energy * 0.5));
          break;
        }
        case 'stab': {
          const on = isAccent || (energy > 0.75 && isBeat && this.rng.chance(0.4));
          if (!on) return;
          const voicing = voiceLead(chordPitchClasses(sec.key, sec.mode, chord), this.voicings.get(i) ?? null, l.lo, l.hi, 3);
          this.voicings.set(i, voicing);
          const strum = strumOf(l.instrument, this.rng, voicing.length);
          voicing.forEach((v, k) => this.play(l.instrument, ch, t + strum(k), v, stepDur * 1.5, 0.75 * lift * human(), pri, l.bright));
          break;
        }
        case 'melody':
          this.melody(b, l, ch, t, stepDur, lift);
          break;
        case 'counter':
          this.counter(b, i, l, ch, t, stepDur, lift);
          break;
        case 'texture': {
          const p = (l.chance ?? 0.05) * (0.6 + energy * 0.8);
          if (!this.rng.chance(p)) return;
          const midi = l.lo + this.rng.int(Math.max(1, l.hi - l.lo));
          const tones = this.chordNotes(sec, chord, l.lo, l.hi);
          const note = inst.kind === 'tone' && tones.length > 0 ? (tones[this.rng.int(tones.length)] ?? midi) : midi;
          this.play(l.instrument, ch, t, note, this.rng.range(2, 6), (l.vel ?? 0.8) * human(), pri, l.bright);
          break;
        }
        default:
          break;
      }
    });
    this.sw = null;
    this.role = null;
  }

  /** A stray instrument breaks in for a few chord tones somewhere in this bar. */
  rogue(b: Beat, inst: InstrumentId, ch: Channel, t: number, stepDur: number): void {
    const tones = this.chordNotes(b.sec, b.plan.chord, 64, 81);
    const count = 1 + this.rng.int(this.rng.chance(CHAOS.rogueRun) ? 7 : 3);
    let s = this.rng.int(b.sec.meter.steps - 2);
    for (let k = 0; k < count && tones.length > 0; k++) {
      this.play(inst, ch, t + s * stepDur, this.rng.pick(tones), stepDur * this.rng.pick([1, 2, 3]), 0.4 + this.rng.next() * 0.2, 0.5);
      s += this.rng.pick([1, 2, 3]);
    }
  }

  private ostinatoNotes(sec: Section, chord: Chord, l: LayerDef): number[] {
    const root = midiOf(sec, chord.degree, l.lo, l.hi);
    const fifth = midiOf(sec, chord.degree + 4, l.lo, l.hi);
    const third = midiOf(sec, chord.degree + 2, l.lo, l.hi);
    const up = root + 12 <= l.hi ? root + 12 : root;
    switch (sec.key % 3) {
      case 0:
        return [root, root, up, root, fifth, root, up, fifth];
      case 1:
        return [root, root, fifth, root, root, third, fifth, up];
      default:
        return [root, fifth, root, up, root, fifth, third, fifth];
    }
  }

  private melody(b: Beat, l: LayerDef, ch: Channel, t: number, stepDur: number, lift: number): void {
    const { sec, plan, step, bar } = b;
    // A breathing bar rests, except where a phrase closes on its cadence.
    const cadence = bar % 4 === 3 || bar === sec.bars - 1;
    if (plan.melodyRests && (!cadence || step < sec.meter.steps / 2)) return;
    for (const n of this.line.tune(sec, bar, plan, this.rng)) {
      if (n.step === step) this.sing(b, l, ch, t, n.deg, stepDur * n.len * 0.92, n.vel * lift);
    }
  }

  /** One melody note, and now and then a softer second voice a third or sixth below it, in the scale. */
  private sing(b: Beat, l: LayerDef, ch: Channel, t: number, deg: number, dur: number, vel: number): void {
    const midi = midiOf(b.sec, deg, l.lo, l.hi);
    this.heard = { midi, dir: Math.sign(midi - this.heard.midi) };
    this.play(l.instrument, ch, t, midi, dur, vel, PRIORITY.melody, l.bright);
    // A second instrument doubles the line an octave up (an octave down if that would be shrill).
    const d = b.sec.double;
    if (d && l === b.sec.def.layers.find((x) => x.role === 'melody')) this.play(d, ch, t, midi + (midi > 79 ? -12 : 12), dur, vel * ORCHESTRA.double, PRIORITY.counter, l.bright);
    if (!l.harmony || !this.rng.chance(l.harmony)) return;
    const under = this.rng.chance(0.7) ? 2 : 5;
    const drop = degreeToSemis(b.sec.mode, deg) - degreeToSemis(b.sec.mode, deg - under);
    this.play(l.instrument, ch, t, midi - drop, dur, vel * 0.6, PRIORITY.counter, l.bright);
  }

  private counter(b: Beat, i: number, l: LayerDef, ch: Channel, t: number, stepDur: number, lift: number): void {
    const { sec, plan, step, bar } = b;
    const steps = sec.meter.steps;
    const melodyOn = plan.active.some((a, k) => a && sec.def.layers[k]?.role === 'melody');
    if (plan.melodyRests || !melodyOn) {
      // Take the tune while the melody breathes, an octave apart.
      for (const n of this.line.tune(sec, bar, plan, this.rng)) {
        if (n.step === step) this.play(l.instrument, ch, t, midiOf(sec, n.deg, l.lo, l.hi), stepDur * n.len * 0.9, 0.75 * n.vel * lift, PRIORITY.counter, l.bright);
      }
      return;
    }
    // Otherwise a slow descant on chord tones.
    if (step === 0 || step === Math.floor(steps / 2)) {
      if (!this.rng.chance(0.7)) return;
      const midi = descant(sec, plan.chord, l.lo, l.hi, this.voicings.get(i)?.[0], this.heard, this.lastPair, this.rng);
      this.lastPair = [midi, this.heard.midi];
      this.voicings.set(i, [midi]);
      this.play(l.instrument, ch, t, midi, stepDur * (steps / 2) * 0.9, 0.6 * lift, PRIORITY.counter, l.bright);
    }
  }
}
