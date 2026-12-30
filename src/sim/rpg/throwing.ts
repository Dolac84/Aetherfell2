import type { Entity, ItemId, PlayerData, SimContext, ThrowAim } from '../../types';
import { bagOf, addItem, removeItem } from '../../types';
import { handsOf, itemDef, itemWeapon, throwSpeed } from '../../content';
import { alight } from '../heldReact';
import { handle } from '../handling';

/** Below this much of the screen height, letting go is a gentle drop instead of a throw. */
const DROP_BELOW = 0.15;

/** A traveller who is down can do nothing with their hands. */
const down = (e: Entity): boolean => (e.player?.downed ?? 0) > 0;

/**
 * An item thrown from the bag: by a player (dragged out and let go over the view) or a creature
 * (its brain's `throw` behaviour). The aim's yaw turns the throw, `lift` raises it, `power` 0..1 is
 * how hard; very gentle simply sets it down in front. Any item can be thrown; things with a
 * `thrown` burst still burst where they land.
 */
export function throwFromBag(ctx: SimContext, e: Entity, aim: ThrowAim): void {
  if (down(e) || !itemDef(ctx.content, aim.item) || !removeItem(bagOf(e), aim.item, 1)) return;
  // With no hand to throw it, it only falls out of the pack.
  if (aim.speed === undefined && handsOf(ctx.content, e)) handle(ctx, e, 'toss', { x: e.pos.x, y: e.pos.y, z: e.z + 1.2 });
  letGo(ctx, e, handsOf(ctx.content, e) ? aim : { item: aim.item, yaw: aim.yaw, lift: 0, power: 0 });
}

/**
 * G: what is in the hands leaves them. Looking down (below `rules.items.dropPitch`) sets it at your
 * feet; otherwise it is thrown hard where you look. The same throw as from the bag.
 */
export function throwHeld(ctx: SimContext, e: Entity, p: PlayerData): void {
  const a = e.actor;
  const item = a?.weapon;
  if (!a || !item || down(e)) return;
  a.weapon = null;
  ctx.emit({ type: 'equip', entity: e.id, item: null });
  const atFeet = p.input.pitch < ctx.content.rules.items.dropPitch;
  letGo(ctx, e, { item, yaw: e.angle, lift: p.input.pitch * 0.9, power: atFeet ? 0 : 1 }, atFeet, alight(ctx, e, item));
}

/** How finely the way out is looked along (m): finer than the thinnest wall, a quarter of a tile. */
const OUT_STEP = 0.25;

/**
 * Where something leaving the hands appears: `dist` out along the facing, or nearer when a wall (or a wall of the 3D
 * layer) stands in the way, so nothing dropped, thrown or built against a wall ends up inside it or beyond it.
 */
export function outFrom(ctx: SimContext, e: Entity, cos: number, sin: number, dist: number, z: number): { x: number; y: number } {
  const open = (d: number): boolean => {
    const x = e.pos.x + cos * d;
    const y = e.pos.y + sin * d;
    return !ctx.tiles.blocked(x, y) && !ctx.state.volume.solidBetween(x, y, z - 0.2, z + 0.2);
  };
  for (const d of [dist, dist * 0.5]) {
    // The whole way out must be clear, not just the end: a thin wall is not to be passed through.
    let clear = true;
    for (let t = OUT_STEP; clear && t < d; t += OUT_STEP) clear = open(t);
    if (clear && open(d)) return { x: e.pos.x + cos * d, y: e.pos.y + sin * d };
  }
  return { x: e.pos.x, y: e.pos.y };
}

