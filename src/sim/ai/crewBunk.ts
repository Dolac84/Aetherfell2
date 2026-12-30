// A crew's sleep aboard: off watch after dark, or beside a leader who has lain down, in a hammock of the ship's (or on the deck when all are taken)
import type { Creature, Entity, SimContext, Vec2 } from '../../types';
import { isDark, thingDef } from '../../content';
import { layDown, lyingOf, riseUp, sleepersIn } from '../rest';

const bunk = (ctx: SimContext, id: number | null | undefined): Entity | undefined => {
  const o = id == null ? undefined : ctx.state.entities.get(id);
  return o && !o.dead && thingDef(ctx.content, o.def).sleep ? o : undefined;
};

/** The one a passenger rides with, lying down aboard the same ship. */
const lyingLead = (ctx: SimContext, me: Creature): Entity | undefined =>
  Object.values(ctx.state.players).map((id) => ctx.state.entities.get(id)).find((p) => !!p && !p.dead && !!p.player?.rest && p.faction === me.faction && p.aboard === me.crew?.craft);

/** Where a crew member's sleep holds them while it is time for it: their hammock by night, or by the one they follow. */
export function bunkOf(ctx: SimContext, me: Creature): Vec2 | undefined {
  const c = me.crew;
  if (!c || me.aboard !== c.craft || c.ashore || me.ai.raid) return undefined;
  const post = ctx.content.crewPosts[c.post];
  if (post?.follows) return lyingLead(ctx, me)?.pos;
  return !post?.night && isDark(ctx.content, ctx.state.realm, ctx.state.weather) ? bunk(ctx, c.fit)?.pos : undefined;
}

/** A free hammock of the ship's for a passenger whose leader lies down (none: undefined). */
export function freeBunk(ctx: SimContext, me: Creature, ship: Entity, reach: number): Entity | undefined {
  const mine = bunk(ctx, me.crew?.fit);
  if (mine && sleepersIn(ctx, mine).length === 0) return mine;
  const kept = new Set<number>();
  const near = ctx.query.near(ship.pos.x, ship.pos.y, reach);
  for (const o of near) if (o !== me && o.crew?.fit !== undefined) kept.add(o.crew.fit);
  return near.filter((o) => o.ride?.craft === ship.id && !kept.has(o.id) && !!bunk(ctx, o.id) && sleepersIn(ctx, o).length === 0).sort((a, b) => a.id - b.id)[0];
}

/** Lies down where they have come to (`bed` null: on the deck), if it is time to and nobody else is in it. */
export function turnIn(ctx: SimContext, me: Creature, bed: Entity | null): void {
  if (lyingOf(me) || !me.actor.onGround || ctx.state.tick < (me.ai.roused ?? 0) || (bed && (!thingDef(ctx.content, bed.def).sleep || sleepersIn(ctx, bed).length > 0)) || !bunkOf(ctx, me)) return;
  me.ai.asleep = layDown(ctx, me, bed?.id ?? null);
}

/** Called to work (bailing her out) or sent ashore: out of the hammock first. */
export function turnOut(ctx: SimContext, me: Creature): void {
  if (me.ai.asleep) riseUp(ctx, me);
}
