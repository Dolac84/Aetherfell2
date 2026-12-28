// Orchestration as data: textures a section can take (who plays, who leads, who doubles) and the long arcs that shape energy over several sections.
import type { LayerRole } from './styleTypes';

export interface Texture {
  /** How often it is chosen, before mood. */
  w: number;
  /** Roles that sit this section out (never the lead melody or a style's `key` layer). */
  mute?: readonly LayerRole[];
  /** Roles brought forward a little. */
  feature?: readonly LayerRole[];
  /** Layers join one by one through the section, in the order they enter by energy. */
  build?: boolean;
  /** The melody is doubled an octave up by a second instrument. */
  double?: boolean;
  /** Weight added per unit of tension and of wonder (negative: avoided). */
  tension?: number;
  wonder?: number;
  /** Which section kinds may take it (default: main and lift). */
  kinds?: readonly string[];
}

export const TEXTURES = {
  full: { w: 4, kinds: ['main', 'lift', 'break', 'intro'] },
  thin: { w: 2, mute: ['arp', 'ostinato', 'counter', 'stab', 'texture'], tension: -1.5, kinds: ['main', 'break', 'intro'] },
  chorale: { w: 2, mute: ['perc', 'arp', 'ostinato', 'stab'], feature: ['pad', 'counter'], tension: -1.8, wonder: 3, kinds: ['main', 'break'] },
  rhythmic: { w: 2, mute: ['pad', 'counter'], feature: ['ostinato', 'arp', 'perc'], tension: 3, wonder: -1 },
  solo: { w: 1, mute: ['counter', 'arp', 'ostinato', 'stab', 'perc', 'texture'], feature: ['melody'], tension: -1, wonder: 1, kinds: ['main', 'break', 'intro'] },
  build: { w: 3, build: true, kinds: ['main', 'lift', 'intro'] },
  tutti: { w: 1, double: true, feature: ['melody'], tension: 2, wonder: 2, kinds: ['main', 'lift'] },
} as const satisfies Record<string, Texture>;
export type TextureId = keyof typeof TEXTURES;

export const ORCHESTRA = {
  /** Featured roles are raised by this much. */
  feature: 1.2,
  /** The doubling instrument plays this much softer than the melody. */
  double: 0.5,
  /** Above this point of a long arc a section may double its melody even without the tutti texture. */
  doubleAt: 0.6,
  doubleChance: 0.4,
};

/**
 * A long arc over several sections, so even standing in one place the music rises to a high point and recedes.
 * Values from -1 (trough) to 1 (peak) at even points across the arc; energy moves by `depth` times this.
 */
export const ARC = {
  sections: [3, 4, 5, 6] as readonly number[],
  shapes: {
    swell: [-0.6, -0.2, 0.3, 1, 0.2],
    terrace: [-0.5, -0.5, 0.3, 0.3, 1, -0.2],
    waves: [-0.4, 0.6, -0.2, 1, -0.3],
    late: [-0.6, -0.4, -0.2, 0.2, 1],
    early: [0.2, 1, 0.5, 0, -0.4],
  } as Record<string, readonly number[]>,
  depth: 0.18,
};
