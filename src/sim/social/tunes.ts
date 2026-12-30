// Tunes: anyone with an instrument in hand and playing (a troupe at work, a traveller) heartens whoever listens, earns their coin, and players can be paid to sing of a traveller's deed
import type { DialogueOption, Entity, Group, SimContext, SimSystem } from '../../types';
import { addItem, bagOf, countItem, removeItem } from '../../types';
import { feelingOf, fillText, isDisabled, itemDef, sway } from '../../content';
import { addStatus } from '../effects/entityEffects';
import { emptyHand } from '../ai/chores';
import { hold } from '../rpg/gearHandling';
import { drawCrowd, hears } from '../stage';
import { groupOf } from './passage';

const plays = (ctx: SimContext, id: string | null | undefined): boolean => !!id && !!itemDef(ctx.content, id)?.plays;

/** A troupe's member takes up the instrument on the stage, and puts it by after. */
function atWork(ctx: SimContext, e: Entity): void {
  const a = e.actor;
  const t = e.ai?.tend;
  if (!a || (e.ai?.band === undefined && !a.playing)) return;
  const on = t?.job === 'perform' && Math.hypot(t.x - e.pos.x, t.y - e.pos.y) < 1.5 && Math.hypot(e.vel.x, e.vel.y) < 0.3;
  if (on && !plays(ctx, a.weapon)) {
    const id = bagOf(e).find((s) => plays(ctx, s.id))?.id;
    if (id) hold(ctx, e, id);
  }
  if (on && plays(ctx, a.weapon)) a.playing = true;
  else delete a.playing;
  if (t?.job !== 'perform' && plays(ctx, a.weapon)) emptyHand(ctx, e);
}

/** One phrase played: heard as far as it carries, and everyone awake in the same room is the better for it. */
function phrase(ctx: SimContext, e: Entity): void {
  const { state, content } = ctx;
  const T = content.rules.tunes;
  const coin = content.rules.currency;
  ctx.emit({ type: 'tune', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z });
  const at = { x: e.pos.x, y: e.pos.y, z: e.z };
  const charm = e.actor?.sheet.skills.charisma.level ?? 1;
  let folk = 0;
  for (const o of ctx.query.near(e.pos.x, e.pos.y, T.reach)) {
    const a = o.actor;
    if (!a || o.dead || o.ai?.asleep || o.player?.rest || !(o.player || o.npc || o.ai?.band !== undefined)) continue;
    if (o !== e && !hears(ctx, at, { x: o.pos.x, y: o.pos.y, z: o.z })) continue;
    addStatus(ctx, o, T.gives, Math.min((o.status[T.gives] ?? 0) + T.each, T.most));
    const needs = a.sheet.needs;
    if (needs?.['company'] !== undefined) needs['company'] = Math.max(0, needs['company'] - T.company);
    if (!o.npc || o === e || feelingOf(state.factions, o, e) < 0) continue;
    folk++;
    if (countItem(bagOf(o), coin) <= T.keep || !ctx.rng.chance(T.coin * (1 + charm * T.charm))) continue;
    removeItem(bagOf(o), coin, 1);
    addItem(bagOf(e), coin, 1);
    if (e.player) ctx.emit({ type: 'pickup', player: e.id, item: coin, count: 1 });
  }
  if (!e.player || !e.actor) return;
  e.actor.sheet.skills.charisma.xp += T.xp * Math.min(folk, T.crowd);
  const loc = state.locations.find((l) => Math.hypot(l.pos.x - e.pos.x, l.pos.y - e.pos.y) < l.radius);
  if (loc) drawCrowd(ctx, loc.id, at, T.reach, content.rules.groups.show.ring, T.crowd, state.tick + T.phrase * 3, [e.pos]);
}

export const tuneSystem: SimSystem = (ctx) => {
  const on = ctx.state.tick % ctx.content.rules.tunes.phrase === 0;
  for (const e of ctx.query.lively()) {
    const a = e.actor;
    if (!a) continue;
    if (!e.player) atWork(ctx, e);
    else if (a.playing && (e.dead || !plays(ctx, a.weapon) || a.holding !== null || a.using || (e.player.downed ?? 0) > 0 || isDisabled(ctx.content, e.status))) delete a.playing;
    if (on && a.playing && !e.dead) phrase(ctx, e);
  }
};

/** The players performing in the place they came to, if this is one of them. */
function troupeAt(ctx: SimContext, npc: Entity): { g: Group; place: number } | undefined {
  const g = groupOf(ctx, npc);
  return g && g.stage === 'there' && g.target !== undefined && ctx.content.journeys[g.journey]?.show ? { g, place: g.target } : undefined;
}

/** What this place has on record to the traveller's credit, newest first (a song about them is not a deed). */
function deedOf(ctx: SimContext, place: number, name: string): string | undefined {
  const { state, content } = ctx;
  const b = state.ledger?.books[place];
  const sung = content.rules.tunes.sung;
  if (!b || b.log.some((e) => e.what === sung && e.by === name && e.day >= state.weather.day - content.rules.places.fresh)) return undefined;
  return b.log.find((e) => e.by === name && e.what !== sung && (content.places[e.what]?.standing ?? 0) > 0)?.what;
}

export function tuneOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const t = troupeAt(ctx, npc);
  if (!t) return [];
  const R = ctx.content.rules.tunes;
  const W = ctx.content.talk.tunes;
  const out: DialogueOption[] = npc.actor?.playing ? [{ label: fillText(W.round, { fee: R.round }), action: 'round' }] : [];
  if (deedOf(ctx, t.place, pl.player?.name ?? '')) out.push({ label: fillText(W.ask, { fee: R.song }), action: 'song' });
  return out;
}

/** Pays the players: for a round for the room (its folk warm to whoever stood it), or a song of the traveller's deed, sung here and at the towns to come. */
export function tuneChoice(ctx: SimContext, npc: Entity, pl: Entity, action: string): string {
  const { state, content } = ctx;
  const R = content.rules.tunes;
  const W = content.talk.tunes;
  const t = troupeAt(ctx, npc);
  const name = pl.player?.name ?? '';
  const place = t ? (state.locations[t.place]?.name ?? '') : '';
  if (!t || (action === 'song' && !deedOf(ctx, t.place, name))) return W.over;
  const fee = action === 'song' ? R.song : R.round;
  if (!removeItem(bagOf(pl), content.rules.currency, fee)) return fillText(W.broke, { fee });
  addItem(bagOf(npc), content.rules.currency, fee);
  if ('coin' in t.g.needs) t.g.needs.coin = Math.max(0, (t.g.needs.coin ?? 0) - fee * content.rules.groups.fares.ease);
  if (action === 'song') {
    t.g.song = name;
    state.queues.places.push({ place: t.place, what: R.sung, by: name });
    state.journal.push({ tick: state.tick, day: state.weather.day, text: `${t.g.name} sang of ${name} in ${place}, and will sing it down the road.` });
    return fillText(W.sung, { name, place });
  }
  const at = { x: npc.pos.x, y: npc.pos.y, z: npc.z };
  for (const o of ctx.query.near(npc.pos.x, npc.pos.y, R.reach)) {
    if (!o.npc || o.dead || !hears(ctx, at, { x: o.pos.x, y: o.pos.y, z: o.z })) continue;
    sway(state.factions, content.rules.people.remember, o, pl, R.warms);
    if (ctx.rng.chance(0.5)) ctx.emit({ type: 'say', speaker: o.id, text: fillText(ctx.rng.pick(W.thanks), { name }) });
  }
  return W.stood;
}
