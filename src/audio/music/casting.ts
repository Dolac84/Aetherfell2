// Casting: who could take a part here, chosen by the instruments' own traits (what they play well, how high they reach, their character) against the place's character and the moment's.
import type { Family, InstrumentId, Mood } from './instruments';
import { INSTRUMENTS } from './instruments';
import type { Instrument } from './instruments';
import type { MoodSignals, SignalName } from './signals';
import type { LayerDef, LayerRole, StyleDef } from './styleTypes';
import type { MusicRng } from './theory';

/** A player a vibe sends for, beyond the place's own band: cast fresh each time by traits, so the same swell never has quite the same people in it. */
export interface Call extends Omit<LayerDef, 'instrument'> {
  family?: readonly Family[];
  /** The characters wanted, on top of the place's own. */
  mood?: readonly Mood[];
  /** Chance they come at all. */
  comes: number;
  /** Only in places that can be at least this loud (StyleDef.reach). */
  big?: number;
}

/** What the moment adds to each character: snow brings cold voices in, a triumph brings brass. */
const MOMENT: Readonly<Record<Mood, Partial<Record<SignalName, number>>>> = {
  warm: { home: 1, warmth: 1, repose: 0.6, welcome: 0.6 },
  dark: { depth: 0.8, ruin: 0.6, dread: 1, grief: 0.5, hurt: 0.5 },
  epic: { triumph: 1.2, foe: 1, vista: 0.6, storm: 0.6, combat: 0.8 },
  tender: { grief: 1.2, still: 0.4, home: 0.4, weary: 0.6, dusk: 0.4 },
  wild: { wind: 0.5, storm: 0.7, speed: 0.5, plains: 0.5 },
  holy: { wonder: 1.2, aurora: 1, heart: 0.8, altitude: 0.3 },
  eerie: { murk: 0.8, dread: 1, unwelcome: 0.6, sneaking: 0.6, night: 0.4 },
  festive: { revelry: 2, settlement: 0.4, welcome: 0.6, triumph: 0.5 },
  cold: { winter: 1, snow: 1, altitude: 0.4 },
  bright: { bloom: 0.7, soaring: 0.8, revelry: 0.4 },
  folk: { settlement: 0.6, company: 0.6, revelry: 0.6, away: 0.3 },
};
const MOODS = (Object.keys(MOMENT) as Mood[]).map((m) => [m, Object.entries(MOMENT[m]) as [SignalName, number][]] as const);

export const CAST = {
  /** Chance weight of someone who shares nothing with the place: rare, but it happens. */
  stranger: 0.12,
  /** A part must leave its player at least this many semitones of their own range, and this share of what is written. */
  room: 9,
  share: 0.6,
  /** Per section: chance that a part others could play is dealt out again. */
  deal: 0.45,
  /** How much likelier the place's own player is than one stand-in. */
  own: 1.6,
};

/** How much of each character the moment has in it. */
export function momentMoods(m: MoodSignals | undefined): Partial<Record<Mood, number>> {
  const out: Partial<Record<Mood, number>> = {};
  if (m) for (const [mood, from] of MOODS) {
    let w = 0;
    for (const [k, by] of from) w += by * m[k];
    if (w > 0.05) out[mood] = w;
  }
  return out;
}

const IDS = Object.keys(INSTRUMENTS) as InstrumentId[];

export interface Part {
  role: LayerRole;
  lo: number;
  hi: number;
  family?: readonly Family[];
  mood?: readonly Mood[];
}

/** Someone for a part, or null when nobody fits. Never anyone in `not`. */
export function cast(r: MusicRng, place: readonly Mood[], p: Part, moment: Partial<Record<Mood, number>>, not: readonly InstrumentId[] = []): InstrumentId | null {
  const drums = p.role === 'perc';
  const could = IDS.filter((id) => {
    const i: Instrument = INSTRUMENTS[id];
    if (!i.parts.includes(p.role) || (p.family && !p.family.includes(i.family)) || not.includes(id)) return false;
    if (drums || i.kind !== 'tone') return drums;
    const room = Math.min(p.hi, i.range[1]) - Math.max(p.lo, i.range[0]);
    return room >= Math.min(CAST.room, p.hi - p.lo) && room >= (p.hi - p.lo) * CAST.share;
  });
  if (could.length === 0) return null;
  return r.weighted(could, (id) => suits(id, place, moment, p.mood));
}

/** How well someone's character fits the place, the moment and what was asked for. */
function suits(id: InstrumentId, place: readonly Mood[], moment: Partial<Record<Mood, number>>, wanted?: readonly Mood[]): number {
  let w = 0;
  for (const m of INSTRUMENTS[id].mood) w += (place.includes(m) ? 1 : 0) + (wanted?.includes(m) ? 1.5 : 0) + (moment[m] ?? 0);
  return CAST.stranger + w * w;
}

/** What may mark an arrival: the moment picks the hit. */
const ARRIVALS: readonly InstrumentId[] = ['crash', 'gong', 'cymbal'];
export const arrival = (r: MusicRng, place: readonly Mood[], m: MoodSignals): InstrumentId => {
  const moment = momentMoods(m);
  return r.weighted(ARRIVALS, (id) => suits(id, place, moment));
};

/** The company of one place: who has each part that others could play too. They keep it a while, then hand it on. */
export class Company {
  private of = '';
  private has = new Map<number, InstrumentId>();

  /** The band with this section's players in their chairs. Layers keep their order. */
  seat(r: MusicRng, style: string, def: StyleDef, m: MoodSignals): StyleDef {
    if (style !== this.of) this.has.clear();
    this.of = style;
    if (!def.layers.some((l) => l.or)) return def;
    const moment = momentMoods(m);
    const layers = [...def.layers];
    def.layers.forEach((l, i) => {
      if (!l.or) return;
      let who = this.has.get(i);
      if (!who || r.chance(CAST.deal)) {
        const free = [l.instrument, ...l.or.filter((id) => !layers.some((x) => x.instrument === id))];
        this.has.set(i, (who = r.weighted(free, (id) => suits(id, def.mood, moment) * (id === l.instrument ? CAST.own : 1))));
      }
      if (who !== l.instrument) layers[i] = seated({ ...l, instrument: who, pan: undefined });
    });
    return { ...def, layers };
  }
}

/** A part moved into the range where its player sounds like themselves. */
export function seated(l: LayerDef): LayerDef {
  const i: Instrument = INSTRUMENTS[l.instrument];
  if (i.kind !== 'tone') return l;
  const lo = Math.max(l.lo, i.range[0]);
  const hi = Math.min(l.hi, i.range[1]);
  // Less than an octave and lines would fold back on themselves.
  return hi - lo >= 12 ? { ...l, lo, hi } : l;
}

/** The band with whoever this vibe sends for. */
export function callIn(r: MusicRng, def: StyleDef, calls: readonly Call[] | undefined, m: MoodSignals | undefined): StyleDef {
  if (!calls) return def;
  const moment = momentMoods(m);
  const top = def.reach?.[1] ?? 1;
  const layers = [...def.layers];
  for (const { family, mood, comes, big, ...part } of calls) {
    if (top < (big ?? 0) || !r.chance(comes)) continue;
    const who = cast(r, def.mood, { ...part, family, mood }, moment, layers.map((l) => l.instrument));
    if (who) layers.push(seated({ ...part, instrument: who }));
  }
  return layers.length > def.layers.length ? { ...def, layers } : def;
}
