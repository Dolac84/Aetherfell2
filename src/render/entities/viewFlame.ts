// A held torch's fire in first person: banded tongues that lick upward, trail behind the head when it moves, and shed cinders.
import type { ViewFlameDef } from '../../types';
import { glowDisc } from '../vfx/glow';
import type { Surface } from '../vfx/glow';

interface Cinder {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const TAU = Math.PI * 2;

/**
 * The fire is painted, not made of motes: a heat field round a bent spine from the burning head (where
 * the bare torch picture ends) to its tip, banded into a few colours on the picture's own pixel grid, so
 * it reads as part of the torch. The spine leans away from the way the head moves (a swing drags it out
 * long and thin), its edges carry waves that run up it, and its top splits into tongues.
 */
export class ViewFlame {
  private readonly cinders: Cinder[] = [];
  private spawn = 0;
  private vx = 0;
  private vy = 0;
  private lx = NaN;
  private ly = NaN;

  /** Forgets where the head was (nothing burning in the hand), so the next flame does not lurch. */
  reset(): void {
    this.lx = NaN;
    this.cinders.length = 0;
  }

  /**
   * Paints the fire at head (`x`, `y`): `texel` = screen pixels per picture pixel, `scale` = screen pixels per unit of the def's sizes,
   * `light` its colour (0..1), `time`/`dt` in seconds.
   */
  paint(vp: Surface, x: number, y: number, texel: number, scale: number, light: { r: number; g: number; b: number }, def: ViewFlameDef, time: number, dt: number): void {
    // How fast the head moves (screen pixels a second), smoothed so one jerky frame does not throw the fire.
    if (Number.isFinite(this.lx) && dt > 0) {
      const k = 1 - Math.exp(-def.follow * dt);
      this.vx += ((x - this.lx) / dt - this.vx) * k;
      this.vy += ((y - this.ly) / dt - this.vy) * k;
    } else {
      this.vx = this.vy = 0;
    }
    this.lx = x;
    this.ly = y;

    const flick = 1 + Math.sin(time * 13.1) * def.flicker + Math.sin(time * 29.7 + 1.3) * def.flicker * 0.6;
    const h = def.height * scale * flick;
    // The spine: straight up, swayed, and dragged back against the head's motion.
    let lagX = -this.vx * def.drag + Math.sin(time * def.sway.hz * TAU) * def.sway.amount * h;
    let lagY = -this.vy * def.drag;
    const lag = Math.hypot(lagX, lagY);
    const most = def.most * h;
    if (lag > most) {
      lagX *= most / lag;
      lagY *= most / lag;
    }
    const pull = Math.min(1, Math.hypot(lagX, lagY) / h);
    const len = h * (1 + def.stretch * pull);
    let dx = lagX;
    let dy = lagY - h;
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl;
    dy /= dl;
    const tx = x + dx * len;
    const ty = y + dy * len;
    // The middle of the spine stays nearer upright than its tip, so a dragged fire bends.
    const cx = (x + tx) / 2;
    const cy = (y + ty) / 2 - h * def.bend * pull;
    const w = def.width * scale * (1 - def.thin * pull);

    // Its box on the grid of picture pixels.
    const g = Math.max(1, Math.round(texel));
    const pad = w * 1.6;
    const gx0 = Math.max(0, Math.floor((Math.min(x, tx, cx) - pad) / g));
    const gx1 = Math.min(Math.ceil(vp.width / g) - 1, Math.floor((Math.max(x, tx, cx) + pad) / g));
    const gy0 = Math.max(0, Math.floor((Math.min(y, ty, cy) - pad) / g));
    const gy1 = Math.min(Math.ceil(vp.height / g) - 1, Math.floor((Math.max(y, ty, cy) + w * 0.6) / g));
    const ax = tx - x;
    const ay = ty - y;
    const aa = ax * ax + ay * ay || 1;
    const bands = def.bands;
    const tint = [0.6 + light.r * 0.4, 0.6 + light.g * 0.4, 0.6 + light.b * 0.4];
    const px = vp.pixels;
    const W = vp.width;
    const clear = !!vp.clear;
    const lick = def.lick;
    const wave = lick.waves * TAU;
    const tl = time * lick.speed;
    const fk = def.fork;

    for (let cyI = gy0; cyI <= gy1; cyI++) {
      const py = (cyI + 0.5) * g;
      for (let cxI = gx0; cxI <= gx1; cxI++) {
        const pxx = (cxI + 0.5) * g;
        // Where along the spine (0 at the head, 1 at the tip), from the chord, then the bent spine's point and its side.
        const u = ((pxx - x) * ax + (py - y) * ay) / aa;
        if (u < -0.12 || u > 1) continue;
        const uc = u < 0 ? 0 : u;
        const iu = 1 - uc;
        const qx = iu * iu * x + 2 * iu * uc * cx + uc * uc * tx;
        const qy = iu * iu * y + 2 * iu * uc * cy + uc * uc * ty;
        const dvx = 2 * iu * (cx - x) + 2 * uc * (tx - cx);
        const dvy = 2 * iu * (cy - y) + 2 * uc * (ty - cy);
        const dvl = Math.hypot(dvx, dvy) || 1;
        const side = ((pxx - qx) * dvy - (py - qy) * dvx) / dvl;
        // A teardrop: round at the head, widest a quarter up, drawn to a point; below the head a short rounded foot.
        const prof = u < 0 ? Math.sqrt(1 - (u / 0.12) * (u / 0.12)) * 0.55 : Math.sqrt(uc + 0.08) * Math.pow(iu, 1.15) * 1.95;
        const half = w * prof;
        if (half <= 0.01) continue;
        let dn = side / half;
        // Edges that lick: waves running up each side, out of step with each other.
        const ph = dn > 0 ? 0 : 2.1;
        dn *= 1 - lick.depth * uc * (Math.sin(uc * wave - tl + ph) * 0.65 + Math.sin(uc * wave * 2.3 - tl * 1.7 + ph * 1.6) * 0.35);
        const ad = dn < 0 ? -dn : dn;
        if (ad >= 1) continue;
        let v = 1 - ad;
        // Its top splits into tongues.
        if (uc > fk.from) {
          const s = (uc - fk.from) / (1 - fk.from);
          const gap = -Math.cos(dn * TAU + Math.sin(time * fk.wobble) * 0.6);
          if (gap > 0) v -= fk.depth * s * gap;
        }
        const heat = v * (1 - uc * def.cool);
        for (let b = 0; b < bands.length; b++) {
          const band = bands[b] as ViewFlameDef['bands'][number];
          if (heat < band.heat) continue;
          const k = band.alpha;
          const R = Math.min(255, ((band.colour >> 16) & 255) * (tint[0] as number)) | 0;
          const G = Math.min(255, ((band.colour >> 8) & 255) * (tint[1] as number)) | 0;
          const B = Math.min(255, (band.colour & 255) * (tint[2] as number)) | 0;
          const x0 = cxI * g;
          const y0 = cyI * g;
          const x1 = Math.min(W, x0 + g);
          const y1 = Math.min(vp.height, y0 + g);
          for (let yy = y0; yy < y1; yy++) {
            let i = yy * W + x0;
            for (let xx = x0; xx < x1; xx++, i++) {
              const c = px[i] as number;
              if (k >= 1 || (clear && c >>> 24 === 0)) px[i] = (((k * 255) << 24) | (B << 16) | (G << 8) | R) >>> 0;
              else {
                const j = 1 - k;
                px[i] = (0xff000000 | ((((c >>> 16) & 255) * j + B * k) << 16) | ((((c >>> 8) & 255) * j + G * k) << 8) | (((c & 255) * j + R * k) | 0)) >>> 0;
              }
            }
          }
          break;
        }
      }
    }

    // Light it throws on the hand and the air, from low in the fire.
    const lx = x + dx * len * 0.3;
    const ly = y + dy * len * 0.3;
    glowDisc(vp, lx, ly, def.halo.size * scale * flick, light.r * 255, light.g * 190, light.b * 100, def.halo.strength);
    glowDisc(vp, lx, ly, def.halo.size * 0.35 * scale * flick, 255, 210, 130, def.halo.strength * 2);

    // Cinders: thrown up off the tongues, drifting, cooling from yellow to red, one picture pixel each.
    const ci = def.cinders;
    this.spawn += dt * ci.rate;
    while (this.spawn >= 1) {
      this.spawn -= 1;
      const at = 0.35 + Math.random() * 0.5;
      this.cinders.push({
        x: x + (tx - x) * at + (Math.random() - 0.5) * w,
        y: y + (ty - y) * at,
        vx: (Math.random() - 0.5) * ci.spread * scale + this.vx * 0.2,
        vy: -(0.5 + Math.random()) * ci.rise * scale + this.vy * 0.2,
        age: 0,
        life: ci.life[0] + Math.random() * (ci.life[1] - ci.life[0]),
      });
    }
    for (let i = this.cinders.length - 1; i >= 0; i--) {
      const c = this.cinders[i] as Cinder;
      c.age += dt;
      if (c.age >= c.life) {
        this.cinders.splice(i, 1);
        continue;
      }
      c.vx *= 1 - dt * 1.5;
      c.vy *= 1 - dt * 0.9;
      c.vx += Math.sin(time * 5 + i * 1.7) * scale * 12 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      const t = c.age / c.life;
      const k = clamp(1.2 - t, 0, 1);
      const xi = Math.floor(c.x / g) * g;
      const yi = Math.floor(c.y / g) * g;
      if (xi < 0 || yi < 0 || xi + g > W || yi + g > vp.height) continue;
      const R = 255;
      const G = (220 - 150 * t) | 0;
      const B = (90 - 80 * t) | 0;
      for (let yy = yi; yy < yi + g; yy++) {
        let j = yy * W + xi;
        for (let xx = 0; xx < g; xx++, j++) {
          const p = px[j] as number;
          const r = Math.min(255, (p & 255) + R * k) | 0;
          const gg = Math.min(255, ((p >>> 8) & 255) + G * k) | 0;
          const bb = Math.min(255, ((p >>> 16) & 255) + B * k) | 0;
          px[j] = ((p & 0xff000000) | (bb << 16) | (gg << 8) | r) >>> 0;
        }
      }
    }
  }
}
