// Which spots are near enough a player for things there to act (rules.awake), and how often they act there (rules.lod pace).
import type { SimState } from '../types';

/** The players' positions, taken once a step, so every system asks "is this awake?" the same cheap way. */
export class Watchers {
  private xs: number[] = [];
  private ys: number[] = [];
  private r2 = 0;

  private pace: readonly (readonly [number, number])[] = [];

  refresh(state: SimState, reach: number, pace: readonly (readonly [number, number])[] = []): void {
    this.pace = pace;
    this.xs.length = 0;
    this.ys.length = 0;
    this.r2 = reach * reach;
    for (const id of Object.values(state.players)) {
      const p = state.entities.get(id);
      if (!p || p.dead) continue;
      this.xs.push(p.pos.x);
      this.ys.push(p.pos.y);
    }
  }

  /** True near any living player (or when there is none, as in a test world). */
  awake(x: number, y: number): boolean {
    const n = this.xs.length;
    if (n === 0) return true;
    for (let i = 0; i < n; i++) if (((this.xs[i] ?? 0) - x) ** 2 + ((this.ys[i] ?? 0) - y) ** 2 < this.r2) return true;
    return false;
  }

  /** Ticks between looks for a thing here: 1 near a player, more with distance (rules.lod.pace rows [within m, every]). */
  every(x: number, y: number): number {
    const n = this.xs.length;
    if (n === 0) return 1;
    let d2 = Infinity;
    for (let i = 0; i < n; i++) d2 = Math.min(d2, ((this.xs[i] ?? 0) - x) ** 2 + ((this.ys[i] ?? 0) - y) ** 2);
    for (const [within, every] of this.pace) if (d2 < within * within) return every;
    return this.pace[this.pace.length - 1]?.[1] ?? 1;
  }
}
