// A crew member on foot off their ship: by a way found round walls and houses, kept until it leads there
import type { Creature, SimContext } from '../../types';
import { drive } from './gait';
import { findPath, pathWork } from './paths';

/** How often (ticks) a walker with no way found looks for one again. */
const REFIND = 100;
/** Seconds a walker gets no nearer the next point of their way before they vault what stops them, and how far that takes them (m). */
const BALK = 2.5;
const VAULT = 1.6;

/** On foot toward `to` by a way found round walls and houses (straight at it while none is found), kept on the crew record so their brain's choices never drop it. */
export function walkTo(ctx: SimContext, e: Creature, to: { x: number; y: number }, speed: number): void {
  const c = e.crew;
  if (!c) return;
  let w = c.walk;
  const late = pathWork() > ctx.content.rules.lod.paths;
  // A ship drifts a little all the time: from far off the old way still leads there.
  const slack = Math.max(1, Math.hypot(to.x - e.pos.x, to.y - e.pos.y) * 0.25);
  if (!w || (!late && Math.abs(w.to.x - to.x) + Math.abs(w.to.y - to.y) > slack) || (!w.path.length && ctx.state.tick % REFIND === e.id % REFIND)) {
    w = c.walk = { to: { x: to.x, y: to.y }, path: findPath(ctx, e.pos, to, e.z, e.npc?.role) ?? [] };
  }
  while (w.path.length && Math.hypot((w.path[0] as { x: number }).x - e.pos.x, (w.path[0] as { y: number }).y - e.pos.y) < 0.8) w.path.shift();
  const g = w.path[0] ?? to;
  const dx = g.x - e.pos.x;
  const dy = g.y - e.pos.y;
  const d = Math.hypot(dx, dy) || 1;
  // Brought up against a kerb or a rail's end: over it.
  const t = ctx.state.tick;
  const left = d + w.path.length * 50;
  if (!w.gain || left < w.gain[0] - 0.3) w.gain = [left, t];
  else if (t - w.gain[1] > BALK / ctx.dt) {
    const r = Math.min(1, VAULT / d);
    const [x, y] = [e.pos.x + dx * r, e.pos.y + dy * r];
    const top = Math.max(ctx.tiles.ground(x, y), ctx.state.volume.floorBelow(x, y, e.z + 1.3, e.z - 3));
    delete w.gain;
    c.hop = { to: [x, y, top], over: Math.max(e.z, top) + 0.5, since: t };
    return;
  }
  drive(ctx, e, (dx / d) * speed, (dy / d) * speed);
  e.angle = Math.atan2(dy, dx);
}
