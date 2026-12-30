// Crumble, the one break look: whatever breaks or dies falls apart into its picture's own pixels, which fly, settle and fade
import type { ReadonlyVolume, SwingDir } from '../../types';
import type { Motes } from './motes';
import type { Sprite } from '../entities/sprites';
import { codeColour } from '../spriteInk';
import { thrustShare } from '../../content/swingAngle';

/** How a break spawns its crumbs; how they move after is the `crumb` kind's data (content/particles.ts). */
export const CRUMBLE = {
  hold: 0.3, spread: 0.45, hop: 0.7, life: [1.6, 3.4],
  /** A thrown thing breaking on impact: each crumb keeps a random share of its speed (below 0 = flung back off what it hit),
   * plus a spray all round and up (shares of its speed); no crumb leaves faster than `energy` x the thing's own speed. */
  shatter: { keep: [-0.15, 0.12], spray: 0.1, lift: 0.08, energy: 0.2 },
  /** A body moving this fast (m/s) lets go at once and its crumbs fly on with it. */
  carry: 3,
  /** A weapon's cut: half its band (sweep, chop) or its hole's radius (thrust), as a share of the picture, from a tap to full charge. */
  cut: [0.07, 0.24], hole: [0.1, 0.3],
  /** Crumbs in the cut fly off at the blow's shove times this (random spread `knockSpread`), and a little up. */
  knock: 0.15, knockSpread: 0.6, knockLift: 0.25, knockMax: 2.5,
} as const;

/** Where and how a body was last drawn: its picture, size, facing and colours (spriteRenderer.ts keeps one per creature). */
export interface DrawnBody {
  x: number;
  y: number;
  z: number;
  sprite: Sprite;
  scale: number;
  flip: boolean;
  colours: Uint32Array | null;
  /** How fast it was moving (m/s); its crumbs carry this on. */
  vx?: number;
  vy?: number;
  vz?: number;
}

/** The weapon blow that broke it: its swing, charge (0..1) and shove (m/s along the ground). */
export interface CrumbleBlow {
  dir: SwingDir;
  /** The swing's analog angle (radians, screen space, see SwingDir): the band runs along it. */
  angle: number;
  power: number;
  kx: number;
  ky: number;
}

/**
 * Every pixel of the body's last picture becomes one crumb (a `crumb` particle of the one particle system), 1:1 in size,
 * colour and place, seen from (eyeX, eyeY) as it was drawn. Crumbs hold still a moment, then fall, carrying on with the
 * body's own motion; a weapon blow knocks the crumbs along its path (a sweep: a band across the middle, a chop: one down
 * it, a thrust: a hole); a thing broken on impact bursts.
 */
