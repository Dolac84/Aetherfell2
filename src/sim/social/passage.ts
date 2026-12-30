// Paid passage: a travelling group that takes fares (GroupDef.fare) carries a traveller to the place its leg is bound for
import type { DialogueOption, Entity, Group, SimContext, Vec2 } from '../../types';
import { addItem, bagOf, removeItem } from '../../types';
import { fillText } from '../../content';
import { choose } from '../groupChoice';

/** The group this person travels with: a ground band by its id, a ship's crew by their ship. */
export function groupOf(ctx: SimContext, npc: Entity): Group | undefined {
  const list = ctx.state.groups?.list ?? [];
  const band = npc.ai?.band;
  if (band !== undefined) return list.find((g) => g.id === band && !g.lost);
  const craft = npc.crew?.craft;
  return craft !== undefined ? list.find((g) => !g.lost && g.live?.[0] === craft) : undefined;
}

/** Where it goes next and from where: the leg it is on, or (stopped) the next one, chosen now and kept (`ahead`). */
function boundFor(ctx: SimContext, g: Group, at: Vec2): number | undefined {
  if (g.stage === 'out') return g.target;
  g.ahead ??= choose(ctx, g, at);
  return g.ahead.target;
}

interface Offer {
  g: Group;
  to: number;
  fee: number;
}

function offerFrom(ctx: SimContext, npc: Entity, pl: Entity): Offer | null {
  const g = groupOf(ctx, npc);
  const fare = g ? ctx.content.groups[g.kind]?.fare : undefined;
  if (!g || fare === undefined) return null;
  const to = boundFor(ctx, g, { x: npc.pos.x, y: npc.pos.y });
  const loc = to !== undefined ? ctx.state.locations[to] : undefined;
  if (to === undefined || !loc) return null;
  const d = Math.hypot(loc.pos.x - pl.pos.x, loc.pos.y - pl.pos.y);
  // Already there: nothing to sell.
  if (d < loc.radius) return null;
  return { g, to, fee: Math.max(1, Math.round((d / 1000) * fare)) };
}

export function passageOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const o = offerFrom(ctx, npc, pl);
  const loc = o ? ctx.state.locations[o.to] : undefined;
  return o && loc ? [{ label: fillText(ctx.content.talk.passage.offer, { place: loc.name, fee: o.fee }), action: 'passage' }] : [];
}

/**
 * Pays the fare: the silver goes into this person's own bag (theirs to spend, or to lose to a robber), it eases the
 * group's want of coin, and the traveller is on its list: it waits for them at the stop and tells them when they are there.
 */
export function passageChoice(ctx: SimContext, npc: Entity, pl: Entity): string {
  const words = ctx.content.talk.passage;
  const o = offerFrom(ctx, npc, pl);
  const key = pl.player?.peerId;
  if (!o || !key) return '';
  const place = ctx.state.locations[o.to]?.name ?? '';
  if (o.g.fares?.some((f) => f.by === key && f.to === o.to)) return fillText(words.booked, { place });
  const coin = ctx.content.rules.currency;
  if (!removeItem(bagOf(pl), coin, o.fee)) return fillText(words.broke, { place, fee: o.fee });
  addItem(bagOf(npc), coin, o.fee);
  (o.g.fares ??= []).push({ by: key, to: o.to });
  if ('coin' in o.g.needs) o.g.needs.coin = Math.max(0, (o.g.needs.coin ?? 0) - o.fee * ctx.content.rules.groups.fares.ease);
  const { state } = ctx;
  state.journal.push({ tick: state.tick, day: state.weather.day, text: `Paid ${o.fee} silver for passage to ${place} with ${o.g.name}.` });
  return fillText(words.paid, { place, fee: o.fee });
}

/** What one of a travelling group says first: who they are, and where they are bound if they know. */
export function travellerGreeting(ctx: SimContext, npc: Entity): string {
  const g = groupOf(ctx, npc);
  if (!g) return '';
  const to = boundFor(ctx, g, { x: npc.pos.x, y: npc.pos.y });
  const place = to !== undefined ? ctx.state.locations[to]?.name : undefined;
  return fillText(place ? ctx.content.talk.passage.greet : ctx.content.talk.passage.idle, { name: g.name, place: place ?? '' });
}
