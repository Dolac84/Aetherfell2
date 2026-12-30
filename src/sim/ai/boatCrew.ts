// A crew's ways that are a boat's own: over her side to pier or shallows and back, swimming for her, sat at oar and tiller, bailing, and boarding a craft they are grappled to
import type { CraftDef, Creature, Entity, SimContext } from '../../types';
import { thingDef } from '../../content';
import { drive } from './gait';
import { walkTo } from './crewWalk';
import { across, gangway, hopTo } from './crossing';
import { type P3, deckOf, toLocal, toWorld, walkDeck } from './deckWay';

/** From this far off they no longer go after a craft that left them (m). */
const LEFT = 220;
/** Water aboard (share of what sinks her) that sends a hand to bail, and at which they leave off. */
const BAIL = 0.06;
const DRY = 0.02;

/** The seat of a fitting whose worker is held in it (craft metres; `z` its deck); none: they stand by it. */
export function seatOf(ctx: SimContext, fit: Entity, z: number): P3 | null {
  const st = thingDef(ctx.content, fit.def).station;
  const r = fit.ride;
  if (!st?.held || !r) return null;
  const [back, side] = st.seat ?? [0.9, 0];
  const [c, s] = [Math.cos(r.face), Math.sin(r.face)];
  return [r.x - c * back - s * side, r.y - s * back + c * side, z];
}

/** Ashore from a boat: to her side where a step down is nearest, and over it. Null: nowhere to step to (they stay at their work). */
export function overSide(ctx: SimContext, e: Creature, s: Entity, cd: CraftDef, speed: number): boolean | null {
  const g = gangway(ctx, s, cd);
  if (!g) return null;
  if (walkDeck(ctx, e, s, cd, g.deck, speed, 0.7)) return true;
  hopTo(ctx, e, g.out, Math.max(s.z + (cd.float?.rim ?? 1), g.out[2]) + 0.25);
  return true;
}

/** Back aboard: from another craft across the gap, off pier or beach over her side. False: by her ladder. */
export function climbIn(ctx: SimContext, e: Creature, s: Entity, cd: CraftDef, speed: number, wet: boolean): boolean {
  const from = e.aboard !== undefined && e.aboard !== s.id ? ctx.state.entities.get(e.aboard) : undefined;
  const fd = from?.craft ? thingDef(ctx.content, from.def).craft : undefined;
  const far = Math.hypot(s.pos.x - e.pos.x, s.pos.y - e.pos.y);
  if (far > LEFT) {
    // She is gone without them: they are on their own now.
    delete e.crew;
    e.ai.home = { x: e.pos.x, y: e.pos.y };
    return true;
  }
  if (from && fd) {
    if (!across(ctx, e, from, fd, s, cd, speed)) drive(ctx, e, 0, 0);
    return true;
  }
  const g = wet ? null : gangway(ctx, s, cd);
  if (!g) return false;
  const [dx, dy] = [g.out[0] - e.pos.x, g.out[1] - e.pos.y];
  const d = Math.hypot(dx, dy);
  if (d > 6) walkTo(ctx, e, { x: g.out[0], y: g.out[1] }, speed);
  else if (d > 0.9) {
    if (e.crew) delete e.crew.walk;
    drive(ctx, e, (dx / d) * speed, (dy / d) * speed);
    e.angle = Math.atan2(dy, dx);
  } else hopTo(ctx, e, g.deck, Math.max(s.z + (cd.float?.rim ?? 1), e.z) + 0.25, s.id);
  return true;
}

/** The fittings to bail her at while she has water in her; null: she is dry enough. */
export function bailers(ctx: SimContext, s: Entity, cd: CraftDef, fit: number | undefined): readonly string[] | null {
  const ch = cd.float?.bail.channel;
  if (ch === undefined) return null;
  const is = (def: string | undefined): boolean => def !== undefined && thingDef(ctx.content, def).station?.channel === ch;
  const at = is(ctx.state.entities.get(fit ?? -1)?.def);
  if ((s.craft?.flood ?? 0) < (at ? DRY : BAIL)) return null;
  return [...new Set(cd.fittings.map((f) => f.thing).filter(is))];
}

