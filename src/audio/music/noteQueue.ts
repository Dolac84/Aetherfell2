// Notes waiting for their time: written well ahead, built just before they sound and a few to a frame, so a bar where everyone enters costs no more than any other.
import type { Synth } from './synth';

type NoteArgs = Parameters<Synth['note']>;

interface Waiting {
  patch: NoteArgs[0];
  into: NoteArgs[1];
  note: NoteArgs[2];
  priority: number;
}

export const QUEUE = {
  /** Notes due within this many seconds are always built. */
  soon: 0.06,
  /** The rest are built early, until a frame has spent this many milliseconds on them (a sound never made before is costly). */
  spend: 0.6,
};

export class NoteQueue {
  private waiting: Waiting[] = [];
  /** Off (nothing is flushing it, as in checks and previews): notes are built at once. */
  held = false;

  constructor(private synth: Synth) {}

  get size(): number {
    return this.waiting.length;
  }

  add(patch: Waiting['patch'], into: Waiting['into'], note: Waiting['note'], priority: number): void {
    const w = { patch, into, note, priority };
    if (!this.held || note.t < this.synth.ctx.currentTime + QUEUE.soon) return this.build(w);
    // Kept latest first, so the next to sound comes off the end.
    let k = this.waiting.length;
    while (k > 0 && (this.waiting[k - 1]?.note.t ?? 0) < note.t) k--;
    this.waiting.splice(k, 0, w);
  }

  /** Call every frame: `horizon` seconds ahead must be ready before the next one comes. */
  flush(now: number, horizon: number): void {
    if (!this.waiting.length) return;
    const start = performance.now();
    for (let w = this.waiting[this.waiting.length - 1]; w; w = this.waiting[this.waiting.length - 1]) {
      if (w.note.t > now + Math.max(QUEUE.soon, horizon) && performance.now() - start > QUEUE.spend) return;
      this.waiting.pop();
      this.build(w);
    }
  }

  /** Forget what has not sounded yet (the music has turned to something else). */
  drop(after: number): void {
    this.waiting = this.waiting.filter((w) => w.note.t < after);
  }

  private build(w: Waiting): void {
    if (!this.synth.allow(w.priority)) return;
    try {
      this.synth.note(w.patch, w.into, w.note);
    } catch {
      // A broken patch must not stop the rest of the band.
    }
  }
}
