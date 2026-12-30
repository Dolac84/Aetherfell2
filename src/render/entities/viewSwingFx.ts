// The light a first-person swing makes: the sweep behind the blade, a gleam running along it as the blow is let go, a charged item's shine and the flash where a blow lands.
import type { ViewmodelDef } from '../../types';
import { glowDisc, glowLine } from '../vfx/glow';
import type { Surface } from '../vfx/glow';
import { ViewTrail } from './viewTrail';

type Rgb = { r: number; g: number; b: number };
type At = { x: number; y: number };

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const WHITE: Rgb = { r: 220, g: 220, b: 230 };

/** What colours a swing's light: the weapon's own tint, a spell soaked into it, or the flame of a torch. */
export interface SwingColours {
  tint: Rgb | undefined;
  brand: { core: Rgb; edge: Rgb } | undefined;
  /** A held flame's colour (0..1), when the item burns. */
  flame: { g: number; b: number } | null;
}

export class ViewSwingFx {
  readonly trail = new ViewTrail();
  /** Seconds left of the gleam along the blade. */
  private glint = 0;

  clear(): void {
    this.trail.clear();
  }

  /** The blow has just been let go: its gleam starts at the grip. */
  release(vm: ViewmodelDef): void {
    this.glint = vm.glint.time;
  }

  /** This frame's tip and grip (px) join the sweep's memory, `smear` of it what the blade struck: its root lies `trail.root` of the way from the tip to the grip. */
  push(tip: At, hand: At, time: number, vm: ViewmodelDef, smear = 0): void {
    const k = vm.trail.root;
    this.trail.push(tip.x, tip.y, tip.x + (hand.x - tip.x) * k, tip.y + (hand.y - tip.y) * k, time, vm.trail.time * (1 + vm.trail.linger * smear), smear);
  }

  /** The sweep, painted under the item, at `strength` (0..1); `smear` the colour of what the blade struck and drags along. */
  under(vp: Surface, strength: number, c: SwingColours, vm: ViewmodelDef, smear?: Rgb): void {
    if (strength <= 0.02) return;
    const tc = c.brand?.core ?? c.tint ?? WHITE;
    const wl = c.brand ? 0.2 : 0.55;
    if (c.flame && !c.brand) this.trail.paint(vp, strength, 255, lerp(c.flame.g, 1, 0.3) * 255, c.flame.b * 255, vm.trail, smear);
    else this.trail.paint(vp, strength, lerp(tc.r, 255, wl), lerp(tc.g, 255, wl), lerp(tc.b, 255, wl), vm.trail, smear);
  }

  /**
   * Light over the item: the gleam sliding from `hand` to `tip`, a wound-up blow's shine (`glow` 0..1) and the flash of a
   * landed blow (`flash` 0..1.5 of its time left, `power` how hard).
   */
  over(vp: Surface, tip: At, hand: At, glow: number, flash: number, power: number, c: SwingColours, vm: ViewmodelDef, dt: number): void {
    const H = vp.height;
    if (this.glint > 0) {
      const g = vm.glint;
      const u = 1 - this.glint / Math.max(1e-3, g.time);
      const x = lerp(hand.x, tip.x, 0.2 + 0.8 * u);
      const y = lerp(hand.y, tip.y, 0.2 + 0.8 * u);
      const k = g.strength * Math.sin(Math.PI * Math.min(1, u * 1.15));
      const tc = c.brand?.edge ?? c.tint ?? WHITE;
      const r = H * g.size;
      glowDisc(vp, x, y, r, lerp(tc.r, 255, 0.7), lerp(tc.g, 255, 0.7), lerp(tc.b, 255, 0.7), k * 0.5);
      // A short cross of light, as a gleam on metal reads.
      glowLine(vp, x, y, x - r * 1.5, y, 255, 255, 245, k * 0.8, 0);
      glowLine(vp, x, y, x + r * 1.5, y, 255, 255, 245, k * 0.8, 0);
      glowLine(vp, x, y, x, y - r, 255, 255, 245, k * 0.6, 0);
      glowLine(vp, x, y, x, y + r, 255, 255, 245, k * 0.6, 0);
      this.glint = Math.max(0, this.glint - dt);
    }
    if (glow > 0.05) {
      const gr = c.tint ?? { r: 255, g: 220, b: 160 };
      glowDisc(vp, tip.x, tip.y, H * (0.02 + glow * 0.05), lerp(gr.r, 255, 0.5), lerp(gr.g, 255, 0.5), lerp(gr.b, 255, 0.4), 0.25 + glow * 0.4);
    }
    // A landed blow flashes where the weapon meets it: a bright core and a short star of streaks.
    if (flash > 0) {
      const k = Math.min(1.5, flash);
      const r = H * (0.025 + Math.min(1.5, power) * 0.03) * (1.4 - k * 0.4);
      const ic = c.brand?.core ?? { r: 255, g: 236, b: 200 };
      const il = c.brand?.edge ?? { r: 255, g: 245, b: 220 };
      glowDisc(vp, tip.x, tip.y, r * (c.brand ? 2.6 : 1.8), ic.r, ic.g, ic.b, 0.35 * k);
      glowDisc(vp, tip.x, tip.y, r * 0.6, 255, 255, 255, 0.8 * k);
      for (let i = 0; i < 4; i++) {
        const an = i * 1.5708 + 0.4;
        glowLine(vp, tip.x, tip.y, tip.x + Math.cos(an) * r * 2.4, tip.y + Math.sin(an) * r * 2.4, il.r, il.g, il.b, 0.7 * k, 0.15);
      }
    }
  }
}
