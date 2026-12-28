// Hulls meeting on the water: they shove each other off by their weight, and run together hard enough they stave each other's planks in
import type { CraftDef, Entity, FloatDef, SimContext } from '../../types';
import { bodyOf, thingDef } from '../../content';
import { aboard, offHull } from '../hullRoom';
import { stoveIn } from './craftMend';
import { crash } from './craftWreck';

/** Share of the keel's box that is really hull (bow and stern are rounded), and the most speed (m/s) they are eased apart at. */
const FULL = 0.86;
const EASE = 0.9;

interface Hull {
  e: Entity;
  cd: CraftDef;
  f: FloatDef;
  x: number;
  y: number;
  hx: number;
  hy: number;
  c: number;
  s: number;
}

function hullOf(e: Entity, cd: CraftDef, f: FloatDef): Hull {
  const [x0, y0, x1, y1] = f.keel;
  const m = aboard(e, cd, (x0 + x1) / 2, (y0 + y1) / 2);
  return { e, cd, f, x: m.x, y: m.y, hx: ((x1 - x0) / 2) * FULL, hy: ((y1 - y0) / 2) * FULL, c: Math.cos(e.angle), s: Math.sin(e.angle) };
}

const spread = (h: Hull, ax: number, ay: number): number => Math.abs(h.c * ax + h.s * ay) * h.hx + Math.abs(h.c * ay - h.s * ax) * h.hy;

/** The shortest way out of each other: a line from a to b and how far they overlap along it; null: clear of each other. */
function overlap(a: Hull, b: Hull): { x: number; y: number; by: number } | null {
  let best: { x: number; y: number; by: number } | null = null;
  for (const [ax, ay] of [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]] as const) {
    const d = (b.x - a.x) * ax + (b.y - a.y) * ay;
    const by = spread(a, ax, ay) + spread(b, ax, ay) - Math.abs(d);
    if (by <= 0) return null;
    if (!best || by < best.by) best = { x: d < 0 ? -ax : ax, y: d < 0 ? -ay : ay, by };
  }
  return best;
}

/** The corner of one run furthest into the other: where the blow lands. */
function where(a: Hull, b: Hull, n: { x: number; y: number }): { x: number; y: number } {
  let best = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  let deep = -Infinity;
  for (const [h, o, k] of [[a, b, 1], [b, a, -1]] as const) for (const i of [-1, 0, 1]) for (const j of [-1, 1]) {
    const p = { x: h.x + h.c * h.hx * i - h.s * h.hy * j, y: h.y + h.s * h.hx * i + h.c * h.hy * j };
    const [u, v] = [(p.x - o.x) * o.c + (p.y - o.y) * o.s, (p.y - o.y) * o.c - (p.x - o.x) * o.s];
    const d = Math.abs(u) <= o.hx + 0.3 && Math.abs(v) <= o.hy + 0.3 ? ((p.x - h.x) * n.x + (p.y - h.y) * n.y) * k : -Infinity;
    if (d > deep) [best, deep] = [p, d];
  }
  return best;
}

/** After every hull has worked out its speed: those that would run into each other share the blow, and are eased apart. One tied up gives no way. */
export function bump(ctx: SimContext, crafts: readonly Entity[]): void {
  const hulls: Hull[] = [];
  for (const e of crafts) {
    const cd = thingDef(ctx.content, e.def).craft;
    if (cd?.float && e.craft && !e.craft.bare && (e.craft.flood ?? 0) < 1) hulls.push(hullOf(e, cd, cd.float));
  }
  for (let i = 0; i < hulls.length; i++) for (let j = i + 1; j < hulls.length; j++) {
    const [a, b] = [hulls[i] as Hull, hulls[j] as Hull];
    const [p, q] = [a.e.craft, b.e.craft];
    if (!p || !q || (p.moor && q.moor) || Math.hypot(a.x - b.x, a.y - b.y) > a.hx + a.hy + b.hx + b.hy) continue;
    const n = overlap(a, b);
    if (!n) continue;
    const [wa, wb] = [p.moor ? 0 : 1 / a.f.bears, q.moor ? 0 : 1 / b.f.bears];
    const at = where(a, b, n);
    // Speeds where they touch, turning told in.
    const closing = (p.vel.x - p.spin * (at.y - a.e.pos.y) - q.vel.x + q.spin * (at.y - b.e.pos.y)) * n.x + (p.vel.y + p.spin * (at.x - a.e.pos.x) - q.vel.y - q.spin * (at.x - b.e.pos.x)) * n.y;
    const give = closing + Math.min(EASE, n.by * 1.5);
    if (closing > 0.3) crash(ctx, a.f.bears > b.f.bears ? b.e : a.e, a.f.bears > b.f.bears ? b.cd : a.cd, closing, at.x, at.y, Math.max(a.e.z, b.e.z) + 0.8);
    if (give <= 0) continue;
    for (const [c, e, w, k] of [[p, a.e, wa, -1], [q, b.e, wb, 1]] as const) {
      const v = (give * w * k) / (wa + wb);
      c.vel.x += n.x * v;
      c.vel.y += n.y * v;
      // Struck off her middle she is swung round by it.
      const turn = (at.x - e.pos.x) * n.y * v - (at.y - e.pos.y) * n.x * v;
      c.spin = Math.max(-0.5, Math.min(0.5, c.spin + turn * 0.012));
    }
  }
}

