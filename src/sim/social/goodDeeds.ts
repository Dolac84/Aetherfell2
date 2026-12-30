// Good deeds: what a traveller does for a place while its folk look on, thanked aloud, clapped and written in its record.
// The mirror of the law (law.ts): one row a deed in `rules.good`, its record in content/places.ts, its words in `talk.good`.
import type { Entity, SimContext, SimState } from '../../types';
import { GROUND_Z } from '../../types';
import { sway, thingDef, wardOf } from '../../content';
import { mournersTo } from '../gathering';
import { graveOf, layGrave } from '../graves';
import { foodIn, isFood, storesOf } from '../stores';
import { act } from '../acting';
import { behind } from '../behind';
import { bookHere, booksHere, livedIn } from '../homes';
import { seenBy } from '../witness';
import { deed, remember } from './news';

/** How near where they fell a grave may be dug (m). */
const GRAVE = 6;

/** How many times each traveller has done each deed at each place today (enough of them make it worth telling, once). */
const TALLY = new WeakMap<SimState, Map<string, number>>();

/** Host only; costs nothing on a step where nobody did anything. */
export function goodStep(ctx: SimContext): void {
  for (const ev of ctx.heard) {
    if (ev.type === 'doused') good(ctx, ev.by, 'quenched', ev);
    else if (ev.type === 'returned') {
      const l = ctx.state.locations[ev.place];
      if (l && isFood(ctx.content, ev.item) && hungry(ctx, l.id, ev.count)) good(ctx, ev.entity, 'fed', ev, ev.count);
    } else if (ev.type === 'placed') good(ctx, ev.entity, 'rebuilt', ev, stoodUp(ctx, ev));
    else if (ev.type === 'tileBroken' && (ev.z ?? GROUND_Z) === GROUND_Z && ctx.content.tiles[ev.tile]?.yield?.tool === 'dig') {
      if (ev.by !== undefined && ctx.state.entities.get(ev.by)?.player && laidToRest(ctx, ev.x, ev.y)) good(ctx, ev.by, 'buried', ev);
    }
  }
}

function good(ctx: SimContext, by: number | undefined, did: string, at: { x: number; y: number }, n = 1): void {
  const doer = behind(ctx, by);
  if (n > 0 && doer?.player && !doer.dead) well(ctx, doer, did, at, n);
}

/** Before this much was brought, was there less than a meal a head in a place's stores? */
function hungry(ctx: SimContext, place: number, brought: number): boolean {
  let food = -brought;
  for (const s of storesOf(ctx.state, ctx.content, place)) food += foodIn(ctx.content, s.stored ?? []);
  let heads = 0;
  for (const e of ctx.state.entities.values()) if (e.npc?.locationId === place && e.site !== undefined && !e.dead) heads++;
  return food < heads;
}

/** Broken or burnt spots of a place's buildings close by that stand again now: taken off its list; how many. */
function stoodUp(ctx: SimContext, at: { x: number; y: number }): number {
  let n = 0;
  for (const [, b] of booksHere(ctx.state, ctx.content)) {
    const s = b.burnt ?? [];
    for (let i = s.length - 5; i >= 0; i -= 5) {
      const [x = 0, y = 0, z = 0, , tile = 0] = s.slice(i, i + 5);
      if (z === GROUND_Z || ctx.content.tiles[tile]?.later || Math.hypot(x + 0.5 - at.x, y + 0.5 - at.y) > 3 || !ctx.matter.solid(x, y, z)) continue;
      s.splice(i, 5);
      n++;
    }
  }
  return n;
}

/** Ground dug beside where one of a place's own fell: that is their grave, and whoever is near comes to stand by it. */
function laidToRest(ctx: SimContext, x: number, y: number): boolean {
  const { state } = ctx;
  for (const [place, b] of booksHere(state, ctx.content)) {
    const d = b.dead?.find((o) => Math.hypot(o.x - x, o.y - y) <= GRAVE);
    if (!d) continue;
    layGrave(ctx, x, y, graveOf(ctx, b, d.name));
    const sent = d.by !== undefined ? state.entities.get(d.by)?.ai : undefined;
    if (sent?.tend?.job === 'bury') delete sent.tend;
    b.dead = b.dead?.filter((o) => o !== d);
    state.queues.places.push({ place, what: 'buried', by: d.name });
    mournersTo(ctx, place, d.name, x, y);
    return true;
  }
  return false;
}

/** A good deed done: counted, and thanked once there is enough of it. `whom`: whom it was done for (else whoever saw). */
export function well(ctx: SimContext, doer: Entity, did: string, at: { x: number; y: number; z?: number }, much: number, whom?: Entity): void {
  const { state, content } = ctx;
  const row = content.rules.good[did];
  const name = doer.player?.name;
  if (!row || name === undefined) return;
  const loc = state.locations.find((l) => Math.hypot(l.pos.x - at.x, l.pos.y - at.y) < l.radius + content.rules.places.reach && livedIn(state, content, l));
  if (!loc) return;
  const day = state.weather.day;
  const today = (what: string): boolean => bookHere(state, content, loc).log.some((e) => e.by === name && e.day === day && e.what === what);
  let tally = TALLY.get(state);
  if (!tally) TALLY.set(state, (tally = new Map()));
  const key = `${name}:${did}:${loc.id}:${day}`;
  const n = (tally.get(key) ?? 0) + much;
  tally.set(key, n);
  // Enough of it, once a day, and never for mending what they did themselves.
  if (n < row.times || today(row.record) || (row.unless !== undefined && today(row.unless))) return;
  const folk = content.rules.factions.folk;
  const w = seenBy(ctx, doer.pos.x, doer.pos.y, doer.z, doer, folk);
  if (!w) return;
  tally.set(key, -Infinity);
  const lines = content.talk.good[did] ?? [];
  if (lines.length) ctx.emit({ type: 'say', speaker: w.id, text: lines[ctx.rng.int(lines.length)] ?? '' });
  remember(ctx, w, deed(ctx, did, doer, whom ?? w));
  for (const o of ctx.query.near(doer.pos.x, doer.pos.y, row.near)) {
    if (!o.npc || o.dead || o.faction !== folk || !o.ai || !thingDef(content, o.def).talk) continue;
    sway(state.factions, content.rules.people.remember, o, doer, row.warms * (wardOf(content, o)?.thanks ?? 1));
    o.angle = Math.atan2(doer.pos.y - o.pos.y, doer.pos.x - o.pos.x);
    act(state, o, row.stance, row.secs);
  }
  state.queues.places.push({ place: loc.id, what: row.record, by: name });
}
