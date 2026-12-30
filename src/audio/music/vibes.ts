// Vibes at work: a journey that picks what a moment turns into next, and a place's style bent into a vibe (who plays, how chords move, how time runs).
import type { MoodSignals, SignalName } from './signals';
import type { LayerDef, StyleDef } from './styleTypes';
import type { MusicRng } from './theory';
import { FLAVOUR } from './harmonyData';
import { TIME } from './timeData';
import { VIBE, VIBES } from './vibesData';
import type { Vibe, VibeId } from './vibesData';

/** The vibe a section belongs to, and which of its sections this is. */
export interface VibeNow {
  id: VibeId;
  def: Vibe;
  part: number;
  parts: number;
  /** The vibe before it held its breath: this one lands. */
  landing?: boolean;
}

const IDS = Object.keys(VIBES) as VibeId[];
const MOODS = Object.fromEntries(IDS.map((id) => [id, Object.entries(VIBES[id].mood ?? {}) as [SignalName, number][]])) as unknown as Readonly<Record<VibeId, readonly [SignalName, number][]>>;

/** What cannot wait takes only the vibes that keep it moving, unless it asks for another by name. */
function barred(def: StyleDef, id: VibeId): boolean {
  return def.urgent === true && !VIBES[id].urgent && def.vibes?.[id] === undefined;
}

/** How well a vibe suits a place and the moment (0 = never). */
export function vibeFit(id: VibeId, def: StyleDef, m: MoodSignals): number {
  const v = VIBES[id];
  if (barred(def, id)) return 0;
  const own = def.vibes?.[id] ?? 1;
  if (own <= 0) return 0;
  let w = v.w;
  for (const [k, by] of MOODS[id]) w += by * m[k];
  return Math.max(v.led ? 0 : 0.02, w) * own;
}

/** One place's music passing from vibe to vibe: each lasts a few sections, leads on to some more than others, and rarely comes straight back. */
export class Journey {
  private now: VibeNow | null = null;
  private recent: VibeId[] = [];

  /** A new place or a fight: start afresh (what was heard lately is remembered). */
  restart(): void {
    this.now = null;
  }

  /** Mid-vibe: the story is not done, so no rest may cut in. */
  get going(): boolean {
    return this.now !== null && (this.now.part < this.now.parts - 1 || this.now.def.suspense === true);
  }

  /** The vibe of the next section. */
  next(r: MusicRng, def: StyleDef, m: MoodSignals): VibeNow {
    const was = this.now;
    if (was && was.part < was.parts - 1 && !this.outgrown(def, m)) return (this.now = { ...was, part: was.part + 1, landing: false });
    const id = r.weighted(IDS, (v) => {
      const led = barred(def, v) ? 0 : (was?.def.next?.[v] ?? 0) * (def.vibes?.[v] ?? 1);
      // A climb means to arrive: only its own ways on are open.
      if (was?.def.suspense) return led;
      return (vibeFit(v, def, m) + led) * (this.recent.includes(v) ? VIBE.again : 1);
    });
    return this.enter(r, id, was?.def.suspense === true);
  }

  /** Take up one vibe now (previews, tests, arrivals). */
  enter(r: MusicRng, id: VibeId, landing = false): VibeNow {
    const v = VIBES[id];
    this.recent.push(id);
    if (this.recent.length > VIBE.recall) this.recent.shift();
    return (this.now = { id, def: v, part: 0, parts: v.parts[0] + r.int(v.parts[1] - v.parts[0] + 1), landing });
  }

  /** The moment has changed under it: some other vibe would now suit far better. */
  outgrown(def: StyleDef, m: MoodSignals): boolean {
    const now = this.now;
    if (!now || now.def.led || now.def.suspense) return false;
    let best = 0;
    for (const id of IDS) best = Math.max(best, vibeFit(id, def, m));
    return vibeFit(now.id, def, m) < best * VIBE.outgrown;
  }
}

function curveAt(c: readonly number[], x: number): number {
  const p = Math.max(0, Math.min(0.999, x)) * (c.length - 1);
  const k = Math.floor(p);
  const a = c[k] ?? 0;
  return a + ((c[k + 1] ?? a) - a) * (p - k);
}

