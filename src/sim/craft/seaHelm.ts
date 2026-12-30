// A boat's crew at work: the hand at her tiller picks a heading by wind, depth and what lies in the way, and those at oars, sail and bucket do their part
import type { CourseData, CraftDef, Entity, FloatDef, SimContext, Vec2 } from '../../types';
import { thingDef } from '../../content';
import { aboard } from '../hullRoom';
import { sits } from './floating';
import { heldFast } from './grapnel';
import { driveOf } from './sail';

/** Ticks between hands at the levers, and headings weighed each time. */
const LOOK = 5;
const HEADINGS = 24;
/** Water wanted under the keel (m), and the wind (as a share of what her canvas stands) she is reefed to. */
const SPARE = 0.35;
const REEF = 0.85;
/** Clear water ahead she wants before she comes about (m). */
const ROOM = 9;
/** She comes in no faster than this at a beach (m/s), nor slower. */
const RUN_IN = 1.3;
const CREEP = 0.6;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Every lever aboard that a hand of the crew has hold of or reaches from their own (a tiller reaches the sail), by channel. A player's own station is left to them. */
function levers(ctx: SimContext, posts: readonly Entity[]): Map<string, Entity[]> {
  const out = new Map<string, Entity[]>();
  const add = (ch: string, o: Entity): void => {
    const l = out.get(ch);
    if (!l) out.set(ch, [o]);
    else if (!l.includes(o)) l.push(o);
  };
  const byPlayer = (o: Entity): boolean => !!ctx.state.entities.get(o.control?.by ?? -1)?.player;
  for (const o of posts) {
    const st = thingDef(ctx.content, o.def).station;
    const by = ctx.state.entities.get(o.control?.by ?? -1);
    if (!st || !by?.crew || by.player || by.dead) continue;
    add(st.channel, o);
    for (const w of st.works ?? []) for (const q of posts) if (q !== o && thingDef(ctx.content, q.def).station?.channel === w.channel && !byPlayer(q)) add(w.channel, q);
  }
  return out;
}

/** Whether her keel would touch, or a pier or ice stand in the way, at a spot. */
function foul(ctx: SimContext, x: number, y: number, deep: number, z: number, top: number): boolean {
  const { tiles, state } = ctx;
  if (!tiles.loaded(x, y)) return false;
  const lvl = tiles.waterLevel(x, y);
  return tiles.ground(x, y) > lvl - deep || tiles.blocked(x, y) || (tiles.info(x, y).level && !tiles.info(x, y).liquid) || state.volume.rawSolid(x, y, z + 0.4, z + top);
}

/** Alongside another craft: a spot off her nearer side a little ahead of where she is now, and the way she points. */
function beside(e: Entity, cd: CraftDef, q: Entity, qd: CraftDef, D: number): { at: Vec2; yaw: number; speed: number } {
  const half = (d: CraftDef): number => (d.float ? (d.float.keel[3] - d.float.keel[1]) / 2 : 3);
  const [nx, ny] = [-Math.sin(q.angle), Math.cos(q.angle)];
  const side = (e.pos.x - q.pos.x) * nx + (e.pos.y - q.pos.y) * ny < 0 ? -1 : 1;
  const off = side * (half(cd) + half(qd) + 0.9);
  const v = q.craft?.vel ?? { x: 0, y: 0 };
  const lead = Math.min(12, D / 3);
  const speed = v.x * Math.cos(q.angle) + v.y * Math.sin(q.angle);
  const back = Math.abs(speed) < 0.6 && Math.cos(e.angle - q.angle) < 0;
  return { at: { x: q.pos.x + nx * off + v.x * lead, y: q.pos.y + ny * off + v.y * lead }, yaw: back ? q.angle + Math.PI : q.angle, speed: Math.abs(speed) };
}

