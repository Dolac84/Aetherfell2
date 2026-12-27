// Rendered voices (no WebAudio): every sustained voice renders clean, normalised and quickly, the loop joins without a click, loud is brighter than soft, sections are wider than soloists, and both banks spread new renders across frames.
import { check, failures } from './smokeKit';
import { EnsembleBank, renderEnsemble } from '../src/audio/music/ensemble';
import { ENSEMBLES, RENDER } from '../src/audio/music/ensembleData';
import type { EnsembleId } from '../src/audio/music/ensembleData';
import { MODEL_RATE, ModelBank } from '../src/audio/music/models';

const ids = Object.keys(ENSEMBLES) as EnsembleId[];
const pitches = [65, 131, 262, 523, 1047];
/** Mean size of a sample-to-sample step against mean size: a rough measure of brightness. */
const edge = (x: Float32Array) => {
  let d = 0, a = 0;
  for (let i = 1; i < x.length; i++) { d += Math.abs((x[i] as number) - (x[i - 1] as number)); a += Math.abs(x[i] as number); }
  return d / Math.max(1e-9, a);
};

let clean = true, normal = true, seams = true, brighter = 0;
for (const id of ids) {
  for (const f of pitches) {
    const r = renderEnsemble(id, f, 0.3);
    let peak = 0;
    for (const ch of r.data) for (const v of ch) { if (!Number.isFinite(v)) clean = false; peak = Math.max(peak, Math.abs(v)); }
    if (Math.abs(peak - 1) > 1e-3) normal = false;
    const s = Math.round(r.loopStart * MODEL_RATE), e = Math.round(r.loopEnd * MODEL_RATE);
    for (const ch of r.data) {
      // Playing past the loop's end continues at its start: that step must look like any other step near it.
      let typical = 0;
      for (let i = s + 1; i < s + 400; i++) typical = Math.max(typical, Math.abs((ch[i] as number) - (ch[i - 1] as number)));
      const jump = Math.abs((ch[s] as number) - (ch[e - 1] as number));
      if (jump > typical * 1.6 + 0.01) { seams = false; console.log('  seam', id, f, jump.toFixed(3), typical.toFixed(3)); }
    }
    if (edge(renderEnsemble(id, f, 0.85).data[0] as Float32Array) > edge(r.data[0] as Float32Array)) brighter++;
  }
}
check('every voice renders with no NaN or infinity', clean);
check('every render is normalised to a peak of 1', normal);
check('the loop joins its start without a click', seams);
check(`loud renders are brighter than soft ones (${brighter}/${ids.length * pitches.length})`, brighter >= ids.length * pitches.length * 0.9);
{
  // Warm, then time: a new whole tone is rendered while the music plays, so it must stay a few milliseconds.
  // The quickest of three of each tone: a busy machine's pauses are not the render's cost.
  let sum = 0;
  let n = 0;
  for (const id of ids) for (const f of [110, 220, 440]) {
    let best = Infinity;
    for (let k = 0; k < 3; k++) {
      const t = performance.now();
      renderEnsemble(id, f * 1.01, 0.3);
      best = Math.min(best, performance.now() - t);
    }
    sum += best;
    n++;
  }
  const each = sum / n;
  check(`a render stays cheap (${each.toFixed(1)} ms each)`, each < 12);
}
check('sections render in stereo, soloists in mono', renderEnsemble('strings', 220, 0.3).data.length === 2 && renderEnsemble('fiddle', 440, 0.3).data.length === 1);
check('the onset leaves room for the vibrato to bloom before the loop', ids.every((id) => {
  const [, , delay] = ENSEMBLES[id].vibrato;
  return delay * 1.15 + 0.2 <= renderEnsemble(id, 220, 0.3).loopStart - RENDER.fade + 1e-6;
}));
check('renders repeat exactly, so a rebuilt note sounds the same', renderEnsemble('horn', 196, 0.3).data[0]?.[5000] === renderEnsemble('horn', 196, 0.3).data[0]?.[5000]);

{
  // The bank: before it has warmed, a missing tone comes as a short draft and the full render follows between frames;
  // once warm, one frame never renders far past its budget, borrowing a neighbour's render instead.
  const ctx = { createBuffer: (_c: number, len: number) => ({ len, copyToChannel: () => {} }) } as unknown as BaseAudioContext;
  const bank = new EnsembleBank(ctx);
  const first = bank.get('strings', 196, 0.3);
  check('a tone asked for before warming is a draft', first.loopEnd < 1);
  for (let i = 0; i < 400; i++) bank.idle(2);
  check('between frames the draft is replaced by the full render', bank.get('strings', 196, 0.3).loopEnd > 1.5);
  bank.idle(2);
  const t = performance.now();
  let drafts = 0;
  for (let midi = 40; midi < 80; midi += 2) if (bank.get('horn', 440 * Math.pow(2, (midi - 69) / 12), 0.3).loopEnd < 1.5) drafts++;
  const spent = performance.now() - t;
  check(`a busy frame drafts or borrows rather than rendering everything (${drafts}/20 drafted, ${spent.toFixed(1)} ms)`, drafts >= 10);
}

{
  // The plucked and struck notes' bank works the same way: warm between frames, then a busy frame borrows a neighbour.
  const ctx = { createBuffer: (_c: number, len: number) => ({ len, duration: len / MODEL_RATE, copyToChannel: () => {} }) } as unknown as BaseAudioContext;
  const bank = new ModelBank(ctx);
  for (let i = 0; i < 400; i++) bank.idle(2);
  bank.idle(2);
  const shifted = [];
  for (let midi = 40; midi < 80; midi += 2) shifted.push(bank.get('harp', 440 * Math.pow(2, (midi - 69) / 12), 0.3).rate);
  const borrowed = shifted.filter((r) => Math.abs(r - 1) > 1e-6).length;
  check(`a busy frame of new harp notes borrows neighbours (${borrowed}/20)`, borrowed >= 5);
  for (let i = 0; i < 50; i++) bank.idle(2);
  check('between frames the borrowed notes get their own render', Math.abs(bank.get('harp', 440 * Math.pow(2, (78 - 69) / 12), 0.3).rate - 1) < 1e-6);
}

if (failures()) throw new Error(`${failures()} ensemble check(s) failed`);