/** The place's own energy drawn towards the vibe's curve, `through` a share of its current section, inside the place's bounds. */
export function vibeEnergy(v: VibeNow, def: StyleDef, own: number, through: number): number {
  const [lo, hi] = def.reach ?? [0, 1];
  const e = v.def.curve ? own + (lo + (hi - lo) * curveAt(v.def.curve, (v.part + through) / v.parts) - own) * (v.def.pull ?? 0) : own;
  return Math.max(lo, Math.min(hi, e));
}

/** How loud and how bright the whole band stands at an energy, in this vibe. */
export function vibeSwell(v: VibeNow | undefined, def: StyleDef, energy: number): { level: number; tone: number } {
  const pull = v?.def.pull ?? 0;
  const level = 1 + (VIBE.hush + (VIBE.swell - VIBE.hush) * energy - 1) * pull;
  return { level: def.urgent ? Math.max(VIBE.fight, level) : level, tone: 1 + (VIBE.dim + (VIBE.shine - VIBE.dim) * energy - 1) * pull };
}

const bent = new WeakMap<StyleDef, Map<VibeId, StyleDef>>();

/** A style bent into a vibe: the same band, roots, modes and tunes, playing another way. Kept, so it is only worked out once. */
export function bend(def: StyleDef, id: VibeId): StyleDef {
  let made = bent.get(def);
  if (!made) bent.set(def, (made = new Map()));
  let out = made.get(id);
  if (!out) made.set(id, (out = bendNew(def, VIBES[id])));
  return out;
}

function bendNew(def: StyleDef, v: Vibe): StyleDef {
  const layers = def.layers.map((l): LayerDef => {
    // A fight keeps its drums: the beat is what makes it one.
    if (v.mute?.includes(l.role) && !(def.urgent && l.role === 'perc')) return { ...l, enter: 2 };
    const by = v.early?.[l.role] ?? 0;
    // What a vibe leans on is there for sure, not when it feels like it.
    const chance = by < 0 && (l.role === 'drone' || l.role === 'pad') ? 1 : l.chance;
    const voices = l.role === 'pad' && v.voices ? (l.voices ?? 3) + v.voices : l.voices;
    return by || voices !== l.voices ? { ...l, chance, enter: l.enter > 1 ? l.enter : Math.max(0, l.enter + by), leave: v.early && by < 0 ? undefined : l.leave, voices } : l;
  });
  // No one left at all (a place without pads or a lead): its first layer stays, quietly.
  if (layers.every((l) => l.enter > 1) && layers[0]) layers[0] = { ...layers[0], enter: 0 };
  // Two voices are needed to talk: a place without a second one lends one of its own, across from the lead.
  const lead = def.layers.find((l) => l.role === 'melody');
  const second = v.talk && !v.mute?.includes('counter') && !def.layers.some((l) => l.role === 'counter') && lead ? def.leads?.find((i) => i !== lead.instrument) : undefined;
  if (second && lead) layers.push({ role: 'counter', instrument: second, lo: Math.max(36, lead.lo - 7), hi: Math.max(55, lead.hi - 7), level: lead.level * 0.7, enter: 0.3, pan: -(lead.pan ?? 0.3), echo: lead.echo ?? 0.3 });
  // A vibe made of chords needs someone to hold them.
  if (v.early?.pad !== undefined && def.under && !layers.some((l) => l.role === 'pad' && l.enter <= 1)) layers.push({ role: 'pad', instrument: def.under, lo: 48, hi: 69, level: 0.42, enter: Math.max(0, 0.5 + v.early.pad), voices: 3 + (v.voices ?? 0), bright: 0.3 });
  const mix = v.mix ?? {};
  const share = (x: number): number => Math.max(0, Math.min(1, x));
  return {
    ...def,
    layers,
    tempo: v.tempo ? [def.tempo[0] * v.tempo, def.tempo[1] * v.tempo] : def.tempo,
    chordBars: v.chordBars ?? def.chordBars,
    colors: v.colors ? { ...def.colors, ...v.colors } : def.colors,
    harmony: v.harmony ? { ...FLAVOUR, ...def.harmony, ...v.harmony } : def.harmony,
    time: v.time ? { ...TIME, ...def.time, ...v.time } : def.time,
    melody: v.space ? { ...def.melody, space: share(def.melody.space + v.space) } : def.melody,
    mix: { ...def.mix, hall: share(def.mix.hall + (mix.hall ?? 0)), echo: share(def.mix.echo + (mix.echo ?? 0)), tone: Math.min(18000, def.mix.tone * (mix.tone ?? 1)) },
  };
}
