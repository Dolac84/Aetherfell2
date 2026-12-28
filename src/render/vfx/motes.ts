// The one particle system: every particle (crumbs, sparks, flames, smoke, drops, spell motes) is a pixel moved by its kind's data
import { PARTICLE_KINDS, type MoteLook, type ParticleKind, type ReadonlyTiles, type ReadonlyVolume, type Vec2 } from '../../types';
import { CONTENT } from '../../content';
import { PARTICLE_RULES } from '../../content/particles';
import { type Gusts, gustMotes } from './moteGusts';

/** Floats per particle in `data`, the GPU's vertex layout (gpu/gpuMotes.ts): x y z size, r g b glow, life fade streak opacity. */
export const MOTE_STRIDE = 12;
/** What the particles meet: the world, or a bare stage (vfx/spellMini.ts). */
export type MoteGround = Pick<ReadonlyTiles, 'loaded' | 'ground' | 'blocked'>;
export type MoteWalls = Pick<ReadonlyVolume, 'floorBelow' | 'solidBetween'>;
/** Walls and 3D cells are checked each time a particle crosses a line of this grid (m). */
const GRID = 0.5;
const G = 9.8;
const MAX = PARTICLE_RULES.max;
const KIND = PARTICLE_KINDS.map((k) => CONTENT.particles[k]);
const KIND_INDEX = new Map(PARTICLE_KINDS.map((k, i) => [k, i]));

/** One particle to add: where, how fast, how long, how big (m) and its colour now and at death (0..1 each). */
export interface MoteSpawn {
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  size: number;
  r: number;
  g: number;
  b: number;
  r2?: number;
  g2?: number;
  b2?: number;
  /** 0..1: at 0.5 and over it shines (adds light), below it is lit like any surface. */
  glow?: number;
  /** 0..1, how much it hides what is behind it (else its kind's). */
  opacity?: number;
  /** Steps through these colours (0xRRGGBB, birth to death) instead of fading. */
  pal?: readonly number[] | null;
  /** Its own pull (m/s², + up), drag, swirl and flutter instead of its kind's (spell motes carry their rune look's). */
  lift?: number;
  drag?: number;
  swirl?: number;
  jitter?: number;
}

/** A size (m) as whole pixels, as many as its kind allows. */
export const wholePixels = (kind: ParticleKind, size: number): number => Math.max(1, Math.min(CONTENT.particles[kind].pixels, Math.round(size / PARTICLE_RULES.pixel))) * PARTICLE_RULES.pixel;

/** A spell mote in the given look (its own pull, drag, curl and flutter), its life and size each a little its own. */
export function addSpellMote(to: Motes, m: MoteLook, x: number, y: number, z: number, vx: number, vy: number, vz: number, sizeMul: number, lifeMul: number, opacity: number): void {
  const [life, size] = [m.life * lifeMul * (0.6 + Math.random() * 0.6), m.size * sizeMul * (0.7 + Math.random() * 0.6)];
  const [a, b] = [m.core, m.edge];
  to.add({ kind: 'magic', x, y, z, vx, vy, vz, life, size: wholePixels('magic', size), r: a.r / 255, g: a.g / 255, b: a.b / 255, r2: b.r / 255, g2: b.g / 255, b2: b.b / 255, glow: m.glow, lift: m.lift, drag: m.drag, swirl: m.swirl, jitter: m.jitter, opacity });
}

/**
 * Every particle lives in flat typed arrays (no object each) written straight in the GPU's vertex layout. Each frame they
 * fall by their weight, take the wind, bounce off the ground, 3D floors, walls and ceilings, slide to rest and fade
 * out in a dither, all from their kind's numbers (content/particles.ts). No kind has code of its own.
 */
