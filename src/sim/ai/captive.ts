// Prisoners in the brains: walking on a rope, slipping it, comrades cutting them loose, the watch taking them to its post, and a hurt thief letting its sack go
import type { Creature, Entity, SimContext } from '../../types';
import { TICK_RATE } from '../../types';
import { ticksPerHour } from '../../content';
import { bind, dropSwag, handTo, letOff, untie } from '../captives';
import { act } from '../acting';
import { boardWith } from './crewing';
import { type Senses, go, goVia } from './senses';

const line = (ctx: SimContext, e: Entity, lines: readonly string[]): void => {
  if (lines.length) ctx.emit({ type: 'say', speaker: e.id, text: lines[ctx.rng.int(lines.length)] ?? '' });
};

const apart = (a: Entity, b: Entity): number => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);

/** Hands tied: after whoever holds the rope, or stood at the post; off and away once nobody has the end of it. */
export function led(s: Senses): boolean {
  const { me, ctx } = s;
  const b = me.ai.bound;
  if (!b) return false;
  const R = ctx.content.rules.captives;
  const tick = ctx.state.tick;
  const by = ctx.state.entities.get(b.by);
  const gone = !by || by.dead;
  const slip = (): boolean => {
    letOff(ctx, me, by ?? me);
    line(ctx, me, ctx.content.talk.captive.slip);
    return false;
  };
  if (b.held) {
    if (gone) return slip();
    const a = me.id * 2.4;
    const to = { x: by.pos.x + Math.cos(a) * 0.75, y: by.pos.y + Math.sin(a) * 0.75 };
    if (Math.hypot(to.x - me.pos.x, to.y - me.pos.y) > 0.7) return goVia(s, 'goto', to);
    me.angle = a;
    return go(s, 'idle', null);
  }
  const d = by ? apart(me, by) : Infinity;
  if (gone || d > R.leash) {
    b.loose ??= tick;
    if (tick - b.loose > R.slip * TICK_RATE) return slip();
  } else delete b.loose;
  if (!by) return go(s, 'idle', null);
  if ((by.player?.rest || by.ai?.asleep) && ctx.rng.chance(R.asleep)) return slip();
  if (boardWith(ctx, me, by)) return go(s, 'idle', null);
  if (d > R.lead) return goVia(s, d > R.lead * 2.5 ? 'run' : 'goto', { x: by.pos.x, y: by.pos.y });
  return go(s, 'idle', null);
}

/** On a raid: a comrade tied up close by is gone to and cut loose, and is one of the band again. */
export function cutLoose(s: Senses): boolean {
  const { me, ctx } = s;
  const raid = me.ai.raid;
  if (!raid || me.ai.yielded || s.seen.some((o) => o.provoked && o.d < 6)) return false;
  const mate = s.seen.find((o) => o.e.ai?.bound && o.e.faction === me.faction && o.d < 12)?.e as Creature | undefined;
  if (!mate) return false;
  if (apart(me, mate) > 1.5) return goVia(s, 'run', { x: mate.pos.x, y: mate.pos.y });
  me.angle = Math.atan2(mate.pos.y - me.pos.y, mate.pos.x - me.pos.x);
  act(ctx.state, me, 'reach', 1.2);
  if (!ctx.rng.chance(0.2)) return go(s, 'idle', null);
  const place = mate.ai.bound?.held ? mate.site : undefined;
  untie(ctx, mate, me, true);
  delete mate.ai.beaten;
  mate.ai.raid = { until: raid.until, off: { ...raid.off } };
  mate.ai.home = { ...raid.off };
  if (me.ai.band !== undefined) {
    mate.ai.band = me.ai.band;
    ctx.state.groups?.list.find((g) => g.id === me.ai.band)?.live?.push(mate.id);
  }
  line(ctx, me, ctx.content.talk.captive.freed);
  if (place !== undefined) ctx.state.queues.places.push({ place, what: 'slipped' });
  return true;
}

/** Run down with its sack and badly hurt: the goods are not worth its neck. */
export function shed(s: Senses): void {
  const { me, ctx } = s;
  if (!me.ai.swag || me.ai.yielded || me.hp >= me.maxHp * 0.5) return;
  if (s.seen.some((o) => o.provoked && o.d < 10) && dropSwag(ctx, me)) line(ctx, me, ctx.content.talk.captive.shed);
}

/** The watch's own job: to whoever gave up (`who`), a rope round them, and off to the post (`from`) with them. */
export function seize(s: Senses, t: NonNullable<Creature['ai']['tend']>): boolean {
  const { me, ctx } = s;
  const o = ctx.state.entities.get(t.who ?? -1) as Creature | undefined;
  const post = ctx.state.entities.get(t.from ?? -1);
  const W = ctx.content.talk.after;
  const mine = o?.ai?.bound?.by === me.id;
  if (!o?.ai || o.dead || !post || post.dead || (!mine && !o.ai.yielded)) {
    delete me.ai.tend;
    return false;
  }
  if (!mine) {
    if (o.ai.yielded) o.ai.yielded.last = ctx.state.tick;
    if (apart(me, o) > 1.7) return goVia(s, 'run', { x: o.pos.x, y: o.pos.y });
    act(ctx.state, me, 'reach', 1.4);
    bind(ctx, o, me);
    line(ctx, me, W.seize);
    return go(s, 'idle', null);
  }
  if (apart(me, post) > 2 || apart(o, post) > 3.5) return goVia(s, 'goto', { x: post.pos.x, y: post.pos.y });
  me.angle = Math.atan2(o.pos.y - me.pos.y, o.pos.x - me.pos.x);
  act(ctx.state, me, 'reach', 1.4);
  handTo(ctx, o, post, ctx.state.tick + ctx.content.rules.captives.days * 24 * ticksPerHour(ctx.content), t.place);
  line(ctx, me, W.held);
  ctx.state.queues.places.push({ place: t.place, what: 'locked' });
  delete me.ai.tend;
  return go(s, 'idle', null);
}
