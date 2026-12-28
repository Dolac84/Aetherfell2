// Early work on the next step, done only in time the drawn frames leave over, so no picture ever waits for it

/** Left unused at the end of each spare stretch (ms): one piece of the work may run on a little past being told to stop. */
const MARGIN = 1.5;
/** A browser that can't say when its next frame is due is taken to draw this often (ms). */
const SLOT = 1000 / 60;

type More = () => boolean;

/** Calls `run` in the time left once this frame's picture is handed over (perhaps never, when nothing is left). */
function whenSpare(run: (more: More) => void): (frame: number) => void {
  let asked = false;
  if (typeof requestIdleCallback === 'function') {
    return () => {
      if (asked) return;
      asked = true;
      requestIdleCallback((idle) => {
        asked = false;
        run(() => idle.timeRemaining() > MARGIN);
      });
    };
  }
  const { port1, port2 } = new MessageChannel();
  let until = 0;
  port1.onmessage = () => {
    asked = false;
    run(() => performance.now() < until);
  };
  return (frame) => {
    until = frame + SLOT - MARGIN;
    if (!asked) port2.postMessage(0);
    asked = true;
  };
}

/**
 * Works out the early part of each step (Simulation.ahead) in the time drawn frames leave over. What does not fit is done
 * with the step itself, so a machine with no time to spare runs as it would without this.
 */
export class Spread {
  private done = false;
  private readonly ask: (frame: number) => void;

  /** `work`: goes on while its argument says so; true once all is done. */
  constructor(work: (more: More) => boolean) {
    this.ask = whenSpare((more) => {
      if (!this.done && more()) this.done = work(more);
    });
  }

  /** A step was run: there is a new one to work on. */
  ran(): void {
    this.done = false;
  }

  /** At the end of every drawn frame, begun at `frame` (ms). */
  frame(frame: number): void {
    if (!this.done) this.ask(frame);
  }
}