export class Motes {
  readonly data: Float32Array;
  count = 0;
  /** Each particle's velocity (m/s), x y z. */
  readonly vel: Float32Array;
  /** Seconds before it lets go and starts to move (the crumble's hold). */
  readonly hold: Float32Array;
  private readonly life: Float32Array;
  private readonly max: Float32Array;
  private readonly floor: Float32Array;
  private readonly cell: Int32Array;
  /** 1 once it lies still (a passing push can lift it again: moteGusts.ts). */
  readonly resting: Uint8Array;
  /** 1 while it slides on a floor: it feels its kind's `roll` of the wind and its life runs. */
  private readonly ground: Uint8Array;
  /** Index of its kind in PARTICLE_KINDS. */
  readonly kind: Uint8Array;
  /** Its own physics: pull down (m/s²), drag, swirl, flutter. */
  private readonly phys: Float32Array;
  /** Colour at birth and at death (0..1), and its palette (index into `pals`, -1 none). */
  private readonly cols: Float32Array;
  private readonly pal: Int16Array;
  private readonly pals: (readonly number[])[] = [];

  /** `most`: how many may live at once. */
  constructor(private readonly most: number = MAX) {
    this.data = new Float32Array(most * MOTE_STRIDE);
    this.vel = new Float32Array(most * 3);
    this.hold = new Float32Array(most);
    this.life = new Float32Array(most);
    this.max = new Float32Array(most);
    this.floor = new Float32Array(most);
    this.cell = new Int32Array(most * 2);
    this.resting = new Uint8Array(most);
    this.ground = new Uint8Array(most);
    this.kind = new Uint8Array(most);
    this.phys = new Float32Array(most * 4);
    this.cols = new Float32Array(most * 6);
    this.pal = new Int16Array(most);
  }

  /** Adds one particle; its index, or -1 when the system is full. */
  add(s: MoteSpawn): number {
    if (this.count >= this.most || !(s.life > 0)) return -1;
    const n = this.count++;
    const ki = KIND_INDEX.get(s.kind) ?? 0;
    const k = KIND[ki];
    const o = n * MOTE_STRIDE;
    const d = this.data;
    d[o] = s.x;
    d[o + 1] = s.y;
    d[o + 2] = s.z;
    d[o + 3] = s.size;
    d[o + 4] = s.r;
    d[o + 5] = s.g;
    d[o + 6] = s.b;
    d[o + 7] = s.glow ?? 0;
    d[o + 8] = 1;
    d[o + 9] = k?.fade ?? 0.3;
    d[o + 10] = k?.streak ?? 0;
    d[o + 11] = s.opacity ?? k?.opacity ?? 1;
    this.vel[n * 3] = s.vx;
    this.vel[n * 3 + 1] = s.vy;
    this.vel[n * 3 + 2] = s.vz;
    this.hold[n] = 0;
    this.max[n] = this.life[n] = s.life;
    this.resting[n] = this.ground[n] = 0;
    this.kind[n] = ki;
    const p = n * 4;
    this.phys[p] = s.lift !== undefined ? -s.lift : (k?.weight ?? 1) * G;
    this.phys[p + 1] = s.drag ?? k?.drag ?? 0;
    this.phys[p + 2] = (s.swirl ?? k?.swirl ?? 0) * (Math.random() < 0.5 ? -1 : 1); // half curl each way, so a cloud curls but stays on course
    this.phys[p + 3] = s.jitter ?? k?.jitter ?? 0;
    const c = n * 6;
    this.cols[c] = s.r;
    this.cols[c + 1] = s.g;
    this.cols[c + 2] = s.b;
    this.cols[c + 3] = s.r2 ?? s.r;
    this.cols[c + 4] = s.g2 ?? s.g;
    this.cols[c + 5] = s.b2 ?? s.b;
    this.pal[n] = -1;
    if (s.pal && s.pal.length > 0) {
      let i = this.pals.indexOf(s.pal);
      if (i < 0) i = this.pals.push(s.pal) - 1;
      this.pal[n] = i;
    }
    // The floor under it is found on its first move, where the 3D layer is at hand.
    this.floor[n] = NaN;
    return n;
  }

  /** Remembers the 3D floor under particle `n` from height z, and the grid cell it is in. */
  place(n: number, x: number, y: number, z: number, volume: MoteWalls): void {
    this.cell[n * 2] = Math.floor(x / GRID);
    this.cell[n * 2 + 1] = Math.floor(y / GRID);
    // Only the 3D floor is kept; the land under it is read where the particle is now (it slopes within a cell).
    this.floor[n] = volume.floorBelow(x, y, z);
  }

