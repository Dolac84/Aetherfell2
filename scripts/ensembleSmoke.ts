// Rendered sounds (no WebAudio): every voice and drum renders clean, even and quickly, loops join without a click, harder playing is brighter, strokes differ, the bank keeps to its budget and makes sounds elsewhere, and players' touches stay playable.
import { check, failures } from './smokeKit';
import { articulate, type Place } from '../src/audio/music/articulation';
import { DRUMS, type Drum } from '../src/audio/music/drums';
import { INSTRUMENTS, type InstrumentId } from '../src/audio/music/instruments';
import { MODEL } from '../src/audio/music/models';
import { SoundBank, soundWork } from '../src/audio/music/soundBank';
import { renderSound } from '../src/audio/music/soundRender';
import { rng, type Rendered, type SoundAsk } from '../src/audio/music/soundTypes';
import { Synth } from '../src/audio/music/synth';
import { RENDER, TONES, type Tone } from '../src/audio/music/tones';

const tones = Object.keys(TONES);
const drums = Object.keys(DRUMS);
const models = Object.keys(MODEL);
const ask = (id: string, freq: number, loud: 0 | 1, take = 0): SoundAsk => ({ id, freq, loud, take });
const first = (r: Rendered): Float32Array => r.data[0] ?? new Float32Array(1);
/** Mean size of a sample-to-sample step against mean size: a rough measure of brightness. */
const edge = (x: Float32Array): number => {
  let d = 0, a = 0;
  for (let i = 1; i < x.length; i++) { d += Math.abs((x[i] as number) - (x[i - 1] as number)); a += Math.abs(x[i] as number); }
  return d / Math.max(1e-9, a);
};

const dirty: string[] = [], seams: string[] = [];
let brighter = 0, pairs = 0;
const soft = new Map<string, Rendered>();
for (const id of [...tones, ...models, ...drums]) {
  for (const f of id in DRUMS ? [262] : [131, 392]) {
    const r = renderSound(ask(id, f, 0));
    const l = renderSound(ask(id, f, 1));
    soft.set(id, r);
    for (const s of [r, l]) {
      let peak = 0;
      for (const ch of s.data) for (const v of ch) peak = Number.isFinite(v) ? Math.max(peak, Math.abs(v)) : Infinity;
      if (Math.abs(peak - 1) > 1e-3 || !(s.even > 0.05 && s.even < 40)) dirty.push(`${id}@${f}: peak ${peak.toFixed(3)}, gain ${s.even.toFixed(2)}`);
    }
    if (!(id in DRUMS)) { pairs++; if (edge(first(l)) >= edge(first(r)) * 0.98) brighter++; }
    if (!r.loop) continue;
    const s = Math.round(r.loop[0] * r.rate), e = Math.round(r.loop[1] * r.rate);
    for (const ch of r.data) {
      // Playing past the loop's end continues at its start: that step must look like any other step near it.
      let typical = 0;
      for (let i = s + 1; i < s + 400; i++) typical = Math.max(typical, Math.abs((ch[i] as number) - (ch[i - 1] as number)));
      const jump = Math.abs((ch[s] as number) - (ch[e - 1] as number));
      if (jump > typical * 1.6 + 0.01) seams.push(`${id}@${f}: ${jump.toFixed(3)} against ${typical.toFixed(3)}`);
    }
  }
}
check('every sound renders with no NaN, a peak of 1 and a sane loudness', dirty.length === 0, dirty.join('; '));
check('held sounds loop without a click', seams.length === 0, seams.join('; '));
check(`harder playing is brighter (${brighter}/${pairs})`, brighter >= pairs * 0.85);
{
  // The quickest of two of each: a busy machine's pauses are not the render's cost.
  let sum = 0, n = 0;
  for (const id of [...tones, ...models, ...drums]) {
    let best = Infinity;
    for (let k = 0; k < 2; k++) {
      const t = performance.now();
      renderSound(ask(id, 220 * 1.01, 1));
      best = Math.min(best, performance.now() - t);
    }
    sum += best;
    n++;
  }
  check(`making a sound stays cheap (${(sum / n).toFixed(1)} ms each on average)`, sum / n < 12);
}
const many = tones.filter((id) => (TONES as Record<string, Tone>)[id]?.width);
const wide = tones.filter((id) => soft.get(id)?.data.length === 2);
check('sections render wide, soloists as one player in one place', many.join() === wide.join() && many.length > 0);
const unsaid = many.filter((id) => id in INSTRUMENTS && !INSTRUMENTS[id as InstrumentId].many);
check('the instrument table knows which voices are sections', unsaid.length === 0, unsaid.join(', '));
check('the onset leaves room for the vibrato to bloom before the loop', tones.every((id) => {
  const [, , delay] = (TONES as Record<string, Tone>)[id]?.vibrato ?? [0, 0, 0];
  return delay * 1.15 + 0.2 <= (soft.get(id)?.loop?.[0] ?? 0) - RENDER.fade + 1e-6;
}));
check('a sound made again is the same sound', first(renderSound(ask('horn', 196, 0)))[5000] === first(renderSound(ask('horn', 196, 0)))[5000]);
const copies = drums.filter((id) => ((DRUMS as Record<string, Drum>)[id]?.takes ?? 3) > 1 && first(renderSound(ask(id, 262, 1, 0))).slice(200, 400).join() === first(renderSound(ask(id, 262, 1, 1))).slice(200, 400).join());
check('no two takes of a drum are copies', copies.length === 0, copies.join(', '));

