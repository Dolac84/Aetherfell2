// What someone with a score does about it, by the clock: whom they want most, what they find out by asking in a town, where they go to wait, the camps they leave
import type { Entity, Group, Location, PlaceNote, Score, SimContext, SimState } from '../types';
import { ticksPerHour } from '../content';
import { wayOf } from './comings';
import { heatOf, lookOf, travellerNamed } from './scoreMarks';

/** The very person a lone group is: kept on its record far off, in the world when about. */
export function personOf(state: SimState, g: Group): Entity | undefined {
  if (g.person) return g.person;
  for (const id of g.live ?? []) {
    const e = state.entities.get(id);
    if (e && !e.dead && e.ai?.band === g.id && e.scores) return e;
  }
  return undefined;
}

/** The score they think of most: the one they most want settled, else the latest. */
export function topScore(ctx: SimContext, e: Entity): Score | undefined {
  return [...(e.scores ?? [])].sort((a, b) => heatOf(ctx, e, b) - heatOf(ctx, e, a) || (b.marks.at(-1)?.tick ?? 0) - (a.marks.at(-1)?.tick ?? 0))[0];
}

/** The scores they still mean to settle, worst first (none once their want has cooled, or while that traveller is not about). */
function open(ctx: SimContext, g: Group): Score[] {
  const e = personOf(ctx.state, g);
  if (!e || (g.needs.grudge ?? 0) < ctx.content.scores.cold) return [];
  return (e.scores ?? []).filter((s) => heatOf(ctx, e, s) > 0 && travellerNamed(ctx.state, s.with)).sort((a, b) => heatOf(ctx, e, b) - heatOf(ctx, e, a));
}

/** Whether there is anyone they would ask after. */
export const seeks = (ctx: SimContext, g: Group): boolean => open(ctx, g).length > 0;

/** The place they last heard a traveller they want was at (nobody told them: none). */
export function quarryAt(ctx: SimContext, g: Group): Location | undefined {
  for (const s of open(ctx, g)) if (s.heard) return ctx.state.locations[s.heard.place];
  return undefined;
}

/** Asking round a place: its folk know who they saw there themselves, and what word came in from the places near by. The newest is believed. */
export function askAround(ctx: SimContext, g: Group, at: Location): void {
  const { state, content } = ctx;
  const R = content.scores;
  const old = state.tick - R.stale * 24 * ticksPerHour(content);
  for (const s of open(ctx, g)) {
    // Folk who agreed to cover for the traveller name another place, or say they saw nobody.
    const c = state.ledger?.books[at.id]?.cover?.[s.with];
    if (c && c.until > state.tick && c.place !== undefined) {
      s.heard = { place: c.place, tick: state.tick };
      s.misled = at.id;
      continue;
    }
    let best = Math.max(old, s.heard?.tick ?? 0);
    for (const l of state.locations) {
      const seen = state.ledger?.books[l.id]?.seen?.[s.with];
      if (seen === undefined || seen <= best || Math.hypot(l.pos.x - at.pos.x, l.pos.y - at.pos.y) > R.word) continue;
      best = seen;
      s.heard = { place: l.id, tick: seen };
      delete s.misled;
    }
  }
}

/** Waiting for a traveller, what folk see of it goes by how they mean to come at them. */
export function wayNote(ctx: SimContext, g: Group): string | undefined {
  const e = ctx.content.journeys[g.journey]?.to === 'quarry' ? personOf(ctx.state, g) : undefined;
  const s = e && topScore(ctx, e);
  return s && ctx.content.scores.comings.ways[wayOf(ctx, e, s)]?.note;
}

/** What folk of a place make of them: who, how they looked, whom it is about, and where they camp if they camp there. */
export function traceOf(ctx: SimContext, g: Group): Pick<PlaceNote, 'who' | 'look' | 'whom' | 'at' | 'realm'> {
  const e = personOf(ctx.state, g);
  const s = e ? topScore(ctx, e) : undefined;
  if (!e || !s) return {};
  return { who: e.id, look: lookOf(ctx, e), whom: s.with, ...(ctx.content.journeys[g.journey]?.camps ? { at: { ...g.home }, realm: ctx.state.realm } : {}) };
}

/** Done where they were: wounds closed if they lay up, word acted on is spent, and a camp left is a cold one. */
export function moveOn(ctx: SimContext, g: Group): void {
  const { state, content } = ctx;
  const def = content.groups[g.kind];
  const j = content.journeys[g.journey];
  const e = personOf(state, g);
  if (!def?.lone || !j || !e) return;
  if (j.heals) {
    e.hp = e.maxHp;
    delete e.limbHarm;
  }
  if (j.to === 'quarry') {
    for (const s of e.scores ?? []) {
      if (s.heard?.place !== g.target) continue;
      delete s.heard;
      // Nobody came: they were lied to, and they know who by.
      if (s.misled !== undefined && state.tick - (s.met ?? 0) > g.end - g.start) s.marks.push({ what: content.scores.misled, tick: state.tick, day: state.weather.day, place: state.locations[s.misled]?.name ?? '' });
      delete s.misled;
    }
  }
  if (g.stage === 'there' && (j.to === 'home' || j.camps)) {
    (g.camps ??= []).push({ x: g.home.x, y: g.home.y, tick: state.tick });
    if (g.camps.length > content.scores.camps) g.camps.shift();
  }
}

/** Nothing left between them and anyone (no want of settling, no thanks owed, nothing of a traveller's on them) for long enough: they go out of the story. */
export function doneWith(ctx: SimContext, g: Group): boolean {
  const { state, content } = ctx;
  const e = personOf(state, g);
  if (!e) return !g.live;
  // Someone with a home of their own goes back to it as soon as they let it go.
  if (e.npc) return !g.live && (g.needs.grudge ?? 0) < content.scores.cold;
  const since = state.tick - content.scores.forget * 24 * ticksPerHour(content);
  return !g.live && (g.needs.grudge ?? 0) < content.scores.cold && (e.scores ?? []).every((s) => s.marks.every((m) => m.tick < since && !m.item && (content.scores.marks[m.what]?.heat ?? 0) >= 0));
}