  /** Moves every particle one frame on; `wind` in metres a second, `gusts` the pushes passing through the air this frame. */
  update(dt: number, wind: Vec2, tiles: MoteGround, volume: MoteWalls, gusts?: Gusts): void {
    if (gusts) gustMotes(this, gusts, dt);
    const d = this.data;
    let w = 0;
    for (let n = 0; n < this.count; n++) {
      const k = KIND[this.kind[n] ?? 0];
      if (!k) continue;
      if (this.resting[n] || this.ground[n] || k.ageInAir) {
        this.life[n] = (this.life[n] ?? 0) - dt;
        if ((this.life[n] ?? 0) <= 0) continue;
      }
      if (!this.resting[n]) {
        if ((this.hold[n] ?? 0) > 0) this.hold[n] = (this.hold[n] ?? 0) - dt;
        else this.fly(n, dt, wind, tiles, volume);
      }
      if (w !== n) this.move(n, w);
      const o = w * MOTE_STRIDE;
      const t = (this.life[w] ?? 0) / (this.max[w] || 1);
      d[o + 8] = t;
      this.tint(w, 1 - t);
      w++;
    }
    this.count = w;
  }

  /** The colour of the moment: a palette step, or a mix from birth to death colour. */
  private tint(n: number, u: number): void {
    const o = n * MOTE_STRIDE;
    const pi = this.pal[n] ?? -1;
    const d = this.data;
    if (pi >= 0) {
      const pal = this.pals[pi] ?? [];
      const c = pal[Math.min(pal.length - 1, Math.floor(u * pal.length))] ?? 0;
      d[o + 4] = ((c >> 16) & 255) / 255;
      d[o + 5] = ((c >> 8) & 255) / 255;
      d[o + 6] = (c & 255) / 255;
      return;
    }
    const c = n * 6;
    const cs = this.cols;
    if (cs[c] === cs[c + 3] && cs[c + 1] === cs[c + 4] && cs[c + 2] === cs[c + 5]) return;
    for (let i = 0; i < 3; i++) d[o + 4 + i] = (cs[c + i] ?? 0) + ((cs[c + 3 + i] ?? 0) - (cs[c + i] ?? 0)) * u;
  }

