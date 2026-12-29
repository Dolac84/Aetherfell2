// Giving someone what they can use, out of your hand into theirs: they eat it, wear it, hold it, and think of you for it (rules.gifts); and folk who like you do the same for you
import { handle, holdOf } from '../handling';
import type { DialogueOption, Entity, GiftDef, ItemId, SimContext, SimState } from '../../types';
import { TICK_RATE, addItem, bagOf, countItem, removeItem } from '../../types';
import { bodyOf, fillText, isYoung, itemDef, sway, thingDef, wardOf } from '../../content';
import { bookHere } from '../homes';
import { kinOf } from '../kin';
import { act } from '../acting';
import { putOn } from '../rpg/gearHandling';
import { isFood } from '../stores';
import { takeInHand } from '../ai/chores';
import { well } from './goodDeeds';

const needOf = (e: Entity, need: string): number => e.actor?.sheet.needs?.[need] ?? 0;

/** How pressing the need is that this would ease most (-1: it eases none). */
function eases(ctx: SimContext, e: Entity, id: ItemId): number {
  let most = -1;
  for (const f of itemDef(ctx.content, id)?.use ?? []) if (f.type === 'sate') most = Math.max(most, needOf(e, f.need));
  return most;
}

/** Does it keep the cold off better than what they have on there? */
function warmer(ctx: SimContext, e: Entity, id: ItemId): boolean {
  const a = itemDef(ctx.content, id)?.armour;
  if (!a || !thingDef(ctx.content, e.def).wears?.includes(a.region)) return false;
  const on = e.worn?.[a.region];
  return (a.resist.cold ?? 1) < (on ? (itemDef(ctx.content, on)?.armour?.resist.cold ?? 1) : 1);
}

function fits(ctx: SimContext, e: Entity, id: ItemId, row: GiftDef): boolean {
  const def = itemDef(ctx.content, id);
  if (!def) return false;
  if (row.coin !== undefined) return id === ctx.content.rules.currency && needOf(e, 'coin') >= (row.short ?? 0);
  if (row.eases !== undefined) return isFood(ctx.content, id) && eases(ctx, e, id) >= row.eases;
  if (row.heals !== undefined) return e.hp < e.maxHp * row.heals && !!def.use?.some((f) => f.type === 'heal');
  if (row.warmth !== undefined) return needOf(e, ctx.content.rules.travel.chill.need) >= row.warmth && warmer(ctx, e, id);
  return !!row.tag && !!def.tags?.includes(row.tag) && (!row.young || isYoung(e));
}

const rowFor = (ctx: SimContext, e: Entity, id: ItemId): GiftDef | undefined => ctx.content.rules.gifts.rows.find((r) => fits(ctx, e, id, r));

/** What of yours they could do with, the most needed first. */
export function giftsFor(ctx: SimContext, e: Entity, pl: Entity): DialogueOption[] {
  const G = ctx.content.rules.gifts;
  const list = bagOf(pl).map((s) => ({ s, row: rowFor(ctx, e, s.id) })).filter((o) => !!o.row && o.s.count >= (o.row.coin ?? 1));
  list.sort((a, b) => G.rows.indexOf(a.row!) - G.rows.indexOf(b.row!));
  return list.slice(0, G.most).map(({ s, row }) => ({ label: fillText(ctx.content.talk.gifts.give, { item: `${row?.coin ? `${row.coin} ` : ''}${itemDef(ctx.content, s.id)?.name.toLowerCase() ?? s.id}` }), action: 'give', arg: s.id }));
}

export const canGive = (ctx: SimContext, e: Entity, pl: Entity): boolean => bagOf(pl).some((s) => !!rowFor(ctx, e, s.id));

/** Gifts warm one person only so much in a day (the trade box's overpaying counts to the same). */
function warm(ctx: SimContext, e: Entity, pl: Entity, by: number): void {
  if (!e.ai) return;
  const { day } = ctx.state.weather;
  const had = e.ai.given?.day === day ? e.ai.given : (e.ai.given = { day, by: {} });
  const got = had.by[pl.id] ?? 0;
  const more = Math.min(by * (wardOf(ctx.content, e)?.thanks ?? 1), Math.max(0, ctx.content.rules.gifts.day - got));
  had.by[pl.id] = got + more;
  sway(ctx.state.factions, ctx.content.rules.people.remember, e, pl, more);
}

/** What they do with it once the hands have parted. */
const NEXT = new WeakMap<SimState, { id: number; at: number; item: ItemId; does: GiftDef['does']; stance: string; secs: number }[]>();

