// Mouse moves into looking: the same turn per step up and down as sideways at any field of view, and no wild jumps.

/** Pitch is a shear (-1..1); the camera tips by atan(pitch × this) radians (render/gpu/glUtil.ts camBasis). */
export function pitchScale(fovDegrees: number): number {
  return 0.62 * 2 * Math.tan((fovDegrees * Math.PI) / 360);
}

/** Tips the view up by `radians` (down if negative) from `pitch`, kept within the view's reach (±1). */
export function lookUp(pitch: number, radians: number, fovDegrees: number): number {
  const k = pitchScale(fovDegrees);
  const top = Math.atan(k);
  const tilt = Math.max(-top, Math.min(top, Math.atan(pitch * k) + radians));
  return Math.max(-1, Math.min(1, Math.tan(tilt) / k));
}

/**
 * Drops the bogus moves some browsers send: the first one after the pointer is caught (the jump from where the
 * cursor was), and a lone huge one out of nowhere. A fast flick builds up over several moves, so it still counts.
 */
export class LookFilter {
  private first = true;
  private recent = 0;

  constructor(private readonly most = 400) {}

  /** The pointer was just caught: its next move may be a leftover. */
  restart(): void {
    this.first = true;
    this.recent = 0;
  }

  accept(dx: number, dy: number): boolean {
    const m = Math.hypot(dx, dy);
    if (this.first) {
      this.first = false;
      return false;
    }
    const ok = m <= this.most || this.recent > this.most / 4;
    if (ok) this.recent = this.recent * 0.5 + m * 0.5;
    return ok;
  }
}
