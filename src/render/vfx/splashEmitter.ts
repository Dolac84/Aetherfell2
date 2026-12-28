// Splashes: a crown of drops, a jet for things that plunge, and spray thrown along whatever swept through (all from the splash's force, size and velocity); rapids and falls throw the same.
import type { Current, ReadonlyTiles, SimEvent } from '../../types';
import { waterCurrent } from '../../types';
import { CONTENT } from '../../content';
import type { MoteSink } from './thingEmitters';
import { fx } from './particleKinds';

type Splash = Extract<SimEvent, { type: 'splash' }>;

/** Shape of every splash, whatever made it: counts and speeds per unit of force (0..1), size (m) and speed (m/s). */
export const SPLASH_LOOK = { crown: 36, crownBase: 3, perSize: 6, out: 3, up: 5, jetFrom: 3, jet: 14, jetUp: 7, sprayFrom: 2, spray: 1.6 } as const;

export function emitSplash(out: Pick<MoteSink, 'one'>, e: Splash): void {
  const L = SPLASH_LOOK;
  const d = fx('splash');
  const F = e.force;
  const vh = Math.hypot(e.vx, e.vy);
  const down = Math.min(1, Math.max(0, -e.vz) / 6);
  const big = 0.7 + F * 0.8 + e.r * 0.5;
  // Crown: a ring thrown outward and up, fuller the harder it went down; carried a little by the body's own drift.
  const crown = Math.round((L.crownBase + F * L.crown) * (0.25 + 0.75 * down) + e.r * L.perSize);
  for (let i = 0; i < crown; i++) {
    const a = (i / crown) * Math.PI * 2 + Math.random() * 0.4;
    const s = (0.6 + F * L.out + e.r) * (0.6 + Math.random() * 0.5);
    const x = e.x + Math.cos(a) * e.r * 0.8;
    const y = e.y + Math.sin(a) * e.r * 0.8;
    out.one(d, x, y, e.z + 0.03, Math.cos(a) * s + e.vx * 0.25, Math.sin(a) * s + e.vy * 0.25, (1 + F * L.up) * (0.5 + Math.random() * 0.6), 0.8 + Math.random() * 0.5, big * (0.6 + Math.random() * 0.6));
  }
  // Jet: a plunge throws a column straight back up.
  if (-e.vz > L.jetFrom) {
    const n = Math.round(F * L.jet * down);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * 0.5;
      out.one(d, e.x, e.y, e.z + 0.05, Math.cos(a) * s, Math.sin(a) * s, (2 + F * L.jetUp) * (0.6 + Math.random() * 0.4), 1 + Math.random() * 0.4, big * 1.2);
    }
  }
  // Spray: a sweep, a wade or a skimming throw parts the water into a fan of drops, wider for bigger things.
  if (vh > L.sprayFrom) {
    const ux = e.vx / vh;
    const uy = e.vy / vh;
    const n = Math.round((3 + vh * L.spray) * (0.5 + F));
    for (let i = 0; i < n; i++) {
      // Off either shoulder and only a little ahead: mostly fine drops, now and then a fat one.
      const side = i & 1 ? 1 : -1;
      const k = side * (0.3 + Math.random() * 0.7) * (0.12 + e.r);
      const s = vh * (0.1 + Math.random() * 0.35);
      const t = side * vh * (0.12 + Math.random() * 0.3);
      const fat = Math.random() ** 3;
      out.one(d, e.x - uy * k, e.y + ux * k, e.z + 0.04, ux * s - uy * t, uy * s + ux * t, 0.7 + Math.random() * (1.2 + F * 3), 0.3 + Math.random() * 0.4, big * (0.25 + 0.7 * fat));
    }
  }
}

const cur: Current = { x: 0, y: 0, rush: 0, drop: 0 };
const rapid: Splash = { type: 'splash', x: 0, y: 0, z: 0, force: 0, r: 0, vx: 0, vy: 0, vz: 0 };

/**
 * White water near the eye throws splashes of its own (`rules.current.spray`): spots are tried at random, and the
 * whiter the water there the likelier it splashes, running with the current and falling as steeply as the water does,
 * so a fall's foot plunges and jets where rapids only spit. The same splash as a body's, from the water's own data.
 */
export function emitRapids(out: Pick<MoteSink, 'one'>, tiles: ReadonlyTiles, camX: number, camY: number, dt: number): void {
  const c = CONTENT.rules.current;
  const tries = c.spray.tries * dt;
  for (let i = 0; i < tries; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 2 + Math.sqrt(Math.random()) * c.spray.reach;
    const x = camX + Math.cos(a) * d;
    const y = camY + Math.sin(a) * d;
    if (!tiles.loaded(x, y) || !waterCurrent(tiles, c, x, y, cur) || Math.random() >= cur.rush) continue;
    const v = Math.hypot(cur.x, cur.y);
    rapid.x = x;
    rapid.y = y;
    rapid.z = tiles.waterLevel(x, y);
    rapid.force = cur.rush * (0.15 + Math.random() * 0.35);
    rapid.r = 0.15 + Math.random() * 0.25;
    rapid.vx = cur.x;
    rapid.vy = cur.y;
    rapid.vz = -v * Math.min(2, cur.drop * 2);
    emitSplash(out, rapid);
  }
}
