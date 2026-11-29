// Crumble, the one break look: whatever breaks or dies falls apart into its picture's own pixels, which fly, settle and fade
import type { ReadonlyTiles, ReadonlyVolume, SwingDir, Vec2 } from '../../types';
import type { Sprite } from '../entities/sprites';
import { SHADE_ONE } from '../palette';

/** All numbers live here. */
export const CRUMBLE = {
  max: 24000, hold: 0.3, spread: 0.45, hop: 0.7, gravity: 9.8, windGrip: 0.5, life: [1.6, 3.4],
  /** Hitting a floor: share of the fall speed kept upward; a wall or ceiling: share kept going back off it. */
  bounce: 0.4, wall: 0.45,
  /** On every hit a crumb skitters sideways by this share of the hit speed. Slower than `rest` (m/s) up: it slides, losing `slide` a second. */
  scatter: 0.5, rest: 0.6, slide: 7,
  /** Walls and 3D cells are checked each time a crumb crosses a line of this grid (m). */
  grid: 0.5,
  /** A thrown thing breaking on impact: each crumb keeps a random share of its speed (below 0 = flung back off what it hit),
   * plus a spray all round and up (shares of its speed); no crumb leaves faster than `energy` x the thing's own speed. */
  shatter: { keep: [-0.15, 0.12], spray: 0.1, lift: 0.08, energy: 0.2 },
  /** A body moving this fast (m/s) lets go at once and its crumbs fly on with it. */
  carry: 3,
  /** A weapon's cut: half its band (sweep, chop) or its hole's radius (thrust), as a share of the picture, from a tap to full charge. */
  cut: [0.07, 0.24], hole: [0.1, 0.3],
  /** Crumbs in the cut fly off at the blow's shove times this (random spread `knockSpread`), and a little up. */
  knock: 0.12, knockSpread: 0.6, knockLift: 0.25, knockMax: 2,
} as const;
/** Floats per pixel in `data`, laid out as the motes' vertex (gpuParticles.ts): x y z size, r g b glow, life soft palette solid. */
export const CRUMB_STRIDE = 12;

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
  power: number;
  kx: number;
  ky: number;
}

/**
 * Every pixel of the body's last picture becomes one crumb, 1:1 in size, colour and place. Crumbs hold still a moment,
 * then fall; in the air the wind carries them; they bounce off the ground, 3D floors, walls and ceilings and slide to rest,
 * then fade out in a dither. All crumbs live in flat typed arrays (no object per crumb) and are written straight in
 * the motes' vertex layout, so the GPU draws them with the motes in the same call.
 */
export class Crumble {
  /** Vertex data for the GPU, `count` crumbs long. */
  readonly data = new Float32Array(CRUMBLE.max * CRUMB_STRIDE);
  count = 0;
  /** Each crumb's velocity (m/s), x y z. */
  readonly vel = new Float32Array(CRUMBLE.max * 3);
  /** Per crumb: seconds before it lets go (> 0), life left once settled, its life, the floor under it, its cell. */
  private readonly hold = new Float32Array(CRUMBLE.max);
  private readonly life = new Float32Array(CRUMBLE.max);
  private readonly max = new Float32Array(CRUMBLE.max);
  private readonly floor = new Float32Array(CRUMBLE.max);
  private readonly cell = new Int32Array(CRUMBLE.max * 2);
  private readonly resting = new Uint8Array(CRUMBLE.max);

