// Sitting up with the fire: while their lead sleeps, the followers take turns by it, feed it, and wake everyone when something comes (rules.camp)
import type { Entity, SimContext } from '../../types';
import { TICK_RATE, bagOf, removeItem } from '../../types';
import { aName, direction, feelingOf, fillText, isFollower, pluralName, thingDef, ticksPerHour } from '../../content';
import { act } from '../acting';
import { feedsOn, lay, woodIn } from '../hearthwood';
import { rouse, shakeAwake } from '../rest';
import { atBay } from './firelight';
import { type Senses, go, leadOf } from './senses';

/** Too weary to keep their eyes open; one who has dropped off sleeps till they are well rested again. */
const spent = (ctx: SimContext, e: Entity): boolean => (e.actor?.sheet.needs?.rest ?? 0) > ctx.content.rules.camp.nods * (e.ai?.asleep ? 0.5 : 1);

/** Whose turn it is to sit up, of those who follow this sleeper: each takes `turn` hours, whoever can keep awake. */
export function watcherFor(ctx: SimContext, lead: Entity): Entity | undefined {
  const rest = lead.player?.rest;
  if (!rest) return undefined;
  const C = ctx.content.rules.camp;
  const all = ctx.query.near(lead.pos.x, lead.pos.y, C.near).filter((o) => o.ai && o.npc && !o.dead && !o.ai.post && isFollower(ctx.content, o) && leadOf(ctx, o) === lead && !spent(ctx, o)).sort((a, b) => a.id - b.id);
  return all[Math.floor((ctx.state.tick - rest.since) / (C.turn * ticksPerHour(ctx.content))) % Math.max(1, all.length)];
}

const pick = (ctx: SimContext, lines: readonly string[]): string => lines[ctx.rng.int(lines.length)] ?? '';

/** The watcher's turn: true while they sit there with nothing amiss. */
export function keepWatch(s: Senses, lead: Entity): boolean {
  const { me, ctx } = s;
  const T = ctx.content.talk.night;
  if (!lead.player?.rest) {
    // Up again: what the night was like.
    const v = me.ai.vigil;
    delete me.ai.vigil;
    if (v && !v.told.length && ctx.state.tick - v.since > ticksPerHour(ctx.content)) ctx.emit({ type: 'say', speaker: me.id, text: pick(ctx, v.eyes ? T.circled : T.quiet) });
    return false;
  }
  if (watcherFor(ctx, lead) !== me) return false;
  const v = (me.ai.vigil ??= { since: ctx.state.tick, told: [] });
  if (alarm(s, lead, v.told)) return false;
  const C = ctx.content.rules.camp;
  const fire = ctx.query.near(lead.pos.x, lead.pos.y, C.reach).find((o) => !o.dead && !!o.stored && !!thingDef(ctx.content, o.def).feeds?.as);
  if (!v.eyes && ctx.query.near(me.pos.x, me.pos.y, C.wake).some((o) => atBay(ctx, o))) {
    v.eyes = true;
    ctx.emit({ type: 'say', speaker: me.id, text: pick(ctx, T.eyes) });
  }
  const at = fire?.pos ?? lead.pos;
  const d = Math.hypot(at.x - me.pos.x, at.y - me.pos.y);
  if (d > 2.2) return go(s, 'goto', { x: at.x, y: at.y });
  // The fire at their back, looking out into the dark.
  me.angle = Math.atan2(me.pos.y - at.y, me.pos.x - at.x) + Math.sin(ctx.state.tick / 200 + me.id) * 0.8;
  if (fire && woodIn(ctx, fire) <= 1 && ctx.state.tick >= (v.fed ?? 0)) {
    v.fed = ctx.state.tick + 5 * TICK_RATE;
    if (feed(s, fire, lead)) return go(s, 'idle', null);
    if (!v.bare) ctx.emit({ type: 'say', speaker: me.id, text: pick(ctx, T.bare) });
    v.bare = true;
  }
  act(ctx.state, me, 'sit', 2);
  return go(s, 'idle', null);
}

/** One more log on: from their own bag, off the ground close by, or out of a traveller's pack. */
function feed(s: Senses, fire: Entity, lead: Entity): boolean {
  const { me, ctx } = s;
  const near = ctx.query.near(fire.pos.x, fire.pos.y, ctx.content.rules.camp.reach);
  const lying = near.find((o) => o.item && !o.dead && o.heldBy === null && o.site === undefined && feedsOn(ctx, fire, o.item.id));
  for (const o of [me, lead, ...near.filter((x) => x.player && x !== lead)]) {
    const log = bagOf(o).find((x) => feedsOn(ctx, fire, x.id) && ctx.content.items[x.id]?.category === 'material');
    if (!log || !removeItem(bagOf(o), log.id, 1)) continue;
    return put(s, fire, log.id);
  }
  if (!lying?.item) return false;
  const id = lying.item.id;
  if (--lying.item.count < 1) lying.dead = true;
  return put(s, fire, id);
}

function put(s: Senses, fire: Entity, id: string): true {
  const { me, ctx } = s;
  me.angle = Math.atan2(fire.pos.y - me.pos.y, fire.pos.x - me.pos.x);
  act(ctx.state, me, 'reach', 1.2);
  lay(ctx, fire, id, 1);
  return true;
}

/** Something that means them harm has come near and no light holds it: a hand on every shoulder. The wearier the watcher, the later they see it. */
function alarm(s: Senses, lead: Entity, told: number[]): boolean {
  const { me, ctx } = s;
  const C = ctx.content.rules.camp;
  const T = ctx.content.talk.night;
  const far = C.wake * (1 - 0.5 * (me.actor.sheet.needs?.rest ?? 0));
  const eye = me.z + thingDef(ctx.content, me.def).body.height * 0.85;
  const foes = ctx.query.near(me.pos.x, me.pos.y, far).filter((o) => !!o.ai && !o.dead && o.faction !== me.faction && feelingOf(ctx.state.factions, o, me) < ctx.content.stances.cold && !!thingDef(ctx.content, o.def).actor?.weapon
    && !o.ai.yielded && !o.ai.bound && !o.ai.asleep && !atBay(ctx, o) && ctx.matter.clearLine(me.pos.x, me.pos.y, eye, o.pos.x, o.pos.y, o.z + thingDef(ctx.content, o.def).body.height * 0.8));
  const fresh = foes.filter((o) => !told.includes(o.id) || Math.hypot(o.pos.x - lead.pos.x, o.pos.y - lead.pos.y) < 6);
  const first = fresh[0];
  if (!first) return false;
  told.push(...fresh.map((o) => o.id));
  const def = thingDef(ctx.content, first.def);
  const n = foes.filter((o) => o.def === first.def).length;
  const what = n > 1 ? `${ctx.content.talk.night.counts[n - 2] ?? 'a lot of'} ${pluralName(def)}` : aName(def.name);
  const words = fillText(pick(ctx, T.wake), { what, dir: direction(me.pos, first.pos) });
  ctx.emit({ type: 'say', speaker: me.id, text: words });
  act(ctx.state, me, 'uplift', 1);
  for (const o of ctx.query.near(lead.pos.x, lead.pos.y, C.near)) {
    if (o.player?.rest) shakeAwake(ctx, o, `${me.npc?.name ?? 'Your hand'} shakes you awake. "${words}"`);
    else if (o.ai?.asleep && isFollower(ctx.content, o)) rouse(ctx, o, first.pos);
  }
  return true;
}