/** Someone come aboard to do her crew harm, the nearest to one of them. */
export function menace(ctx: SimContext, e: Creature, s: Entity): Entity | undefined {
  let best: Entity | undefined;
  for (const o of ctx.query.near(s.pos.x, s.pos.y, 20)) {
    if (o.dead || !o.actor || o.aboard !== s.id || o.crew?.craft === s.id || !(o.id === e.ai.target || (o.faction !== e.faction && !o.player))) continue;
    if (!best || Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) < Math.hypot(best.pos.x - e.pos.x, best.pos.y - e.pos.y)) best = o;
  }
  return best;
}

/** Fleeing with nothing but water or air round the deck: to the spot of it farthest from whoever came aboard. */
export function cower(ctx: SimContext, e: Creature, s: Entity, cd: CraftDef, speed: number): boolean {
  const foe = menace(ctx, e, s);
  let to: P3 | undefined;
  let bd = -1;
  if (foe) for (const p of cd.walk?.points ?? []) {
    const w = toWorld(s, cd, p[0], p[1]);
    const d = Math.hypot(w.x - foe.pos.x, w.y - foe.pos.y) - Math.hypot(w.x - e.pos.x, w.y - e.pos.y) * 0.4;
    if (d > bd) [to, bd] = [p, d];
  }
  if (!to || !walkDeck(ctx, e, s, cd, to, speed, 0.6)) drive(ctx, e, 0, 0);
  if (foe) e.angle = Math.atan2(foe.pos.y - e.pos.y, foe.pos.x - e.pos.x);
  return true;
}

/** The nearest of a craft's defenders to someone on her deck: her crew, or a traveller aboard; none left, or terms offered: her biggest store. */
function goal(ctx: SimContext, e: Creature, q: Entity): Entity | undefined {
  let best: Entity | undefined;
  let bd = Infinity;
  let hold: Entity | undefined;
  let most = 0;
  for (const o of ctx.query.near(q.pos.x, q.pos.y, 20)) {
    if (o.dead) continue;
    const slots = o.ride?.craft === q.id ? (thingDef(ctx.content, o.def).store?.slots ?? 0) : 0;
    if (slots > most) [hold, most] = [o, slots];
    if (e.ai.terms === q.id || o.aboard !== q.id || o.faction === e.faction || !(o.player || o.crew?.craft === q.id)) continue;
    const d = Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y);
    if (d < bd) [best, bd] = [o, d];
  }
  return best ?? hold;
}

/** A boarder while their ship lies grappled to another: over the gap, then after whoever defends her, then to her hold. Null: nothing to board, or not yet. */
export function boarding(ctx: SimContext, e: Creature, s: Entity, cd: CraftDef, speed: number): boolean | null {
  const by = s.craft?.course?.by;
  const q = by === undefined ? undefined : ctx.state.entities.get(by);
  const qd = q?.craft && !q.dead ? thingDef(ctx.content, q.def).craft : undefined;
  if (!q || !qd) return null;
  if (e.aboard === s.id) return (s.craft?.fast ?? -99) > ctx.state.tick - 3 && across(ctx, e, s, cd, q, qd, speed) ? true : null;
  if (e.aboard !== q.id) return null;
  const to = goal(ctx, e, q);
  if (!to) return null;
  const [x, y] = toLocal(q, qd, to.pos.x, to.pos.y);
  if (walkDeck(ctx, e, q, qd, [x, y, deckOf(qd, to.z - q.z)], speed, 1.4)) return true;
  drive(ctx, e, 0, 0);
  e.angle = Math.atan2(to.pos.y - e.pos.y, to.pos.x - e.pos.x);
  return true;
}
