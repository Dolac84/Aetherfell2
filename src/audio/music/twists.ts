// Arrangement twists: a section reworks its style a little (swap, guest, octave, strip, feel, borrow, haze, shine, lurch, shift) from TWISTS data.
import type { Section } from './composer';
import type { LayerDef, StyleDef } from './styleTypes';
import type { MusicRng } from './theory';
import { MODES } from './theory';
import { ROGUES, TWISTS, type TwistId } from './chaos';

const IDS = Object.keys(TWISTS.weights) as TwistId[];

/** The style's identity, which never twists: its first melody layer (or first layer), its drums and `key` layers. */
function isCore(def: StyleDef, i: number): boolean {
  const l = def.layers[i];
  if (!l || l.key === true || l.role === 'perc') return true;
  const lead = def.layers.findIndex((x) => x.role === 'melody');
  return i === (lead >= 0 ? lead : 0);
}

/** Indexes of layers a twist may touch, optionally only these roles. */
function free(def: StyleDef, ok: (l: LayerDef) => boolean): number[] {
  return def.layers.flatMap((l, i) => (!isCore(def, i) && ok(l) ? [i] : []));
}

function withLayer(def: StyleDef, i: number, l: LayerDef): StyleDef {
  return { ...def, layers: def.layers.map((x, k) => (k === i ? l : x)) };
}

/** One twist on a section; returns it unchanged when the twist finds nothing to work on. */
function apply(r: MusicRng, id: TwistId, sec: Section): Section {
  const def = sec.def;
  const one = (ok: (l: LayerDef) => boolean): number | null => {
    const f = free(def, ok);
    return f.length ? r.pick(f) : null;
  };
  switch (id) {
    case 'swap': {
      // A rogue arrangement: one layer is played by another instrument of the same role.
      const i = one((l) => (TWISTS.voices[l.role]?.length ?? 0) > 1);
      const l = i === null ? undefined : def.layers[i];
      if (i === null || !l) return sec;
      const pool = (TWISTS.voices[l.role] ?? []).filter((v) => v !== l.instrument);
      return pool.length ? { ...sec, def: withLayer(def, i, { ...l, instrument: r.pick(pool) }) } : sec;
    }
    case 'guest': {
      // A stray voice sits in for the whole section, answering the melody.
      const lo = r.pick([55, 60, 67]);
      const guest: LayerDef = { role: 'counter', instrument: r.pick(ROGUES), lo, hi: lo + 19, level: r.range(0.25, 0.4), enter: r.range(0.05, 0.3), pan: r.range(-0.5, 0.5), echo: r.range(0.2, 0.6) };
      return { ...sec, def: { ...def, layers: [...def.layers, guest] } };
    }
    case 'octave': {
      const i = one((l) => l.role === 'counter' || l.role === 'arp' || l.role === 'ostinato' || l.role === 'texture' || l.role === 'melody');
      const l = i === null ? undefined : def.layers[i];
      if (i === null || !l) return sec;
      const by = l.hi + 12 <= 96 && (l.lo - 12 < 30 || r.chance(0.5)) ? 12 : -12;
      return { ...sec, def: withLayer(def, i, { ...l, lo: l.lo + by, hi: l.hi + by }) };
    }
    case 'strip':
      // Down to the core and the harmony: the identity stands bare for a while.
      return { ...sec, def: { ...def, layers: def.layers.map((l, i) => (isCore(def, i) || l.role === 'pad' || l.role === 'drone' ? l : { ...l, enter: 2 })) } };
    case 'feel': {
      // Half or double time on a moving part.
      const i = one((l) => l.role === 'arp' || l.role === 'ostinato');
      const l = i === null ? undefined : def.layers[i];
      if (i === null || !l) return sec;
      const rate = l.rate ?? 2;
      return { ...sec, def: withLayer(def, i, { ...l, rate: rate >= 4 || (rate > 1 && r.chance(0.5)) ? rate / 2 : rate * 2 }) };
    }
    case 'borrow': {
      const modeId = r.pick(TWISTS.borrow.filter((m) => m !== sec.modeId));
      return { ...sec, modeId, mode: MODES[modeId] };
    }
    case 'haze':
      // Distant and dreamy: more echo and hall, darker tone.
      return { ...sec, def: { ...def, mix: { ...def.mix, echo: Math.min(1, def.mix.echo + 0.35), hall: Math.min(1, def.mix.hall * 1.3 + 0.1), tone: def.mix.tone * 0.55 } } };
    case 'shine':
      return { ...sec, def: { ...def, mix: { ...def.mix, tone: Math.min(18000, def.mix.tone * 1.6), echo: def.mix.echo * 0.6 } } };
    case 'lurch':
      return { ...sec, tempo: Math.max(36, Math.min(200, sec.tempo * r.pick(TWISTS.lurch))) };
    case 'shift':
      return { ...sec, key: (((sec.key + r.pick(TWISTS.shift)) % 12) + 12) % 12 };
  }
}

/**
 * Twist a freshly composed section: maybe one twist, maybe two. `turn` = mid-section, always one.
 * The section's `def` must be the style's own (twists never stack across sections).
 */
export function twist(r: MusicRng, sec: Section, turn = false): Section {
  if (sec.silent || sec.kind === 'intro') return sec;
  const n = turn ? 1 : r.chance(TWISTS.chance) ? (r.chance(TWISTS.second) ? 2 : 1) : 0;
  let out: Section = { ...sec, twists: [] };
  for (let k = 0; k < n; k++) {
    const id = r.weighted(IDS, (t) => TWISTS.weights[t]);
    const next = apply(r, id, out);
    if (next !== out) out = { ...next, twists: [...(out.twists ?? []), id] };
  }
  return out;
}