function handOver(ctx: SimContext, from: Entity, to: Entity, id: ItemId, n: number): boolean {
  if (countItem(bagOf(from), id) < n || !removeItem(bagOf(from), id, n)) return false;
  addItem(bagOf(to), id, n);
  from.angle = from.player ? from.angle : Math.atan2(to.pos.y - from.pos.y, to.pos.x - from.pos.x);
  if (!to.player) to.angle = Math.atan2(from.pos.y - to.pos.y, from.pos.x - to.pos.x);
  handle(ctx, from, 'give', holdOf(from, to, bodyOf(ctx.content, ctx.state.tick, to), 0.6), { item: id });
  act(ctx.state, from, 'offer', 1.2);
  act(ctx.state, to, 'offer', 1.2);
  ctx.emit({ type: 'dealt', a: from.id, b: to.id, coin: id === ctx.content.rules.currency, x: to.pos.x, y: to.pos.y, z: to.z });
  return true;
}

/** Given: it changes hands, and they do with it what anyone would. What they say, or null if it was not theirs to want. */
export function giveTo(ctx: SimContext, e: Entity, pl: Entity, id: ItemId): string | null {
  const { state, content } = ctx;
  const row = rowFor(ctx, e, id);
  if (!row || !e.actor || !e.ai || !handOver(ctx, pl, e, id, row.coin ?? 1)) return null;
  const T = content.talk.gifts;
  // Flowers, to someone who has just lost one of theirs.
  const grieves = row.key === 'posy' && !!kinOf(state, content, e)?.of?.length && mourns(ctx, e);
  const list = NEXT.get(state) ?? [];
  NEXT.set(state, list);
  list.push({ id: e.id, at: state.tick + Math.round(1.2 * TICK_RATE), item: id, does: row.does, stance: grieves ? 'mourn' : row.stance, secs: row.secs });
  delete e.ai.path;
  e.ai.mode = 'idle';
  e.ai.goal = null;
  e.ai.think = Math.round((row.secs + 1.5) * TICK_RATE);
  if (e.npc) e.npc.dealt = true;
  warm(ctx, e, pl, row.warms * (grieves ? 2 : 1));
  if (row.good) well(ctx, pl, 'gave', e.pos, 1, e);
  const lines = T[grieves ? 'grief' : row.key];
  return lines[ctx.rng.int(lines.length)] ?? '';
}

/** One of their family lies in a grave still fresh. */
function mourns(ctx: SimContext, e: Entity): boolean {
  const l = e.npc && ctx.state.locations[e.npc.locationId];
  const last = e.npc?.name.split(' ').pop();
  return !!l && !!bookHere(ctx.state, ctx.content, l).plots?.some((g) => g.day > 0 && ctx.state.weather.day - g.day < ctx.content.rules.graves.every && g.name.split(' ').pop() === last);
}

export function giveStep(ctx: SimContext): void {
  const list = NEXT.get(ctx.state);
  if (!list?.length) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const n = list[i]!;
    if (ctx.state.tick < n.at) continue;
    list.splice(i, 1);
    const e = ctx.state.entities.get(n.id);
    if (!e?.actor || e.dead || e.ai?.asleep) continue;
    if (n.does === 'use') {
      // Taking a bite has its own stance: they settle down to the rest of it a moment after.
      e.actor.wantUse = n.item;
      list.push({ ...n, does: 'keep', at: ctx.state.tick + 3 });
      continue;
    }
    if (n.does === 'wear') putOn(ctx, e, n.item);
    else if (n.does === 'hold') takeInHand(ctx, e, n.item);
    delete e.actor.act;
    act(ctx.state, e, n.stance, n.secs);
  }
}

/** You come to them starving and they are fond of you: they share their own, once a day. */
export function treat(ctx: SimContext, e: Entity, pl: Entity, liking: number): string {
  const R = ctx.content.rules.gifts.treat;
  const { day } = ctx.state.weather;
  if (!e.ai || !e.npc || isYoung(e) || needOf(pl, 'hunger') < R.hunger || liking < R.liked || e.ai.treated === day || bagOf(pl).some((s) => isFood(ctx.content, s.id))) return '';
  const mine = bagOf(e).filter((s) => isFood(ctx.content, s.id));
  if (mine.reduce((n, s) => n + s.count, 0) < 2 || !mine[0] || !handOver(ctx, e, pl, mine[0].id, 1)) return '';
  e.ai.treated = day;
  ctx.emit({ type: 'pickup', player: pl.id, item: mine[0].id, count: 1 });
  const T = ctx.content.talk.gifts.treat;
  return T[ctx.rng.int(T.length)] ?? '';
}
