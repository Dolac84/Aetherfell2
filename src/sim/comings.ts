// How someone with a score means to come at their traveller: chosen by who they are and how it went last time, and kept to until it fails
import type { ComingTrait, Entity, Score, SimContext } from '../types';
import { hash3 } from '../content';
import { nerveOf } from './scoreMarks';

const share = (n: number): number => Math.max(0, Math.min(1, n));

/** What a way may suit in them. */
function traitsOf(ctx: SimContext, e: Entity, s: Score): Record<ComingTrait, number> {
  const R = ctx.content.scores;
  const nerve = nerveOf(ctx, e);
  return {
    bold: share(nerve * 3),
    timid: share(-nerve * 3),
    maimed: Object.keys(e.severed ?? {}).length ? 1 : 0,
    beaten: share((s.marks.filter((m) => m.what === R.fled || m.what === R.maimed).length - 1) / 2),
  };
}

/** The way they mean to come, chosen now if they have none: never the one that has just failed them. */
export function wayOf(ctx: SimContext, e: Entity, s: Score): string {
  const C = ctx.content.scores.comings;
  if (s.way && C.ways[s.way]) return s.way;
  const has = traitsOf(ctx, e, s);
  let best = 'face';
  let most = -Infinity;
  let i = 0;
  for (const [id, w] of Object.entries(C.ways)) {
    const n = w.base + Object.entries(w.suits).reduce((a, [k, v]) => a + has[k as ComingTrait] * v, 0) + hash3(ctx.state.seed ^ e.id, s.marks.length, i++, 83) * C.whim;
    if (id !== s.tried && n > most) [best, most] = [id, n];
  }
  return (s.way = best);
}

/** That way is closed to them: another. */
export function noWay(s: Score): void {
  if (s.way) s.tried = s.way;
  delete s.way;
}
