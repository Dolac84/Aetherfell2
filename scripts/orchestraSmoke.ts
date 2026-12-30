// Orchestration checks (no WebAudio): textures vary and follow the mood, the lead always plays, builds add layers bar by bar, long arcs rise and fall, melodies get doubled at high points.
import { check, failures } from './smokeKit';
import { compose } from '../src/audio/music/composer';
import type { Section } from '../src/audio/music/composer';
import { STYLES, STYLE_IDS } from '../src/audio/music/styles';
import { MusicRng } from '../src/audio/music/theory';
import { emptySignals } from '../src/audio/music/signals';
import { Arc, activeLayers, orchestrate } from '../src/audio/music/orchestra';
import { TEXTURES } from '../src/audio/music/orchestraData';
import type { TextureId } from '../src/audio/music/orchestraData';

{
  const r = new MusicRng(3);
  const count = (tension: number, wonder: number): Record<string, number> => {
    const c: Record<string, number> = {};
    for (let k = 0; k < 2000; k++) {
      const { texture } = orchestrate(r, STYLES.village, 'main', { tension, wonder }, 0);
      c[texture] = (c[texture] ?? 0) + 1;
    }
    return c;
  };
  const tense = count(1, 0);
  const awed = count(0, 1);
  check(`danger drives rhythm (${tense.rhythmic ?? 0} vs ${awed.rhythmic ?? 0})`, (tense.rhythmic ?? 0) > (awed.rhythmic ?? 0) * 2);
  check(`wonder sings in chorale (${awed.chorale ?? 0} vs ${tense.chorale ?? 0})`, (awed.chorale ?? 0) > (tense.chorale ?? 0) * 2);
}

{
  const seen = new Set<TextureId>();
  let leadAlways = true;
  let muted = true;
  let doubled = 0;
  let doubleOk = true;
  let builds = 0;
  let grows = 0;
  const r = new MusicRng(8);
  for (const style of STYLE_IDS) {
    let prev: Section | null = null;
    for (let k = 0; k < 30; k++) {
      const sec: Section = compose(r, { style, def: STYLES[style], kind: k % 6 === 5 ? 'lift' : k % 6 === 0 ? 'intro' : 'main', prev, theme: [], mood: emptySignals(), arc: Math.sin(k) });
      prev = sec;
      seen.add(sec.texture);
      const lead = sec.def.layers.findIndex((l) => l.role === 'melody');
      if (sec.double) {
        doubled++;
        if (lead < 0 || sec.double === sec.def.layers[lead]?.instrument) doubleOk = false;
      }
      const tx = TEXTURES[sec.texture] as { mute?: readonly string[]; build?: boolean };
      let early = 0;
      let late = 0;
      for (let bar = 0; bar < sec.bars; bar++) {
        const on = activeLayers(sec, 1, bar, r);
        sec.def.layers.forEach((l, i) => {
          if (on[i] && i !== lead && !l.key && tx.mute?.includes(l.role) && !(sec.def.urgent && l.role === 'perc')) muted = false;
        });
        const n = on.filter(Boolean).length;
        if (bar < sec.bars / 2) early += n;
        else late += n;
      }
      if (tx.build && sec.bars >= 4) {
        builds++;
        if (late > early) grows++;
      }
      // The lead plays every bar it can (allowing for the rare chance rest).
      if (lead >= 0 && sec.kind === 'main') {
        let off = 0;
        for (let bar = 0; bar < sec.bars; bar++) if (!activeLayers(sec, 1, bar, r)[lead]) off++;
        if (off > sec.bars * 0.3 + 1) leadAlways = false;
      }
    }
  }
  check(`every texture is heard (${[...seen].join(', ')})`, seen.size === Object.keys(TEXTURES).length);
  check('the lead melody keeps playing whatever the texture', leadAlways);
  check('muted roles stay out of their texture', muted);
  check(`melodies are sometimes doubled by another instrument (${doubled})`, doubled > 20 && doubleOk);
  check(`builds add layers as they go (${grows} of ${builds})`, builds > 10 && grows >= builds * 0.9);
}

{
  // The long arc reaches its peak and its trough, and starts afresh.
  const r = new MusicRng(21);
  const arc = new Arc();
  arc.restart(r, 0);
  let hi = -2;
  let lo = 2;
  let peaks = 0;
  let wasHigh = false;
  for (let s = 0; s < 120; s++) {
    for (const through of [0, 0.5]) {
      const v = arc.at(r, s, through);
      hi = Math.max(hi, v);
      lo = Math.min(lo, v);
      const high = v > 0.8;
      if (high && !wasHigh) peaks++;
      wasHigh = high;
    }
  }
  check(`long arcs rise and fall (${lo.toFixed(2)} to ${hi.toFixed(2)})`, hi > 0.8 && lo < -0.3);
  check(`arcs keep coming back to a high point (${peaks} peaks in 120 sections)`, peaks >= 12);
}

if (failures()) throw new Error(`${failures()} orchestra check(s) failed`);
