// Folk go to bed: at night at home, or beside the one they follow once that one lies down; they sleep on until morning, a noise, a blow, a fire or a call
import type { BehaviourDef, Creature, Entity, SimContext, Vec2 } from '../../types';
import { addItem } from '../../types';
import { dayPart, hauntNow, isFollower, isPanicking, thingDef } from '../../content';
import { layDown, restHour, riseUp, sleepersIn } from '../rest';
import { type Senses, go, goVia, isEnemy, leadOf } from './senses';
import { atWork } from '../rpg/crafting';
import { act } from '../acting';
import { bunkOf } from './crewBunk';
import { emptyHand } from './chores';
import { watcherFor } from './nightWatch';

type Def = Extract<BehaviourDef, { do: 'sleep' }>;

/** Where this one would sleep now, if it is time to: at home by night, or by the one they go with once that one lies down. */
function bedtime(ctx: SimContext, me: Creature, how: Def['with']): Vec2 | undefined {
  const { ai } = me;
  if (me.crew) return ctx.state.tick < (ai.roused ?? 0) ? undefined : bunkOf(ctx, me);
  if (me.errand || ai.raid || ai.arrest || ai.tend || atWork(ctx, me) || ctx.state.tick < (ai.roused ?? 0)) return undefined;
  if (how === 'lead') {
    if (ai.post) return undefined;
    const lead = leadOf(ctx, me);
    return lead && (lead.player?.rest || lead.ai?.asleep) && watcherFor(ctx, lead) !== me ? lead.pos : undefined;
  }
  const n = me.npc;
  const hired = isFollower(ctx.content, me);
  if (!n || ai.band !== undefined || hired || dayPart(ctx.content.rules.day, ctx.state.weather) !== 'night') return undefined;
  return hauntNow(ctx.content, ctx.state, me) === 'home' ? n.home : undefined;
}

/** The nearest bed to `at` with room, their own floor's first: one of a household is only for its folk (`room`, the house they live in). */
function freeBed(ctx: SimContext, me: Creature, at: Vec2, within: number, room?: { x0: number; y0: number; x1: number; y1: number }): Entity | undefined {
  let best: Entity | undefined;
  let bd = Infinity;
  for (const o of ctx.query.near(at.x, at.y, within)) {
    const sl = thingDef(ctx.content, o.def).sleep;
    if (o.dead || !sl || o.ride || (o.site !== undefined && o.site !== me.site)) continue;
    if (room && (o.pos.x < room.x0 - 1 || o.pos.y < room.y0 - 1 || o.pos.x > room.x1 + 2 || o.pos.y > room.y1 + 2)) continue;
    const d = Math.hypot(o.pos.x - at.x, o.pos.y - at.y) + Math.abs(o.z - me.z);
    if (d < bd && sleepersIn(ctx, o).length < sl.holds) [best, bd] = [o, d];
  }
  return best;
}

export function sleep(s: Senses, b: Def): boolean {
  const { me, ctx } = s;
  // (A crew finds its own way to its hammocks over the decks: ai/crewBunk.ts.)
  if (me.crew) return false;
  const at = bedtime(ctx, me, b.with);
  if (!at || s.fire.count > 0 || s.seen.some((o) => isEnemy(s, o) || o.e.ai?.target === me.id)) return false;
  // Home (or up beside their lead) first; from there to a bed with room, on that floor or another.
  const off = Math.hypot(at.x - me.pos.x, at.y - me.pos.y);
  const found = off < b.within ? freeBed(ctx, me, at, b.within, b.with === 'night' ? me.npc?.door?.room : undefined) : undefined;
  const beside = found && Math.abs(found.z - me.z) < 1.2 && Math.hypot(found.pos.x - me.pos.x, found.pos.y - me.pos.y) < 1.6;
  if (!beside) {
    const aim = me.ai.doing === 'sleep' && me.ai.path ? me.ai.aim : undefined;
    if (found && aim && Math.hypot(aim.x - found.pos.x, aim.y - found.pos.y) < 1) return true;
    // Not lying down in the doorway: in far enough to shut the door behind them.
    if (off > (b.with === 'lead' ? 3 : me.ai.shut ? 0.6 : 1.5) && !(off < 3 && me.ai.balk)) return goVia(s, 'goto', at);
    if (found && !me.ai.balk) return goVia(s, 'goto', found.pos, found.z);
  }
  // None they can get to (no way up, held fast short of it): the floor will do.
  const bed = beside ? found : undefined;
  if (!me.actor.onGround) return go(s, 'idle', null);
  // Whatever is in the hand is put by; a weapon is drawn again on rising.
  emptyHand(ctx, me);
  if (me.actor.weapon) {
    if (me.actor.sheathed) addItem(me.actor.inventory, me.actor.sheathed, 1);
    me.actor.sheathed = me.actor.weapon;
    me.actor.weapon = null;
    ctx.emit({ type: 'equip', entity: me.id, item: null });
  }
  delete me.ai.bears;
  delete me.ai.chat;
  me.ai.asleep = layDown(ctx, me, bed?.id ?? null);
  return go(s, 'idle', null);
}

/** A sleeper's look round: sleeps on (true), or gets up because it is time, or because of what woke them. */
export function sleepOn(s: Senses): boolean {
  const { me, ctx } = s;
  const l = me.ai.asleep;
  if (!l) return false;
  const bedGone = l.bed !== null && (ctx.state.entities.get(l.bed)?.dead ?? true);
  if (!bedGone && s.fire.count === 0 && !isPanicking(ctx.content, me.status) && (bedtime(ctx, me, 'night') || bedtime(ctx, me, 'lead'))) {
    restHour(ctx, me, l);
    return go(s, 'idle', null);
  }
  riseUp(ctx, me);
  emptyHand(ctx, me);
  // Up with the day (not for a fire or a fright): a stretch and a yawn first.
  if (!bedGone && s.fire.count === 0 && me.npc) act(ctx.state, me, 'stretch', 2);
  return false;
}
