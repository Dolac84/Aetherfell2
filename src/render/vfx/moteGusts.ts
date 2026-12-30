// Passing pushes (blades, spells, blasts, bodies going by) move the one particle system's particles by their kind's `gust`
import { PARTICLE_KINDS } from '../../types';
import { CONTENT } from '../../content';
import { PARTICLE_RULES } from '../../content/particles';
import type { Motes } from './motes';
import { MOTE_STRIDE } from './motes';

/** Floats per gust: x y z reach, push x y (m/s), outward push (m/s), half height (m). */
export const GUST_STRIDE = 8;

/** This frame's pushes in the air (render/vfx/fogStirs.ts gathers them from the same rows that stir the fog). */
export interface Gusts {
  readonly data: Float32Array;
  count: number;
}

const GUST = Float32Array.from(PARTICLE_KINDS.map((k) => CONTENT.particles[k].gust));
const REST = Float32Array.from(PARTICLE_KINDS.map((k) => CONTENT.particles[k].rest));

/**
 * Each particle inside a gust (an upright ellipsoid, strongest at its middle) takes on the gust's air speed at its kind's
 * `gust` rate, as it takes the wind: smoke and leaves swirl away from a blade, sparks and blood barely move. One lying still
 * is lifted off the floor when the push could move it.
 */
export function gustMotes(m: Motes, gusts: Gusts, dt: number): void {
  const gc = gusts.count;
  if (gc === 0 || m.count === 0) return;
  const g = gusts.data;
  const d = m.data;
  const v = m.vel;
  const lift = PARTICLE_RULES.gustLift;
  for (let n = 0; n < m.count; n++) {
    if ((m.hold[n] ?? 0) > 0) continue;
    const o = n * MOTE_STRIDE;
    const x = d[o] ?? 0;
    const y = d[o + 1] ?? 0;
    const z = d[o + 2] ?? 0;
    const ki = m.kind[n] ?? 0;
    const rate = GUST[ki] ?? 0;
    if (rate <= 0) continue;
    for (let i = 0; i < gc; i++) {
      const q0 = i * GUST_STRIDE;
      const r = g[q0 + 3] ?? 0;
      const dx = x - (g[q0] ?? 0);
      if (dx > r || dx < -r) continue;
      const dy = y - (g[q0 + 1] ?? 0);
      if (dy > r || dy < -r) continue;
      const dz = z - (g[q0 + 2] ?? 0);
      const h = g[q0 + 7] ?? r;
      const q = (dx * dx + dy * dy) / (r * r) + (dz * dz) / (h * h);
      if (q >= 1) continue;
      const f = (1 - q) * (1 - q);
      const out = g[q0 + 6] ?? 0;
      const len = Math.hypot(dx, dy, dz) || 1;
      const tx = (g[q0 + 4] ?? 0) + (out * dx) / len;
      const ty = (g[q0 + 5] ?? 0) + (out * dy) / len;
      const tz = (out * dz) / len;
      const k = Math.min(1, rate * f * dt);
      const p = n * 3;
      if (m.resting[n]) {
        // Lying still: only a push that could carry it lifts it back into the air.
        const s = Math.hypot(tx, ty) * f;
        if (s < (REST[ki] ?? 0)) continue;
        m.resting[n] = 0;
        v[p + 2] = (v[p + 2] ?? 0) + s * lift;
      }
      v[p] = (v[p] ?? 0) + (tx - (v[p] ?? 0)) * k;
      v[p + 1] = (v[p + 1] ?? 0) + (ty - (v[p + 1] ?? 0)) * k;
      v[p + 2] = (v[p + 2] ?? 0) + tz * k;
    }
  }
}
