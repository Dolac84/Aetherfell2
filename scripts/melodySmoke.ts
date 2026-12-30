// Melody checks (no WebAudio): motifs follow a contour and fill their gaps, strong beats sit on chord tones or lean in and resolve, cadences close home, forms vary, themes come back, the descant avoids parallels.
import { check, failures } from './smokeKit';
import { compose } from '../src/audio/music/composer';
import type { Section } from '../src/audio/music/composer';
import { METERS, STYLES, STYLE_IDS } from '../src/audio/music/styles';
import { MusicRng } from '../src/audio/music/theory';
import type { Chord } from '../src/audio/music/theory';
import { emptySignals } from '../src/audio/music/signals';
import { Songbook, isChordTone, snapToChord, writeMotif } from '../src/audio/music/melody';
import { MelodyLine, descant } from '../src/audio/music/melodyLine';
import type { BarPlan } from '../src/audio/music/beat';
import { barSec, localSec } from '../src/audio/music/beat';

const I: Chord = { degree: 0, color: 'triad', bars: 1 };
const V: Chord = { degree: 4, color: 'triad', bars: 1 };
check('snapping to a chord finds the nearest chord tone', snapToChord(1, I) === 0 || snapToChord(1, I) === 2);
check('chord tones are known by scale degree', isChordTone(7, I) && isChordTone(6, V) && !isChordTone(3, I));

{
  // Motifs: inside their two bars, within the style's reach, gaps filled, and wonder rises where danger falls.
  const r = new MusicRng(77);
  let inside = true;
  let leaps = 0;
  let filled = 0;
  let riseWonder = 0;
  let riseDanger = 0;
  for (const style of STYLE_IDS) {
    const def = STYLES[style];
    for (let k = 0; k < 30; k++) {
      const meter = METERS[r.pick(def.meters)];
      const m = writeMotif(r, def, meter, null, { tension: 0, wonder: 0 });
      if (m.some((n) => n.step < 0 || n.step + n.len > meter.steps * 2 || n.deg < -3 || n.deg > 11)) inside = false;
      for (let i = 2; i < m.length - 1; i++) {
        const a = (m[i - 1]?.deg ?? 0) - (m[i - 2]?.deg ?? 0);
        const b = (m[i]?.deg ?? 0) - (m[i - 1]?.deg ?? 0);
        if (Math.abs(a) >= 3) {
          leaps++;
          if (Math.sign(b) === -Math.sign(a)) filled++;
        }
      }
      const slope = (n: ReturnType<typeof writeMotif>): number => {
        const h = Math.floor(n.length / 2);
        const avg = (xs: typeof n): number => xs.reduce((s, x) => s + x.deg, 0) / Math.max(1, xs.length);
        return avg(n.slice(h, -1)) - avg(n.slice(0, h));
      };
      riseWonder += slope(writeMotif(r, def, meter, null, { tension: 0, wonder: 1 }));
      riseDanger += slope(writeMotif(r, def, meter, null, { tension: 1, wonder: 0 }));
    }
  }
  check('motifs stay inside their two bars and the singable range', inside);
  check(`leaps are mostly answered by a step back (${filled} of ${leaps})`, leaps > 20 && filled > leaps * 0.6);
  check(`wonder's tunes climb more than danger's (${riseWonder.toFixed(0)} vs ${riseDanger.toFixed(0)})`, riseWonder > riseDanger);
}

function run(style: (typeof STYLE_IDS)[number], n: number, seed: number, book?: Songbook): Section[] {
  const r = new MusicRng(seed);
  const out: Section[] = [];
  let prev: Section | null = null;
  for (let k = 0; k < n; k++) {
    prev = compose(r, { style, def: STYLES[style], kind: k % 4 === 3 ? 'lift' : 'main', prev, theme: [], mood: emptySignals(), songbook: book });
    out.push(prev);
  }
  return out;
}

