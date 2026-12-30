// The bond of someone who walks with a traveller: how it is made and undone, what that traveller's deeds do to it, and the stages it goes through
import type { Cause, Entity, HandStage, News, SimContext } from '../../types';
import { fillText, isFollower, sway, thingDef } from '../../content';
import { homeBook } from '../homes';
import { bondOf, related } from '../kin';
import { journal } from '../scoreMarks';
import { causeOf, feels, isHandOf, leaderOf, weigh, wordsFor } from '../stances';
import { dice } from './barks';

export const handName = (ctx: SimContext, e: Entity): string => e.npc?.name ?? e.called ?? thingDef(ctx.content, e.def).name;

const pick = (ctx: SimContext, e: Entity, l: readonly string[]): string => l[Math.floor(dice(ctx.state.tick, e.id, 57) * l.length)] ?? '';

export function sayTo(ctx: SimContext, e: Entity, pl: Entity, lines: readonly string[], more: Record<string, string | number> = {}): void {
  ctx.emit({ type: 'say', speaker: e.id, text: wordsFor(pick(ctx, e, lines), pl, e.bond?.why, more) });
}

/** A line about a hand and why they feel as they do ({name}, {why}). */
export function tellOf(ctx: SimContext, e: Entity, line: string, why: Cause | undefined): string {
  return fillText(line, { name: handName(ctx, e), why: wordsFor(ctx.content.stances.causes[why?.id ?? 'plain'].note, undefined, why) });
}

/** They throw in their lot with this traveller: on their side from now on, and theirs to lose. */
export function bindTo(ctx: SimContext, e: Entity, pl: Entity): void {
  const { content, state } = ctx;
  const S = content.stances;
  if (!e.ai || !pl.player) return;
  const was = Math.max(S.rows.sworn.from ?? 0, feels(ctx, e, pl));
  e.bond = { to: pl.player.peerId, from: e.faction, since: state.weather.day, stage: 'sworn' };
  e.faction = pl.faction;
  (e.ai.feels ??= {})[pl.id] = Math.min(Math.max(S.hands.most, was), was + S.hands.joined);
  Object.assign(e.ai, { mode: 'idle', think: 0 });
  delete e.ai.path;
  delete e.ai.aim;
}

/** Their own again: back on the side they came from. */
export function unbind(ctx: SimContext, e: Entity): void {
  e.faction = e.bond?.from ?? (e.npc ? ctx.content.rules.factions.folk : (thingDef(ctx.content, e.def).faction ?? ctx.content.rules.factions.default));
  delete e.bond;
}

export const move = (ctx: SimContext, e: Entity, pl: Entity, by: number): void => sway(ctx.state.factions, ctx.content.rules.people.remember, e, pl, by);

/** Settles which stage their feeling puts them at, and lets it be known when that changes. */
export function restage(ctx: SimContext, e: Entity, pl: Entity, to?: HandStage): void {
  const { content, state } = ctx;
  const { rows, hands: H } = content.stances;
  const b = e.bond;
  if (!b || !e.ai) return;
  const f = feels(ctx, e, pl);
  const stage: HandStage = to ?? (f >= (rows.sworn.from ?? 0) ? 'sworn' : b.stage === 'cowed' ? 'cowed' : f >= (rows.shaken.from ?? 0) ? 'shaken' : 'torn');
  if (stage === b.stage) return;
  b.stage = stage;
  Object.assign(e.ai, { think: 0, target: null, goal: null });
  const text = tellOf(ctx, e, H.told[stage], b.why);
  if (stage === 'torn') journal(ctx, text, 'torn');
  else ctx.emit({ type: 'notice', player: pl.id, text });
  delete b.torn;
  delete b.said;
  if (stage === 'torn' || stage === 'cowed') b.torn = state.tick;
  if (stage !== 'sworn') return;
  delete b.why;
  sayTo(ctx, e, pl, H.eased);
}

/** What a deed of their traveller's does to them, when it is news to them: warmed by a foe brought down, else as much put out as they mind who it was done to (`share` of it, only told of it). */
export function judge(ctx: SimContext, e: Entity, n: News, share = 1): void {
  const pl = ctx.state.entities.get(n.doer);
  const b = e.bond;
  if (!b || !pl?.player || !isHandOf(ctx, e, pl)) return;
  const S = ctx.content.stances;
  const H = S.hands;
  let w = weigh(ctx, e, n) * share;
  if (w < 0) {
    const now = feels(ctx, e, pl);
    if (now < H.most) move(ctx, e, pl, Math.min(H.most - now, -w * H.fought));
    if (b.stage === 'sworn' && dice(ctx.state.tick, e.id, 58) < H.cheer) sayTo(ctx, e, pl, H.cheers);
    return restage(ctx, e, pl);
  }
  if (w === 0) return;
  const v = ctx.state.entities.get(n.whom)?.npc;
  if (e.npc && v?.locationId === e.npc.locationId && !v.realm && !e.npc.realm) {
    w *= H.town;
    const book = homeBook(ctx.state, ctx.content, e);
    const [a, z] = [e.npc.seat, v.seat];
    if (book && a !== undefined && z !== undefined && (related(book, a, z) || bondOf(book, a, z)?.wed)) w *= H.kin;
  }
  // The side they turned their back on for you.
  if (b.from !== ctx.content.rules.factions.folk && n.whomSide === b.from) w *= H.turned;
  if (w >= H.speaks && b.vow !== undefined) {
    w *= H.broken;
    b.broke = true;
  }
  if (w >= H.speaks) {
    b.why = causeOf(ctx, e, n);
    delete b.tried;
  } else b.why ??= causeOf(ctx, e, n);
  move(ctx, e, pl, -w);
  restage(ctx, e, pl);
  if (w >= H.speaks && b.stage !== 'torn') sayTo(ctx, e, pl, S.causes[b.why.id].doubt);
}

/** Someone who follows without a word of whose hand they are (from an older world) is their hirer's, or the nearest traveller's. */
export function tieUp(ctx: SimContext, e: Entity): void {
  const { state, content } = ctx;
  if (!e.ai || e.bond || !isFollower(content, e)) return;
  let to = e.npc?.hired?.by;
  let near = Infinity;
  if (to === undefined) for (const [key, id] of Object.entries(state.players)) {
    const p = state.entities.get(id);
    const d = p ? Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) : Infinity;
    if (d < near) [to, near] = [key, d];
  }
  if (to === undefined) return;
  e.bond = { to, from: e.npc ? content.rules.factions.folk : (thingDef(content, e.def).faction ?? content.rules.factions.default), since: state.weather.day, stage: 'sworn' };
  const pl = leaderOf(ctx, e);
  if (pl && e.ai.feels?.[pl.id] === undefined) (e.ai.feels ??= {})[pl.id] = content.stances.forgive;
  if (pl) restage(ctx, e, pl);
}
