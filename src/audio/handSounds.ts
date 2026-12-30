// What your own hands do in the windows, heard close and quiet by you alone: goods laid down by what they are made of, a bag's buckle, paper unfolding, a pen
import type { ItemId } from '../types';
import { CONTENT, itemDef } from '../content';
import type { AudioEngine } from './engine';
import { jit, rnd, strike } from './sfx';
import { asItem } from './struck';

/** A thing set down or drawn out from among others, the bag (or whatever is worn) undone or done up, a sheet opened or folded away. */
export type HandAct = 'lay' | 'take' | 'bag' | 'paper' | 'press';

const LAY = { level: 0.16, heavy: 6 };

export function coins(e: AudioEngine, out: AudioNode, t: number, count: number): void {
  for (let i = Math.min(6, Math.max(2, count)); i > 0; i--) strike(e, out, t + rnd(0, 0.12), { cls: 'metal', names: ['coin'], own: Math.floor(rnd(0, 40)) }, { strength: rnd(0.08, 0.2), mass: rnd(0.09, 0.16) });
}

export function paper(e: AudioEngine, out: AudioNode, t: number, level = 1): void {
  let tt = t;
  for (let i = 0; i < 3; i++) {
    e.burst(out, tt, jit(0.09, 0.4), 0.08 * level * rnd(0.6, 1), 'highpass', rnd(2600, 4200), { q: 0.7, attack: 0.015 });
    e.burst(out, tt + 0.01, 0.05, 0.06 * level, 'bandpass', rnd(900, 1500), { q: 1.2, attack: 0.008 });
    tt += rnd(0.05, 0.12);
  }
}

/** A line written: short strokes of a nib on rough paper. */
export function pen(e: AudioEngine, out: AudioNode, t: number): void {
  let tt = t;
  for (let i = 0, n = 5 + Math.floor(Math.random() * 4); i < n; i++) {
    const len = rnd(0.03, 0.09);
    e.burst(out, tt, len, rnd(0.05, 0.1), 'bandpass', rnd(3200, 5200), { q: 1.8, to: rnd(2600, 5600), attack: 0.008 });
    tt += len + rnd(0.015, 0.08);
  }
}

export function lay(e: AudioEngine, out: AudioNode, t: number, id: ItemId, k = 1): void {
  const it = itemDef(CONTENT, id);
  if (!it) return;
  if (it.category === 'currency') return coins(e, out, t, 3);
  if (it.writes) return paper(e, out, t);
  const w = it.weight ?? 1;
  strike(e, out, t, asItem(id), { strength: LAY.level * k * (1 + Math.min(1, w / LAY.heavy)), mass: Math.max(0.3, w * 4) });
}

export function handled(e: AudioEngine, act: HandAct, item?: ItemId): void {
  const t = e.now;
  if (act === 'press') {
    // A fingertip on a wooden peg: it gives and comes back.
    e.burst(e.sfx, t, jit(0.035, 0.2), 0.34, 'bandpass', jit(1500, 0.14), { q: 2.5, attack: 0.001 });
    e.burst(e.sfx, t + jit(0.055, 0.25), 0.03, jit(0.18, 0.3), 'bandpass', jit(1100, 0.14), { q: 2.5, attack: 0.001 });
  } else if (act === 'paper') paper(e, e.sfx, t);
  else if (act === 'lay') {
    if (item) lay(e, e.sfx, t, item);
  } else if (act === 'take') {
    // Fingers in among leather and cloth, and the thing knocking softly on its way out.
    e.burst(e.sfx, t, jit(0.09, 0.3), 0.07, 'bandpass', jit(900, 0.25), { q: 0.8, to: 1500, attack: 0.02 });
    if (item) lay(e, e.sfx, t + 0.04, item, 0.45);
  } else {
    // The buckle's tongue, then the flap dragging over what is under it.
    strike(e, e.sfx, t, 'metal', { strength: 0.1, mass: 0.15 });
    e.burst(e.sfx, t + jit(0.06, 0.2), jit(0.22, 0.2), 0.05, 'bandpass', jit(1100, 0.2), { q: 0.8, to: 700, attack: 0.05 });
  }
}
