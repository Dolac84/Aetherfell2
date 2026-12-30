// How a sound reaches the ear past walls: its lows straight through the wall, the rest from the opening it gets out by (a door, a corner, a bounce)
import { surfaceAt, type SoundWorld, type V3 } from './acoustics';

const OCCLUDE = {
  head: 1.6,
  body: 1,
  /** Edges tried right by the blockage: to its sides (m) and over its top. */
  sides: [1.2, 3],
  over: 2.5,
  /** Share heard by bending out of an opening, falling with each `detour` m of extra way; a bounce off a wall the ear sees is weaker. */
  bend: 0.8,
  bounce: 0.45,
  detour: 3,
  via: 4,
  /** The walk out of the room: 1 m cells searched toward the ear, at most this many. */
  cells: 96,
  /** Seconds a found way is kept for sounds from the same spot. */
  keep: 0.5,
};

/** The way a sound is heard: `through` is how much of its lows pass the wall; `from` is where the rest seems to come from, `gain` how much of it. */
export interface Hearing {
  through: number;
  from: V3 | null;
  /** Length of the way it travels (m). */
  way: number;
  gain: number;
}

const kept = new Map<string, { t: number; h: Hearing }>();

/** The nearest spot the sound can walk to (round walls, out of doors) that sees the ear: an A* walk over 1 m cells. */
function opening(m: SoundWorld, ear: V3, src: V3): { at: V3; walked: number } | null {
  const sx = Math.floor(src.x);
  const sy = Math.floor(src.y);
  const z = src.z;
  const seen = new Set<number>([0]);
  const open: { i: number; j: number; g: number; f: number }[] = [{ i: 0, j: 0, g: 0, f: 0 }];
  for (let n = 0; n < OCCLUDE.cells && open.length; n++) {
    let k = 0;
    for (let q = 1; q < open.length; q++) if ((open[q]?.f ?? 0) < (open[k]?.f ?? 0)) k = q;
    const c = open.splice(k, 1)[0];
    if (!c) break;
    const x = sx + c.i + 0.5;
    const y = sy + c.j + 0.5;
    if (c.g > 0 && m.reach(x, y, z, ear.x, ear.y, ear.z) >= 1) return { at: { x, y, z }, walked: c.g };
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const key = (c.i + di) * 4096 + (c.j + dj);
        if ((!di && !dj) || seen.has(key)) continue;
        // reach skips a segment's ends: one twice as long checks the neighbour itself at its middle.
        if (m.reach(x, y, z, x + 2 * di, y + 2 * dj, z) <= 0.5) continue;
        seen.add(key);
        const g = c.g + Math.hypot(di, dj);
        const nx = x + di;
        const ny = y + dj;
        open.push({ i: c.i + di, j: c.j + dj, g, f: g + Math.hypot(ear.x - nx, ear.y - ny) });
      }
    }
  }
  return null;
}

/** How a sound at (sx, sy, sz) reaches an ear standing at (lx, ly, lz); `via` are wall spots the ear sees (traced). */
export function hear(m: SoundWorld, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, via: readonly V3[] = [], now = 0): Hearing {
  const ear = { x: lx, y: ly, z: lz + OCCLUDE.head };
  const src = { x: sx, y: sy, z: sz + OCCLUDE.body };
  const L = Math.hypot(src.x - ear.x, src.y - ear.y, src.z - ear.z) || 1;
  const fwd = m.reach(ear.x, ear.y, ear.z, src.x, src.y, src.z);
  if (fwd >= 1) return { through: 0, from: src, way: L, gain: 1 };
  const key = `${Math.floor(sx)},${Math.floor(sy)},${Math.floor(sz)}|${Math.floor(lx)},${Math.floor(ly)},${Math.floor(lz)}`;
  const old = kept.get(key);
  if (old && now - old.t < OCCLUDE.keep && now >= old.t) return old.h;
  if (kept.size > 256) kept.clear();
  const hit = { x: ear.x + (src.x - ear.x) * fwd, y: ear.y + (src.y - ear.y) * fwd, z: ear.z + (src.z - ear.z) * fwd };
  const thick = Math.max(0, L * (1 - fwd - m.reach(src.x, src.y, src.z, ear.x, ear.y, ear.z)));
  const h: Hearing = { through: Math.pow(surfaceAt(m, hit.x, hit.y, hit.z).through, Math.max(1, Math.ceil(thick / 0.5))), from: null, way: L, gain: 0 };
  const offer = (at: V3, way: number, gain: number): void => {
    const g = gain / (1 + Math.max(0, way - L) / OCCLUDE.detour);
    if (g > h.gain) Object.assign(h, { from: at, way, gain: g });
  };
  const bend = (w: V3): void => {
    const way = Math.hypot(w.x - ear.x, w.y - ear.y, w.z - ear.z) + Math.hypot(src.x - w.x, src.y - w.y, src.z - w.z);
    if (OCCLUDE.bend / (1 + Math.max(0, way - L) / OCCLUDE.detour) <= h.gain) return;
    if (m.reach(ear.x, ear.y, ear.z, w.x, w.y, w.z) >= 1 && m.reach(w.x, w.y, w.z, src.x, src.y, src.z) >= 1) offer(w, way, OCCLUDE.bend);
  };
  const l = Math.hypot(src.x - ear.x, src.y - ear.y) || 1;
  const px = -(src.y - ear.y) / l;
  const py = (src.x - ear.x) / l;
  for (const s of OCCLUDE.sides) {
    bend({ x: hit.x + px * s, y: hit.y + py * s, z: hit.z });
    bend({ x: hit.x - px * s, y: hit.y - py * s, z: hit.z });
  }
  bend({ x: hit.x, y: hit.y, z: hit.z + OCCLUDE.over });
  if (h.gain < OCCLUDE.bend * 0.5) {
    const o = opening(m, ear, src);
    if (o) offer(o.at, o.walked + Math.hypot(o.at.x - ear.x, o.at.y - ear.y, o.at.z - ear.z), OCCLUDE.bend);
  }
  if (h.gain < OCCLUDE.bounce) {
    const near = via
      .map((p) => ({ p, d: Math.hypot(p.x - src.x, p.y - src.y, p.z - src.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, OCCLUDE.via);
    for (const { p, d } of near) {
      const way = Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z) + d;
      if (OCCLUDE.bounce / (1 + Math.max(0, way - L) / OCCLUDE.detour) > h.gain && m.reach(p.x, p.y, p.z, src.x, src.y, src.z) >= 1) offer(p, way, OCCLUDE.bounce);
    }
  }
  kept.set(key, { t: now, h });
  return h;
}

/** One number for how clear the way is (1 clear .. 0 shut off): the louder of the way out and what passes the wall. */
export function openness(m: SoundWorld, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, via: readonly V3[] = []): number {
  const h = hear(m, lx, ly, lz, sx, sy, sz, via, NaN);
  return Math.max(h.gain, h.through);
}
