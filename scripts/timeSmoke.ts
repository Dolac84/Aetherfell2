// Musical time checks (no WebAudio): meters change between sections and bend at cadences, metric modulation keeps a pulse, tempo breathes within bounds, mood moves it.
import { check, failures } from './smokeKit';
import { compose } from '../src/audio/music/composer';
import type { Section, SectionKind } from '../src/audio/music/composer';
import { METERS, STYLES, STYLE_IDS } from '../src/audio/music/styles';
import { MusicRng } from '../src/audio/music/theory';
import { emptySignals } from '../src/audio/music/signals';
import { barSec } from '../src/audio/music/beat';
import { GROOVES } from '../src/audio/music/grooves';
import { METER_ALTS } from '../src/audio/music/timeData';

const KINDS: SectionKind[] = ['intro', 'main', 'main', 'lift', 'main', 'break', 'main', 'rest'];

function run(style: (typeof STYLE_IDS)[number], n: number, seed: number, tension = 0, wonder = 0): Section[] {
  const mood = emptySignals();
  mood.danger = tension;
  mood.wonder = wonder;
  const r = new MusicRng(seed);
  const out: Section[] = [];
  let prev: Section | null = null;
  for (let k = 0; k < n; k++) {
    prev = compose(r, { style, def: STYLES[style], kind: KINDS[k % KINDS.length] ?? 'main', prev, theme: [], mood });
    out.push(prev);
  }
  return out;
}

check('every meter has grooves of its own length', Object.entries(METERS).every(([id, m]) => Object.values(GROOVES[id as keyof typeof METERS]).flat().every((p) => p.length === m.steps)));
check('every meter alternative is a meter', Object.values(METER_ALTS).every((a) => [a.extend, a.truncate, a.hemiola, ...(a.mix ?? []), ...(a.regroup ?? [])].every((id) => id === undefined || id in METERS)));
check('a hemiola keeps the bar length', Object.entries(METER_ALTS).every(([id, a]) => !a.hemiola || METERS[a.hemiola].steps === METERS[id as keyof typeof METERS].steps));

{
  let changes = 0;
  let pairs = 0;
  let pivots = 0;
  let beatKept = 0;
  let bent = 0;
  let mixed = 0;
  let longer = 0;
  let shorter = 0;
  let rits = 0;
  let accels = 0;
  let wellFormed = true;
  let inBounds = true;
  let drums = true;
  for (const style of STYLE_IDS) {
    const secs = run(style, 40, 4242);
    secs.forEach((s, k) => {
      if (s.meterAt.length !== s.bars || s.tempoAt.length !== s.bars + 1) wellFormed = false;
      if (s.tempoAt.some((v) => v < 0.8 || v > 1.2) || s.tempo < 30 || s.tempo > 220) inBounds = false;
      const prev = secs[k - 1];
      if (prev && prev.style === s.style) {
        pairs++;
        if (prev.meterId !== s.meterId) changes++;
      }
      if (s.pivot && prev) {
        pivots++;
        const beat = (sec: Section): number => (sec.meter.beats[1] ?? 4) - (sec.meter.beats[0] ?? 0);
        const carried = prev.tempo * Math.max(1, prev.tempoAt[prev.bars] ?? 1);
        if (Math.abs(carried / beat(prev) - s.tempo / beat(s)) < 0.01 || beat(prev) === beat(s)) beatKept++;
      }
      const alt = s.meterAt.filter((m) => m !== null);
      if (alt.length > 0) bent++;
      if (alt.length >= 2 && s.meterAt.every((m, b) => (b % 2 === 1 && b < s.bars - 1 ? m !== null : m === null))) mixed++;
      s.meterAt.forEach((m, b) => {
        if (!m) return;
        if (!s.drumsFor[m]) drums = false;
        if (barSec(s, b).meter !== METERS[m]) drums = false;
        if (METERS[m].steps > s.meter.steps) longer++;
        if (METERS[m].steps < s.meter.steps) shorter++;
      });
      if (s.meterAt[0] === null && barSec(s, 0) !== s) drums = false;
      const end = s.tempoAt[s.bars] ?? 1;
      if (end < 0.95) rits++;
      if (end > 1.03) accels++;
    });
  }
  check('sections are well formed (a meter per bar, a tempo mark per bar and one past the end)', wellFormed);
  check('tempo marks stay within a fifth either way', inBounds);
  check('every bent bar has drums and a view in its meter', drums);
  check(`the meter changes between sections often but not always (${changes} of ${pairs})`, changes > pairs * 0.3 && changes < pairs * 0.8);
  check(`metric modulations happen (${pivots}) and keep a pulse (${beatKept})`, pivots > 20 && beatKept === pivots);
  check(`sections bend their meter (${bent}), some throughout (${mixed})`, bent > 80 && mixed > 5);
  check(`bars stretch (${longer}) and press on (${shorter})`, longer > 30 && shorter > 20);
  check(`sections slow into cadences (${rits}) and gather pace (${accels})`, rits > 100 && accels > 50);
}

{
  // Danger presses on: fewer ritardandos, more accelerandos and a higher tempo in the range than wonder.
  const stats = (tension: number, wonder: number): { rit: number; accel: number; pull: number } => {
    let rit = 0;
    let accel = 0;
    let pull = 0;
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      for (const s of run('village', 24, seed * 97, tension, wonder)) {
        const end = s.tempoAt[s.bars] ?? 1;
        if (end < 0.95) rit++;
        if (end > 1.03) accel++;
        pull += (s.tempo - STYLES.village.tempo[0]) / (STYLES.village.tempo[1] - STYLES.village.tempo[0]);
        n++;
      }
    }
    return { rit, accel, pull: pull / n };
  };
  const tense = stats(0.9, 0);
  const awed = stats(0, 0.9);
  check(`danger slows into fewer cadences (${tense.rit} vs ${awed.rit})`, tense.rit < awed.rit);
  check(`danger gathers pace more (${tense.accel} vs ${awed.accel})`, tense.accel > awed.accel);
  check(`danger sits higher in the tempo range (${tense.pull.toFixed(2)} vs ${awed.pull.toFixed(2)})`, tense.pull > awed.pull + 0.1);
}

if (failures()) throw new Error(`${failures()} time check(s) failed`);
