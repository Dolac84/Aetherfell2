// What stirs the air this frame (the surface fog and every particle): moving bodies, events (swings, spells, blasts) and the wind, from SurfaceFogDef.stirs rows.
import { CONTENT } from '../../content';
import type { FogStirDef, ReadonlyTiles, SimEvent, SimState } from '../../types';
import type { NearBody } from './wakes';
import { GUST_STRIDE, type Gusts } from './moteGusts';

/** Most stirs sent to the card a frame (two vec4 each). */
export const MAX_STIRS = 32;
const MAX_PULSES = 24;
/** Most gusts given to the particles a frame. */
const MAX_GUSTS = 32;
/** A body's push on particles reaches this far up and down from its middle (m). */
const BODY_TALL = 1;
/** A body more than this over the ground (flying, on a roof) leaves the fog be. */
const LOW = 1.2;

interface Pulse {
  x: number;
  y: number;
  /** Height of its push on particles (NaN: just over the ground there). */
  z: number;
  dx: number;
  dy: number;
  at: number;
  row: FogStirDef;
  /** Push times this (a wound-up blow pushes harder). */
  power: number;
  /** A sweeping blow: turns this far (radians; + turns to the right, as y runs south) round x, y over its life, `ahead` m out. */
  turn: number;
  seed: number;
}

export class FogStirs {
  /** Per stir: x, y, radius, clear; then push x, push y, outward push, own pattern. */
  readonly data = new Float32Array(MAX_STIRS * 8);
  count = 0;
  readonly wind = { x: 0, y: 0 };
  /** The same pushes for the one particle system (rows with a `gust`), in 3D: moteGusts.ts. */
  readonly gusts: Gusts = { data: new Float32Array(MAX_GUSTS * GUST_STRIDE), count: 0 };
  private readonly pulses: Pulse[] = [];
  private readonly rows = new Map<string, FogStirDef[]>();

  constructor() {
    for (const r of CONTENT.surfaceFog.stirs) {
      const list = this.rows.get(r.from) ?? [];
      list.push(r);
      this.rows.set(r.from, list);
    }
  }

  onEvent(e: SimEvent, state: SimState, time: number): void {
    const rows = this.rows.get(e.type);
    if (!rows) return;
    const ev = e as { x?: number; y?: number; z?: number; tx?: number; ty?: number; tz?: number; entity?: number; angle?: number; power?: number };
    const who = ev.entity !== undefined ? state.entities.get(ev.entity) : undefined;
    const x0 = ev.x ?? who?.pos.x;
    const y0 = ev.y ?? who?.pos.y;
    if (x0 === undefined || y0 === undefined) return;
    const seed = (time * 7.31) % 97;
    for (const row of rows) {
      const x = row.tile ? x0 + 0.5 : x0;
      const y = row.tile ? y0 + 0.5 : y0;
      const z = ev.z ?? (who ? who.z + (row.height ?? 0) : NaN);
      const power = 1 + (row.charge ?? 0) * (ev.power ?? 0);
      let dx = who ? Math.cos(who.angle) : 0;
      let dy = who ? Math.sin(who.angle) : 0;
      if (ev.tx !== undefined && ev.ty !== undefined) {
        // Along a line (a beam): stirs spaced down its length, each pushing along it.
        const lx = ev.tx - x;
        const ly = ev.ty - y;
        const len = Math.hypot(lx, ly);
        const n = Math.min(6, Math.max(1, Math.ceil(len / (row.radius * 2))));
        const lz = (ev.tz ?? z) - z;
        for (let i = 0; i < n; i++) this.pulse({ x: x + (lx * (i + 0.5)) / n, y: y + (ly * (i + 0.5)) / n, z: z + (lz * (i + 0.5)) / n, dx: lx / (len || 1), dy: ly / (len || 1), at: time, row, power, turn: 0, seed: seed + i * 3.1 });
        continue;
      }
      if (!who) dx = dy = 0;
      // A blow's analog angle (screen space, 0 = blade moving right, PI/2 = down): its sideways share sweeps an arc, a level cut the widest.
      const turn = row.sweep !== undefined && ev.angle !== undefined ? Math.cos(ev.angle) * row.sweep : 0;
      this.pulse({ x, y, z, dx, dy, at: time, row, power, turn, seed });
    }
  }

