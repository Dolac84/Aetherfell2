// Where a ray meets a body part: each solid's unit space, and the hit distance on a ball, box, drum or cone
import type { PartShape } from '../../types';
import { type Curve, hitCurve } from './bodyCurve';
import type { Solid } from './artGrow';

export interface Prepared {
  s: Solid;
  /** Bounding circle on the picture (metres): pixels outside it cannot hit this solid. */
  bx: number;
  by: number;
  br2: number;
  /** Ray origin in unit-shape space = o0 + sx·ox + sy·oy; direction d. */
  o0: [number, number, number];
  ox: [number, number, number];
  oy: [number, number, number];
  d: [number, number, number];
}

/** Into the solid's unit space: inverse scale × transpose rotation. */
export function toUnit(s: Solid, x: number, y: number, z: number): [number, number, number] {
  const a = s.a;
  const ux = ((a[0] ?? 0) * x + (a[3] ?? 0) * y + (a[6] ?? 0) * z) / s.size[0];
  const uy = ((a[1] ?? 0) * x + (a[4] ?? 0) * y + (a[7] ?? 0) * z) / s.size[1];
  const uz = ((a[2] ?? 0) * x + (a[5] ?? 0) * y + (a[8] ?? 0) * z) / s.size[2];
  return [ux, uy, uz];
}

/** Ray hit distance against a unit shape (a drum with its own `curve`), or -1. Writes the unit-space normal into n. */
export function intersect(shape: PartShape, o: [number, number, number], d: [number, number, number], n: number[], curve?: Curve): number {
  const [ox, oy, oz] = o;
  const [dx, dy, dz] = d;
  if (shape === 'ball') {
    const a = dx * dx + dy * dy + dz * dz;
    const b = 2 * (ox * dx + oy * dy + oz * dz);
    const c = ox * ox + oy * oy + oz * oz - 1;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return -1;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t < 0) return -1;
    n[0] = ox + dx * t;
    n[1] = oy + dy * t;
    n[2] = oz + dz * t;
    return t;
  }
  if (shape === 'box') {
    let t0 = -Infinity;
    let t1 = Infinity;
    let axis = 0;
    for (let k = 0; k < 3; k++) {
      const ok = k === 0 ? ox : k === 1 ? oy : oz;
      const dk = k === 0 ? dx : k === 1 ? dy : dz;
      if (Math.abs(dk) < 1e-9) {
        if (ok < -1 || ok > 1) return -1;
        continue;
      }
      let ta = (-1 - ok) / dk;
      let tb = (1 - ok) / dk;
      if (ta > tb) [ta, tb] = [tb, ta];
      if (ta > t0) {
        t0 = ta;
        axis = k;
      }
      if (tb < t1) t1 = tb;
      if (t0 > t1) return -1;
    }
    if (t0 < 0) return -1;
    n[0] = 0;
    n[1] = 0;
    n[2] = 0;
    const dk = axis === 0 ? dx : axis === 1 ? dy : dz;
    n[axis] = dk > 0 ? -1 : 1;
    return t0;
  }
  if (curve) return hitCurve(curve, ox, oy, oz, dx, dy, dz, n);
  if (shape === 'drum') {
    // Upright cylinder: radius 1 across forward/side, from y = -1 to 1, with flat ends.
    let best = -1;
    const A = dx * dx + dz * dz;
    if (A > 1e-12) {
      const B = 2 * (ox * dx + oz * dz);
      const C = ox * ox + oz * oz - 1;
      const disc = B * B - 4 * A * C;
      if (disc < 0) return -1;
      const t = (-B - Math.sqrt(disc)) / (2 * A);
      const y = oy + dy * t;
      if (t >= 0 && y >= -1 && y <= 1) {
        best = t;
        n[0] = ox + dx * t;
        n[1] = 0;
        n[2] = oz + dz * t;
      }
    } else if (ox * ox + oz * oz > 1) return -1;
    if (Math.abs(dy) > 1e-9) {
      for (const cap of [-1, 1]) {
        const t = (cap - oy) / dy;
        if (t < 0 || (best >= 0 && t >= best)) continue;
        const x = ox + dx * t;
        const z = oz + dz * t;
        if (x * x + z * z > 1) continue;
        best = t;
        n[0] = 0;
        n[1] = cap;
        n[2] = 0;
      }
    }
    return best;
  }
  // Cone: base disc at y=0 (radius 1), tip at y=1.
  let best = -1;
  const w = 1 - oy;
  const A = dx * dx + dz * dz - dy * dy;
  const B = 2 * (ox * dx + oz * dz + w * dy);
  const C = ox * ox + oz * oz - w * w;
  const tryT = (t: number): void => {
    if (t < 0 || (best >= 0 && t >= best)) return;
    const y = oy + dy * t;
    if (y < 0 || y > 1) return;
    best = t;
    n[0] = ox + dx * t;
    n[1] = 1 - y;
    n[2] = oz + dz * t;
  };
  if (Math.abs(A) > 1e-9) {
    const disc = B * B - 4 * A * C;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      tryT((-B - sq) / (2 * A));
      tryT((-B + sq) / (2 * A));
    }
  } else if (Math.abs(B) > 1e-9) tryT(-C / B);
  if (Math.abs(dy) > 1e-9) {
    const t = -oy / dy;
    const x = ox + dx * t;
    const z = oz + dz * t;
    if (t >= 0 && x * x + z * z <= 1 && (best < 0 || t < best)) {
      best = t;
      n[0] = 0;
      n[1] = -1;
      n[2] = 0;
    }
  }
  return best;
}

