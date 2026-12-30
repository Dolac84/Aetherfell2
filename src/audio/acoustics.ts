// Sound tracing: rays from the ear bounce round the world (each material soaks some up) to measure the space's echo and early reflections
import { CONTENT } from '../content';
import type { MatterAccess } from '../types';
import { GROUND_Z } from '../types/matter';
import type { SoundClass } from '../types/defs';

export type SoundWorld = Pick<MatterAccess, 'reach' | 'info' | 'cellAt' | 'get' | 'wetness'>;

/** What a surface does to sound: share of the energy it soaks up per bounce (lows, highs) and lets through per half metre. */
interface Surface {
  low: number;
  high: number;
  through: number;
}

const SURFACES: Record<SoundClass, Surface> = {
  stone: { low: 0.02, high: 0.05, through: 0.12 },
  metal: { low: 0.03, high: 0.05, through: 0.25 },
  ice: { low: 0.02, high: 0.04, through: 0.2 },
  glass: { low: 0.06, high: 0.03, through: 0.45 },
  water: { low: 0.02, high: 0.05, through: 0.4 },
  wood: { low: 0.12, high: 0.18, through: 0.4 },
  sand: { low: 0.3, high: 0.55, through: 0.2 },
  soft: { low: 0.3, high: 0.6, through: 0.3 },
  snow: { low: 0.45, high: 0.8, through: 0.25 },
  flesh: { low: 0.3, high: 0.6, through: 0.4 },
};

const TRACE = {
  /** Directions spread evenly over a sphere round the head; each bounces up to `bounces` times. */
  rays: 48,
  bounces: 3,
  /** A ray that runs this far (m) without a hit has left into open air (below the world it meets far rock instead). */
  far: 40,
  /** Rays traced per second, spread over the frames; a jump further than `jump` m re-traces every ray at once. */
  perSecond: 120,
  jump: 4,
  head: 1.6,
  /** Highs the air itself soaks up per metre. */
  air: 0.006,
  /** Odds and ends in any space (furniture, rubble, folds) soak up this much more per bounce. */
  clutter: 0.06,
  /** Echo time limits (s). */
  minT60: 0.1,
  maxT60: 7,
};

/** Early reflections handed to the echo: at most this many, one per direction sector, a few ms apart, all together this loud. */
const EARLY = { taps: 8, apart: 0.0015, near: 2, total: 0.35 };

export type V3 = { x: number; y: number; z: number };

export interface Echo {
  /** Seconds after the sound. */
  delay: number;
  /** Amplitude and how much of its highs survive (0..1). */
  amp: number;
  bright: number;
  /** Unit direction it arrives from (world). */
  dir: V3;
}

interface RayResult {
  soakLow: number;
  soakHigh: number;
  events: number;
  free: number;
  segs: number;
  escaped: boolean;
  echoes: Echo[];
  first: V3 | null;
}

export interface Space {
  /** 0 open air .. 1 sealed in (share of rays that never got out). */
  enclosed: number;
  /** Mean free path (m): how far sound travels between bounces. */
  size: number;
  /** Echo time (s) of lows and highs. */
  t60: number;
  t60High: number;
  early: Echo[];
  /** Spots on the walls the ear can see: sound from elsewhere may bounce off them to the ear. */
  points: V3[];
}

const DIRS: readonly V3[] = Array.from({ length: TRACE.rays }, (_, i) => {
  const z = 1 - ((i + 0.5) / TRACE.rays) * 2;
  const r = Math.sqrt(1 - z * z);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, z };
});

export function surfaceAt(m: SoundWorld, x: number, y: number, z: number): Surface {
  const c = m.cellAt(x, y, z);
  const inf = c ? m.info(c.x, c.y, c.z) : m.info(Math.floor(x), Math.floor(y), GROUND_Z);
  return SURFACES[(inf && CONTENT.materials[inf.material]?.sound) ?? 'stone'];
}

/** The face a ray crossed, from the last clear point: a 0.9 m test along one axis checks its midpoint (reach skips its ends). */
function normalAt(m: SoundWorld, p: V3, d: V3): V3 {
  const axes = (['x', 'y', 'z'] as const).slice().sort((a, b) => Math.abs(d[b]) - Math.abs(d[a]));
  for (const k of axes) {
    const s = Math.sign(d[k]);
    if (!s) continue;
    const q = { ...p };
    q[k] += s * 0.9;
    if (m.reach(p.x, p.y, p.z, q.x, q.y, q.z) < 1) return { x: 0, y: 0, z: 0, [k]: -s };
  }
  return { x: -d.x, y: -d.y, z: -d.z };
}

