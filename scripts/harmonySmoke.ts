// Harmony checks (no WebAudio): applied chords bring their leading tone, borrowed chords their mode, phrases end on cadences, pedals and half-bar chords appear, mood moves the colour.
import { check, failures } from './smokeKit';
import { compose } from '../src/audio/music/composer';
import type { Section } from '../src/audio/music/composer';
import { STYLES, STYLE_IDS } from '../src/audio/music/styles';
import { MODES, MusicRng, chordPitchClasses, localScale } from '../src/audio/music/theory';
import type { Chord } from '../src/audio/music/theory';
import { emptySignals } from '../src/audio/music/signals';
import { localSec, midiOf } from '../src/audio/music/beat';

const C_MAJOR = MODES.ionian;
const pcs = (mode: readonly number[], c: Chord): number[] => chordPitchClasses(0, mode, c);
check('V/V in C major is D major (F sharp)', pcs(C_MAJOR, { degree: 1, color: 'triad', bars: 1, of: 4 }).join() === '2,6,9');
check('V7/vi in C major is E7 (G sharp)', pcs(C_MAJOR, { degree: 2, color: 'seventh', bars: 1, of: 5 }).join() === '4,8,11,2');
check('V/ii in C major is A major (C sharp)', pcs(C_MAJOR, { degree: 5, color: 'triad', bars: 1, of: 1 }).join() === '9,1,4');
check('borrowed iv in C major is F minor', pcs(C_MAJOR, { degree: 3, color: 'triad', bars: 1, borrow: 'aeolian' }).join() === '5,8,0');
check('the Neapolitan in A minor is B flat major', chordPitchClasses(9, MODES.aeolian, { degree: 1, color: 'triad', bars: 1, borrow: 'phrygian' }).join() === '10,2,5');
check('an applied chord bends the scale only by its leading tone', localScale(C_MAJOR, { degree: 1, color: 'triad', bars: 1, of: 4 }).join() === '0,2,4,6,7,9,11');

function sections(style: (typeof STYLE_IDS)[number], n: number, seed: number, tension = 0, wonder = 0): Section[] {
  const mood = emptySignals();
  mood.danger = tension;
  mood.wonder = wonder;
  const r = new MusicRng(seed);
  const out: Section[] = [];
  let prev: Section | null = null;
  for (let k = 0; k < n; k++) {
    prev = compose(r, { style, def: STYLES[style], kind: k % 5 === 0 ? 'intro' : 'main', prev, theme: [], mood });
    out.push(prev);
  }
  return out;
}

{
  let applied = 0;
  let borrowed = 0;
  let halves = 0;
  let pedals = 0;
  let inversions = 0;
  let homeEnds = 0;
  let mains = 0;
  let wellFormed = true;
  for (const style of STYLE_IDS) {
    for (const s of sections(style, 30, 11)) {
      if (s.chordAt.length !== s.bars || s.halfAt.length !== s.bars || s.pedalAt.length !== s.bars || s.chordStarts[0] !== true) wellFormed = false;
      const all = [...s.chordAt, ...s.halfAt.filter((h): h is Chord => h !== null)];
      applied += all.filter((c) => c.of !== undefined).length;
      borrowed += all.filter((c) => c.borrow).length;
      inversions += all.filter((c) => c.inv).length;
      halves += s.halfAt.filter((h) => h !== null).length;
      pedals += s.pedalAt.filter((p) => p !== null).length;
      if (s.kind === 'main') {
        mains++;
        const end = s.halfAt[s.bars - 1] ?? s.chordAt[s.bars - 1];
        if (end && (end.degree === 0 || end.degree === 5 || end.degree === 2)) homeEnds++;
      }
    }
  }
  check('every section has a chord, a half-bar slot and a pedal slot per bar', wellFormed);
  check('applied dominants, borrowed chords, inversions, half-bar changes and pedals all occur', applied > 50 && borrowed > 50 && inversions > 50 && halves > 50 && pedals > 50, `${applied} ${borrowed} ${inversions} ${halves} ${pedals}`);
  check('most main sections close at home (or turn aside deceptively)', homeEnds / mains > 0.7, `${homeEnds}/${mains}`);
}

{
  // Danger pulls more applied dominants and dark borrowings than calm does.
  const count = (t: number, w: number): number => sections('village', 240, 5, t, w).reduce((n, s) => n + s.chordAt.filter((c) => c.of !== undefined || c.borrow).length, 0);
  const calm = count(0, 0);
  const tense = count(1, 0);
  check('tension brings more chromatic chords', tense > calm * 1.2, `${calm} -> ${tense}`);
}

{
  // Under an applied chord the melody and bass use its notes (F sharp under D major in C).
  const s = sections('village', 1, 3)[0];
  if (s) {
    const home = { ...s, key: 0, mode: C_MAJOR };
    const dMajor: Chord = { degree: 1, color: 'triad', bars: 1, of: 4 };
    const v = localSec(home, dMajor);
    check('a local view sharpens the fourth degree under V/V', midiOf(v, 3, 60, 72) % 12 === 6 && midiOf(home, 3, 60, 72) % 12 === 5);
    check('a plain chord keeps the section as it is', localSec(home, { degree: 0, color: 'triad', bars: 1 }) === home);
  }
}

if (failures()) throw new Error(`${failures()} harmony check(s) failed`);
