// Fire fought by hand: a bucket filled at the nearest well or water and flung over the flames, or earth heaped on them where there is no bucket or nowhere to fill it
import type { Creature, Entity, SimContext, Vec2 } from '../../types';
import { GROUND_Z, TICK_RATE } from '../../types';
import { itemDef } from '../../content';
import { act, actingFor } from '../acting';
import { heldMeets, pourOut } from '../heldReact';
import { openWater } from '../splash';
import { takeTool } from './storeHands';
import { type Senses, go, goVia } from './senses';

type Tend = NonNullable<NonNullable<Entity['ai']>['tend']>;
const full = (ctx: SimContext, me: Creature): boolean => !!me.actor.weapon && !!itemDef(ctx.content, me.actor.weapon)?.pours;

/** With an empty bucket: off to water and fill it (true while at that). Full, or without one, or with no water in reach: on to the fire. */
export function drawWater(s: Senses, t: Tend): boolean {
  const { me, ctx } = s;
  const D = ctx.content.rules.after.douse;
  if (!takeTool(ctx, me, 'draw') || full(ctx, me)) return false;
  if (actingFor(ctx.state, me, 'toss') >= 0) return go(s, 'idle', null);
  if (t.gx === undefined) {
    const at = waterNear(ctx, me.pos, D.draw);
    // None about: the bucket stays in the bag, and hands do.
    [t.gx, t.gy] = at ? [at.x, at.y] : [Infinity, Infinity];
  }
  if (t.gx === Infinity || t.gy === undefined) return false;
  const d = Math.hypot(t.gx - me.pos.x, t.gy - me.pos.y);
  if (d > 1.9) {
    // Held fast short of it: no use, this one goes without.
    if (me.ai.balk) t.gx = t.gy = Infinity;
    return goVia(s, 'run', { x: t.gx + ((me.pos.x - t.gx) / d) * 1.2, y: t.gy + ((me.pos.y - t.gy) / d) * 1.2 });
  }
  me.angle = Math.atan2(t.gy - me.pos.y, t.gx - me.pos.x);
  const at = actingFor(ctx.state, me, 'dip');
  if (at < 0) act(ctx.state, me, 'dip', D.fill + 0.6);
  else if (at >= D.fill * TICK_RATE) heldMeets(ctx, me, [{ type: 'soak', amount: Infinity }], 1);
  return go(s, 'idle', null);
}

/** At the fire: the bucketful flung over it, or a double handful of earth. */
export function dampen(s: Senses, f: { x: number; y: number; z: number }): void {
  const { me, ctx } = s;
  const z = f.z === GROUND_Z ? ctx.tiles.ground(f.x + 0.5, f.y + 0.5) : f.z + 0.5;
  if (full(ctx, me)) {
    if (actingFor(ctx.state, me, 'toss') < ctx.content.rules.after.douse.fling * TICK_RATE) act(ctx.state, me, 'toss', 1.2);
    else pourOut(ctx, me, f.x + 0.5, f.y + 0.5, z, null);
    return;
  }
  act(ctx.state, me, 'smother', 1.2);
  const target = f.z === GROUND_Z ? ({ kind: 'tile', x: f.x, y: f.y } as const) : ({ kind: 'cell', x: f.x, y: f.y, z: f.z } as const);
  ctx.state.queues.effects.push({ target, effects: [{ type: 'soak', amount: ctx.content.rules.after.douse.soak }], source: me.id, from: null });
}

/** The nearest well or open water within `most` metres. */
export function waterNear(ctx: SimContext, from: Vec2, most: number): Vec2 | undefined {
  let best: Vec2 | undefined;
  let bd = most * most;
  const [x0, y0] = [Math.floor(from.x), Math.floor(from.y)];
  for (let j = -most; j <= most; j++) {
    for (let i = -most; i <= most; i++) {
      const d = i * i + j * j;
      if (d >= bd || !ctx.tiles.loaded(x0 + i, y0 + j)) continue;
      if (!ctx.tiles.info(x0 + i, y0 + j).draws && openWater(ctx.tiles, x0 + i + 0.5, y0 + j + 0.5) === null) continue;
      best = { x: x0 + i + 0.5, y: y0 + j + 0.5 };
      bd = d;
    }
  }
  return best;
}