  /**
   * Breaks this drawn body into crumbs, seen from (eyeX, eyeY) as it was drawn. They carry on with its own motion; a
   * weapon blow knocks the crumbs along its path (a sweep: a band across the middle, a chop: one down it, a thrust: a hole).
   */
  spawn(b: DrawnBody, eyeX: number, eyeY: number, volume: ReadonlyVolume, blow: CrumbleBlow | null = null, impact = false): void {
    const s = b.sprite;
    const bvx = b.vx ?? 0;
    const bvy = b.vy ?? 0;
    const bvz = b.vz ?? 0;
    const speed = Math.hypot(bvx, bvy, bvz);
    const hold = impact ? 0 : CRUMBLE.hold * Math.max(0, 1 - speed / CRUMBLE.carry);
    const ch = Math.min(1, Math.max(0, blow?.power ?? 0));
    const cut = blow ? (blow.dir === 'thrust' ? CRUMBLE.hole : CRUMBLE.cut) : null;
    const reach = cut ? cut[0] + (cut[1] - cut[0]) * ch : 0;
    const kn = blow ? Math.min(CRUMBLE.knockMax, Math.hypot(blow.kx, blow.ky) * CRUMBLE.knock) : 0;
    const kl = kn > 0 && blow ? Math.hypot(blow.kx, blow.ky) : 1;
    const kux = blow ? blow.kx / kl : 0;
    const kuy = blow ? blow.ky / kl : 0;
    const W = s.worldW * b.scale;
    const H = s.worldH * b.scale;
    const size = W / s.w;
    // The billboard's own sideways axis (it faces the eye's position, as gpuSprites draws it).
    const tx = b.x - eyeX;
    const ty = b.y - eyeY;
    const tl = Math.hypot(tx, ty) || 1;
    const rx = -ty / tl;
    const ry = tx / tl;
    for (let j = 0; j < s.h; j++) {
      for (let i = 0; i < s.w; i++) {
        if (this.count >= CRUMBLE.max) return;
        const k = j * s.w + i;
        const c = colourAt(s, k, b.colours);
        if (c < 0) continue;
        const u = (i + 0.5) / s.w;
        const qx = (b.flip ? 1 - u : u) - 0.5;
        const qy = 1 - (j + 0.5) / s.h;
        const n = this.count++;
        const o = n * CRUMB_STRIDE;
        const d = this.data;
        d[o] = b.x + rx * qx * W;
        d[o + 1] = b.y + ry * qx * W;
        d[o + 2] = b.z + qy * H;
        d[o + 3] = size;
        d[o + 4] = (c & 255) / 255;
        d[o + 5] = ((c >> 8) & 255) / 255;
        d[o + 6] = ((c >> 16) & 255) / 255;
        d[o + 7] = 0;
        d[o + 8] = 1;
        d[o + 9] = 0;
        d[o + 10] = 1;
        d[o + 11] = 1;
        // Out from the middle of the body and a little up; the top lets go last, as if it crumbles from the feet.
        const out = (Math.random() - 0.5) * CRUMBLE.spread;
        this.vel[n * 3] = bvx + rx * (qx * 1.5 + out) + (Math.random() - 0.5) * 0.3;
        this.vel[n * 3 + 1] = bvy + ry * (qx * 1.5 + out) + (Math.random() - 0.5) * 0.3;
        this.vel[n * 3 + 2] = bvz + Math.random() * CRUMBLE.hop;
        this.hold[n] = Math.random() * hold + qy * hold;
        // In the weapon's path: knocked away at once, as fast as the blow shoved.
        if (blow && kn > 0 && inCut(blow.dir, qx, qy - 0.5, reach)) {
          const sp = kn * (1 - CRUMBLE.knockSpread * 0.5 + Math.random() * CRUMBLE.knockSpread);
          this.vel[n * 3] = bvx + kux * sp + (Math.random() - 0.5) * 0.15;
          this.vel[n * 3 + 1] = bvy + kuy * sp + (Math.random() - 0.5) * 0.15;
          this.vel[n * 3 + 2] = bvz + Math.random() * CRUMBLE.knockLift;
          this.hold[n] = 0;
        }
        // Broken on impact: the bits burst off what it hit, some flung back, some on past, all spread round.
        if (impact) this.burst(n, bvx, bvy, bvz, speed);
        this.max[n] = this.life[n] = CRUMBLE.life[0] + Math.random() * (CRUMBLE.life[1] - CRUMBLE.life[0]);
        this.resting[n] = 0;
        this.settleFloor(n, d[o] ?? 0, d[o + 1] ?? 0, b.z + 0.1, volume);
      }
    }
  }

