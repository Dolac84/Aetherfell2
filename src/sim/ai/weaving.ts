// Spinning: a creature that strings the narrow ways round its home with webs, and lays again what is torn down
import type { BehaviourDef, SimContext, Vec2 } from '../../types';
import { TICK_RATE } from '../../types';
import { rollLoot } from '../../content';
import { type Senses, go, goVia } from './senses';

type Spin = Extract<BehaviourDef, { do: 'spin' }>;

/** A gap wider than this (m) is no place for a web; they hang at least `APART` m from each other. */
const WIDEST = 7;
const APART = 2.6;

/** How far it is open from a spot along (dx, dy), up to WIDEST. */
function open(ctx: SimContext, x: number, y: number, dx: number, dy: number): number {
  for (let d = 0.5; d <= WIDEST; d += 0.5) if (ctx.tiles.info(x + dx * d, y + dy * d).solid) return d;
  return WIDEST;
}

/** The narrowest place among a handful looked at round its home: its middle, and the way someone walking through it faces. */
function gap(s: Senses, b: Spin): (Vec2 & { angle: number }) | null {
  const { me, ctx } = s;
  const { home } = me.ai;
  const z = ctx.tiles.ground(home.x, home.y) + 0.8;
  let best: (Vec2 & { angle: number; w: number }) | null = null;
  for (let i = 0; i < 14; i++) {
    const a = ctx.rng.range(0, Math.PI * 2);
    const d = ctx.rng.range(1.5, b.within);
    const [x, y] = [home.x + Math.cos(a) * d, home.y + Math.sin(a) * d];
    if (ctx.tiles.info(x, y).solid || !ctx.matter.clearLine(home.x, home.y, z, x, y, z)) continue;
    for (let q = 0; q < 4; q++) {
      const [dx, dy] = [Math.cos((q * Math.PI) / 4), Math.sin((q * Math.PI) / 4)];
      const [l, r] = [open(ctx, x, y, -dx, -dy), open(ctx, x, y, dx, dy)];
      const w = l + r;
      if (w >= WIDEST || (best && w >= best.w)) continue;
      const m = { x: x + (dx * (r - l)) / 2, y: y + (dy * (r - l)) / 2 };
      if (ctx.query.near(m.x, m.y, APART).some((o) => o.def === b.web && !o.dead)) continue;
      best = { ...m, angle: ((q + 2) * Math.PI) / 4, w };
    }
  }
  return best;
}

function lay(s: Senses, b: Spin, at: Vec2 & { angle: number }): void {
  s.ctx.spawn(b.web, at.x, at.y, { angle: at.angle, z: s.ctx.tiles.ground(at.x, at.y) });
}

export function spin(s: Senses, b: Spin): boolean {
  const { me, ctx } = s;
  const { ai } = me;
  const { tick } = ctx.state;
  if (!ai.spun) {
    // The lair was here long before anyone came by.
    ai.spun = { at: tick };
    for (let i = 0; i < b.keep; i++) {
      const at = gap(s, b);
      if (at) lay(s, b, at);
    }
    const put = b.larder;
    for (let n = put ? put.count[0] + ctx.rng.int(put.count[1] - put.count[0] + 1) : 0; put && n > 0; n--) {
      const a = ctx.rng.range(0, Math.PI * 2);
      const [x, y] = [ai.home.x + Math.cos(a) * 1.6, ai.home.y + Math.sin(a) * 1.6];
      if (!ctx.tiles.info(x, y).solid) ctx.spawn(put.thing, x, y, { z: ctx.tiles.ground(x, y), stored: rollLoot(ctx.content, put.loot, ctx.rng, me.deep) });
    }
    return false;
  }
  const next = ai.spun.next;
  if (next) {
    if (Math.hypot(next.x - me.pos.x, next.y - me.pos.y) > 1.6 && tick - ai.spun.at < 20 * TICK_RATE) return goVia(s, 'goto', next);
    lay(s, b, next);
    ai.spun = { at: tick };
    ai.think = 50;
    ctx.emit({ type: 'living', act: 'spin', entity: me.id, x: me.pos.x, y: me.pos.y, z: me.z });
    return go(s, 'idle', null);
  }
  if (tick - ai.spun.at < b.rest * TICK_RATE) return false;
  if (ctx.query.near(ai.home.x, ai.home.y, b.within + 2).filter((o) => o.def === b.web && !o.dead).length >= b.keep) return false;
  const at = gap(s, b);
  ai.spun = { at: tick, ...(at ? { next: at } : {}) };
  return !!at && goVia(s, 'goto', at);
}
