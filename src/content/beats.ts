// The beats of a body's act: which posture row it shows, and how many times its stroke has fallen, so picture, sound and motes keep one time
import type { Content, Entity, PostureDef } from '../types';
import { TICK_RATE } from '../types';

/** The row a body's act (or its sleep) shows and the tick it began, if that row keeps time by it (`beat`). */
export function beatRow(c: Content, e: Entity): { id: string; row: PostureDef; since: number } | undefined {
  const lying = e.ai?.asleep;
  const act = e.actor?.act;
  const id = lying ? 'asleep' : act?.stance;
  const row = id === undefined ? undefined : c.postures[id];
  if (id === undefined || !row?.beat) return undefined;
  return { id, row, since: lying ? lying.since : (act?.since ?? 0) };
}

/** Strokes quicken and slacken: each spell of work keeps its own tempo (`own`, share either way) and drifts about it by up to `drift` s, at `rates` (rad/s). */
const TEMPO = { own: 0.1, drift: 0.11, rates: [0.9, 1.7] } as const;

/**
 * Seconds into the act at `tick`, as its strokes count them: worked out from when it began, so everyone near sees and hears
 * the same uneven time. Never runs backwards (`drift` x the rates stays well under 1).
 */
export function actTime(since: number, tick: number): number {
  const t = Math.max(0, tick - since) / TICK_RATE;
  const h = ((Math.imul(since | 0, 2654435761) >>> 8) & 0xffff) / 0xffff;
  const [a, b] = TEMPO.rates;
  const p = h * 40;
  return Math.max(0, t * (1 + (h * 2 - 1) * TEMPO.own) + TEMPO.drift * (Math.sin(t * a + p) - Math.sin(p) + Math.sin(t * b + p * 2) - Math.sin(p * 2)));
}

/** How many beats have fallen by `tick`. */
export const beatsBy = (row: PostureDef, since: number, tick: number): number => Math.max(0, Math.floor(actTime(since, tick) / row.pace - (row.beat?.at ?? 0)) + 1);
