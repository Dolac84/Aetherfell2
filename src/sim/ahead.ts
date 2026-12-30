// The early part of a step: everything that waits for nobody's keys (weather, the land, every creature's thinking), worked out piece by piece in the frames before the step is due
import type { Entity, SimContext } from '../types';
import { standsStill } from './scenes';
import { thinking } from './ai';
import type { WorldTiles } from './world';

/**
 * The next step's early part. Whoever draws the world works on it a little each frame (`run` with `more`), so the step
 * itself is short when it falls due; whatever is left then is done at once. How it was cut up never shows in the
 * outcome: the pieces are the same, in the same order, and nothing else touches the world in between.
 */
export class Ahead {
  private pieces: Iterator<void> | null = null;
  private done = false;
  /** Who a brain set down elsewhere at once (over a rail, onto a perch), and where they were: drawn moving there over the step. */
  private readonly set: { e: Entity; x: number; y: number; z: number }[] = [];

  /** `open` starts the step (who came and went, where everyone is); `early` are the systems before the thinking (one may hand its work out in pieces). */
  constructor(private readonly ctx: SimContext, private readonly tiles: WorldTiles, private readonly open: () => void, private readonly early: readonly ((ctx: SimContext) => Generator<void> | void)[]) {}

  /** Works on it while `more` says so (left out: to the end). True once there is nothing left to do before the step. */
  run(more?: () => boolean): boolean {
    if (this.done) return true;
    const { tiles } = this;
    const { state } = this.ctx;
    // It is all part of the step to come.
    state.tick++;
    tiles.peek = true;
    this.pieces ??= this.work();
    do {
      if (this.pieces.next().done) this.done = true;
    } while (!this.done && (!more || more()));
    tiles.peek = false;
    state.tick--;
    return this.done;
  }

  /** The step is due and this part is used up: the next `run` is for the one after. */
  take(): void {
    this.done = false;
    this.pieces = null;
    for (const s of this.set) {
      s.e.prev.x = s.x;
      s.e.prev.y = s.y;
      s.e.prevZ = s.z;
    }
    this.set.length = 0;
  }

  /** The world is about to be changed from outside a step: what was begun is finished, to be begun afresh after. */
  close(): void {
    if (!this.pieces) return;
    this.run();
    this.take();
  }

  private *work(): Generator<void> {
    const { ctx } = this;
    // Whoever comes in may land where no ground has been built yet: it is built for them.
    this.tiles.peek = false;
    this.open();
    this.tiles.peek = true;
    yield;
    // Somebody has stopped the fight for words: nobody moves, so nobody thinks.
    if (standsStill(ctx.state)) return;
    for (const sys of this.early) {
      const pieces = sys(ctx);
      if (pieces) yield* pieces;
      yield;
    }
    const think = thinking(ctx);
    if (!think) return;
    for (const e of ctx.query.lively()) {
      if (!e.ai) continue;
      const { x, y } = e.pos;
      const z = e.z;
      think(e);
      if (e.pos.x !== x || e.pos.y !== y || e.z !== z) this.set.push({ e, x, y, z });
      yield;
    }
  }
}