/** What her crew does with her this moment, toward her course (none: she is hove to; tied up: all is let be). */
export function crewSail(ctx: SimContext, e: Entity, cd: CraftDef, f: FloatDef, posts: readonly Entity[]): void {
  const c = e.craft;
  if (!c || (ctx.state.tick + e.id) % LOOK !== 0) return;
  const hands = levers(ctx, posts);
  if (!hands.size) return;
  const set = (ch: string, v: number): void => {
    for (const o of hands.get(ch) ?? []) if (o.control) o.control.v += clamp(v - o.control.v, -0.35, 0.35);
  };
  set(f.bail.channel, (c.flood ?? 0) > 0.03 ? 1 : 0);
  const oars = hands.has(cd.thrust.channel) ? cd.thrust.speed : 0;
  const course = c.course;
  if (c.moor || !course || heldFast(ctx, e) !== undefined) {
    set(cd.thrust.channel, 0);
    if (cd.sail) set(cd.sail.channel, 0);
    set(cd.turn.channel, 0);
    return;
  }
  const { wind } = ctx.state.weather;
  const blow = Math.hypot(wind.x, wind.y) * (1 + (cd.storm?.push ?? 0) * 0.3);
  const canvas = cd.sail && hands.has(cd.sail.channel) ? clamp(2 - blow / (cd.sail.holds * REEF), 0.15, 1) : 0;
  const sailing = (h: number): number => (cd.sail && canvas > 0 ? canvas * cd.sail.power * blow * Math.max(0, driveOf(ctx.content.rules.sea.drive, wind.x * Math.cos(h) + wind.y * Math.sin(h), wind.y * Math.cos(h) - wind.x * Math.sin(h))) : 0);

  // Where to: the course's own spot, or alongside a craft.
  let at: Vec2 = course;
  let D = Math.hypot(at.x - e.pos.x, at.y - e.pos.y);
  let lie: { yaw: number; speed: number } | null = null;
  const q = course.by !== undefined ? ctx.state.entities.get(course.by) : undefined;
  const qd = q?.craft && !q.dead ? thingDef(ctx.content, q.def).craft : undefined;
  if (q && qd) {
    const b = beside(e, cd, q, qd, Math.hypot(q.pos.x - e.pos.x, q.pos.y - e.pos.y));
    at = b.at;
    lie = b;
    D = Math.hypot(at.x - e.pos.x, at.y - e.pos.y);
  }
  const u = c.vel.x * Math.cos(e.angle) + c.vel.y * Math.sin(e.angle);
  const long = (f.keel[2] - f.keel[0]) / 2;
  const h = lie && D < long * 1.2 ? lie.yaw : pick(ctx, e, f, course, at, D, oars, sailing, q?.id);
  c.heading = h;
  // Something close ahead and no way on, or she must come about with no room to: backed off it by the oars till there is.
  const deep = sits(e, f) + SPARE;
  const near = (d: number): boolean => [-1, 0, 1].some((k) => {
    const p = aboard(e, cd, cd.pivot[0] + Math.sign(d) * long + d, cd.pivot[1] + k * (f.keel[3] - f.keel[1]) * 0.4);
    return foul(ctx, p.x, p.y, deep, e.z, f.rim);
  });
  const landing = course.land && D < long + 14;
  if (landing || !near(ROOM)) delete c.astern;
  else if (Math.abs(u) < 0.5 && oars > 0 && (near(2) || Math.abs(wrap(h - e.angle)) > 1.4)) c.astern = true;
  if (c.astern && !near(-1.5)) {
    set(cd.thrust.channel, -1);
    if (cd.sail) set(cd.sail.channel, 0);
    set(cd.turn.channel, clamp(wrap(h - e.angle) * 1.5, -1, 1));
    return;
  }
  // As fast as she may: all she has, or slowing to come in, or keeping pace with whoever she lies beside.
  let want = course.slow ?? Infinity;
  if (lie) want = Math.min(want, lie.speed + 0.3 + D * cd.thrust.accel * 0.7);
  else if (course.land) want = Math.min(want, clamp(0.4 + D * cd.thrust.accel * 0.6, CREEP, D < 25 ? RUN_IN : 99));
  if (Math.abs(wrap(h - e.angle)) > 1.2) want = Math.min(want, 1);
  const blown = sailing(e.angle);
  const furl = course.land && D < 22 && oars > 0;
  const share = furl || blown <= 0.05 ? 0 : Math.min(1, want / blown);
  if (cd.sail) set(cd.sail.channel, share * canvas);
  const made = blown * share;
  // Good wind rests the rowers, unless they are after someone.
  const pull = want < u - 0.5 ? -0.6 : !lie && made > oars * 1.1 ? 0 : clamp((want - made) / Math.max(0.1, oars), 0, 1);
  set(cd.thrust.channel, pull);
  set(cd.turn.channel, clamp(wrap(h - e.angle) * 1.7 - c.spin * 1.4, -1, 1));
}

/** The heading that brings her there soonest: what she would make on each by oars and wind, less what she would run into. */
function pick(ctx: SimContext, e: Entity, f: FloatDef, course: CourseData, at: Vec2, D: number, oars: number, sailing: (h: number) => number, by: number | undefined): number {
  const to = Math.atan2(at.y - e.pos.y, at.x - e.pos.x);
  const long = (f.keel[2] - f.keel[0]) / 2;
  const wide = (f.keel[3] - f.keel[1]) / 2 + 0.6;
  const deep = sits(e, f) + SPARE;
  const others = ctx.query.lively().filter((o) => o !== e && o.id !== by && o.craft && !o.dead && thingDef(ctx.content, o.def).craft?.float && Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) < 48);
  const top = Math.max(0.5, oars, sailing(Math.atan2(ctx.state.weather.wind.y, ctx.state.weather.wind.x)));
  // The last of the way up a beach is straight in.
  if (course.land && D < long + 20) return to;
  let best = to;
  let score = -Infinity;
  for (let i = -1; i < HEADINGS; i++) {
    const h = i < 0 ? to : (i / HEADINGS) * Math.PI * 2;
    const [cx, cy] = [Math.cos(h), Math.sin(h)];
    let s = Math.max(0.15, oars + sailing(h)) * Math.cos(h - to);
    if (e.craft?.heading !== undefined) s += top * 0.14 * Math.max(0, 1 - Math.abs(wrap(h - e.craft.heading)) / 0.5);
    for (const [r, w] of [[4, 3], [11, 1.8], [24, 0.8]] as const) {
      if (long + r > D && (course.land || r > 5)) break;
      for (const k of r > 20 ? [0] : [-1, 0, 1]) {
        if (!foul(ctx, e.pos.x + cx * (long + r) - cy * wide * k, e.pos.y + cy * (long + r) + cx * wide * k, deep, e.z, f.rim)) continue;
        s -= top * w;
        break;
      }
    }
    for (const o of others) {
      const [dx, dy] = [o.pos.x - e.pos.x, o.pos.y - e.pos.y];
      const ahead = dx * cx + dy * cy;
      if (ahead > 0 && ahead < 40 && ahead < D + long && Math.abs(dy * cx - dx * cy) < wide + 5) s -= top * 1.6 * (1 - ahead / 45);
    }
    if (s > score) [best, score] = [h, s];
  }
  return best;
}
