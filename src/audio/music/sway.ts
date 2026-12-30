// Sways: how a reaction bends the band already playing (louder or hushed roles, octave lifts, drum fills, a leaning chord, tone).
import type { LayerRole } from './styleTypes';

/** What a cue does to the running band for a while; it holds, then eases back over its last third. */
export interface Sway {
  /** Sixteenth steps it lasts. */
  len: number;
  /** Loudness per role, 1 = unchanged; `all` swells or hushes the whole style (held pads and drones too). */
  gain?: Partial<Record<LayerRole | 'all', number>>;
  /** Brightens (+) or muffles (-) the whole style, -1..1. */
  tone?: number;
  /** Octaves a role moves (+1 up). */
  oct?: Partial<Record<LayerRole, number>>;
  /** Drums fill the empty eighths. */
  fill?: boolean;
  /** The chord leans this many scale degrees off its root (3 = toward the fourth, 5 = the sixth). */
  lean?: number;
  /** Notes held this much of their length (0.5 = clipped short, 1.5 = drawn out). */
  hold?: number;
}

/** A sway as felt at one moment: `w` 1 at full strength .. 0 gone. */
export interface SwayNow {
  gain(role: LayerRole): number;
  oct(role: LayerRole): number;
  fill: boolean;
  lean: number;
  hold: number;
}

interface Live {
  sway: Sway;
  from: number;
  to: number;
  /** Scales how far it bends (tension makes repeated reactions push harder). */
  force: number;
}

export class SwayTracker {
  private live: Live[] = [];

  add(sway: Sway, from: number, stepDur: number, force: number): void {
    this.live = this.live.filter((l) => l.to > from);
    this.live.push({ sway, from, to: from + sway.len * stepDur, force });
  }

  /** The sways in force at `t`, combined (gains multiply, octaves/leans take the strongest). */
  at(t: number): SwayNow | null {
    let any = false;
    const gains = new Map<string, number>();
    const octs = new Map<string, number>();
    let fill = false;
    let lean = 0;
    let hold = 1;
    for (const l of this.live) {
      if (t < l.from || t >= l.to) continue;
      const k = (t - l.from) / (l.to - l.from);
      const w = k < 2 / 3 ? 1 : (1 - k) * 3;
      any = true;
      for (const [role, g] of Object.entries(l.sway.gain ?? {})) gains.set(role, (gains.get(role) ?? 1) * (1 + (g - 1) * w * l.force));
      if (w > 0.5) {
        for (const [role, o] of Object.entries(l.sway.oct ?? {})) octs.set(role, o);
        fill = fill || l.sway.fill === true;
        if (l.sway.lean) lean = l.sway.lean;
        if (l.sway.hold) hold = l.sway.hold;
      }
    }
    if (!any) return null;
    return {
      gain: (role) => gains.get(role) ?? 1,
      oct: (role) => octs.get(role) ?? 0,
      fill,
      lean,
      hold,
    };
  }
}