export function crumble(m: Motes, b: DrawnBody, eyeX: number, eyeY: number, volume: ReadonlyVolume, blow: CrumbleBlow | null = null, impact = false): void {
  const s = b.sprite;
  const bvx = b.vx ?? 0;
  const bvy = b.vy ?? 0;
  const bvz = b.vz ?? 0;
  const speed = Math.hypot(bvx, bvy, bvz);
  const hold = impact ? 0 : CRUMBLE.hold * Math.max(0, 1 - speed / CRUMBLE.carry);
  const ch = Math.min(1, Math.max(0, blow?.power ?? 0));
  const cut = blow ? (isHole(blow.angle) ? CRUMBLE.hole : CRUMBLE.cut) : null;
  const reach = cut ? cut[0] + (cut[1] - cut[0]) * ch : 0;
  const kn = blow ? Math.min(CRUMBLE.knockMax, Math.hypot(blow.kx, blow.ky) * CRUMBLE.knock) : 0;
  const kl = kn > 0 && blow ? Math.hypot(blow.kx, blow.ky) : 1;
  const kux = blow ? blow.kx / kl : 0;
  const kuy = blow ? blow.ky / kl : 0;
  const W = s.worldW * b.scale;
  // A picture painted looking down leans back about its foot as gpuSprites draws it.
  const foot = (s.foot ?? 0) * b.scale;
  const ca = Math.cos(s.lean ?? 0);
  const sa = Math.sin(s.lean ?? 0);
  const H = s.worldH * b.scale;
  const size = W / s.w;
  // The billboard's own sideways axis (it faces the eye's position, as gpuSprites draws it).
  const tx = b.x - eyeX;
  const ty = b.y - eyeY;
  const tl = Math.hypot(tx, ty) || 1;
  const rx = -ty / tl;
  const ry = tx / tl;
  const v = m.vel;
  for (let j = 0; j < s.h; j++) {
    for (let i = 0; i < s.w; i++) {
      const k = j * s.w + i;
      const c = colourAt(s, k, b.colours);
      if (c < 0) continue;
      const u = (i + 0.5) / s.w;
      const qx = (b.flip ? 1 - u : u) - 0.5;
      const qy = 1 - (j + 0.5) / s.h;
      const up = qy * H - foot;
      const x = b.x + rx * qx * W + ry * up * sa;
      const y = b.y + ry * qx * W - rx * up * sa;
      const life = CRUMBLE.life[0] + Math.random() * (CRUMBLE.life[1] - CRUMBLE.life[0]);
      const n = m.add({ kind: 'crumb', x, y, z: b.z + up * ca, vx: 0, vy: 0, vz: 0, life, size, r: (c & 255) / 255, g: ((c >> 8) & 255) / 255, b: ((c >> 16) & 255) / 255 });
      if (n < 0) return;
      // Out from the middle of the body and a little up; the top lets go last, as if it crumbles from the feet.
      const out = (Math.random() - 0.5) * CRUMBLE.spread;
      v[n * 3] = bvx + rx * (qx * 1.5 + out) + (Math.random() - 0.5) * 0.3;
      v[n * 3 + 1] = bvy + ry * (qx * 1.5 + out) + (Math.random() - 0.5) * 0.3;
      v[n * 3 + 2] = bvz + Math.random() * CRUMBLE.hop;
      m.hold[n] = Math.random() * hold + qy * hold;
      // In the weapon's path: knocked away at once, as fast as the blow shoved.
      if (blow && kn > 0 && inCut(blow.angle, qx, qy - 0.5, reach)) {
        const sp = kn * (1 - CRUMBLE.knockSpread * 0.5 + Math.random() * CRUMBLE.knockSpread);
        v[n * 3] = bvx + kux * sp + (Math.random() - 0.5) * 0.15;
        v[n * 3 + 1] = bvy + kuy * sp + (Math.random() - 0.5) * 0.15;
        v[n * 3 + 2] = bvz + Math.random() * CRUMBLE.knockLift;
        m.hold[n] = 0;
      }
      // Broken on impact: the bits burst off what it hit, some flung back, some on past, all spread round.
      if (impact) burst(v, n, bvx, bvy, bvz, speed);
      m.place(n, x, y, b.z + 0.1, volume);
    }
  }
}

function burst(vel: Float32Array, n: number, vx: number, vy: number, vz: number, speed: number): void {
  const sh = CRUMBLE.shatter;
  const keep = sh.keep[0] + Math.random() * (sh.keep[1] - sh.keep[0]);
  const sp = speed * sh.spray;
  const x = vx * keep + (Math.random() - 0.5) * 2 * sp;
  const y = vy * keep + (Math.random() - 0.5) * 2 * sp;
  const z = vz * keep + (Math.random() - 0.3) * sp + Math.random() * sh.lift * speed;
  // It can't gain energy breaking: never faster than a share of what the thing had.
  const f = Math.min(1, (speed * sh.energy) / (Math.hypot(x, y, z) || 1));
  vel[n * 3] = x * f;
  vel[n * 3 + 1] = y * f;
  vel[n * 3 + 2] = z * f;
}

/** A blow mostly a thrust leaves a hole; any other cuts a band. */
function isHole(angle: number): boolean {
  return thrustShare(angle) > 0.5;
}

/**
 * Whether a pixel at (u, v) from the picture's middle (each -0.5..0.5, v up) lies in the weapon's path: a hole for a
 * thrust, else a band through the middle along the blade's analog angle (a sweep: across, a chop: down, any between).
 */
export function inCut(angle: number, u: number, v: number, reach: number): boolean {
  if (isHole(angle)) return u * u + v * v < reach * reach;
  return Math.abs(Math.cos(angle) * v + Math.sin(angle) * u) < reach;
}

/** The colour (0xAABBGGRR) a body's pixel was drawn in, or -1 where the picture is empty. */
export function colourAt(s: Sprite, k: number, colours: Uint32Array | null): number {
  const px = s.px[k] ?? 0;
  if (px >>> 24 < 128) return -1;
  const code = s.code?.[k] ?? 0;
  return code && colours ? codeColour(code, colours) : px;
}
