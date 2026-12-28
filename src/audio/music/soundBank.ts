// Every rendered sound the music is holding: made on a worker core, kept within a memory budget, and dealt out so repeated notes differ.
import { DRUMS, type Drum } from './drums';
import { type SoundId, renderSound } from './soundRender';
import type { Rendered, SoundAsk } from './soundTypes';
import { TONES, type Tone } from './tones';


/** Hands a sound to another core and gives it back when done; answers false when there is none. Set once at the start (main.ts). */
export const soundWork: { maker: ((key: string, ask: SoundAsk, done: (r: Rendered) => void) => boolean) | null } = { maker: null };

export interface Sound {
  buf: AudioBuffer;
  loop?: [number, number];
  even: number;
  bytes: number;
}

/** What to play: the sound and how fast to run it to land on the pitch. */
export interface Dealt {
  sound: Sound;
  rate: number;
}

/** Semitones between the pitches a sound is made at: lone voices, whole sections (wide, so twice the memory, and blurred anyway), and drums that follow the harmony. */
const STEP = { lone: 2, section: 3, drum: 4 };
const stepOf = (id: SoundId): number => {
  if (id in DRUMS) return STEP.drum;
  const tone = (TONES as Record<string, Tone>)[id];
  return tone && tone.width > 0 ? STEP.section : STEP.lone;
};
/** How far (semitones) a note may borrow another pitch's sound while its own is being made. */
const REACH = 5;
/** A sound asked of another core and not back after this long is asked for again (a new world drops what was waiting). */
const LOST_MS = 4000;

