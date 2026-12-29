// Ways people wear their hair, beard and hat: each style is a few parts on the head; how common each is sits beside it
import type { ArtPart, Vec3 } from '../types';

/**
 * A style is a row here and a share in HAIR_STYLES, BEARD_STYLES or HAT_STYLES; any head whose look lists them (looks.ts `styles`)
 * wears one of each. [forward, up, side] in metres on a body 1.75 m tall. `crown`: what stands up off the skull, which a
 * hat or helm covers; the rest shows under it.
 */
type Lock = Pick<ArtPart, 'shape' | 'curve' | 'tilt' | 'roll' | 'mirror' | 'flow' | 'shade'> & { at: Vec3; size: Vec3; pivot?: Vec3; crown?: boolean };

const ball = (at: Vec3, size: Vec3, more: Partial<Lock> = {}): Lock => ({ shape: 'ball', at, size, ...more });
/** A hanging lock: from its top it widens and narrows as `curve` says, and the wind moves it. */
const fall = (at: Vec3, size: Vec3, curve: Vec3, more: Partial<Lock> = {}): Lock => ({ shape: 'drum', at, size, curve, pivot: [at[0], at[1] + size[1], at[2]], flow: { drag: 5, flutter: 1.5, most: 35 }, ...more });

/** One either side of the face, its tip swung out by `out` degrees, each a little lighter or darker than the rest. */
const lock = (at: Vec3, size: Vec3, out: number): Lock => fall(at, size, [0.4, 1, 0.8], { mirror: true, roll: -out, shade: 0.22 });

/** Close over the skull: the start of most of them. */
const cap = ball([-0.018, 1.692, 0], [0.104, 0.074, 0.096], { crown: true });
const nape = ball([-0.046, 1.64, 0], [0.062, 0.078, 0.084], { pivot: [-0.05, 1.7, 0], flow: { drag: 5, flutter: 1.5, most: 35 } });

const HAIR: Readonly<Record<string, readonly Lock[]>> = {
  short: [cap, nape],
  swept: [cap, nape, ball([0.05, 1.74, 0.03], [0.06, 0.034, 0.062], { crown: true, roll: -14 })],
  curls: [ball([-0.024, 1.7, 0], [0.122, 0.096, 0.12], { crown: true }), ball([-0.04, 1.63, 0.062], [0.06, 0.066, 0.05], { mirror: true, roll: 24, shade: 0.22, pivot: [-0.045, 1.68, 0.07], flow: { drag: 4, flutter: 1.5, most: 25 } })],
  bob: [cap, fall([-0.045, 1.635, 0], [0.066, 0.07, 0.094], [0.5, 1, 1]), lock([-0.03, 1.59, 0.07], [0.056, 0.075, 0.032], 6)],
  long: [cap, nape, fall([-0.092, 1.5, 0], [0.04, 0.2, 0.086], [0.22, 0.86, 1]), lock([-0.05, 1.575, 0.08], [0.052, 0.105, 0.036], 12)],
  tail: [cap, nape, ball([-0.118, 1.685, 0], [0.03, 0.03, 0.03]), fall([-0.135, 1.56, 0], [0.034, 0.13, 0.038], [0.25, 1, 0.7])],
  bun: [cap, nape, ball([-0.075, 1.765, 0], [0.048, 0.044, 0.05], { crown: true })],
  bald: [ball([-0.035, 1.622, 0], [0.084, 0.05, 0.097])],
};

const BEARDS: Readonly<Record<string, readonly Lock[]>> = {
  short: [ball([0.032, 1.56, 0], [0.074, 0.056, 0.066])],
  full: [ball([0.034, 1.562, 0], [0.074, 0.056, 0.068]), fall([0.07, 1.515, 0], [0.05, 0.062, 0.066], [0.4, 0.9, 1], { flow: { drag: 3, flutter: 1, most: 20 } })],
  long: [ball([0.034, 1.562, 0], [0.074, 0.056, 0.068]), fall([0.082, 1.455, 0], [0.046, 0.125, 0.062], [0.15, 0.85, 1], { flow: { drag: 4, flutter: 1.2, most: 30 } })],
  goatee: [ball([0.082, 1.522, 0], [0.03, 0.05, 0.03]), ball([0.094, 1.586, 0], [0.018, 0.011, 0.038])],
  moustache: [ball([0.092, 1.578, 0.026], [0.02, 0.016, 0.032], { mirror: true, roll: 24 })],
};

const HATS: Readonly<Record<string, readonly Lock[]>> = {
  brimmed: [
    { shape: 'drum', at: [-0.006, 1.738, 0], size: [0.158, 0.014, 0.162] },
    { shape: 'drum', at: [-0.008, 1.803, 0], size: [0.102, 0.062, 0.096], curve: [1, 0.94, 0.66] },
  ],
  // A hedge-mage's: a wide brim, a tall crown with its tip bent back.
  pointed: [
    { shape: 'drum', at: [-0.006, 1.734, 0], size: [0.176, 0.013, 0.18] },
    { shape: 'drum', at: [-0.014, 1.83, 0], size: [0.104, 0.092, 0.1], curve: [1, 0.72, 0.46] },
    { shape: 'drum', at: [-0.046, 1.965, 0], size: [0.05, 0.062, 0.046], curve: [1, 0.66, 0.2], tilt: -32 },
  ],
};

/** How many in a hundred or so wear each. */
export const HAIR_STYLES: Readonly<Record<string, number>> = { short: 24, swept: 14, curls: 12, bob: 14, long: 14, tail: 10, bun: 6, bald: 6 };
export const BEARD_STYLES: Readonly<Record<string, number>> = { short: 26, full: 30, long: 16, goatee: 16, moustache: 12 };
export const HAT_STYLES: Readonly<Record<string, number>> = { brimmed: 100, pointed: 0 };

const worn = (group: string, styles: Readonly<Record<string, readonly Lock[]>>, k: number, made = 'hair', surface: ArtPart['surface'] = 'hair'): ArtPart[] =>
  Object.entries(styles).flatMap(([style, locks]) =>
    locks.map(({ crown, at, size, pivot, ...l }): ArtPart => {
      const m = (v: Vec3): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
      const feature = `${group}.${style}`;
      return { parent: 'head', ...l, at: m(at), size: m(size), ...(pivot ? { pivot: m(pivot) } : {}), color: made, surface, feature: crown ? [feature, 'crown', '!hat'] : feature };
    }));

/** Every way of wearing hair, a beard and a hat, for a body `k` times 1.75 m tall. */
export const hair = (k: number): ArtPart[] => worn('hair', HAIR, k);
export const beards = (k: number): ArtPart[] => worn('beard', BEARDS, k);
export const hats = (k: number): ArtPart[] => worn('hat', HATS, k, 'hat', 'cloth');
