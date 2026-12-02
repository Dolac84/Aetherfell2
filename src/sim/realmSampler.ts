// Hands the renderer whichever realm's far ground is current (RealmSampler).
import type { WorldSampler } from '../types';

/** Hands the renderer whichever realm's far ground is current, without it ever needing to know about realms. */
export class RealmSampler implements WorldSampler {
  constructor(private readonly current: () => WorldSampler) {}
  sample(x: number, y: number, detail: number): ReturnType<WorldSampler['sample']> {
    return this.current().sample(x, y, detail);
  }
  naturalKinds(cx: number, cy: number): Uint8Array {
    return this.current().naturalKinds(cx, cy);
  }
  prepare(x0: number, y0: number, x1: number, y1: number, detail: number): boolean {
    return this.current().prepare(x0, y0, x1, y1, detail);
  }
  farForms(x0: number, y0: number, x1: number, y1: number): { forms: readonly Float32Array[]; version: number } {
    return this.current().farForms?.(x0, y0, x1, y1) ?? { forms: [], version: 0 };
  }
  warmForms(x0: number, y0: number, x1: number, y1: number): boolean {
    return this.current().warmForms?.(x0, y0, x1, y1) ?? true;
  }
}
