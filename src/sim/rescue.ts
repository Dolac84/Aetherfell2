// A traveller struck down is helped up: whoever is near and means well runs over and lifts them, or finds them and brings them in; what they are owed for it, and the scar it leaves
import type { DamageKind, Entity, SimContext } from '../types';
import { addItem, bagOf, countItem, removeItem } from '../types';
import { feelingOf, fillText, isYoung, ticksPerHour } from '../content';
import { act } from './acting';

const nameOf = (e: Entity): string => e.npc?.name ?? e.player?.name ?? e.called ?? 'someone';

/** Back on their feet, by whoever's hand: patched up (no fire or bleeding left to put them straight back down), but what was cut off stays off till a healer grows it back. */
export function raiseUp(ctx: SimContext, e: Entity, share: number): void {
  if (e.player) e.player.downed = 0;
  for (const [r, d] of Object.entries(ctx.content.gear.regions)) if (d.limb?.fatal && e.severed) delete e.severed[r];
  if (e.severed && Object.keys(e.severed).length === 0) delete e.severed;
  e.hp = Math.round(e.maxHp * share);
  e.invuln = 40;
  e.status = {};
}

/** The blow that put a traveller down stays on them, one mark to a part of the body. */
export function scarred(ctx: SimContext, e: Entity, part: string, harm: DamageKind, src: Entity | undefined): void {
  const p = e.player;
  if (!p || !ctx.content.scores.scars[harm]) return;
  p.scars = [...(p.scars ?? []).filter((s) => s.part !== part), { part, harm, day: ctx.state.weather.day, ...(src ? { by: src.npc?.name ?? src.player?.name ?? src.called ?? `a ${ctx.content.things[src.def]?.name ?? 'stranger'}` } : {}) }];
}

/** Someone who would, could and may go to them: on their feet, grown, in no fight, and with nothing against them. */
function willing(ctx: SimContext, o: Entity, e: Entity): boolean {
  const ai = o.ai;
  if (!ai || !o.npc || o.dead || ai.asleep || ai.raid || ai.yielded || isYoung(o)) return false;
  if (ai.mode === 'attack' || ai.mode === 'chase' || ai.mode === 'flee') return false;
  return feelingOf(ctx.state.factions, o, e) > ctx.content.rules.after.rescue.least;
}

/** Once every `rescue.every` ticks: the fallen get someone sent to them; the woken meet who brought them in; the owed grow tired of waiting. */
export function rescues(ctx: SimContext): void {
  const { state, content } = ctx;
  const R = content.rules.after.rescue;
  if (state.tick % R.every !== 0) return;
  for (const id of Object.values(state.players)) {
    const e = state.entities.get(id);
    const p = e?.player;
    if (!e || !p) continue;
    if (p.downed > 0) {
      call(ctx, e);
      continue;
    }
    const s = p.saved;
    if (!s || s.paid) continue;
    if (s.name === undefined) meetFinder(ctx, e);
    else if (state.tick - s.at > R.days * 24 * ticksPerHour(content)) {
      const o = state.entities.get(s.id ?? -1);
      if (o) feel(o, e, -R.cools, ctx);
      state.queues.places.push({ place: s.place, what: 'thankless', by: p.name, got: s.name });
      s.paid = true;
    }
  }
}

function call(ctx: SimContext, e: Entity): void {
  const R = ctx.content.rules.after.rescue;
  let best: Entity | undefined;
  let bd = Infinity;
  for (const o of ctx.query.near(e.pos.x, e.pos.y, R.hear)) {
    if (o.ai?.tend?.job === 'rescue' && o.ai.tend.who === e.id && !o.dead) return;
    const d = Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y);
    if (d < bd && Math.abs(o.z - e.z) < 6 && willing(ctx, o, e)) [best, bd] = [o, d];
  }
  if (best) send(ctx, best, e);
}

function send(ctx: SimContext, o: Entity, e: Entity): void {
  if (!o.ai) return;
  o.ai.tend = { job: 'rescue', who: e.id, place: o.npc?.locationId ?? -1, x: e.pos.x, y: e.pos.y, z: e.z, until: ctx.state.tick + ctx.content.rules.after.rescue.lasts };
  o.ai.think = 0;
}