{
  let strong = 0;
  let resolved = true;
  let leans = 0;
  let closes = 0;
  let home = 0;
  let suspensions = 0;
  const forms = new Set<string>();
  const r = new MusicRng(5);
  for (const style of STYLE_IDS) {
    const line = new MelodyLine();
    for (const s0 of run(style, 12, 31)) {
      forms.add(s0.form);
      for (let bar = 0; bar < s0.bars; bar++) {
        const chord = s0.chordAt[bar] ?? I;
        const sec = localSec(barSec(s0, bar), chord);
        const plan: BarPlan = { t: 0, chord, energy: 0.5, active: [], melodyRests: false, last: bar === s0.bars - 1 };
        const notes = line.tune(sec, bar, plan, r);
        notes.forEach((n, i) => {
          if (!sec.meter.beats.includes(n.step) || isChordTone(n.deg, chord)) return;
          // Off the chord on a beat: it must step straight onto a chord tone.
          strong++;
          const next = notes[i + 1];
          if (!next || Math.abs(next.deg - n.deg) !== 1 || !isChordTone(next.deg, chord)) resolved = false;
          else leans++;
        });
        const last = notes[notes.length - 1];
        const prevNote = notes[notes.length - 2];
        if (s0.ends[bar] === 'closed' && last && isChordTone(0, chord)) {
          closes++;
          if (((last.deg % 7) + 7) % 7 === 0) home++;
          if (prevNote && prevNote.deg === last.deg + 1 && prevNote.step + prevNote.len === last.step) suspensions++;
        }
      }
    }
  }
  check(`every strong-beat note off the chord resolves by step onto it (${leans} of ${strong})`, resolved && leans > 20);
  check(`closed cadences end on the tonic (${home} of ${closes})`, closes > 30 && home === closes);
  check(`cadences are prepared by suspensions and leaning notes (${suspensions})`, suspensions > 10);
  check(`phrases take every form (${[...forms].join(', ')})`, forms.size === 4);
}

{
  // Themes come back: later sections reuse an earlier motif's pitches.
  const book = new Songbook();
  const secs = run('village', 40, 9, book);
  let back = 0;
  secs.forEach((s, k) => {
    const degs = s.motif.map((n) => n.deg).join();
    if (secs.slice(0, k).some((p) => p.motif.map((n) => n.deg).join() === degs)) back++;
  });
  check(`themes come back across sections (${back} of 40)`, back >= 4 && back <= 25);
}

{
  // The descant never walks into parallel fifths or octaves with a moving melody, and prefers contrary motion.
  const sec = run('village', 1, 3)[0] as Section;
  const r = new MusicRng(11);
  let parallels = 0;
  let contrary = 0;
  let moves = 0;
  let prev: number | undefined;
  let mel = 72;
  let was: [number, number] | null = null;
  for (let k = 0; k < 400; k++) {
    const nextMel = mel + r.pick([-4, -3, -2, -1, 1, 2, 3, 5]);
    const heard = { midi: nextMel, dir: Math.sign(nextMel - mel) };
    const chord: Chord = { degree: r.int(7), color: 'triad', bars: 1 };
    const midi = descant(sec, chord, 55, 70, prev, heard, was, r);
    if (prev !== undefined && was && midi !== prev) {
      moves++;
      if (Math.sign(midi - prev) === -heard.dir) contrary++;
      const iv = (((midi - nextMel) % 12) + 12) % 12;
      const ivWas = (((was[0] - was[1]) % 12) + 12) % 12;
      if ((iv === 0 || iv === 7) && iv === ivWas) parallels++;
    }
    was = [midi, nextMel];
    prev = midi;
    mel = Math.max(64, Math.min(84, nextMel));
  }
  check(`the descant avoids parallel fifths and octaves (${parallels})`, parallels === 0);
  check(`the descant mostly moves against the melody (${contrary} of ${moves})`, contrary > moves * 0.55);
}

if (failures()) throw new Error(`${failures()} melody check(s) failed`);