  private fly(n: number, dt: number, wind: Vec2, tiles: MoteGround, volume: MoteWalls): void {
    const k = KIND[this.kind[n] ?? 0];
    if (!k) return;
    const d = this.data;
    const v = this.vel;
    const o = n * MOTE_STRIDE;
    const p = n * 4;
    const g = Math.min(1, k.wind * (this.ground[n] ? k.roll : 1) * dt);
    let vx = (v[n * 3] ?? 0) + (wind.x - (v[n * 3] ?? 0)) * g;
    let vy = (v[n * 3 + 1] ?? 0) + (wind.y - (v[n * 3 + 1] ?? 0)) * g;
    let vz = (v[n * 3 + 2] ?? 0) - (this.phys[p] ?? 0) * dt;
    const drag = this.phys[p + 1] ?? 0;
    if (drag > 0) {
      const f = Math.exp(-drag * dt);
      vx *= f;
      vy *= f;
      vz *= f;
    }
    const swirl = this.phys[p + 2] ?? 0;
    if (swirl !== 0) {
      const a = swirl * Math.PI * 2 * dt;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const x = vx * c - vy * s;
      vy = vx * s + vy * c;
      vx = x;
    }
    const jit = this.phys[p + 3] ?? 0;
    if (jit > 0) {
      const j = jit * dt * 20;
      vx += (Math.random() - 0.5) * j;
      vy += (Math.random() - 0.5) * j;
      vz += (Math.random() - 0.5) * j;
    }
    const ox = d[o] ?? 0;
    const oy = d[o + 1] ?? 0;
    const oz = d[o + 2] ?? 0;
    let x = ox + vx * dt;
    let y = oy + vy * dt;
    let z = oz + vz * dt;
    if (k.collide) {
      if (Number.isNaN(this.floor[n])) this.place(n, ox, oy, oz + 0.05, volume);
      let moved = false;
      // Crossing a grid line on an axis: a wall or 3D cell there throws it back off that face, skittering along it.
      if (Math.floor(x / GRID) !== this.cell[n * 2]) {
        if (solidAt(tiles, volume, x, oy, z)) {
          const s = Math.abs(vx) * k.scatter;
          x = ox;
          vx = -vx * k.wall;
          vy += (Math.random() - 0.5) * 2 * s;
          vz += Math.random() * s;
        } else moved = true;
      }
      if (Math.floor(y / GRID) !== this.cell[n * 2 + 1]) {
        if (solidAt(tiles, volume, x, y, z)) {
          const s = Math.abs(vy) * k.scatter;
          y = oy;
          vy = -vy * k.wall;
          vx += (Math.random() - 0.5) * 2 * s;
          vz += Math.random() * s;
        } else moved = true;
      }
      // Going up into a ceiling (a 3D cell above): back down off it.
      if (vz > 0 && Math.floor(z / GRID) !== Math.floor(oz / GRID) && volume.solidBetween(x, y, z, z + 0.05)) {
        z = oz;
        vz = -vz * k.wall;
      }
      if (moved) this.place(n, x, y, oz + 0.05, volume);
      const fl = Math.max(this.floor[n] ?? -Infinity, landAt(tiles, x, y));
      this.ground[n] = 0;
      if (z <= fl) {
        z = fl;
        if (k.landLife !== undefined) this.life[n] = Math.min(this.life[n] ?? 0, k.landLife);
        const hit = -vz;
        if (hit > k.rest) {
          // A real bounce: back up, and knocked off sideways a little.
          const s = hit * k.scatter;
          vz = hit * k.bounce;
          vx = vx * 0.7 + (Math.random() - 0.5) * s;
          vy = vy * 0.7 + (Math.random() - 0.5) * s;
        } else {
          // Too slow to bounce: it slides to a stop.
          vz = 0;
          this.ground[n] = 1;
          const f = Math.max(0, 1 - k.slide * dt);
          vx *= f;
          vy *= f;
          if (Math.hypot(vx, vy) < k.rest) this.resting[n] = 1;
        }
      }
    }
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    v[n * 3] = vx;
    v[n * 3 + 1] = vy;
    v[n * 3 + 2] = vz;
  }

  /** Copies particle `from` into slot `to` (the list stays packed). */
  private move(from: number, to: number): void {
    this.data.copyWithin(to * MOTE_STRIDE, from * MOTE_STRIDE, (from + 1) * MOTE_STRIDE);
    this.vel.copyWithin(to * 3, from * 3, from * 3 + 3);
    this.cell.copyWithin(to * 2, from * 2, from * 2 + 2);
    this.phys.copyWithin(to * 4, from * 4, from * 4 + 4);
    this.cols.copyWithin(to * 6, from * 6, from * 6 + 6);
    this.hold[to] = this.hold[from] ?? 0;
    this.life[to] = this.life[from] ?? 0;
    this.max[to] = this.max[from] ?? 0;
    this.floor[to] = this.floor[from] ?? 0;
    this.resting[to] = this.resting[from] ?? 0;
    this.ground[to] = this.ground[from] ?? 0;
    this.kind[to] = this.kind[from] ?? 0;
    this.pal[to] = this.pal[from] ?? -1;
  }
}

/** The land here; none yet where it is not made (a speck over far land must not have it made in the middle of a frame). */
function landAt(tiles: MoteGround, x: number, y: number): number {
  return tiles.loaded(x, y) ? tiles.ground(x, y) : -Infinity;
}

/** Whether a particle at (x, y, z) is inside a wall tile or a solid 3D cell. */
function solidAt(tiles: MoteGround, volume: MoteWalls, x: number, y: number, z: number): boolean {
  return (tiles.loaded(x, y) && tiles.blocked(Math.floor(x), Math.floor(y))) || volume.solidBetween(x, y, z, z + 0.05);
}
