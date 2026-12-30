// Where each voice sits in the band and its loudness trim in dB, so every instrument comes from its own place and the styles' layer levels mean what they say.
import { INSTRUMENTS, type Family, type InstrumentId } from './instruments';
import { hash } from './soundTypes';

/**
 * Rendered voices arrive already evened (soundTypes.evenGain), so only the ones made live need this: measured offline
 * at vel 0.8, loudest 400 ms of K-weighted level, set to -24 dB. Swooshes (fx) are left as made.
 */
export const TRIM_DB: Partial<Record<InstrumentId, number>> = { windDrone: 4, hollowWind: -2.5 };

/** The gain that brings `id` to the common level. */
export function trimOf(id: InstrumentId): number {
  return Math.pow(10, (TRIM_DB[id] ?? 0) / 20);
}

/** Where each family sits, left (-1) to right (1) as heard from the front; what fills the room or carries the bottom stays in the middle. */
const SEAT: Record<Family, number> = {
  bowed: -0.35, keys: -0.45, hammered: -0.25, wind: -0.12, voice: 0.05, reed: 0.2, plucked: 0.3, brass: 0.42, bell: 0.35,
  skin: 0, wood: 0.35, metal: -0.35, pad: 0, air: 0, fx: 0,
};
/** Neighbours of one family sit this far apart at most. */
const ELBOW = 0.36;

/** -1..1: the chair of `id`, for a layer whose style names no place of its own (`LayerDef.pan`). The same in every piece, so the ear learns where each player is. */
export function seatOf(id: InstrumentId): number {
  const { family, range, many, kind } = INSTRUMENTS[id];
  if (family === 'pad' || family === 'air' || family === 'fx') return 0;
  const chair = SEAT[family] + (((hash(id) >>> 4) % 101) / 100 - 0.5) * ELBOW;
  // Sections already spread around their chair. Deep voices pull to the middle: the ear can't place them, and one-sided bass is tiring on headphones.
  return chair * (many ? 0.6 : 1) * (kind !== 'drum' && range[1] <= 60 ? 0.35 : 1);
}

/** Each voice plays through its own trim into a channel: one gain node per channel and voice, made on first use. */
export class VoiceTrims {
  private nodes = new WeakMap<AudioNode, Map<InstrumentId, GainNode>>();

  constructor(private ctx: BaseAudioContext) {}

  into(dst: AudioNode, inst: InstrumentId): AudioNode {
    const level = trimOf(inst);
    if (Math.abs(level - 1) < 0.05) return dst;
    let m = this.nodes.get(dst);
    if (!m) this.nodes.set(dst, (m = new Map()));
    let g = m.get(inst);
    if (!g) {
      g = this.ctx.createGain();
      g.gain.value = level;
      g.connect(dst);
      m.set(inst, g);
    }
    return g;
  }
}