function traceRay(m: SoundWorld, head: V3, dir0: V3, closed: boolean): RayResult {
  const out: RayResult = { soakLow: 0, soakHigh: 0, events: 0, free: 0, segs: 0, escaped: false, echoes: [], first: null };
  let p = head;
  let d = dir0;
  let len = 0;
  let eLow = 1;
  let eHigh = 1;
  const step = TRACE.far / Math.ceil(TRACE.far / 0.5);
  for (let b = 0; b < TRACE.bounces; b++) {
    const r = m.reach(p.x, p.y, p.z, p.x + d.x * TRACE.far, p.y + d.y * TRACE.far, p.z + d.z * TRACE.far);
    if (r >= 1 && !closed) {
      out.escaped = true;
      out.soakLow += 1;
      out.soakHigh += 1;
      out.events++;
      return out;
    }
    const dist = r * TRACE.far;
    const hit = { x: p.x + d.x * dist, y: p.y + d.y * dist, z: p.z + d.z * dist };
    // Below, the rock past the rays' reach still closes the space: a far miss counts as a stone wall there.
    const s = r >= 1 ? SURFACES.stone : surfaceAt(m, hit.x, hit.y, hit.z);
    const lo = Math.min(1, s.low + TRACE.clutter);
    const hi = Math.min(1, s.high + TRACE.clutter);
    out.soakLow += lo;
    out.soakHigh += hi;
    out.events++;
    out.free += dist;
    out.segs++;
    len += dist;
    eLow *= 1 - lo;
    eHigh *= (1 - hi) * Math.exp(-TRACE.air * dist);
    if (r >= 1) return out;
    const back = Math.max(0, dist - step);
    const q = { x: p.x + d.x * back, y: p.y + d.y * back, z: p.z + d.z * back };
    const toEar = { x: head.x - q.x, y: head.y - q.y, z: head.z - q.z };
    const e = Math.hypot(toEar.x, toEar.y, toEar.z) || 1;
    if (b === 0) out.first = q;
    if (b === 0 || m.reach(q.x, q.y, q.z, head.x, head.y, head.z) >= 1) {
      const path = len + (b === 0 ? dist : e);
      out.echoes.push({
        delay: path / 343,
        amp: Math.sqrt(eLow) * Math.min(1, EARLY.near / path),
        bright: Math.sqrt(eHigh / Math.max(1e-6, eLow)),
        dir: { x: -toEar.x / e, y: -toEar.y / e, z: -toEar.z / e },
      });
    }
    const n = normalAt(m, q, d);
    const k = 2 * (d.x * n.x + d.y * n.y + d.z * n.z);
    d = { x: d.x - k * n.x, y: d.y - k * n.y, z: d.z - k * n.z };
    p = q;
  }
  return out;
}

/** Traces the space round one ear a few rays a frame and sums what they found. */
export class Acoustics {
  private readonly rays: (RayResult | null)[] = DIRS.map(() => null);
  private next = 0;
  private owed = 0;
  private at: V3 | null = null;

  /** Traces this frame's share of rays (all of them after a jump or on first use). */
  update(dt: number, x: number, y: number, z: number, m: SoundWorld, closed: boolean): void {
    const head = { x, y, z: z + TRACE.head };
    const jumped = !this.at || Math.hypot(x - this.at.x, y - this.at.y, z - this.at.z) > TRACE.jump;
    if (jumped) this.at = { x, y, z };
    this.owed += jumped ? TRACE.rays : dt * TRACE.perSecond;
    for (; this.owed >= 1; this.owed--) {
      const i = this.next;
      this.next = (i + 1) % TRACE.rays;
      if (i === 0 && this.at) this.at = { x, y, z };
      this.rays[i] = traceRay(m, head, DIRS[i] ?? { x: 0, y: 0, z: 1 }, closed);
    }
    this.owed = Math.min(this.owed, TRACE.rays);
  }

  space(): Space {
    let soakLow = 0;
    let soakHigh = 0;
    let events = 0;
    let free = 0;
    let segs = 0;
    let escaped = 0;
    let n = 0;
    const all: Echo[] = [];
    const points: V3[] = [];
    for (const r of this.rays) {
      if (!r) continue;
      n++;
      soakLow += r.soakLow;
      soakHigh += r.soakHigh;
      events += r.events;
      free += r.free;
      segs += r.segs;
      if (r.escaped) escaped++;
      all.push(...r.echoes);
      if (r.first) points.push(r.first);
    }
    const size = segs ? free / segs : TRACE.far;
    // Eyring: the echo dies 60 dB in 13.8 mean free paths over the log of what each bounce keeps.
    const t60 = (soak: number): number => {
      const a = Math.min(0.999, events ? soak / events : 1);
      return Math.max(TRACE.minT60, Math.min(TRACE.maxT60, (13.8 * size) / (343 * -Math.log(1 - a))));
    };
    return { enclosed: n ? 1 - escaped / n : 0, size, t60: t60(soakLow), t60High: t60(soakHigh), early: pickEarly(all), points };
  }
}

/** The strongest reflection from each of eight directions round the head, a little apart in time so they never comb. */
function pickEarly(all: Echo[]): Echo[] {
  const used = new Set<number>();
  const picked: Echo[] = [];
  for (const e of [...all].sort((a, b) => b.amp - a.amp)) {
    const sector = Math.floor(((Math.atan2(e.dir.y, e.dir.x) / (Math.PI * 2) + 1) % 1) * EARLY.taps) % EARLY.taps;
    if (used.has(sector) || !picked.every((p) => Math.abs(p.delay - e.delay) > EARLY.apart)) continue;
    used.add(sector);
    picked.push(e);
    if (picked.length >= EARLY.taps) break;
  }
  const energy = picked.reduce((s, e) => s + e.amp * e.amp, 0);
  const k = energy > EARLY.total ? Math.sqrt(EARLY.total / energy) : 1;
  return picked.map((e) => ({ ...e, amp: e.amp * k }));
}
