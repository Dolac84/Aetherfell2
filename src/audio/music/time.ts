// Musical time from timeData: a section's meter and tempo (drift, mood pull, metric modulation), then bar by bar where the meter stretches, shrinks, regroups or alternates and how the tempo breathes.
import type { MeterId, StyleDef } from './styleTypes';
import { METERS } from './styleTypes';
import type { MusicRng } from './theory';
import type { CadenceKind } from './harmonyData';
import type { HarmonyMood, SectionShape } from './harmony';
import { METER_ALTS, MOOD_TIME, PIVOTS, TIME } from './timeData';
import type { TimeFlavour } from './timeData';

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export function timeFlavour(def: StyleDef, m: HarmonyMood): TimeFlavour {
  const f: TimeFlavour = { ...TIME, ...def.time };
  for (const [mood, bend] of [[m.tension, MOOD_TIME.tension], [m.wonder, MOOD_TIME.wonder]] as const) {
    for (const [k, v] of Object.entries(bend) as [keyof TimeFlavour, number][]) f[k] = Math.max(0, f[k] + v * mood);
  }
  f.ritTo = Math.min(1, f.ritTo);
  return f;
}

/** What the last section left behind, for continuity. */
export interface TimePrev {
  meterId: MeterId;
  tempo: number;
  /** Tempo share the last bar ended at (an accelerando carries on into the next section). */
  tempoAt: readonly number[];
}

/** The next section's meter: often the same, sometimes the same length regrouped, otherwise the style's choice. */
export function nextMeter(r: MusicRng, def: StyleDef, prev: TimePrev | null, f: TimeFlavour): MeterId {
  if (prev && r.chance(f.keep)) return prev.meterId;
  const regroup = prev ? METER_ALTS[prev.meterId]?.regroup : undefined;
  if (regroup && r.chance(f.regroup)) return r.pick(regroup);
  const others = def.meters.filter((m) => m !== prev?.meterId);
  const next = others.length > 0 ? r.pick(others) : r.pick(def.meters);
  const again = METER_ALTS[next]?.regroup;
  return again && r.chance(f.regroup * 0.5) ? r.pick(again) : next;
}

/** Length of the felt beat in sixteenths (a dotted quarter in 6/8, a quarter in 4/4). */
function beatSteps(id: MeterId): number {
  const b = METERS[id].beats;
  return (b[1] ?? 4) - (b[0] ?? 0);
}

/**
 * The section's tempo. Within a style it drifts from the last and leans where the mood pulls (danger
 * high, wonder low). When the meter changes it may modulate: one pulse stays the same and the tempo jumps
 * around it, so 4/4 at 60 becomes 6/8 whose dotted beat still falls at 60. `pivot` asks the conductor to snap.
 */
export function sectionTempo(r: MusicRng, def: StyleDef, prev: TimePrev | null, kind: SectionShape, meterId: MeterId, m: HarmonyMood, f: TimeFlavour): { tempo: number; pivot: boolean } {
  const [lo, hi] = def.tempo;
  const pull = clamp01(0.5 + m.tension * MOOD_TIME.tensionPull + m.wonder * MOOD_TIME.wonderPull);
  const centre = lo + (hi - lo) * pull;
  let tempo = (r.range(lo, hi) + centre) / 2;
  if (prev) {
    const carried = prev.tempo * Math.max(1, prev.tempoAt[prev.tempoAt.length - 1] ?? 1);
    if (prev.meterId !== meterId && kind !== 'rest' && r.chance(f.metric)) {
      const keep = beatSteps(meterId) / beatSteps(prev.meterId);
      // Same beat length on both sides: only now and then pivot on a triplet instead (the old triplet becomes the new beat).
      const ratios = keep !== 1 ? [keep] : r.chance(0.4) ? PIVOTS : [];
      const fits = ratios.map((k) => carried * k).filter((t) => t >= lo * 0.8 && t <= hi * 1.3);
      if (fits.length > 0) return { tempo: r.pick(fits), pivot: true };
    }
    // Back into range gently after a modulation took the tempo outside it.
    const near = Math.max(lo, Math.min(hi, carried));
    const back = Math.max(carried * 0.9, Math.min(carried * 1.1, near));
    tempo = back + r.range(-f.drift, f.drift) + (centre - back) * 0.25;
    tempo = Math.max(Math.min(lo, back), Math.min(Math.max(hi, back), tempo));
  }
  if (kind === 'lift') tempo = Math.min(hi * 1.15, tempo + r.range(3, 8));
  if (kind === 'rest') tempo *= r.range(0.9, 1);
  return { tempo, pivot: false };
}

export interface TimePlan {
  /** A meter other than the section's own for these bars. */
  meterAt: (MeterId | null)[];
  /** Tempo share at the start of each bar, plus one past the end (the conductor glides between them). */
  tempoAt: number[];
}

/** Where the meter bends and how the tempo breathes, bar by bar, from the cadences harmony wrote. */
export function timePlan(r: MusicRng, home: MeterId, bars: number, kind: SectionShape, ends: readonly (CadenceKind | null)[], m: HarmonyMood, f: TimeFlavour): TimePlan {
  const meterAt = new Array<MeterId | null>(bars).fill(null);
  const tempoAt = new Array<number>(bars + 1).fill(1);
  const alts = METER_ALTS[home] ?? {};
  const shaped = kind === 'main' || kind === 'lift';
  if (shaped && alts.mix && bars >= 4 && r.chance(f.mixed)) {
    // A mixed-meter section: every other bar is the partner, so two bars make one long uneven bar (4+3, 3+2).
    const partner = r.pick(alts.mix);
    for (let b = 1; b < bars - 1; b += 2) meterAt[b] = partner;
  } else if (kind !== 'rest') {
    ends.forEach((end, b) => {
      if (!end) return;
      if (alts.hemiola && b > 0 && end !== 'open' && r.chance(f.hemiola)) meterAt[b - 1] = alts.hemiola;
      if (end === 'open' && b < bars - 1 && alts.truncate && r.chance(f.truncate)) meterAt[b] = alts.truncate;
      else if (end !== 'open' && alts.extend && r.chance(f.extend)) meterAt[b] = alts.extend;
    });
  }
  // Rubato: each phrase leans forward into its middle and settles at its cadence.
  let start = 0;
  ends.forEach((end, b) => {
    if (!end) return;
    const len = b - start + 1;
    for (let k = 0; k <= len; k++) tempoAt[start + k] = (tempoAt[start + k] ?? 1) * (1 + f.rubato * Math.sin((Math.PI * k) / len) - (k === len ? f.rubato * 0.5 : 0));
    start = b + 1;
  });
  if (kind === 'lift' || (shaped && m.tension > 0.5 && r.chance(m.tension * 0.35))) {
    // An accelerando gathers through the section and carries into the next (a lift goes furthest).
    const by = (f.accel - 1) * (kind === 'lift' ? 1 : 0.6);
    for (let b = 0; b <= bars; b++) tempoAt[b] = (tempoAt[b] ?? 1) * (1 + by * (b / bars));
  } else if (ends[bars - 1] !== 'open' && r.chance(f.rit)) {
    // A ritardando into the section's last cadence, then a tempo.
    const over = bars >= 8 && r.chance(0.5) ? 2 : 1;
    for (let k = 1; k <= over; k++) tempoAt[bars - over + k] = (tempoAt[bars - over + k] ?? 1) * (1 - (1 - f.ritTo) * (k / over));
  }
  return { meterAt, tempoAt };
}