/** One item leaving someone's hands: set down in front (or at the feet), or thrown along the aim. */
function letGo(ctx: SimContext, e: Entity, aim: ThrowAim, atFeet = false, flame: { alight?: true; litBy?: number } = {}): void {
  const def = itemDef(ctx.content, aim.item);
  if (!def) return;
  const yaw = Number.isFinite(aim.yaw) ? aim.yaw : e.angle;
  const lift = Math.max(-1.2, Math.min(1.2, Number.isFinite(aim.lift) ? aim.lift : 0));
  const power = Math.max(0, Math.min(1, Number.isFinite(aim.power) ? aim.power : 0));
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  if (aim.speed !== undefined && Number.isFinite(aim.speed)) {
    loose(ctx, e, aim.item, cos, sin, lift, Math.max(1, Math.min(120, aim.speed)));
    return;
  }
  if (power < DROP_BELOW) {
    const z = e.z + 0.9;
    const near = atFeet ? 0.35 : 0.7;
    const at = outFrom(ctx, e, cos, sin, near, z);
    ctx.spawn('looseItem', at.x, at.y, {
      z,
      prevZ: z,
      vel: { x: cos * near * 1.7, y: sin * near * 1.7 },
      vz: 0.6,
      item: { id: aim.item, count: 1 },
      ...flame,
    });
    return;
  }
  const full = throwSpeed(def, e.actor?.sheet.stats.might ?? 5);
  const t = (power - DROP_BELOW) / (1 - DROP_BELOW);
  const sp = 2.5 + (full - 2.5) * t;
  const z = e.z + 1.4;
  const at = outFrom(ctx, e, cos, sin, 0.5, z);
  const it = ctx.spawn('looseItem', at.x, at.y, {
    z,
    prevZ: z,
    vel: { x: cos * Math.cos(lift) * sp + e.vel.x, y: sin * Math.cos(lift) * sp + e.vel.y },
    vz: 1 + Math.sin(lift) * sp,
    item: { id: aim.item, count: 1 },
    thrownBy: e.id,
    ...flame,
  });
  ctx.emit({ type: 'thrown', entity: it.id, x: it.pos.x, y: it.pos.y });
}

/** Loosed from a launcher: straight out along the aim from the eye, no lob, the shooter's own speed carried with it. */
function loose(ctx: SimContext, e: Entity, item: ItemId, cos: number, sin: number, lift: number, sp: number): void {
  const z = e.z + ctx.content.rules.items.looseFrom;
  const at = outFrom(ctx, e, cos, sin, 0.4, z);
  const bow = e.actor?.weapon && itemWeapon(ctx.content, e.actor.weapon)?.shoots ? e.actor.weapon : undefined;
  ctx.spawn('looseItem', at.x, at.y, {
    z,
    prevZ: z,
    vel: { x: cos * Math.cos(lift) * sp + e.vel.x, y: sin * Math.cos(lift) * sp + e.vel.y },
    vz: Math.sin(lift) * sp,
    item: { id: item, count: 1 },
    thrownBy: e.id,
    ...(bow ? { sentBy: bow } : {}),
  });
}

/**
 * A loose item taken into the bag: a player drags it from the view, a creature's `grab` behaviour
 * reaches for it. Only if it is still lying there, within reach (rules.pickReach) and not behind a
 * wall, closed door, tree or hillside.
 */
export function pickFromView(ctx: SimContext, e: Entity, id: number): ItemId | null {
  const it = ctx.state.entities.get(id);
  const tell = (text: string): void => {
    if (e.player) ctx.emit({ type: 'notice', player: e.id, text });
  };
  if (!it?.item || it.dead || it.heldBy !== null || !e.actor || down(e)) return null;
  const eyeZ = e.z + 1.5;
  const dx = it.pos.x - e.pos.x;
  const dy = it.pos.y - e.pos.y;
  const dz = it.z + 0.1 - eyeZ;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > ctx.content.rules.pickReach) {
    tell('That is too far away to reach.');
    return null;
  }
  const { tiles } = ctx;
  const ix = Math.floor(it.pos.x);
  const iy = Math.floor(it.pos.y);
  const steps = Math.ceil(Math.hypot(dx, dy) / 0.25);
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    const x = e.pos.x + dx * k;
    const y = e.pos.y + dy * k;
    if (Math.floor(x) === ix && Math.floor(y) === iy) continue;
    const z = eyeZ + dz * k;
    const g = tiles.ground(x, y);
    if (z < g - 0.05 || (tiles.blocked(x, y) && z < g + tiles.info(x, y).height)) {
      tell('You cannot reach it from here.');
      return null;
    }
  }
  handle(ctx, e, 'take', { x: it.pos.x, y: it.pos.y, z: it.z + 0.06 }, { item: it.item.id, thing: it.id });
  addItem(bagOf(e), it.item.id, it.item.count);
  it.dead = true;
  if (!e.player) e.took = true;
  ctx.emit({ type: 'pickup', player: e.id, item: it.item.id, count: it.item.count });
  tookFrom(ctx, e, it, it.item.id, it.item.count);
  return it.item.id;
}

/** Anyone taking something a place set out (or out of its store): the law sees to it, if anyone saw (sim/social/law.ts). */
export function tookFrom(ctx: SimContext, e: Entity, from: Entity, item: ItemId, count: number): void {
  if (from.site !== undefined) ctx.emit({ type: 'took', entity: e.id, place: from.site, item, count, x: from.pos.x, y: from.pos.y, z: from.z });
}


