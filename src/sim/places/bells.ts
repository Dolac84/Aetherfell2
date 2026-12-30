// A place's bell: which one its folk run to, its watch turning out when it rings in a raid, and when it is rung at daybreak
import type { Entity, Location, SimContext, SimState } from '../../types';
import { dayPart, thingDef } from '../../content';
import { booksHere } from '../homes';
import { rouse } from '../rest';

/** The bell a place's folk run to: one in the open before any up a tower. */
export function bellOf(ctx: SimContext, l: Location): Entity | undefined {
  const low = (o: Entity): number => (o.z - ctx.tiles.ground(o.pos.x, o.pos.y) > 1.5 ? 1 : 0);
  return ctx.query
    .near(l.pos.x, l.pos.y, l.radius)
    .filter((o) => !o.dead && !!thingDef(ctx.content, o.def).rings && !o.ride)
    .sort((a, b) => low(a) - low(b) || Math.hypot(a.pos.x - l.pos.x, a.pos.y - l.pos.y) - Math.hypot(b.pos.x - l.pos.x, b.pos.y - l.pos.y) || a.id - b.id)[0];
}

/** The nearest raider about a place whose raid is still on. */
function raider(ctx: SimContext, l: Location, x: number, y: number): Entity | undefined {
  let best: Entity | undefined;
  let bd = Infinity;
  for (const o of ctx.query.near(l.pos.x, l.pos.y, l.radius + ctx.content.rules.after.answer)) {
    if (o.dead || !o.ai?.raid || o.ai.raid.prey !== undefined || ctx.state.tick >= o.ai.raid.until) continue;
    const d = Math.hypot(o.pos.x - x, o.pos.y - y);
    if (d < bd) [best, bd] = [o, d];
  }
  return best;
}

/** The place's bell rang an alarm: its watch is up and off to the raiders. False with no raid on (whoever hears comes to see why it rang). */
export function turnOut(ctx: SimContext, l: Location, ev: { x: number; y: number }): boolean {
  const { state, content } = ctx;
  if (!raider(ctx, l, ev.x, ev.y)) return false;
  for (const o of ctx.query.near(ev.x, ev.y, content.rules.after.ring.call)) {
    if (o.dead || !o.ai || o.npc?.locationId !== l.id) continue;
    if (!content.rules.law.watch.includes(o.npc.role)) {
      hide(ctx, o, l.id);
      continue;
    }
    if (o.ai.mode === 'attack' || o.ai.mode === 'chase' || o.ai.tend?.job === 'ring') continue;
    const foe = raider(ctx, l, o.pos.x, o.pos.y);
    if (!foe) continue;
    rouse(ctx, o);
    o.ai.heard = { x: foe.pos.x, y: foe.pos.y, at: state.tick };
    o.ai.think = 0;
  }
  return true;
}

/** Everyone else gets indoors: whoever is up, not fighting and not seeing to something that cannot wait. */
function hide(ctx: SimContext, o: Entity, place: number): void {
  const ai = o.ai;
  const to = o.npc?.haunts['home'] ?? o.npc?.home;
  if (!ai || !to || ai.asleep || o.npc?.hired || (ai.tend && ai.tend.job !== 'shelter') || ai.mode === 'attack' || ai.mode === 'chase' || ai.mode === 'flee' || !thingDef(ctx.content, o.def).mind?.likes.tend) return;
  ai.tend = { job: 'shelter', place, x: to.x, y: to.y, z: o.z, until: ctx.state.tick + 20 * (45 + (o.id % 4) * 8), ...(ai.tend?.said ? { said: true } : {}) };
  ai.think = 0;
}

const PART = new WeakMap<SimState, string>();

/** As the day breaks: the places whose bell is to be rung now. */
export function atDaybreak(ctx: SimContext): Location[] {
  const { state, content } = ctx;
  const now = dayPart(content.rules.day, state.weather);
  const was = PART.get(state);
  PART.set(state, now);
  if (was === undefined || was === now || now !== 'morning') return [];
  return [...booksHere(state, content)].flatMap(([id]) => state.locations[id] ?? []).filter((l) => ctx.tiles.loaded(l.pos.x, l.pos.y));
}
