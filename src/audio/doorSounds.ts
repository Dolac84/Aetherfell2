// Doors heard through their whole swing: a hinge of its own creaking until the leaf meets its frame, a grille on its chain, hidden slabs grinding aside
import type { SimEvent } from '../types';
import type { AudioEngine } from './engine';
import type { GameAudio } from './gameAudio';
import { creak, hashString, jit, rnd, strike } from './sfx';
import { stable } from './sfx/vary';

/** How each kind of door moves when its event does not say: seconds of its swing. */
const SWING = 0.5;

/** A door from the moment it is let go to the moment it meets its frame. Each one has a hinge of its own: some groan, some squeal, a few are kept oiled. */
export function door(a: GameAudio, e: AudioEngine, t: number, ev: Extract<SimEvent, { type: 'doorToggled' }> & { z?: number; secs?: number; how?: 'turn' | 'lift' | 'part' }): void {
  const out = a.at(ev.x + 0.5, ev.y + 0.5, 70, ev.z === undefined ? undefined : ev.z + 1);
  if (!out) return;
  const leaf = a.wall(ev.x + 0.5, ev.y + 0.5, ev.z === undefined ? undefined : ev.z + 0.5);
  const how = ev.how ?? 'turn';
  const secs = ev.secs ?? SWING;
  const end = t + secs;
  if (how === 'lift') {
    // Hauled up link by link on its chain, or run down and slammed into its sill.
    for (let at = 0; at < secs; at += ev.open ? 0.11 : 0.075) {
      strike(e, out, t + at + rnd(0, 0.02), 'metal', { strength: 0.08, mass: 0.8, weapon: 'pierce' });
    }
    e.burst(out, t, secs, 0.07, 'bandpass', ev.open ? 420 : 620, { q: 1.5, to: ev.open ? 560 : 380, attack: 0.1, hold: 0.7 });
    strike(e, out, end, leaf, { strength: ev.open ? 0.25 : 0.7, mass: 180, weapon: 'blunt' });
    return;
  }
  if (how === 'part') {
    // Slabs dragged aside over grit, coming to rest with a thump you feel.
    e.burst(out, t, secs, 0.11, 'lowpass', 210, { q: 1.2, to: 150, attack: 0.12, hold: 0.75 });
    e.burst(out, t, secs, 0.05, 'bandpass', 900, { q: 0.8, to: 650, attack: 0.15, hold: 0.7 });
    for (let i = Math.round(secs * 14); i > 0; i--) e.burst(out, t + rnd(0, secs), 0.03, rnd(0.02, 0.06), 'bandpass', rnd(700, 2600), { q: 3, attack: 0.002 });
    strike(e, out, end, leaf, { strength: 0.6, mass: 400, weapon: 'blunt' });
    return;
  }
  const own = hashString(`${Math.floor(ev.x)},${Math.floor(ev.y)}`);
  // Damp swells it quiet; blows it has taken leave it hanging badly.
  const dry = Math.min(1, (0.5 + 0.5 * stable(own, 1)) * (1 - 0.6 * (leaf.wet ?? 0)) + 0.6 * (leaf.worn ?? 0));
  strike(e, out, t, ev.open ? 'metal' : leaf, { strength: 0.12, mass: 0.8 });
  e.burst(out, t, secs, 0.05, 'lowpass', 420, { to: 260, attack: secs * 0.4 });
  if (dry > 0.15) creak(e, out, t + 0.03, secs * jit(0.9, 0.08), 0.03 + 0.05 * dry, jit((ev.open ? 58 : 72) * (1 + 0.4 * stable(own, 2)), 0.06), ev.open ? rnd(1.2, 1.7) : rnd(0.55, 0.85), 1000 * (1 + 0.45 * stable(own, 3)));
  strike(e, out, end, leaf, { strength: ev.open ? 0.12 : 0.45, mass: 40 });
  if (!ev.open) strike(e, out, end + 0.03, 'metal', { strength: 0.18, mass: 1.2, weapon: 'pierce' });
}