/** Woken in a town with nobody told of it yet: one of its people comes over and says it was them. */
function meetFinder(ctx: SimContext, e: Entity): void {
  const s = e.player?.saved;
  if (!s) return;
  let best: Entity | undefined;
  let bd = Infinity;
  for (const o of ctx.query.near(e.pos.x, e.pos.y, ctx.content.rules.after.rescue.hear)) {
    const d = Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y);
    if (o.npc?.locationId === s.place && d < bd && willing(ctx, o, e)) [best, bd] = [o, d];
  }
  if (!best) return;
  owes(ctx, e, best);
  send(ctx, best, e);
}

function owes(ctx: SimContext, e: Entity, o: Entity): void {
  if (e.player) e.player.saved = { place: o.npc?.locationId ?? -1, id: o.id, name: nameOf(o), at: ctx.state.tick };
}

/** At their side (sim/ai/tending.ts brings them there): kneels and gets the fallen up, or tells the woken who found them. True once it is done. */
export function helpUp(ctx: SimContext, me: Entity, e: Entity): boolean {
  const { state, content } = ctx;
  const R = content.rules.after.rescue;
  const W = content.talk.after.rescue;
  const t = me.ai?.tend;
  const say = (lines: readonly string[]): void => ctx.emit({ type: 'say', speaker: me.id, text: fillText(lines[me.id % lines.length] ?? '', { name: nameOf(e) }) });
  me.angle = Math.atan2(e.pos.y - me.pos.y, e.pos.x - me.pos.x);
  if (!t || !e.player) return true;
  if (!e.player.downed) {
    if (e.player.saved?.id === me.id && !e.player.saved.paid) say(W.found);
    return true;
  }
  if (t.at === undefined) {
    t.at = state.tick;
    say(W.lift);
  }
  act(state, me, 'uplift', 1);
  // While hands are on them they do not slip away.
  e.player.downed = Math.max(e.player.downed, R.lift);
  if (state.tick - t.at < R.lift) return false;
  raiseUp(ctx, e, R.hp);
  // One in their pay did what they are paid for.
  if (me.npc?.hired) delete e.player.saved;
  else owes(ctx, e, me);
  ctx.emit({ type: 'notice', player: e.id, text: `${nameOf(me)} pulled you back to your feet.` });
  ctx.emit({ type: 'journal', text: `${nameOf(me)} pulled ${e.player.name} back to their feet.` });
  say(W.up);
  return true;
}

/** What this one is still owed by them, in silver; 0: nothing. */
export function thanksOwed(ctx: SimContext, npc: Entity, pl: Entity): number {
  const s = pl.player?.saved;
  return s && !s.paid && s.name === npc.npc?.name && s.place === (npc.npc?.locationId ?? -1) ? ctx.content.rules.after.rescue.thanks : 0;
}

/** Thanked with silver, or with goods given over the price in the trade box (`worth`): liked for it, and it is told. */
export function giveThanks(ctx: SimContext, npc: Entity, pl: Entity, worth?: number): string {
  const T = ctx.content.talk.saved;
  const coin = ctx.content.rules.currency;
  const fee = thanksOwed(ctx, npc, pl);
  const s = pl.player?.saved;
  if (!fee || !s || !pl.player || (worth !== undefined && worth < fee)) return '';
  if (worth === undefined) {
    if (countItem(bagOf(pl), coin) < fee) return T.broke;
    removeItem(bagOf(pl), coin, fee);
    if (npc.actor) addItem(npc.actor.inventory, coin, fee);
  }
  s.paid = true;
  feel(npc, pl, ctx.content.rules.after.rescue.warms, ctx);
  ctx.state.queues.places.push({ place: s.place, what: 'thanked', by: pl.player.name, got: nameOf(npc) });
  return T.paid;
}

function feel(o: Entity, e: Entity, by: number, ctx: SimContext): void {
  if (o.ai) (o.ai.feels ??= {})[e.id] = Math.max(-1, Math.min(1, feelingOf(ctx.state.factions, o, e) + by));
}
