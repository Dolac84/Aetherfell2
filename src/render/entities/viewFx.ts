// Motes over the held item: a spell's wisps, sparks, drops and puffs, advanced and painted each frame (a torch's fire is viewFlame.ts).
import { CONTENT } from '../../content';
import type { MoteLook } from '../../types';
import { addPixel, blendPixel, glowDisc, glowLine } from '../vfx/glow';
import type { Surface } from '../vfx/glow';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  age: number;
  size: number;
  r: number;
  g: number;
  b: number;
  /** 'spark', 'ember' and 'wisp' add light; 'drop' and 'puff' cover what is behind. */
  kind: 'spark' | 'drop' | 'puff' | 'ember' | 'wisp';
  /** Drawn in to here, while it is there to draw them. */
  to?: PullSpot;
}

/** A moving spot motes are drawn to at `k`/s; `k` 0 lets them go. */
export interface PullSpot {
  x: number;
  y: number;
  k: number;
}

/** How a spell's substance shows this near: light, spitting sparks, drops or smoke. */
const nearKind = (m: MoteLook): Mote['kind'] => (m.glow >= 0.5 ? (m.streak >= 3 && m.jitter > 1 ? 'spark' : 'wisp') : m.soft >= 0.5 ? 'puff' : 'drop');

export class ViewMotes {
  private readonly motes: Mote[] = [];
  private spawnBrand = 0;
  private spawnCast = 0;

  /** A spell soaked into the weapon: its colours glow along the blade (from its middle `mid` to `tip`) and motes drift off it. */
  brand(vp: Surface, mid: { x: number; y: number }, tip: { x: number; y: number }, m: MoteLook, f: { time: number }, dt: number, H: number): void {
    const scale = H / 200;
    this.spawnBrand += dt * (30 + m.density);
    while (this.spawnBrand >= 1) {
      this.spawnBrand -= 1;
      const k = -0.6 + Math.random() * 1.6;
      const c = Math.random() < 0.5 ? m.core : m.edge;
      this.motes.push({
        x: lerp(mid.x, tip.x, k) + (Math.random() - 0.5) * 4 * scale,
        y: lerp(mid.y, tip.y, k) + (Math.random() - 0.5) * 4 * scale,
        vx: (Math.random() - 0.5) * (8 + m.jitter * 30) * scale,
        vy: -(Math.max(-3, Math.min(6, m.lift)) * 4 + Math.random() * 8) * scale,
        life: 0.25 + Math.random() * 0.35,
        age: 0,
        size: (1.5 + Math.random() * 2.5) * scale,
        r: c.r,
        g: c.g,
        b: c.b,
        kind: 'wisp',
      });
    }
    const pulse = 0.8 + Math.sin(f.time * 9) * 0.2;
    const bx = lerp(mid.x, tip.x, -0.6);
    const by = lerp(mid.y, tip.y, -0.6);
    glowLine(vp, bx, by, tip.x, tip.y, m.core.r, m.core.g, m.core.b, 0.15 * pulse, 0.45 * pulse);
    glowDisc(vp, tip.x, tip.y, 9 * scale * pulse, m.core.r, m.core.g, m.core.b, 0.3);
  }

  /** One mote of a spell's own substance at (x, y) px. */
  private bit(m: MoteLook, x: number, y: number, vx: number, vy: number, life: number, scale: number, to?: PullSpot): void {
    const c = Math.random() < 0.55 ? m.core : m.edge;
    this.motes.push({ x, y, vx, vy, life, age: 0, size: (1 + Math.min(2.5, m.size * 9) * Math.random()) * scale, r: c.r, g: c.g, b: c.b, kind: nearKind(m), ...(to ? { to } : {}) });
  }

  /** A spell gathering at `to`: each of its elements (`parts`) drawn in out of the air from `r` px round it, winding as it comes; `k` 0..1 how thick. */
  gather(parts: readonly MoteLook[], to: PullSpot, r: number, k: number, dt: number, H: number): void {
    const scale = H / 200;
    this.spawnCast = Math.min(12, this.spawnCast + dt * 95 * k);
    for (; this.spawnCast >= 1; this.spawnCast--) {
      const m = parts[Math.random() < 0.55 ? 0 : Math.floor(Math.random() * parts.length)];
      if (!m) return;
      const a = Math.random() * Math.PI * 2;
      const d = r * (0.6 + Math.random() * 0.6);
      const wind = d * (1.5 + m.swirl * 2);
      this.bit(m, to.x + Math.cos(a) * d, to.y + Math.sin(a) * d, -Math.sin(a) * wind + (Math.random() - 0.5) * m.jitter * 14 * scale, Math.cos(a) * wind - m.lift * 3 * scale, 0.28 + Math.random() * 0.25, scale, to);
    }
  }