  private pulse(p: Pulse): void {
    this.pulses.push(p);
    if (this.pulses.length > MAX_PULSES) this.pulses.shift();
  }

  /** Gathers this frame's stirs: live event pulses first, then the nearest bodies on the ground. */
  collect(bodies: readonly NearBody[], tiles: ReadonlyTiles, wind: { x: number; y: number } | null, time: number): void {
    this.count = 0;
    this.gusts.count = 0;
    const w = this.rows.get('wind')?.[0]?.push ?? 0;
    this.wind.x = (wind?.x ?? 0) * w;
    this.wind.y = (wind?.y ?? 0) * w;
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i]!;
      const f = 1 - (time - p.at) / (p.row.last ?? 0.3);
      if (f <= 0) {
        this.pulses.splice(i, 1);
        continue;
      }
      const k = p.row.push * f * p.power;
      const a = p.row.ahead ?? 0;
      // Along the arc: facing turned by the part of the sweep done so far, pushing along the blade's way (round the arc, and out).
      const t = p.turn * (1 - f - 0.5);
      const c = Math.cos(t);
      const s = Math.sin(t);
      const fx = p.dx * c - p.dy * s;
      const fy = p.dx * s + p.dy * c;
      const side = Math.min(1, Math.abs(p.turn));
      const sg = Math.sign(p.turn);
      const px = fx * (1 - side) - fy * sg * side;
      const py = fy * (1 - side) + fx * sg * side;
      if (p.row.burst === true) this.put(p.x, p.y, p.row.radius, (p.row.clear ?? 0) * f, 0, 0, k, p.seed);
      else this.put(p.x + fx * a, p.y + fy * a, p.row.radius, (p.row.clear ?? 0) * f, px * k, py * k, k * (p.row.spread ?? 0), p.seed);
      if (p.row.gust === undefined) continue;
      const g = p.row.gust * f * p.power;
      const gz = Number.isNaN(p.z) ? tiles.ground(p.x, p.y) + 0.3 : p.z;
      const r = p.row.radius;
      if (p.row.burst === true) this.gust(p.x, p.y, gz, r, 0, 0, g, r);
      else this.gust(p.x + fx * a, p.y + fy * a, gz, r, px * g, py * g, g * (p.row.spread ?? 0), r);
    }
    const row = this.rows.get('bodies')?.[0];
    if (!row) return;
    for (const b of bodies) {
      if (b.vx * b.vx + b.vy * b.vy < 0.04) continue;
      // Flying and up on floors too: a bolt or a runner parts the smoke it passes through.
      if (row.gust !== undefined) this.gust(b.x, b.y, b.z + Math.min(0.8, b.radius * 2), b.radius * row.radius, b.vx * row.gust, b.vy * row.gust, 0, BODY_TALL);
      if (this.count >= MAX_STIRS || b.z - tiles.ground(b.x, b.y) > LOW) continue;
      this.put(b.x, b.y, b.radius * row.radius, 0, b.vx * row.push, b.vy * row.push, Math.hypot(b.vx, b.vy) * row.push * (row.spread ?? 0), (b.id * 1.37) % 97);
    }
  }

  private put(x: number, y: number, r: number, clear: number, px: number, py: number, out: number, seed: number): void {
    if (this.count >= MAX_STIRS) return;
    const d = this.data;
    const o = this.count++ * 8;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = Math.max(0.2, r);
    d[o + 3] = clear;
    d[o + 4] = px;
    d[o + 5] = py;
    d[o + 6] = out;
    d[o + 7] = seed;
  }

  private gust(x: number, y: number, z: number, r: number, px: number, py: number, out: number, tall: number): void {
    const gs = this.gusts;
    if (gs.count >= MAX_GUSTS || r <= 0) return;
    const d = gs.data;
    const o = gs.count++ * GUST_STRIDE;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = r;
    d[o + 4] = px;
    d[o + 5] = py;
    d[o + 6] = out;
    d[o + 7] = Math.max(r, tall);
  }
}
