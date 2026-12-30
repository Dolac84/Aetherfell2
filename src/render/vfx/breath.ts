// Breath in cold air: warm-blooded bodies near the eye puff mist from the mouth into the one particle system
import type { ReadonlyTiles, SimState } from '../../types';
import { bodyOf, CONTENT, thingDef } from '../../content';
import { BREATH } from '../../content/particles';
import { fireShare, landChill } from '../../sim/world/feltCold';
import type { Env } from '../env';
import { fx, type KindMote } from './particleKinds';
import type { NearBody } from './wakes';

const B = BREATH;

/** How far under the cold line the air is where the eye stands (0: warm enough that no breath shows). */
export function chillAt(state: SimState, tiles: ReadonlyTiles, env: Pick<Env, 'open' | 'night'>, x: number, y: number): number {
  return landChill(state, x, y, tiles.ground(x, y), env.open, env.night);
}

/** Each breathing body near the eye breathes out once per its breath (faster when it runs), a small puff out of its mouth. */
export function breathe(out: { spawn(p: KindMote): void }, state: SimState, tiles: ReadonlyTiles, env: Pick<Env, 'open' | 'night'>, bodies: readonly NearBody[], camX: number, camY: number, time: number, dt: number): void {
  if (bodies.length === 0 || !(dt > 0)) return;
  const chill = chillAt(state, tiles, env, camX, camY);
  if (chill <= 0) return;
  const d = fx(B.burst);
  for (const n of bodies) {
    const dd = (n.x - camX) ** 2 + (n.y - camY) ** 2;
    // Your own body (the eye stands in it) breathes unseen.
    if (dd > B.range * B.range || dd < 0.36) continue;
    const e = state.entities.get(n.id);
    if (!e || e.dead) continue;
    const def = thingDef(CONTENT, e.def);
    if (!def.actor || !CONTENT.materials[def.material]?.breath) continue;
    const pace = Math.min(1, Math.hypot(n.vx, n.vy) / B.run);
    const every = B.every[0] + (B.every[1] - B.every[0]) * pace;
    const at = time + ((n.id * 0.618034) % 1) * B.every[0];
    if (Math.floor(at / every) === Math.floor((at - dt) / every)) continue;
    const here = chill - fireShare(state, e);
    if (here <= 0) continue;
    const size = Math.min(B.most, 0.6 + here * 4);
    const c = Math.cos(e.angle);
    const s = Math.sin(e.angle);
    const x = n.x + c * bodyOf(CONTENT, state.tick, e, def).radius * B.mouth[1];
    const y = n.y + s * bodyOf(CONTENT, state.tick, e, def).radius * B.mouth[1];
    const z = n.z + bodyOf(CONTENT, state.tick, e, def).height * B.mouth[0];
    if (z < tiles.waterLevel(x, y)) continue;
    const count = Math.round(d.count * size);
    for (let i = 0; i < count; i++) {
      const o = B.out * (0.6 + Math.random() * 0.6);
      const a = Math.random() * Math.PI * 2;
      const r = d.speed * Math.random();
      out.spawn({
        kind: d.kind, x, y, z, vx: n.vx * 0.8 + c * o + Math.cos(a) * r, vy: n.vy * 0.8 + s * o + Math.sin(a) * r, vz: (Math.random() - 0.3) * d.speed,
        life: d.life * (0.7 + Math.random() * 0.5), size: d.size, r: (d.colour >> 16) & 255, g: (d.colour >> 8) & 255, b: d.colour & 255, glow: false, opacity: B.opacity,
      });
    }
  }
}