  /** Moves every crumb one frame on; `wind` in metres a second. */
  update(dt: number, wind: Vec2, tiles: ReadonlyTiles, volume: ReadonlyVolume): void {
    const d = this.data;
    let w = 0;
    for (let n = 0; n < this.count; n++) {
      if (this.resting[n]) {
        this.life[n] = (this.life[n] ?? 0) - dt;
        if ((this.life[n] ?? 0) <= 0) continue;
      } else if ((this.hold[n] ?? 0) > 0) this.hold[n] = (this.hold[n] ?? 0) - dt;
      else this.fall(n, dt, wind, tiles, volume);
      if (w !== n) this.move(n, w);
      const o = w * CRUMB_STRIDE;
      d[o + 8] = (this.life[w] ?? 0) / (this.max[w] || 1);
      w++;
    }
    this.count = w;
  }

  private burst(n: number, vx: number, vy: number, vz: number, speed: number): void {
    const sh = CRUMBLE.shatter;
    const keep = sh.keep[0] + Math.random() * (sh.keep[1] - sh.keep[0]);
    const sp = speed * sh.spray;
    const x = vx * keep + (Math.random() - 0.5) * 2 * sp;
    const y = vy * keep + (Math.random() - 0.5) * 2 * sp;
    const z = vz * keep + (Math.random() - 0.3) * sp + Math.random() * sh.lift * speed;
    // It can't gain energy breaking: never faster than a share of what the thing had.
    const f = Math.min(1, (speed * sh.energy) / (Math.hypot(x, y, z) || 1));
    this.vel[n * 3] = x * f;
    this.vel[n * 3 + 1] = y * f;
    this.vel[n * 3 + 2] = z * f;
  }

  private fall(n: number, dt: number, wind: Vec2, tiles: ReadonlyTiles, volume: ReadonlyVolume): void {
    const d = this.data;
    const v = this.vel;
    const o = n * CRUMB_STRIDE;
    const G = CRUMBLE.grid;
    const g = Math.min(1, CRUMBLE.windGrip * dt);
    let vx = (v[n * 3] ?? 0) + (wind.x - (v[n * 3] ?? 0)) * g;
    let vy = (v[n * 3 + 1] ?? 0) + (wind.y - (v[n * 3 + 1] ?? 0)) * g;
    let vz = (v[n * 3 + 2] ?? 0) - CRUMBLE.gravity * dt;
    const ox = d[o] ?? 0;
    const oy = d[o + 1] ?? 0;
    const oz = d[o + 2] ?? 0;
    let x = ox + vx * dt;
    let y = oy + vy * dt;
    let z = oz + vz * dt;
    let moved = false;
    // Crossing a grid line on an axis: a wall or 3D cell there throws it back off that face, skittering along it.
    const cx = Math.floor(x / G);
    if (cx !== this.cell[n * 2]) {
      if (solidAt(tiles, volume, x, oy, z)) {
        const k = Math.abs(vx) * CRUMBLE.scatter;
        x = ox;
        vx = -vx * CRUMBLE.wall;
        vy += (Math.random() - 0.5) * 2 * k;
        vz += Math.random() * k;
      } else moved = true;
    }
    const cy = Math.floor(y / G);
    if (cy !== this.cell[n * 2 + 1]) {
      if (solidAt(tiles, volume, x, y, z)) {
        const k = Math.abs(vy) * CRUMBLE.scatter;
        y = oy;
        vy = -vy * CRUMBLE.wall;
        vx += (Math.random() - 0.5) * 2 * k;
        vz += Math.random() * k;
      } else moved = true;
    }
    // Going up into a ceiling (a 3D cell above): back down off it.
    if (vz > 0 && Math.floor(z / G) !== Math.floor(oz / G) && volume.solidBetween(x, y, z, z + 0.05)) {
      z = oz;
      vz = -vz * CRUMBLE.wall;
    }
    d[o] = x;
    d[o + 1] = y;
    if (moved) this.settleFloor(n, x, y, oz + 0.05, volume);
    const fl = Math.max(this.floor[n] ?? -Infinity, tiles.ground(x, y));
    if (z <= fl) {
      z = fl;
      const hit = -vz;
      if (hit > CRUMBLE.rest) {
        // A real bounce: back up, and knocked off sideways a little.
        const k = hit * CRUMBLE.scatter;
        vz = hit * CRUMBLE.bounce;
        vx = vx * 0.7 + (Math.random() - 0.5) * k;
        vy = vy * 0.7 + (Math.random() - 0.5) * k;
      } else {
        // Too slow to bounce: it slides to a stop.
        vz = 0;
        const f = Math.max(0, 1 - CRUMBLE.slide * dt);
        vx *= f;
        vy *= f;
        if (Math.hypot(vx, vy) < CRUMBLE.rest) this.resting[n] = 1;
      }
    }
    d[o + 2] = z;
    v[n * 3] = vx;
    v[n * 3 + 1] = vy;
    v[n * 3 + 2] = vz;
  }

