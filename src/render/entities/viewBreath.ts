// Breathing in first person: a slow rise and fall of what you hold, deeper and quicker when you are out of breath.
import type { ViewmodelDef } from '../../types';

/** Eased winded-ness (0 rested .. 1 spent), and the breath's phase (kept so a change of pace never jumps). */
export class ViewBreath {
  private phase = 0;
  private winded = 0;

  /** How far (m) the breath lifts the hand now; `left` is the share of stamina left (0..1). */
  step(dt: number, left: number, def: ViewmodelDef['sway']): number {
    const w = def.winded;
    const want = Math.max(0, Math.min(1, (w.from - left) / Math.max(0.01, w.from)));
    this.winded += (want - this.winded) * (1 - Math.exp(-(want > this.winded ? w.ease * 3 : w.ease) * dt));
    this.phase += dt * 1.7 * (1 + w.rate * this.winded);
    return Math.sin(this.phase) * def.breath * (1 + w.depth * this.winded);
  }
}