/** Metres off her planks a beast's charge lands from. */
const TOUCH = 0.5;
/** Speed (m/s, by its share of the weight) under which a charge only shakes her, the hull cells it stoves in for each m/s past that, and the most it cracks round about. */
const BUTT = { from: 1.6, planks: 0.3, cracks: 2.6 };

/** A beast that has run at a hull strikes it: the lighter the hull against its weight the harder the blow, and she is shoved and swung round by it. */
export function rammed(ctx: SimContext, crafts: readonly Entity[]): void {
  for (const e of crafts) {
    const cd = thingDef(ctx.content, e.def).craft;
    const c = e.craft;
    if (!cd?.float || !c || c.bare || (c.flood ?? 0) >= 1) continue;
    const reach = Math.max(...cd.float.keel.map(Math.abs)) + 6;
    for (const o of ctx.query.near(e.pos.x, e.pos.y, reach)) {
      if (!o.ai?.ram?.on || o.ai.ram.craft !== e.id || o.dead) continue;
      const body = bodyOf(ctx.content, ctx.state.tick, o);
      if (offHull(e, cd, o.pos.x, o.pos.y) > body.radius + TOUCH || o.z > e.z + 2) continue;
      const d = Math.hypot(e.pos.x - o.pos.x, e.pos.y - o.pos.y) || 1;
      const n = { x: (e.pos.x - o.pos.x) / d, y: (e.pos.y - o.pos.y) / d };
      const closing = Math.max(0, (o.vel.x - c.vel.x) * n.x + (o.vel.y - c.vel.y) * n.y);
      const share = body.mass / (body.mass + cd.float.bears);
      const at = { x: o.pos.x + n.x * (body.radius + TOUCH), y: o.pos.y + n.y * (body.radius + TOUCH) };
      const hit = closing * share;
      const [ca, sa] = [Math.cos(e.angle), Math.sin(e.angle)];
      const [fx, fy] = [at.x - e.pos.x, at.y - e.pos.y];
      // Planks only creak at first and give way under the next blow; struck hard enough some are gone at once, under the water.
      crash(ctx, e, cd, Math.min(BUTT.cracks, hit), at.x, at.y, e.z + 0.4);
      const planks = Math.round((hit - BUTT.from) * BUTT.planks * 4) / 4;
      if (planks > 0) stoveIn(ctx, e, cd.pivot[0] + fx * ca + fy * sa, cd.pivot[1] + fy * ca - fx * sa, planks, 0, true);
      const v = c.moor ? 0 : hit * 0.8;
      c.vel.x += n.x * v;
      c.vel.y += n.y * v;
      c.spin = Math.max(-0.5, Math.min(0.5, c.spin + ((at.x - e.pos.x) * n.y - (at.y - e.pos.y) * n.x) * v * 0.03));
      ctx.emit({ type: 'splash', x: at.x, y: at.y, z: e.z + 0.3, force: 1, r: 1.6, vx: -n.x * 2, vy: -n.y * 2, vz: 3 });
      delete o.ai.ram;
      o.ai.mode = 'idle';
      o.ai.think = 0;
      o.vel = { x: -n.x * 1.5, y: -n.y * 1.5 };
    }
  }
}
