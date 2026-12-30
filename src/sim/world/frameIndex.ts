// Which moving frames (ships, carts, airships) could reach a spot: every question of the 3D layer asks, and nearly all are far from any
import type { VolumeFrame } from '../../types';

/** Side of a square of the index (a power of two, m), and how far a frame may drift (m) before its squares are worked out again. */
const BITS = 5;
const CELL = 1 << BITS;
const SLACK = 8;

interface Held {
  f: VolumeFrame;
  /** Where it was indexed, and how far from there its box reaches whichever way it is turned. */
  x: number;
  y: number;
  r: number;
}

const NONE: readonly VolumeFrame[] = [];
/** Furthest corner of a frame's box from the point it turns about. */
const reachOf = (f: VolumeFrame): number => Math.hypot(Math.max(f.px - f.x0, f.x1 - f.px), Math.max(f.py - f.y0, f.y1 - f.py));

/**
 * Every frame by id, in the order they came, and the few that may cover a spot. A square's list is made the first time
 * something there is asked and stands until a frame comes, goes or has drifted `SLACK` m, so ships at their moorings cost
 * a town nothing: it is a wider net than the frames' own box test, never a different answer.
 */
export class FrameIndex {
  readonly all = new Map<number, VolumeFrame>();
  private readonly held = new Map<number, Held>();
  private readonly squares = new Map<number, VolumeFrame[]>();
  // Questions come in runs about one spot.
  private lastX = NaN;
  private lastY = NaN;
  private last: readonly VolumeFrame[] = NONE;

  set(f: VolumeFrame): void {
    const was = this.all.get(f.id);
    this.all.set(f.id, f);
    const h = this.held.get(f.id);
    const r = reachOf(f);
    if (was && h && Math.abs(f.wx - h.x) <= SLACK && Math.abs(f.wy - h.y) <= SLACK && r <= h.r) {
      h.f = f;
      this.swap(h, was, f);
      return;
    }
    this.held.set(f.id, { f, x: f.wx, y: f.wy, r });
    this.forget();
  }

  drop(id: number): void {
    if (!this.all.delete(id)) return;
    this.held.delete(id);
    this.forget();
  }

  /** The frames that may cover this spot (seen from above), in the order they came. */
  at(x: number, y: number): readonly VolumeFrame[] {
    const cx = Math.floor(x) >> BITS;
    const cy = Math.floor(y) >> BITS;
    if (cx === this.lastX && cy === this.lastY) return this.last;
    const k = (cx & 0x7fff) * 0x8000 + (cy & 0x7fff);
    let l = this.squares.get(k);
    if (!l) {
      l = [];
      for (const h of this.held.values()) if (near(h.x, cx, h.r) && near(h.y, cy, h.r)) l.push(h.f);
      this.squares.set(k, l);
    }
    this.lastX = cx;
    this.lastY = cy;
    return (this.last = l);
  }

  /** A frame that only drifted: its new self takes its old one's place in the lists it is in. */
  private swap(h: Held, was: VolumeFrame, f: VolumeFrame): void {
    if (was === f) return;
    const n = h.r + SLACK;
    for (let cy = Math.floor((h.y - n) / CELL); cy <= Math.floor((h.y + n) / CELL); cy++) {
      for (let cx = Math.floor((h.x - n) / CELL); cx <= Math.floor((h.x + n) / CELL); cx++) {
        const l = this.squares.get((cx & 0x7fff) * 0x8000 + (cy & 0x7fff));
        const i = l ? l.indexOf(was) : -1;
        if (l && i >= 0) l[i] = f;
      }
    }
  }

  private forget(): void {
    this.squares.clear();
    this.lastX = this.lastY = NaN;
    this.last = NONE;
  }
}

/** Could something within `r` m (and the slack) of `at` on this axis be in square `c`? */
function near(at: number, c: number, r: number): boolean {
  const n = r + SLACK;
  return at + n >= c * CELL && at - n < (c + 1) * CELL;
}
