// A hand for other people's purses: trailing a traveller with silver on them, lifting some from behind while they look elsewhere, and making off with it
import type { BehaviourDef, Entity } from '../../types';
import { TICK_RATE, addItem, bagOf, countItem, removeItem, standingOf } from '../../types';
import { fillText, isFollower } from '../../content';
import { act } from '../acting';
import { dropSwag } from '../captives';
import { bookHere } from '../homes';
import { type Seen, type Senses, go, goVia, runFrom } from './senses';

type Filch = Extract<BehaviourDef, { do: 'filch' }>;

/** Is their face to me? (They need not know what they are looking at.) */
const faces = (s: Senses, o: Entity): boolean => {
  const a = Math.atan2(s.me.pos.y - o.pos.y, s.me.pos.x - o.pos.x) - o.angle;
  return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 1.2;
};

/** Worth it: silver on them, no friend of mine or of this place, not lately robbed, nobody else already at it. */
function worth(s: Senses, b: Filch, o: Seen): boolean {
  const { me, ctx } = s;
  const p = o.e.player;
  if (!p || o.e.dead || p.dialogue || o.d > b.within || Math.abs(o.e.z - me.z) > 2 || o.feeling > 0.2 || isWary(s) || ctx.state.tick < (p.eyed ?? 0)) return false;
  if (countItem(bagOf(o.e), ctx.content.rules.currency) < b.least) return false;
  const loc = me.npc && ctx.state.locations[me.npc.locationId];
  if (loc && standingOf(bookHere(ctx.state, ctx.content, loc), p.name) >= ctx.content.rules.law.grounds.known) return false;
  return !s.seen.some((z) => z.e.ai?.filch?.who === o.e.id && (z.e.ai.filch.rest ?? 0) <= ctx.state.tick);
}

/** One of the watch about: not today. */
const isWary = (s: Senses): boolean => s.seen.some((o) => !o.e.dead && o.d < 14 && s.ctx.content.rules.law.watch.includes(o.e.npc?.role ?? ''));

const say = (s: Senses, speaker: Entity, lines: readonly string[]): void => s.ctx.emit({ type: 'say', speaker: speaker.id, text: lines[(speaker.id + s.ctx.state.tick) % lines.length] ?? '' });

export function filch(s: Senses, b: Filch): boolean {
  const { me, ctx } = s;
  const { tick } = ctx.state;
  const T = ctx.content.talk.filch;
  const f = me.ai.filch;
  if (f?.got) return makeOff(s, b);
  const hot = tick < (f?.off ?? 0) ? ctx.state.entities.get(f!.who) : undefined;
  if (hot && !hot.dead) return runFrom(s, hot, 24);
  if (tick < (f?.rest ?? 0)) return false;
  if (!f || f.rest !== undefined) {
    const mark = s.seen.find((o) => worth(s, b, o));
    if (!mark || !ctx.rng.chance(b.chance)) return false;
    me.ai.filch = { who: mark.e.id, at: tick };
    return go(s, 'goto', { x: mark.e.pos.x, y: mark.e.pos.y }, mark.e.id);
  }
  const leave = (secs: number): false => {
    me.ai.filch = { who: f.who, at: tick, rest: tick + secs * TICK_RATE };
    return false;
  };
  const o = s.seen.find((z) => z.e.id === f.who);
  const mark = o?.e;
  if (!o || !mark?.player || mark.dead || o.provoked || isWary(s) || tick - f.at > b.patience * TICK_RATE) return leave(b.rest / 4);
  // A second pair of eyes on their back.
  const friend = o.d < 6 ? s.seen.find((z) => z.e.id !== mark.id && !z.e.dead && isFollower(ctx.content, z.e) && !z.e.ai?.asleep && Math.hypot(z.e.pos.x - mark.pos.x, z.e.pos.y - mark.pos.y) < 9 && faces(s, z.e)) : undefined;
  if (friend) {
    mark.player.eyed = tick + b.again * TICK_RATE;
    say(s, friend.e, T.warn);
    leave(b.rest);
    return runFrom(s, mark, 10);
  }
  if (faces(s, mark) && o.d < 9) {
    f.met ??= tick;
    if (tick - f.met > 3 * TICK_RATE) {
      say(s, me, T.foiled);
      return leave(b.rest / 2);
    }
    me.angle = Math.atan2(me.pos.y - mark.pos.y, me.pos.x - mark.pos.x) + 0.7;
    return go(s, 'idle', null);
  }
  delete f.met;
  if (o.d > b.reach) return go(s, 'goto', { x: mark.pos.x - Math.cos(mark.angle) * 0.5, y: mark.pos.y - Math.sin(mark.angle) * 0.5 }, mark.id);
  const coin = ctx.content.rules.currency;
  const n = Math.min(b.most, Math.ceil(countItem(bagOf(mark), coin) * b.share));
  if (n < 1 || !removeItem(bagOf(mark), coin, n)) return leave(b.rest);
  addItem(bagOf(me), coin, n);
  me.ai.swag = [{ id: coin, count: n }];
  f.got = n;
  f.at = tick;
  mark.player.eyed = tick + b.again * TICK_RATE;
  act(ctx.state, me, 'reach', 0.5);
  ctx.emit({ type: 'filched', entity: me.id, player: mark.id, x: mark.pos.x, y: mark.pos.y, z: mark.z });
  ctx.emit({ type: 'notice', player: mark.id, text: fillText(T.lighter, { n }) });
  return go(s, 'idle', null);
}

/** Off home with it at a stroll, at a run once they turn round; a blow, and it is not worth it. */
function makeOff(s: Senses, b: Filch): boolean {
  const { me, ctx } = s;
  const { tick } = ctx.state;
  const f = me.ai.filch;
  if (!f) return false;
  const mark = ctx.state.entities.get(f.who);
  const o = s.seen.find((z) => z.e.id === f.who);
  const d = mark ? Math.hypot(mark.pos.x - me.pos.x, mark.pos.y - me.pos.y) : Infinity;
  const done = (): void => {
    me.ai.filch = { who: f.who, at: tick, rest: tick + b.rest * TICK_RATE };
  };
  if (!me.ai.swag) return done(), false;
  if (s.seen.some((z) => z.provoked && z.d < 12)) {
    if (dropSwag(ctx, me)) say(s, me, ctx.content.talk.filch.dropped);
    me.ai.filch = { who: f.who, at: tick, rest: tick + b.rest * TICK_RATE, off: tick + 10 * TICK_RATE };
    return mark ? runFrom(s, mark, 24) : false;
  }
  if (!mark || d > 45 || tick - f.at > b.away * TICK_RATE) {
    // Clean away: it is theirs now.
    delete me.ai.swag;
    return done(), false;
  }
  if (o && d < 12 && (f.met || (tick - f.at > TICK_RATE && faces(s, o.e)))) {
    f.met ??= tick;
    return runFrom(s, mark, 16);
  }
  const home = me.npc?.home;
  return home && Math.hypot(home.x - me.pos.x, home.y - me.pos.y) > 3 ? goVia(s, f.met ? 'run' : 'goto', home) : d < 20 ? runFrom(s, mark, 16) : go(s, 'idle', null);
}
