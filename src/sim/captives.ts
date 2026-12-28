// Prisoners and sacks: tying up someone who has given up, letting them loose, and stolen goods let fall (rules.captives)
import type { Creature, Entity, Location, SimContext } from '../types';
import { addItem, bagOf, countItem, removeItem } from '../types';
import { thingDef } from '../content';
import { livedIn } from './homes';
import { quit } from './routed';

const wake = (e: Creature): void => {
  e.ai.think = 0;
};

/** A rope round their wrists: out of every fight, band and crew, led by `by`. */
export function bind(ctx: SimContext, e: Creature, by: Entity): void {
  const ai = e.ai;
  const band = ai.band ?? ai.bound?.band;
  const g = ctx.state.groups?.list.find((x) => x.id === band);
  // Someone on a road of their own (sim/rivalKeep.ts) is still that road's.
  if (!g || !ctx.content.groups[g.kind]?.lone) {
    if (g?.live) g.live = g.live.filter((id) => id !== e.id);
    delete ai.band;
  }
  for (const k of ['yielded', 'raid', 'trek', 'path', 'aim', 'terms', 'tend', 'routed', 'trail', 'heard', 'demand', 'speaks'] as const) delete ai[k];
  delete e.crew;
  ai.beaten = true;
  ai.target = null;
  ai.bound = { by: by.id, ...(band === undefined ? {} : { band }) };
  e.actor.crouch = false;
  e.actor.lastAttacker = null;
  dropSwag(ctx, e);
  wake(e);
  ctx.emit({ type: 'tied', entity: e.id, by: by.id, x: e.pos.x, y: e.pos.y, z: e.z });
}

/** Handed on to someone else, or tied to a post till `until`. */
export function handTo(ctx: SimContext, e: Creature, to: Entity, until?: number, place?: number): void {
  if (!e.ai.bound) return;
  e.ai.bound = { by: to.id, ...(e.ai.bound.band === undefined ? {} : { band: e.ai.bound.band }), ...(until === undefined ? {} : { held: true, until }) };
  if (place !== undefined) e.site = place;
  wake(e);
  if (until !== undefined) ctx.emit({ type: 'tied', entity: e.id, by: to.id, x: e.pos.x, y: e.pos.y, z: e.z });
}

/** The rope is off them. `cut`: taken from the watch's post by whoever `by` is, which that place minds. */
export function untie(ctx: SimContext, e: Creature, by: Entity, cut = false): void {
  const place = cut && e.ai.bound?.held ? e.site : undefined;
  delete e.ai.bound;
  delete e.site;
  delete e.crew;
  wake(e);
  ctx.emit({ type: 'tied', entity: e.id, by: by.id, loose: true, ...(place === undefined ? {} : { place }), x: e.pos.x, y: e.pos.y, z: e.z });
}

/** Untied and off into the wilds, away from `from`, done with raiding. */
export function letOff(ctx: SimContext, e: Creature, from: Entity): void {
  untie(ctx, e, from);
  quit(ctx, e, from);
}

/** What it was making off with falls at its feet. */
export function dropSwag(ctx: SimContext, e: Entity): boolean {
  const swag = e.ai?.swag;
  delete e.ai?.swag;
  const fall = [];
  for (const s of swag ?? []) {
    const n = Math.min(s.count, countItem(bagOf(e), s.id));
    if (n > 0 && removeItem(bagOf(e), s.id, n)) fall.push({ id: s.id, count: n });
  }
  if (fall.length) ctx.dropItems(e.pos.x - Math.cos(e.angle) * 0.5, e.pos.y - Math.sin(e.angle) * 0.5, e.z + 0.9, fall);
  return fall.length > 0;
}

/** Takes the stolen goods out of its bag, for the band's strongbox. */
export function unload(e: Entity, into: { id: string; count: number }[]): boolean {
  const swag = e.ai?.swag;
  if (!swag) return false;
  delete e.ai?.swag;
  for (const s of swag) {
    const n = Math.min(s.count, countItem(bagOf(e), s.id));
    if (n > 0 && removeItem(bagOf(e), s.id, n)) addItem(into, s.id, n);
  }
  return true;
}

/** The lived-in place whose people this spot is the business of. */
export function placeBy(ctx: SimContext, e: Entity): Location | undefined {
  return ctx.state.locations.find((l) => Math.hypot(l.pos.x - e.pos.x, l.pos.y - e.pos.y) < l.radius + ctx.content.rules.places.reach && livedIn(ctx.state, ctx.content, l));
}

/** The place's post nearest a spot. */
export function postOf(ctx: SimContext, l: Location, by: Entity): Entity | undefined {
  const d = (o: Entity): number => Math.hypot(o.pos.x - by.pos.x, o.pos.y - by.pos.y);
  return ctx.query.near(l.pos.x, l.pos.y, l.radius).filter((o) => !o.dead && !!thingDef(ctx.content, o.def).holds).sort((a, b) => d(a) - d(b) || a.id - b.id)[0];
}

/** Sends this guard to take them (already on its rope: to bring them in). */
export function sendFor(ctx: SimContext, g: Creature, who: Creature, l: Location, post: Entity): void {
  g.ai.tend = { job: 'seize', who: who.id, from: post.id, place: l.id, x: Math.floor(post.pos.x), y: Math.floor(post.pos.y), z: post.z, until: ctx.state.tick + 20 * 240 };
  g.ai.think = 0;
}