  /** A spell leaving the hand at (x, y) px: its elements burst off along (vx, vy) px/s, fanned `wide` rad. */
  burst(parts: readonly MoteLook[], x: number, y: number, vx: number, vy: number, wide: number, n: number, H: number): void {
    const a0 = Math.atan2(vy, vx);
    const v = Math.max(H * 0.25, Math.min(H * 1.6, Math.hypot(vx, vy)));
    for (let i = 0; i < n; i++) {
      const m = parts[i % parts.length];
      if (!m) return;
      const a = a0 + (Math.random() - 0.5) * wide;
      const s = v * (0.3 + Math.random() * 0.8);
      this.bit(m, x, y, Math.cos(a) * s, Math.sin(a) * s, 0.2 + Math.random() * 0.35, H / 200);
    }
  }

  /** `n` motes thrown off at (x, y) px, about along (vx, vy) px/s and scattered round it (drops of what a blade struck, sparks off a hard one). */
  fling(x: number, y: number, vx: number, vy: number, n: number, kind: 'drop' | 'spark', c: { r: number; g: number; b: number }, H: number): void {
    const v = Math.hypot(vx, vy);
    const most = H * 3;
    const k = v > most ? most / v : 1;
    for (let i = 0; i < n; i++) {
      const a = (Math.random() - 0.5) * 1.1;
      const sp = (0.35 + Math.random() * 0.75) * k;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      this.motes.push({ x, y, vx: (vx * ca - vy * sa) * sp, vy: (vx * sa + vy * ca) * sp - H * 0.15 * Math.random(), life: 0.35 + Math.random() * 0.35, age: 0, size: 1, r: c.r, g: c.g, b: c.b, kind });
    }
  }

  /** Motes, flashes and sparks: advance them and paint them. */
  fx(vp: Surface, dt: number, H: number): void {
    const g = CONTENT.viewmodel.impact.gravity * H;
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i] as Mote;
      m.age += dt;
      if (m.age >= m.life) {
        this.motes.splice(i, 1);
        continue;
      }
      const t = m.age / m.life;
      const px = m.x;
      const py = m.y;
      if (m.to && m.to.k > 0) {
        const e = 1 - Math.exp(-m.to.k * (0.4 + t) * dt);
        m.vx += ((m.to.x - m.x) * m.to.k - m.vx) * e;
        m.vy += ((m.to.y - m.y) * m.to.k - m.vy) * e;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.to && m.to.k > 0) {
        // Falls no way but in.
      } else if (m.kind === 'spark' || m.kind === 'drop' || m.kind === 'ember') {
        m.vy += g * dt;
        m.vx *= 1 - dt * 1.2;
      } else if (m.kind === 'puff') {
        m.vx *= 1 - dt * 3;
        m.vy = m.vy * (1 - dt * 3) - H * 0.02 * dt;
      } else {
        m.vx *= 1 - dt * 1.5;
      }
      if (m.kind === 'spark') {
        glowLine(vp, m.x, m.y, px - (m.x - px) * 1.2, py - (m.y - py) * 1.2, m.r, m.g, m.b, 0.95 * (1 - t), 0.1);
        addPixel(vp, m.x, m.y, 255, 255, 255, 0.7 * (1 - t));
      } else if (m.kind === 'ember') {
        addPixel(vp, m.x, m.y, m.r, m.g, m.b, 0.9 * (1 - t));
        addPixel(vp, m.x, m.y - 1, m.r, m.g * 0.7, m.b * 0.4, 0.5 * (1 - t));
      } else if (m.kind === 'wisp') {
        glowDisc(vp, m.x, m.y, m.size * (1 - t * 0.5), m.r, m.g, m.b, 0.6 * (1 - t), 0.3);
      } else if (m.kind === 'drop') {
        // A drop a few pixels across at any screen size, with a fainter tail where it just was.
        const s = Math.max(1, Math.round(H / 240));
        for (let j = 0; j < s; j++) for (let k = 0; k < s; k++) blendPixel(vp, m.x + j, m.y + k, m.r, m.g, m.b, 0.9 * (1 - t * 0.5));
        blendPixel(vp, px, py, m.r, m.g, m.b, 0.5 * (1 - t));
      } else {
        const rr = (m.size + t * 4) * (H / 200);
        for (let j = -2; j <= 2; j++) {
          for (let k = -2; k <= 2; k++) {
            if (j * j + k * k > rr) continue;
            blendPixel(vp, m.x + k, m.y + j, m.r, m.g, m.b, 0.38 * (1 - t));
          }
        }
      }
    }
  }
}
