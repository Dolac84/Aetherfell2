// Getting away for good: picks a way that is open, leads off from whoever is after them and puts something between, and keeps to it until they are shaken off (sim/routed.ts)
import type { Entity } from '../../types';
import { bodyOf } from '../../content';
import { travellerNamed } from '../scoreMarks';
import { type Senses, busy, go } from './senses';

/** Turns (radians) off straight away from the hunter that a runner weighs up. */
const TURNS = [0, 0.4, -0.4, 0.9, -0.9, 1.5, -1.5];
/** Close enough to lay a hand on them (m). */
const GRASP = 1.8;

/** Eye height of a body of `height` standing at (x, y), `r` metres off from where it stands at height z, or null where it cannot stand. */
export function eyeAt(s: Senses, x: number, y: number, z: number, r: number, height: number): number | null {
  const { ctx } = s;
  if (ctx.tiles.blocked(x, y)) return null;
  const g = ctx.tiles.ground(x, y);
  const stand = Math.max(g, ctx.state.volume.floorBelow(x, y, z + 0.6));
  // Up a slope it can climb, or down off a floor's edge only a short drop.
  if (stand - z > r * 0.8 + 0.6 || z - stand > 3) return null;
  if (ctx.matter.solid(x, y, stand + 0.5) || ctx.matter.solid(x, y, stand + height * 0.8)) return null;
  return stand + height * 0.85;
}

/** How far (m, up to `most`) it could run along heading `a` before a wall or a drop stops it, and what that way is worth to it (wading and swimming hardly count). */
function openWay(s: Senses, a: number, most: number): { r: number; eye: number; worth: number } {
  const { me, ctx } = s;
  const { height } = bodyOf(ctx.content, ctx.state.tick, me);
  let eye = me.z + height * 0.85;
  let z = me.z;
  let r = 0;
  let worth = 0;
  while (r < most) {
    const x = me.pos.x + Math.cos(a) * (r + 1.5);
    const y = me.pos.y + Math.sin(a) * (r + 1.5);
    const to = eyeAt(s, x, y, z, 1.5, height);
    if (to === null) break;
    r += 1.5;
    worth += ctx.tiles.info(x, y).liquid && to < ctx.tiles.ground(x, y) + height ? 0.3 : 1.5;
    eye = to;
    z = to - height * 0.85;
  }
  return { r, eye, worth };
}

/** The one hard on its heels, or undefined once it is shaken off. */
export function hunterOf(s: Senses): Entity | undefined {
  const { ai } = s.me;
  if (ai.routed === undefined || ai.shaken) return undefined;
  const by = s.ctx.state.entities.get(ai.routed);
  return by && !by.dead ? by : undefined;
}

/** Runs from `from`, by the way that is most open, most away from them and soonest out of their sight; false with nowhere left to run. */
export function getAway(s: Senses, from: Entity, distance: number): boolean {
  const { me, ctx } = s;
  const { goal } = me.ai;
  const dx = me.pos.x - from.pos.x;
  const dy = me.pos.y - from.pos.y;
  // Well on its way already: it keeps to it, unless they have got between.
  if (goal && busy(s, 'retreat', 'flee') && Math.hypot(goal.x - me.pos.x, goal.y - me.pos.y) > 4 && (goal.x - me.pos.x) * dx + (goal.y - me.pos.y) * dy > -0.2 * Math.hypot(dx, dy) * distance) return true;
  const off = Math.atan2(dy, dx);
  const eye = from.z + bodyOf(ctx.content, ctx.state.tick, from).height * 0.85;
  let best: { x: number; y: number; w: number } | undefined;
  for (const turn of TURNS) {
    const a = off + turn;
    const way = openWay(s, a, distance);
    if (way.r < 3) continue;
    const x = me.pos.x + Math.cos(a) * way.r;
    const y = me.pos.y + Math.sin(a) * way.r;
    const hidden = !ctx.matter.clearLine(from.pos.x, from.pos.y, eye, x, y, way.eye);
    const w = (way.worth / distance) * 1.5 + Math.cos(turn) + (hidden ? 0.8 : 0);
    if (!best || w > best.w) best = { x, y, w };
  }
  return best ? go(s, 'flee', { x: best.x, y: best.y }) : false;
}

/** Who has run down this beaten one: right behind them, and they are slower, winded or cornered. */
export function caughtUp(s: Senses): Entity | undefined {
  const { me } = s;
  if (!me.ai.beaten || me.ai.yielded || me.actor.sheet.stamina > 5) return undefined;
  const by = hunterOf(s);
  return by && Math.hypot(by.pos.x - me.pos.x, by.pos.y - me.pos.y) < GRASP && Math.abs(by.z - me.z) < 1.5 ? by : undefined;
}

/** Badly hurt, and the one they ran from still about, seen or not: no time to sit down, they put more ground between. */
export function pressesOn(s: Senses): boolean {
  const { me, ctx } = s;
  const R = ctx.content.rules.rout;
  if (me.hp >= me.maxHp * R.hurt) return false;
  const near = (o: Entity | undefined): boolean => !!o && !o.dead && Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) < R.rest;
  if (me.ai.routed !== undefined && me.ai.beaten) return near(ctx.state.entities.get(me.ai.routed));
  // On a road of their own since (sim/rivalKeep.ts), they still mind that one.
  return me.ai.band !== undefined && !!me.scores?.some((x) => near(travellerNamed(ctx.state, x.with)));
}
