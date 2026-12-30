// Calls to one's own side and who heeds them: a war cry brings mates to it, a war horn sends a band in, calls it off or gathers it; and the blowing of one
import type { Creature, Entity, HornCall, ItemId, SimContext, SimEvent } from '../types';
import { TICK_RATE, bagOf } from '../types';
import { bodyOf, isDisabled, isFollower, itemDef, thingDef } from '../content';
import { act } from './acting';
import { facingShare } from './sight';

/** Where its breath leaves it. */
export const mouthOf = (ctx: SimContext, e: Entity): { x: number; y: number; z: number } => {
  const b = bodyOf(ctx.content, ctx.state.tick, e);
  return { x: e.pos.x + Math.cos(e.angle) * (b.radius + 0.15), y: e.pos.y + Math.sin(e.angle) * (b.radius + 0.15), z: e.z + b.height * 0.86 };
};

/** Lifts a horn to the lips: it sounds a breath later (`hornSystem`), unless the blower is stunned first. */
export function blow(ctx: SimContext, e: Entity, item: ItemId, says?: HornCall): void {
  if (!e.actor) return;
  act(ctx.state, e, 'blow', ctx.content.rules.temper.horn.secs);
  if (e.actor.act) Object.assign(e.actor.act, { item }, says ? { says } : {});
}

const hornOf = (ctx: SimContext, e: Entity): ItemId | undefined => bagOf(e).find((s) => itemDef(ctx.content, s.id)?.blown)?.id;

/** Anyone in earshot on a raid still going, who knows this horn. */
const raidOn = (ctx: SimContext, e: Entity, side: string): boolean =>
  ctx.query.near(e.pos.x, e.pos.y, ctx.content.rules.senses.loud.horn ?? 0).some((o) => !o.dead && o.faction === side && !!o.ai?.raid && ctx.state.tick < o.ai.raid.until);

/** A traveller blows a horn taken off somebody: whoever knows its calls and cannot see who blows it is called off a raid, or drawn to it. */
export function blowTaken(ctx: SimContext, e: Entity, item: ItemId): void {
  const def = itemDef(ctx.content, item);
  if (!def?.blown || e.actor?.act?.stance === 'blow') return;
  const says: HornCall = raidOn(ctx, e, def.blown.side) ? 'away' : 'gather';
  blow(ctx, e, item, says);
  ctx.emit({ type: 'notice', player: e.id, text: def.blown.told[says] });
}

/** Horns at the lips sound; a band's own bearer lifts it as they come at their mark, and again when they are beaten or their time is up. */
export function hornSystem(ctx: SimContext): void {
  const { state } = ctx;
  const H = ctx.content.rules.temper.horn;
  for (const e of ctx.query.lively()) {
    const a = e.actor?.act;
    if (e.dead || !e.actor) continue;
    if (a?.stance === 'blow') {
      if (isDisabled(ctx.content, e.status)) delete e.actor.act;
      else if (a.says && a.item && state.tick - a.since >= H.breath) {
        ctx.emit({ type: 'horn', entity: e.id, item: a.item, says: a.says, ...mouthOf(ctx, e) });
        const r = e.ai?.raid;
        if (r?.horn && e.ai && a.says !== 'gather') {
          r.horn.blew = a.says;
          // Its own call goes for it too.
          if (a.says === 'charge') e.ai.haste = true;
          else r.until = Math.min(r.until, state.tick);
        }
        delete a.says;
      }
      continue;
    }
    const r = e.ai?.raid;
    if (!r?.horn || r.horn.blew === 'away' || (state.tick + e.id) % TICK_RATE !== 0 || isDisabled(ctx.content, e.status)) continue;
    const item = hornOf(ctx, e);
    if (!item) continue;
    const left = [...ctx.query.lively()].filter((o) => !o.dead && !o.ai?.yielded && o.ai?.raid && o.faction === e.faction && Math.hypot(o.ai.raid.off.x - r.off.x, o.ai.raid.off.y - r.off.y) < 60).length;
    const to = (r.prey !== undefined ? state.entities.get(r.prey)?.pos : undefined) ?? e.ai?.home ?? e.pos;
    if (state.tick >= r.until || left <= r.horn.of * H.broken) blow(ctx, e, item, 'away');
    else if (!r.horn.blew && Math.hypot(to.x - e.pos.x, to.y - e.pos.y) < H.near) blow(ctx, e, item, 'charge');
  }
}

/** Seen for what they are by this one: no friend, and in plain view. */
const seesThrough = (ctx: SimContext, o: Creature, by: Entity): boolean => {
  const brain = ctx.content.brains[thingDef(ctx.content, o.def).brain ?? ''];
  return by.faction !== o.faction && !!brain && Math.hypot(by.pos.x - o.pos.x, by.pos.y - o.pos.y) < brain.senses.sight && facingShare(ctx, o, brain.senses, by.pos.x, by.pos.y) >= 1 && ctx.matter.clearLine(o.pos.x, o.pos.y, o.z + 1.5, by.pos.x, by.pos.y, by.z + 1.5);
};

const fighting = (o: Creature): boolean => o.ai.mode === 'attack' || o.ai.mode === 'chase' || o.ai.mode === 'spar' || o.ai.mode === 'cast';

/** It answers a cry or a horn of its own in its own voice, a moment after. */
function answers(ctx: SimContext, o: Creature): void {
  const T = ctx.content.rules.temper;
  const t = (o.ai.temper ??= { now: 'calm', said: {} });
  if (ctx.state.tick - (t.said.roused ?? -1e9) < T.again * TICK_RATE * 0.5) return;
  const [a, b] = T.cry.answer;
  t.due = { mood: 'roused', at: ctx.state.tick + a + ((o.id * 7919) % Math.max(1, b - a)), answer: true };
}

/** `o` hears a cry or a horn (sim/ecology/startle.ts): true when it was a call to its own side, which is all it is to it. */
export function called(ctx: SimContext, o: Creature, ev: SimEvent): boolean {
  if ((ev.type !== 'mood' || ev.cry !== 'call') && ev.type !== 'horn') return false;
  const by = ctx.state.entities.get(ev.entity);
  const own: Entity = o;
  if (!by || isFollower(ctx.content, own) || !thingDef(ctx.content, o.def).speech || o.ai.yielded || o.ai.bound) return false;
  const { tick } = ctx.state;
  const come = (x: number, y: number): void => {
    o.ai.heard = { x, y, at: tick, called: true };
    o.ai.think = 0;
  };
  if (ev.type === 'mood') {
    if (by.faction !== o.faction) return false;
    // One lying in wait stays down.
    if (o.ai.lurk) return true;
    const foe = ev.at !== undefined ? ctx.state.entities.get(ev.at) : undefined;
    if (fighting(o)) answers(ctx, o);
    else if (foe && Math.hypot(ev.x - o.pos.x, ev.y - o.pos.y) <= ctx.content.rules.temper.cry.call) come(foe.pos.x, foe.pos.y);
    return true;
  }
  if (o.faction !== itemDef(ctx.content, ev.item)?.blown?.side) return false;
  const r = o.ai.raid;
  if (seesThrough(ctx, o, by)) {
    if (!fighting(o)) come(ev.x, ev.y);
  } else if (ev.says === 'away') {
    if (r && tick < r.until) r.until = tick;
  } else if (r && tick < r.until) {
    if (ev.says === 'charge') {
      o.ai.haste = true;
      answers(ctx, o);
    }
  } else if (o.ai.band === undefined && !o.crew && !fighting(o)) come(ev.x, ev.y);
  return true;
}
