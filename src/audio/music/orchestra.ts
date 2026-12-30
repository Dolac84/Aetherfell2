// Orchestration from orchestraData: each section's texture and doubling, which layers play each bar, and the long arc that lifts and lowers energy over several sections.
import type { Section, SectionKind } from './composer';
import type { HarmonyMood } from './harmony';
import type { InstrumentId, Mood } from './instruments';
import type { LayerDef, StyleDef } from './styleTypes';
import type { MusicRng } from './theory';
import { cast } from './casting';
import { CHAOS } from './chaos';
import { ARC, ORCHESTRA, TEXTURES } from './orchestraData';
import type { Texture, TextureId } from './orchestraData';

const IDS = Object.keys(TEXTURES) as TextureId[];

/** The lead melody and any `key` layer always keep their place. */
function isLead(def: StyleDef, i: number): boolean {
  const l = def.layers[i];
  return l?.key === true || i === def.layers.findIndex((x) => x.role === 'melody');
}

/** A section's texture, and the instrument doubling its melody if any. */
export function orchestrate(r: MusicRng, def: StyleDef, kind: SectionKind, m: HarmonyMood, arc: number, only?: readonly TextureId[], moment: Partial<Record<Mood, number>> = {}): { texture: TextureId; double: InstrumentId | null } {
  const fits = only ?? IDS.filter((id) => ((TEXTURES[id] as Texture).kinds ?? ['main', 'lift']).includes(kind));
  const texture = fits.length === 0 ? 'full' : r.weighted(fits, (id) => {
    const t: Texture = TEXTURES[id];
    return Math.max(0.05, t.w + (t.tension ?? 0) * m.tension + (t.wonder ?? 0) * m.wonder);
  });
  const lead = def.layers.find((l) => l.role === 'melody');
  const doubles = (TEXTURES[texture] as Texture).double === true || (arc > ORCHESTRA.doubleAt && r.chance(ORCHESTRA.doubleChance));
  return { texture, double: lead && doubles ? cast(r, def.mood, { role: 'melody', lo: lead.lo, hi: lead.hi }, moment, [lead.instrument]) : null };
}

/** Which layers play this bar: energy thresholds, the section's texture, a build that adds layers bar by bar, and chance rests. */
export function activeLayers(sec: Section, energy: number, bar: number, r: MusicRng): boolean[] {
  const tx: Texture = TEXTURES[sec.texture];
  const layers = sec.def.layers;
  // A build lets layers in by the order they would enter with energy, spread across the section.
  const order = layers.map((l, i) => ({ l, i })).filter(({ i }) => !isLead(sec.def, i)).sort((a, b) => a.l.enter - b.l.enter);
  const joins = new Map(order.map(({ i }, k) => [i, Math.floor(((k + 1) * sec.bars) / (order.length + 1))]));
  return layers.map((l, i) => {
    if (sec.kind === 'rest') return !sec.silent && l.enter <= 0 && (l.role === 'pad' || l.role === 'drone' || l.role === 'texture');
    if (sec.kind === 'break' && (l.role === 'perc' || l.role === 'bass' || l.role === 'stab')) return false;
    if (!isLead(sec.def, i)) {
      // Urgent styles keep their drums: the beat is what makes them urgent.
      if (tx.mute?.includes(l.role) && !(sec.def.urgent === true && l.role === 'perc')) return false;
      if (tx.build && bar < (joins.get(i) ?? 0)) return false;
    }
    return energy >= l.enter && (l.leave === undefined || energy < l.leave) && !r.chance(CHAOS.layerRests);
  });
}

/** How loud a layer sits in this section's texture. */
export function layerLevel(sec: Section, l: LayerDef): number {
  const tx: Texture = TEXTURES[sec.texture];
  return l.level * (sec.kind === 'rest' ? 0.6 : 1) * (tx.feature?.includes(l.role) ? ORCHESTRA.feature : 1);
}

/** The long arc a style's music follows over several sections: energy offset now, and how high it stands (-1..1). */
export class Arc {
  private shape: readonly number[] = [0];
  private len = 4;
  private from = 0;

  /** A new arc from this section on. */
  restart(r: MusicRng, section: number): void {
    this.shape = r.pick(Object.values(ARC.shapes));
    this.len = r.pick(ARC.sections);
    this.from = section;
  }

  /** Height of the arc at a section (and a share of the way through it), starting a fresh arc when one ends. */
  at(r: MusicRng, section: number, through: number): number {
    if (section - this.from >= this.len || section < this.from) this.restart(r, section);
    const p = Math.min(0.999, (section - this.from + through) / this.len) * (this.shape.length - 1);
    const k = Math.floor(p);
    const a = this.shape[k] ?? 0;
    return a + ((this.shape[k + 1] ?? a) - a) * (p - k);
  }

  energy(r: MusicRng, section: number, through: number): number {
    return ARC.depth * this.at(r, section, through);
  }
}