/** A solid as a light blocker: its bounding sphere and the light's direction in its own unit space. */
export interface Blocker {
  s: Solid;
  m: [number, number, number];
  r2: number;
  ld: [number, number, number];
}

export function blockers(solids: readonly Solid[], L: readonly [number, number, number]): Blocker[] {
  return solids.map((s) => {
    const half = s.shape === 'cone' ? s.size[1] * 0.5 : 0;
    const m: [number, number, number] = [s.c[0] + (s.a[1] ?? 0) * half, s.c[1] + (s.a[4] ?? 0) * half, s.c[2] + (s.a[7] ?? 0) * half];
    const r = s.shape === 'cone' ? Math.hypot(Math.max(s.size[0], s.size[2]), half) : Math.hypot(s.size[0] * (s.curve?.most ?? 1), s.size[1], s.size[2] * (s.curve?.most ?? 1));
    return { s, m, r2: r * r, ld: toUnit(s, L[0], L[1], L[2]) };
  });
}

/**
 * How much light reaches point `p` (1 = all) along `L`, past every blocker but `self`. A visible point is never
 * inside another solid (that solid would have hidden it), so a hit ahead is a real shadow. Foliage lets some through.
 */
export function lightAt(bs: readonly Blocker[], self: number, p: readonly [number, number, number], L: readonly [number, number, number], dapple: number): number {
  const n = [0, 0, 0];
  let light = 1;
  for (let i = 0; i < bs.length; i++) {
    if (i === self) continue;
    const b = bs[i] as Blocker;
    const vx = b.m[0] - p[0];
    const vy = b.m[1] - p[1];
    const vz = b.m[2] - p[2];
    const along = vx * L[0] + vy * L[1] + vz * L[2];
    if (along * along > b.r2 && along < 0) continue;
    if (vx * vx + vy * vy + vz * vz - along * along > b.r2) continue;
    const t = intersect(b.s.shape, toUnit(b.s, p[0] - b.s.c[0], p[1] - b.s.c[1], p[2] - b.s.c[2]), b.ld, n, b.s.curve);
    if (t <= 0) continue;
    if (b.s.surface !== 'leaves') return 0;
    if (dapple < 0.5) light = Math.min(light, 0.45);
  }
  return light;
}
