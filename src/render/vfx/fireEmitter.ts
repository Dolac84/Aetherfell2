// Fire's emitter: where the burning ground and 3D cells near the eye are, fed to the particle system as flames,
// smoke and embers. One spot per burning thing is taken from a pool and handed back every frame, so a wildfire
// costs no new objects.
import { type ReadonlyTiles, type SimState, unpackKey, unpackSpot } from '../../types';
import { CONTENT } from '../../content';
import { Pool } from '../../util/pool';

/** Where fire's motes go: the particle system draws them from the palette in the fire rules. */
export interface FireSink {
  fire(kind: 'flame' | 'smoke' | 'ember', x: number, y: number, z: number, vx: number, vy: number, vz: number, heat: number, size: number): void;
}

/** One burning thing's place this frame. Every field is written on acquire, so the pool needs no `reset`. */
interface Spot {
  x: number;
  y: number;
  z: number;
  /** How hard it is burning, 0..1. */
  f: number;
  /** How high the flames climb (m). */
  tall: number;
}

/**
 * `capacity` is the hard ceiling on burning spots fed per frame. It is set far above any real fire round the
 * eye (a 70 m circle is at most ~15,000 tiles), so it never bites in play; it exists so a runaway wildfire
 * cannot grow this frame's work without bound. Past it, the rest of the frame's burning things are left out.
 */
const spots = new Pool<Spot>({ prewarm: 64, capacity: 16384, create: () => ({ x: 0, y: 0, z: 0, f: 0, tall: 0 }) });

/**
 * Feeds flames, smoke and embers for burning ground and 3D cells near the eye. The whole view shares
 * one flame budget (rules.fire.vfx.budget per second), so a wildfire costs no more to draw than a bonfire.
 */
export function emitFire(out: FireSink, state: SimState, tiles: ReadonlyTiles, camX: number, camY: number, dt: number): void {
  const v = CONTENT.rules.fire.vfx;
  const r2 = v.range * v.range;
  const wind = state.weather.wind;
  const found: Spot[] = [];
  /** Takes one spot from the pool; false when the pool is full and this frame has no room left. */
  const addSpot = (x: number, y: number, z: number, f: number, tall: number): boolean => {
    const s = spots.acquire();
    if (!s) return false;
    s.x = x;
    s.y = y;
    s.z = z;
    s.f = f;
    s.tall = tall;
    found.push(s);
    return true;
  };
  for (const key of state.burning) {
    const { x, y } = unpackKey(key);
    if ((x - camX) ** 2 + (y - camY) ** 2 > r2) continue;
    const inf = tiles.info(x, y);
    // Flames climb what is burning: up to 4 m on a tree, 2.5 m on a wall, low on open ground.
    const tall = inf.shape === 'block' ? 2.5 : Math.min(4, Math.max(0.6, inf.height));
    if (!addSpot(x, y, Math.max(0, tiles.ground(x + 0.5, y + 0.5)), tiles.fire(x, y) / 255, tall)) break;
  }
  for (const key of state.volume.burningCells) {
    const c = unpackSpot(key);
    const { x, y, z } = state.volume.placeOf(c.x, c.y, c.z);
    if ((x - camX) ** 2 + (y - camY) ** 2 > r2) continue;
    if (!addSpot(x - 0.5, y - 0.5, z - 0.5, state.volume.cellGet('fire', c.x, c.y, c.z) / 255, 0.9)) break;
  }
  if (found.length === 0) return;
  // Share the budget: nearest-first isn't needed, a fair thinning is.
  const scale = Math.min(1, (v.budget / v.flame) / found.length);
  for (const s of found) {
    const base = s.z;
    if (Math.random() < dt * v.flame * scale * (0.5 + s.f)) {
      out.fire('flame', s.x + Math.random(), s.y + Math.random(), base + Math.random() * s.tall * 0.6, wind.x * 0.15, wind.y * 0.15, 1 + Math.random() * 1.4 * (0.5 + s.f), s.f, 0.16 + s.tall * 0.03);
    }
    if (Math.random() < dt * v.smokeRate * scale) {
      out.fire('smoke', s.x + Math.random(), s.y + Math.random(), base + s.tall + 0.4, wind.x * 0.4, wind.y * 0.4, 1, s.f, 0.3);
    }
    if (Math.random() < dt * v.ember * scale) {
      out.fire('ember', s.x + Math.random(), s.y + Math.random(), base + s.tall * 0.5, wind.x * 0.6 + (Math.random() - 0.5), wind.y * 0.6 + (Math.random() - 0.5), 2 + Math.random() * 2.5, s.f, 0.05);
    }
  }
  // The spots go back ready for next frame.
  spots.releaseAll(found);
  found.length = 0;
}
