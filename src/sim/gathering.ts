// People of a place called together: its nearest free folk for a job, and those who gather round a wedding or a grave
import type { Entity, SimContext } from '../types';
import { GROUND_Z, TICK_RATE } from '../types';
import { thingDef } from '../content';
import { familyName } from './kin';

/** The nearest free folk of a place within `answer` metres of a spot: not fighting, not on the watch's errand, not already busy, nor asleep (`wake`: those too, if it is worth waking them). Whoever `apt` says has what it takes comes before the merely near. */
export function freeFolk(ctx: SimContext, place: number, x: number, y: number, n: number, wake = false, apt?: (e: Entity) => boolean): Entity[] {
  const out: { e: Entity; d: number }[] = [];
  for (const e of ctx.query.near(x + 0.5, y + 0.5, ctx.content.rules.after.answer)) {
    if (!isFree(ctx, e, place, wake)) continue;
    out.push({ e, d: Math.hypot(e.pos.x - x, e.pos.y - y) - (apt?.(e) ? ctx.content.rules.after.apt : 0) });
  }
  return out.sort((a, b) => a.d - b.d).slice(0, n).map((o) => o.e);
}

/** One of the place's own with nothing on their hands. */
export function isFree(ctx: SimContext, e: Entity, place: number, wake = false): boolean {
  const { ai } = e;
  if (!ai || e.dead || e.errand || e.npc?.locationId !== place || e.site === undefined || (ai.tend && ai.tend.job !== 'shelter') || ai.arrest || ai.raid || (ai.asleep && !wake)) return false;
  return !(ai.mode === 'attack' || ai.mode === 'chase' || ai.mode === 'spar' || ai.mode === 'flee' || !thingDef(ctx.content, e.def).mind?.likes.tend);
}

/** Kin first (the same family name), then whoever is near, stand by a new grave with their heads down for a while. */
export function mournersTo(ctx: SimContext, place: number, name: string, gx: number, gy: number): Entity[] {
  const R = ctx.content.rules.after.rites;
  const family = familyName(name);
  const come = freeFolk(ctx, place, gx, gy, R.mourners, false, (e) => !!e.npc && familyName(e.npc.name) === family);
  come.forEach((e, i) => {
    if (!e.ai) return;
    // An open half ring round the grave, so whoever dug it can get away.
    const a = e.id % 7 + i * ((Math.PI * 1.4) / R.mourners);
    e.ai.tend = { job: 'mourn', stance: 'mourn', words: 'mourn', place, x: gx + 0.5 + Math.cos(a) * 1.9, y: gy + 0.5 + Math.sin(a) * 1.9, z: GROUND_Z, gx: gx + 0.5, gy: gy + 0.5, until: ctx.state.tick + (R.mourn + (e.id % 5) * 3) * TICK_RATE };
    e.ai.think = 0;
  });
  return come;
}

/** The neighbours come out and stand round a pair just wed, clapping. */
export function guestsTo(ctx: SimContext, place: number, a: Entity, b: Entity): Entity[] {
  const R = ctx.content.rules.after.rites;
  const come = freeFolk(ctx, place, a.pos.x, a.pos.y, R.guests + 2).filter((e) => e !== a && e !== b).slice(0, R.guests);
  for (const e of come) {
    if (!e.ai) continue;
    e.ai.tend = { job: 'watch', stance: 'clap', words: 'wedding', place, x: a.pos.x, y: a.pos.y, z: GROUND_Z, until: ctx.state.tick + (R.wed - 4 + (e.id % 5)) * TICK_RATE };
    e.ai.think = 0;
  }
  // The two of them stand in the middle of it, in each other's arms.
  for (const [e, o] of [[a, b], [b, a]] as const) {
    if (!e.ai || e.ai.asleep || e.ai.tend) continue;
    e.ai.tend = { job: 'meet', who: o.id, stance: 'embrace', place, x: a.pos.x, y: a.pos.y, z: GROUND_Z, until: ctx.state.tick + R.wed * TICK_RATE };
    e.ai.think = 0;
  }
  return come;
}