  private settleFloor(n: number, x: number, y: number, z: number, volume: ReadonlyVolume): void {
    this.cell[n * 2] = Math.floor(x / CRUMBLE.grid);
    this.cell[n * 2 + 1] = Math.floor(y / CRUMBLE.grid);
    // Only the 3D floor is kept; the land under it is read where the crumb is now (it slopes within a cell).
    this.floor[n] = volume.floorBelow(x, y, z);
  }

  /** Copies crumb `from` into slot `to` (the list stays packed). */
  private move(from: number, to: number): void {
    this.data.copyWithin(to * CRUMB_STRIDE, from * CRUMB_STRIDE, (from + 1) * CRUMB_STRIDE);
    this.vel.copyWithin(to * 3, from * 3, from * 3 + 3);
    this.cell.copyWithin(to * 2, from * 2, from * 2 + 2);
    this.hold[to] = this.hold[from] ?? 0;
    this.life[to] = this.life[from] ?? 0;
    this.max[to] = this.max[from] ?? 0;
    this.floor[to] = this.floor[from] ?? 0;
    this.resting[to] = this.resting[from] ?? 0;
  }
}

/** Whether a crumb at (x, y, z) is inside a wall tile or a solid 3D cell. */
function solidAt(tiles: ReadonlyTiles, volume: ReadonlyVolume, x: number, y: number, z: number): boolean {
  return tiles.blocked(Math.floor(x), Math.floor(y)) || volume.solidBetween(x, y, z, z + 0.05);
}

/** Whether a pixel at (u, v) from the picture's middle (each -0.5..0.5) lies in the weapon's path. */
function inCut(dir: SwingDir, u: number, v: number, reach: number): boolean {
  if (dir === 'thrust') return u * u + v * v < reach * reach;
  if (dir === 'overhead') return Math.abs(u) < reach;
  return Math.abs(v) < reach;
}

/** The colour (0xAABBGGRR) a body's pixel was drawn in, or -1 where the picture is empty. */
function colourAt(s: Sprite, k: number, colours: Uint32Array | null): number {
  const px = s.px[k] ?? 0;
  if (px >>> 24 < 128) return -1;
  const reg = s.regions?.[k] ?? 0;
  if (!reg || !colours) return px;
  const c = colours[reg] ?? px;
  const sh = (s.shade?.[k] ?? SHADE_ONE) / SHADE_ONE;
  const ch = (shift: number): number => Math.min(255, Math.round(((c >> shift) & 255) * sh));
  return (ch(0) | (ch(8) << 8) | (ch(16) << 16) | 0xff000000) >>> 0;
}
