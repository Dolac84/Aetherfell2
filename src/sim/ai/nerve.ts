// Turn and run, or stand? Judged from the fight itself: the gap, both sides' legs and breath, what the foe is busy with, and whether it can shoot
import type { BehaviourDef, Entity } from '../../types';
import { bodyPace, isDisabled, thingDef, weaponStats } from '../../content';
import { draining, odds } from '../odds';
import { type Seen, type Senses } from './senses';

type Nerve = NonNullable<Extract<BehaviourDef, { do: 'retreat' }>['nerve']>;

/** How fast this body covers ground flat out (m/s), and for how many seconds. */
function legs(s: Senses, e: Entity): { top: number; pace: number; secs: number } {
  const c = s.ctx.content;
  const S = c.rules.sprint;
  const pace = (thingDef(c, e.def).actor?.speed ?? 3) * bodyPace(c, e, { held: null, swimming: false });
  const sprints = !!e.player || !!thingDef(c, e.def).mind;
  return { pace: e.player ? pace : pace * (sprints ? S.jog : 1.1), top: sprints ? pace * S.pace : pace * 1.1, secs: sprints ? (e.actor?.sheet.stamina ?? 0) / S.cost : 60 };
}

/** The chance (0..1) of getting clear of `o` if it turned its back on them now. */
export function wayOut(s: Senses, o: Seen, N: Nerve): number {
  const { me, ctx } = s;
  const foe = o.e;
  const mine = legs(s, me);
  const theirs = legs(s, foe);
  const w = weaponStats(ctx.content, thingDef(ctx.content, foe.def), foe.actor?.weapon ?? null);
  const flat = Math.hypot(foe.pos.x - me.pos.x, foe.pos.y - me.pos.y);
  let gap = flat - (w?.reach ?? 1.4) - 0.6;
  // Seconds before the foe can so much as start after it.
  let late = 0;
  const a = foe.actor;
  if (isDisabled(ctx.content, foe.status)) late += 1;
  if (a?.swing?.struck) late += 0.5;
  if (a?.guard || a?.crouch) late += 0.2;
  if (foe.ai ? foe.ai.target !== null && foe.ai.target !== me.id : ctx.query.near(foe.pos.x, foe.pos.y, 5).some((m) => m !== me && m.faction === me.faction && !m.dead && m.ai?.target === foe.id && !m.ai.yielded && m.ai.mode !== 'flee' && m.hp > m.maxHp * 0.3)) late += 1.5;
  const bearing = Math.atan2(me.pos.y - foe.pos.y, me.pos.x - foe.pos.x);
  if (Math.abs(Math.atan2(Math.sin(foe.angle - bearing), Math.cos(foe.angle - bearing))) > 1.4) late += 1;
  gap += late * mine.top;
  // What the foe makes up while either still has breath to run.
  const both = Math.min(mine.secs, theirs.secs);
  const lost = Math.max(0, theirs.top - mine.top) * both + Math.max(0, theirs.top - mine.pace) * Math.max(0, theirs.secs - both) + Math.min(0, theirs.pace - mine.top) * Math.max(0, mine.secs - both);
  return Math.max(0, Math.min(1, 0.5 + (gap - lost - N.gap) / N.spread - (w?.shoots ? N.shot : 0)));
}

/** Runs for it only while that is wiser than fighting on; once running, it keeps on until it is caught. */
export function breaksOff(s: Senses, o: Seen, N: Nerve): boolean {
  const { me, ctx } = s;
  const running = me.ai.mode === 'flee' && me.ai.doing === 'retreat';
  // Bleeding out: with a little room, the wound comes first (`mend`).
  if (o.d > N.bind && draining(ctx, me) > 0) return false;
  if (!running && !o.provoked && !s.ways.some((b) => b.do === 'hunt')) return true;
  if (!running && odds(ctx, me, o.e) > N.winning) return false;
  return wayOut(s, o, N) > (running ? N.caught : N.sure);
}
