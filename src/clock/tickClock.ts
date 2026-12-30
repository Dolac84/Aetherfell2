// The world's fixed steps by the real clock, and how far a drawn frame is past the newest step (for smooth drawing).

/**
 * Counts fixed steps from real time. A step's own time is when it fell due, not when it was run: the background
 * ticker runs due steps up to ~15 ms late, and timing the drawing from that late moment made the view lurch on
 * every step (each frame's move uneven). A stall longer than `maxSteps` steps is dropped, never caught up.
 */
export class TickClock {
  private acc = 0;
  private at: number;
  private running = false;

  constructor(readonly stepMs: number, now: number, private readonly maxSteps = 5) {
    this.at = now;
  }

  /** Moves the clock to `now`; returns how many steps fell due (run them in order). Paused: the clock only keeps time. */
  advance(now: number, running: boolean): number {
    const dt = Math.max(0, Math.min(250, now - this.at));
    this.at = Math.max(this.at, now);
    this.running = running;
    if (!running) return 0;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= this.stepMs && steps < this.maxSteps) {
      this.acc -= this.stepMs;
      steps++;
    }
    if (this.acc > this.stepMs * this.maxSteps) this.acc = 0;
    return steps;
  }

  /** 0..1: how far `now` (a frame's own time) is past the moment the newest step fell due. */
  alpha(now: number): number {
    if (!this.running) return 0;
    const t = (now - (this.at - this.acc)) / this.stepMs;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }
}