// A context with just enough in it to hold sounds and start notes.
const param = (): object => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} });
let started = 0;
const ctx = {
  currentTime: 0, sampleRate: 48000,
  createBuffer: (_c: number, length: number, rate: number) => ({ length, duration: length / rate, copyToChannel() {} }),
  createGain: () => ({ gain: param(), connect() {}, disconnect() {} }),
  createBufferSource: () => ({ playbackRate: param(), connect() {}, start: () => void started++, stop() {} }),
} as unknown as BaseAudioContext;
const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);
{
  const bank = new SoundBank(ctx, 3e6);
  const waiting: (() => void)[] = [];
  soundWork.maker = (_key, a, done) => (waiting.push(() => done(renderSound(a))), true);
  const t = performance.now();
  for (let m = 40; m < 80; m++) bank.get('strings', hz(m), 0);
  check('asking for new sounds costs a frame nothing', performance.now() - t < 4 && waiting.length > 8 && bank.bytes === 0, `${waiting.length} asked`);
  for (const w of waiting.splice(0)) w();
  check('the bank keeps to its budget', bank.bytes <= 3e6 && bank.size > 0, `${(bank.bytes / 1e6).toFixed(1)} MB`);
  bank.get('fiddle', hz(69), 0);
  for (const w of waiting.splice(0)) w();
  const near = bank.get('fiddle', hz(71), 0);
  check('a pitch still being made borrows its neighbour, in tune', typeof near !== 'string' && Math.abs(near.rate - Math.pow(2, (71 - 70) / 12)) < 1e-6);
  for (let k = 0; k < 30; k++) {
    bank.get('taiko', hz(60), 1);
    for (const w of waiting.splice(0)) w();
  }
  let same = 0, was: unknown = null;
  for (let k = 0; k < 40; k++) {
    const got = bank.get('taiko', hz(60), 1);
    if (typeof got === 'string') continue;
    if (got.sound === was) same++;
    was = got.sound;
  }
  check('a repeated stroke is never the same one twice', same === 0 && was !== null, `${same}`);
}
{
  const s = new Synth(ctx, {} as AudioBuffer);
  const waiting: (() => void)[] = [];
  soundWork.maker = (_key, a, done) => (waiting.push(() => done(renderSound(a))), true);
  const to = {} as AudioNode;
  s.note(INSTRUMENTS.harp.patch, to, { t: 0.1, freq: 220, dur: 1, vel: 0.8 });
  s.note(INSTRUMENTS.flute.patch, to, { t: -3, freq: 440, dur: 0.5, vel: 0.8 });
  const before = started;
  for (const w of waiting.splice(0)) w();
  check('a note waits for its sound, and one whose moment has passed is let go', before === 0 && started === 1, `${before} then ${started}`);
  soundWork.maker = () => false;
  s.note(INSTRUMENTS.oud.patch, to, { t: 0.1, freq: 220, dur: 1, vel: 0.8 });
  s.idle();
  check('with no other core the sound is made between frames', started === 2, `${started}`);
}
{
  const rnd = rng(9);
  const bad: string[] = [];
  const seen = new Set<string>();
  for (const id of Object.keys(INSTRUMENTS) as InstrumentId[]) {
    for (let k = 0; k < 300; k++) {
      const p: Place = { midi: 67, dur: 0.1 + rnd() * 3, from: rnd() < 0.7 ? 67 + Math.floor(rnd() * 13) - 6 : undefined, first: rnd() < 0.2, last: rnd() < 0.2, accent: rnd() < 0.3, above: 69, below: 65, tension: rnd() };
      const a = articulate(id, p, rnd);
      if (!a) continue;
      for (const key of Object.keys(a)) seen.add(key);
      if (a.slide && (a.slide[1] > p.dur * 0.35 || Math.abs(a.slide[0]) > 5)) bad.push(`${id} slides ${a.slide.join(' for ')}`);
      if (a.grace && (!a.grace.every((g) => g === 0 || g === 2 || g === -2) || a.grace.length * (a.graceSecs ?? 0.06) > p.dur * 0.7)) bad.push(`${id} graces ${a.grace.join()}`);
      if (INSTRUMENTS[id].kind !== 'tone') bad.push(`${id} is played like a voice`);
    }
  }
  check('slides and graces fit their notes and stay in the scale', bad.length === 0, [...new Set(bad)].slice(0, 6).join('; '));
  check('players slide, grace, join, bite, breathe, swell and fall', ['slide', 'grace', 'legato', 'accent', 'breath', 'swell', 'fall'].every((k) => seen.has(k)), [...seen].join(' '));
}

if (failures()) throw new Error(`${failures()} ensemble check(s) failed`);
