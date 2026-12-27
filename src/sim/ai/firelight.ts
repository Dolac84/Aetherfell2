// The edge of the light: hunters that shy from flame (`hunt.shy`) stop where a fire's light ends and walk round it, coming in only once hunger or a blow makes them bold
import type { Creature, Entity, SimContext, Vec2 } from '../../types';
import { TICK_RATE } from '../../types';
import { ablaze, heldLight, seasonWarmth, thingDef } from '../../content';
import { type Senses, go } from './senses';

type Shy = { edge: number; nerve: number; hand: number; off: number };

/** The flame whose light this spot lies deepest in, and how far off it keeps a shy beast (m): a fire on the ground, or one held out in a hand (half as far). */
export function flameOver(ctx: SimContext, at: Vec2, z: number, edge: number): { x: number; y: number; r: number; hand: boolean } | undefined {
  let best: { x: number; y: number; r: number; hand: boolean } | undefined;
  let deep = 0;
  for (const o of ctx.query.near(at.x, at.y, ctx.content.rules.senses.lightReach)) {
    if (o.dead || Math.abs(o.z - z) > 3) continue;
    const L = thingDef(ctx.content, o.def).light;
    const held = o.actor || o.alight ? heldLight(ctx.content, o) : undefined;
    const r = L && ablaze(ctx.content, o) ? L.radius * edge : held?.flame ? held.radius * edge * 0.5 : 0;
    const d = r - Math.hypot(o.pos.x - at.x, o.pos.y - at.y);
    if (d > deep) [best, deep] = [{ x: o.pos.x, y: o.pos.y, r, hand: !L }, d];
  }
  return best;
}

/** Walking round someone's light just now, not yet bold enough to come in. */
export const atBay = (ctx: SimContext, e: Entity): boolean => {
  const h = e.ai?.shied;
  return !!h && !h.bold && ctx.state.tick - h.last < 60;
};

/** Held off by the light its prey is in: true while it goes round or draws off, false once it has given this one up, undefined when nothing holds it. */
export function heldOff(s: Senses, P: Shy, prey: Entity): boolean | undefined {
  const { me, ctx } = s;
  const { ai } = me;
  const { tick } = ctx.state;
  const f = s.night ? flameOver(ctx, prey.pos, prey.z, P.edge) : undefined;
  if (!f) {
    delete ai.shied;
    return undefined;
  }
  if (!ai.shied || tick - ai.shied.last > 60 * TICK_RATE) ai.shied = { at: tick, last: tick };
  const h = ai.shied;
  h.last = tick;
  // Struck, or one of the pack already in: no light holds it.
  if (h.bold || me.actor.lastAttacker === prey.id || kin(ctx, me).some((o) => o.ai?.shied?.bold)) {
    h.bold = true;
    return undefined;
  }
  if (h.gone !== undefined) {
    if (tick < h.gone) return Math.hypot(f.x - me.pos.x, f.y - me.pos.y) < f.r * 3.5 ? away(s, f) : false;
    delete h.gone;
    h.at = tick;
  }
  if (tick - h.at > (f.hand ? P.hand : P.nerve) * TICK_RATE * (0.8 + (me.id % 5) * 0.1)) {
    ctx.emit({ type: 'growl', entity: me.id, x: me.pos.x, y: me.pos.y, call: true });
    if (f.hand || seasonWarmth(ctx.state.weather) < 0) {
      h.bold = true;
      return undefined;
    }
    h.gone = tick + P.off * TICK_RATE;
    return away(s, f);
  }
  if ((tick + me.id * 53) % 160 < 14) ctx.emit({ type: 'growl', entity: me.id, x: me.pos.x, y: me.pos.y });
  const a = Math.atan2(me.pos.y - f.y, me.pos.x - f.x) + (Math.floor(tick / 400 + me.id) % 2 ? 0.45 : -0.45);
  const r = f.r + 1.5;
  return go(s, 'goto', { x: f.x + Math.cos(a) * r, y: f.y + Math.sin(a) * r });
}

const kin = (ctx: SimContext, me: Creature): Entity[] => ctx.query.near(me.pos.x, me.pos.y, 30).filter((o) => o !== me && !o.dead && o.def === me.def);

function away(s: Senses, f: Vec2): true {
  const { me } = s;
  const a = Math.atan2(me.pos.y - f.y, me.pos.x - f.x);
  return go(s, 'goto', { x: me.pos.x + Math.cos(a) * 12, y: me.pos.y + Math.sin(a) * 12 });
}
