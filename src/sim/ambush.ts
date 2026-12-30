// Lying in wait: someone with a score gets into cover beside the way their traveller is walking, keeps still there, and bursts out when they pass, or stands up cursing if they are looked straight at first
import type { Entity, SimContext, Vec2 } from '../types';
import { bodyOf, direction, fillText } from '../content';
import { noWay } from './comings';
import { heatOf, journal, know, markScore, placeBy } from './scoreMarks';
import { inGrass } from './sight';
import { isHandOf } from './stances';

/** Eyes of someone crouched, of their standing height. */
const LOW = 0.5;

/** The best cover beside the traveller's way: out of their sight or down in tall grass, nearest to where this one is. */
function coverBy(ctx: SimContext, e: Entity, p: Entity): Vec2 | null {
  const A = ctx.content.scores.comings.ambush;
  const height = bodyOf(ctx.content, ctx.state.tick, e).height;
  const eye = p.z + bodyOf(ctx.content, ctx.state.tick, p).height * 0.9;
  const pace = Math.hypot(p.vel.x, p.vel.y);
  // Standing about, they are most likely to come this way.
  const a = pace > 0.5 ? Math.atan2(p.vel.y, p.vel.x) : Math.atan2(e.pos.y - p.pos.y, e.pos.x - p.pos.x);
  let best: Vec2 | null = null;
  let least = Infinity;
  for (let r = A.ahead[0]; r <= A.ahead[1]; r += 3) {
    for (let k = 0; k < 6; k++) {
      const side = (k % 2 ? -1 : 1) * (A.aside[0] + ((A.aside[1] - A.aside[0]) * Math.floor(k / 2)) / 2);
      const x = p.pos.x + Math.cos(a) * r - Math.sin(a) * side;
      const y = p.pos.y + Math.sin(a) * r + Math.cos(a) * side;
      if (ctx.tiles.blocked(x, y) || ctx.tiles.info(x, y).liquid) continue;
      const ground = ctx.tiles.ground(x, y);
      const z = Math.max(ground, ctx.state.volume.floorBelow(x, y, e.z + 0.6));
      if (Math.abs(z - e.z) > 6 || ctx.matter.solid(x, y, z + 0.4) || ctx.matter.solid(x, y, z + height * 0.8)) continue;
      const grass = inGrass(ctx, { ...e, pos: { x, y }, z });
      if (grass >= 1 && ctx.matter.clearLine(p.pos.x, p.pos.y, eye, x, y, z + height * LOW)) continue;
      const far = Math.hypot(x - e.pos.x, y - e.pos.y);
      // They have to be down before the traveller is there.
      if (pace > 0.5 && far / 4.5 > r / pace) continue;
      if (far + grass * 6 < least) [best, least] = [{ x, y }, far + grass * 6];
    }
  }
  return best;
}

/** Their traveller is in sight and has not been spoken to: into cover ahead of them. False when there is none to be had. */
export function hideFrom(ctx: SimContext, e: Entity, p: Entity): boolean {
  const A = ctx.content.scores.comings.ambush;
  if (!e.ai || Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) < A.springs * 1.5) return false;
  const at = coverBy(ctx, e, p);
  if (!at) return false;
  const tick = ctx.state.tick;
  e.ai.lurk = { who: p.id, ...at, since: tick, until: tick + A.ticks, least: Infinity, eyed: 0 };
  delete e.ai.trek;
  return true;
}

/** Whether the traveller is looking right at them, near enough to make them out. */
function lookedAt(ctx: SimContext, e: Entity, p: Entity, d: number): boolean {
  const S = ctx.content.scores.comings.ambush.spotted;
  if (d > Math.max(S.sees * inGrass(ctx, e), S.sees / 2)) return false;
  const off = Math.atan2(e.pos.y - p.pos.y, e.pos.x - p.pos.x) - p.angle;
  if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > S.arc) return false;
  const eye = p.z + bodyOf(ctx.content, ctx.state.tick, p).height * 0.9;
  return ctx.matter.clearLine(p.pos.x, p.pos.y, eye, e.pos.x, e.pos.y, e.z + bodyOf(ctx.content, ctx.state.tick, e).height * LOW);
}