const midiOf = (f: number): number => 69 + 12 * Math.log2(f / 440);
const hz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export class SoundBank {
  private held = new Map<string, Sound>();
  private asked = new Map<string, number>();
  /** Sounds the bank must make itself, when no other core does. */
  private queue: [string, SoundAsk][] = [];
  private restUntil = 0;
  /** The take or pitch each voice played last, so the next is another. */
  private last = new Map<string, string>();
  /** Bytes held now. */
  bytes = 0;
  /** Told when a sound arrives (notes may be waiting for it). */
  arrived: ((key: string) => void) | null = null;

  constructor(
    private ctx: BaseAudioContext,
    private budget = 28e6,
  ) {}

  get size(): number {
    return this.held.size;
  }

  /** The sound for a note, or the key of the one being made if nothing near enough is held yet. */
  get(id: SoundId, freq: number, loud: 0 | 1): Dealt | string {
    const drum = (DRUMS as Record<string, Drum>)[id];
    return drum ? this.stroke(id, drum, freq, loud) : this.pitch(id, freq, loud, 0);
  }

  /** Asks for a sound ahead of need. */
  prepare(id: SoundId, freq: number, loud: 0 | 1): void {
    const drum = (DRUMS as Record<string, Drum>)[id];
    const step = stepOf(id);
    const root = drum && !drum.pitched ? 60 : Math.round(midiOf(freq) / step) * step;
    for (let t = 0; t < (drum ? (drum.takes ?? 3) : 1); t++) this.want(id, root, loud, t);
  }

  /** An unpitched stroke: any take but the last one played. */
  private stroke(id: SoundId, d: Drum, freq: number, loud: 0 | 1): Dealt | string {
    const takes = d.takes ?? 3;
    const first = Math.floor(Math.random() * takes);
    if (d.pitched) return this.pitch(id, freq, loud, first);
    const name = `${id}${loud}`;
    const before = this.last.get(name);
    let found: [string, Sound] | null = null;
    let missing = '';
    for (let k = 0; k < takes; k++) {
      const t = (first + k) % takes;
      const key = `${id}|60|${loud}|${t}`;
      const s = this.held.get(key);
      if (!s) missing ||= this.want(id, 60, loud, t);
      else if (!found || found[0] === before) found = [key, s];
    }
    // The other way of playing it beats silence.
    if (!found) {
      const key = `${id}|60|${1 - loud}|${first}`;
      const s = this.held.get(key);
      if (!s) return missing;
      found = [key, s];
    }
    this.last.set(name, found[0]);
    return { sound: this.touch(...found), rate: (freq / 261.63) * (1 + (Math.random() - 0.5) * 0.012) };
  }

  private pitch(id: SoundId, freq: number, loud: 0 | 1, take: number): Dealt | string {
    const step = stepOf(id);
    const midi = midiOf(freq);
    const root = Math.round(midi / step) * step;
    const key = `${id}|${root}|${loud}|${take}`;
    let at = root;
    let found = this.held.get(key);
    let from = key;
    if (!found) this.want(id, root, loud, take);
    // The same note again: take it from the next pitch along, so it is a new performance and not a copy.
    if (!found || (this.last.get(id) === key && step === STEP.lone)) {
      const side = midi >= root ? 1 : -1;
      for (const d of found ? [side * step, -side * step] : [side * step, -side * step, side * step * 2, -side * step * 2]) {
        if (Math.abs(root + d - midi) > REACH) continue;
        const k = `${id}|${root + d}|${loud}|${take}`;
        const s = this.held.get(k) ?? (found ? undefined : this.held.get(`${id}|${root + d}|${1 - loud}|${take}`));
        if (!s) continue;
        [found, from, at] = [s, k, root + d];
        break;
      }
      // None yet: have one made for the next time.
      if (from === key && found) this.want(id, root + side * step, loud, take);
    }
    if (!found) return key;
    this.last.set(id, from);
    return { sound: this.touch(from, found), rate: Math.pow(2, (midi - at) / 12) };
  }

  /** The soft and loud sound of one pitch, when both are held (a swelling note fades between them). */
  pair(id: SoundId, freq: number): [Dealt, Dealt] | null {
    const midi = midiOf(freq);
    const step = stepOf(id);
    const root = Math.round(midi / step) * step;
    const a = this.held.get(`${id}|${root}|0|0`) ?? (this.want(id, root, 0, 0), undefined);
    const b = this.held.get(`${id}|${root}|1|0`) ?? (this.want(id, root, 1, 0), undefined);
    if (!a || !b) return null;
    const rate = Math.pow(2, (midi - root) / 12);
    return [{ sound: this.touch(`${id}|${root}|0|0`, a), rate }, { sound: this.touch(`${id}|${root}|1|0`, b), rate }];
  }

  /** Between frames, when no other core does it: makes one waiting sound, then rests a little so frames are not all spent on it. */
  idle(): void {
    if (this.queue.length === 0 || performance.now() < this.restUntil) return;
    this.restUntil = performance.now() + 60;
    const next = this.queue.shift();
    if (next && !this.held.has(next[0])) this.keep(next[0], renderSound({ ...next[1], brief: true }));
  }

  private want(id: SoundId, root: number, loud: 0 | 1, take: number): string {
    const key = `${id}|${root}|${loud}|${take}`;
    if (this.held.has(key)) return key;
    const now = performance.now();
    const when = this.asked.get(key);
    if (when !== undefined && now - when < LOST_MS) return key;
    this.asked.set(key, now);
    const ask: SoundAsk = { id, freq: hz(root), loud, take };
    if (!soundWork.maker?.(`sound ${key}`, ask, (r) => this.keep(key, r)) && !this.queue.some((q) => q[0] === key)) this.queue.push([key, ask]);
    return key;
  }

  private keep(key: string, r: Rendered): void {
    this.asked.delete(key);
    const first = r.data[0];
    if (!first || this.held.has(key)) return;
    const buf = this.ctx.createBuffer(r.data.length, first.length, r.rate);
    r.data.forEach((ch, i) => buf.copyToChannel(ch, i));
    const bytes = first.length * r.data.length * 4;
    this.held.set(key, { buf, loop: r.loop, even: r.even, bytes });
    this.bytes += bytes;
    // The sounds longest unheard go first; notes still sounding keep their own hold on theirs.
    for (const [k, s] of this.held) {
      if (this.bytes <= this.budget) break;
      this.held.delete(k);
      this.bytes -= s.bytes;
    }
    this.arrived?.(key);
  }

  /** Marks a sound as heard just now. */
  private touch(key: string, s: Sound): Sound {
    if (this.held.delete(key)) this.held.set(key, s);
    return s;
  }
}