/** Out of cover: at the traveller, or, found out first, to their feet to face them. */
function up(ctx: SimContext, e: Entity, p: Entity, seen: boolean): void {
  const { state, content } = ctx;
  const A = content.scores.comings.ambush;
  const s = e.scores?.find((x) => x.with === p.player?.name);
  if (!e.ai || !e.actor || !s) return;
  delete e.ai.lurk;
  e.actor.crouch = false;
  ctx.emit({ type: 'sprung', entity: e.id, player: p.id, seen, x: e.pos.x, y: e.pos.y, z: e.z });
  markScore(ctx, e, p, seen ? A.marks.seen : A.marks.sprung, {}, seen);
  know(ctx, p, e);
  s.met = state.tick;
  // It works once.
  noWay(s);
  if (seen) {
    ctx.emit({ type: 'say', speaker: e.id, text: A.seen });
    if (heatOf(ctx, e, s) > 0) s.stand = state.tick + content.scores.parley.ticks;
    delete s.said;
    return;
  }
  journal(ctx, fillText(A.journal, { name: e.called ?? '', place: placeBy(ctx, e.pos) }));
  (e.ai.feels ??= {})[p.id] = -1;
  Object.assign(e.ai, { mode: 'chase', target: p.id, goal: { x: p.pos.x, y: p.pos.y }, think: 0 });
}

/** One tick of it: getting there, keeping still, and how it ends. */
export function lieInWait(ctx: SimContext, e: Entity): void {
  const { state, content } = ctx;
  const A = content.scores.comings.ambush;
  const { ai, actor } = e;
  const L = ai?.lurk;
  if (!ai || !actor || !L) return;
  const p = state.entities.get(L.who);
  const s = e.scores?.find((x) => x.with === p?.player?.name);
  const d = p ? Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) : Infinity;
  if (!p || p.dead || !s || e.dead || ai.yielded || ai.routed !== undefined || (p.player?.downed ?? 0) > 0 || d > A.loses || state.tick > L.until) {
    delete ai.lurk;
    actor.crouch = false;
    ai.think = 0;
    // Tired of lying there with the traveller in plain sight: they walk up after all.
    if (p && s && state.tick > L.until && d < A.loses) {
      s.way = 'face';
      ctx.emit({ type: 'say', speaker: e.id, text: fillText(A.bored, { who: s.with }) });
    }
    return;
  }
  L.least = Math.min(L.least, d);
  if (Math.abs(p.z - e.z) < 4 && (d < A.springs || (L.least < A.springs * 1.6 && d > L.least + 1.5))) return up(ctx, e, p, false);
  const left = Math.hypot(L.x - e.pos.x, L.y - e.pos.y);
  ai.target = null;
  ai.think = Math.max(ai.think, 5);
  delete ai.trek;
  if (left > 0.7 && state.tick - L.since < 300) {
    actor.crouch = left < 4;
    Object.assign(ai, { mode: left < 4 ? 'goto' : 'run', goal: { x: L.x, y: L.y } });
    return;
  }
  actor.crouch = true;
  Object.assign(ai, { mode: 'idle', goal: null });
  e.angle = Math.atan2(p.pos.y - e.pos.y, p.pos.x - e.pos.x);
  L.eyed = Math.max(0, L.eyed + (lookedAt(ctx, e, p, d) ? 1 : -0.5));
  if (L.eyed >= A.spotted.ticks) return up(ctx, e, p, true);
  if ((state.tick + e.id) % A.stirs === 0) ctx.emit({ type: 'rustled', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z });
  if (!L.told && (state.tick + e.id) % 10 === 0) warn(ctx, e, p, A.warned);
}

/** One of the traveller's own makes them out first, and says where. */
function warn(ctx: SimContext, e: Entity, p: Entity, reach: number): void {
  const A = ctx.content.scores.comings.ambush;
  const by = ctx.query.near(e.pos.x, e.pos.y, reach).find((o) => !o.dead && !o.ai?.asleep && isHandOf(ctx, o, p) && (inGrass(ctx, e) < 1 || ctx.matter.clearLine(o.pos.x, o.pos.y, o.z + 1.5, e.pos.x, e.pos.y, e.z + 0.9)));
  if (!by || !e.ai?.lurk) return;
  e.ai.lurk.told = true;
  const text = fillText(A.warns[ctx.rng.int(A.warns.length)] ?? '', { dir: direction(p.pos, e.pos) });
  ctx.emit({ type: 'say', speaker: by.id, text: text.replace(/(^|[.!?] )([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase()) });
}
