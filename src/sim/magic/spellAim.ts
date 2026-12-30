// Who a spell lands on: hitting a body, friends near the caster, the nearest foe in front, and foes that are fighting the caster's side
import type { EffectRequest, Entity, SimContext, SpellDef } from '../../types';
import { bodyOf, thingDef } from '../../content';

/** A living body a spell can touch (not loose items, ghosts or held things). */
export function body(ctx: SimContext, o: Entity): boolean {
  return !o.dead && o.heldBy === null && !o.item && !o.projectile && !thingDef(ctx.content, o.def).body.ghost && !!o.actor;
}

export function hitBody(ctx: SimContext, caster: Entity, target: Entity, def: SpellDef, scale: number, from?: { x: number; y: number }): void {
  if (def.friendly && caster !== target && caster.faction === target.faction) return;
  const req: EffectRequest = {
    target: { kind: 'entity', id: target.id },
    effects: def.hit,
    source: caster.id,
    from: from ?? { x: caster.pos.x, y: caster.pos.y },
    scale,
  };
  ctx.state.queues.effects.push(req);
}

/** The burst effects over an area, sparing the caster's side when the spell is friendly. */
export function burstArea(ctx: SimContext, def: SpellDef, owner: Entity | undefined, x: number, y: number, z: number, radius: number, scale: number, exclude?: number): void {
  if (radius <= 0 || !def.burst.effects.length) return;
  ctx.state.queues.effects.push({
    target: { kind: 'area', x, y, z, radius },
    effects: def.burst.effects,
    source: owner?.id ?? null,
    from: { x, y },
    scale,
    exclude,
    spare: def.friendly ? owner?.faction : undefined,
  });
}

/** Friends of `e` within `r`, nearest first (not `e` itself). */
export function friendsNear(ctx: SimContext, e: Entity, r: number): Entity[] {
  return ctx.query
    .near(e.pos.x, e.pos.y, r)
    .filter((o) => o !== e && o.faction === e.faction && body(ctx, o))
    .sort((a, b) => Math.hypot(a.pos.x - e.pos.x, a.pos.y - e.pos.y) - Math.hypot(b.pos.x - e.pos.x, b.pos.y - e.pos.y));
}

/** True when `o` is fighting `owner`'s side: hunting one of them, or struck by or striking the owner. */
export function engaged(ctx: SimContext, owner: Entity, o: Entity): boolean {
  if (o.faction === owner.faction) return false;
  const t = o.ai?.target != null ? ctx.state.entities.get(o.ai.target) : undefined;
  return (!!t && t.faction === owner.faction) || o.actor?.lastAttacker === owner.id || owner.actor?.lastAttacker === o.id;
}

/**
 * The nearest foe of `owner` within `r` of (x, y). With `angle`, only within `cone` radians of it.
 * `fighting` keeps to foes engaged with the owner's side; otherwise any body of another side.
 */
export function foeNear(ctx: SimContext, owner: Entity, x: number, y: number, r: number, angle?: number, cone = Math.PI, fighting = false): Entity | undefined {
  let best: Entity | undefined;
  let bd = Infinity;
  for (const o of ctx.query.near(x, y, r)) {
    if (o === owner || o.faction === owner.faction || !body(ctx, o) || !thingDef(ctx.content, o.def).health) continue;
    if (fighting && !engaged(ctx, owner, o)) continue;
    const dx = o.pos.x - x;
    const dy = o.pos.y - y;
    const d = Math.hypot(dx, dy);
    if (d > r) continue;
    if (angle !== undefined && d > 0.5) {
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - angle), Math.cos(Math.atan2(dy, dx) - angle)));
      if (off > cone) continue;
    }
    // Foes already fighting you come first.
    const score = d - (engaged(ctx, owner, o) ? 4 : 0);
    if (score < bd) {
      bd = score;
      best = o;
    }
  }
  return best;
}

/** Pitch from an eye at `z` to a body's chest. */
export function pitchTo(ctx: SimContext, x: number, y: number, z: number, o: Entity): number {
  const h = bodyOf(ctx.content, ctx.state.tick, o).height;
  return Math.atan2(o.z + h * 0.6 - z, Math.hypot(o.pos.x - x, o.pos.y - y) || 1);
}

/** The k-th of n copies spread evenly around the middle, `step` apart. */
export function fan(k: number, n: number, step: number): number {
  return (k - (n - 1) / 2) * step;
}

/** True when a solid thing here (tree, rock, wall) reaches up to height z. Things with no height block at any height. */
export function below(ctx: SimContext, x: number, y: number, z: number): boolean {
  if (!ctx.tiles.blocked(x, y)) return false;
  const h = ctx.tiles.info(x, y).height;
  return h <= 0 || z <= ctx.tiles.ground(x, y) + h;
}

/** True when a point is inside something a spell cannot pass: ground, a wall, a tree, a cell of the 3D layer, under water. */
export function solidAt(ctx: SimContext, x: number, y: number, z: number): boolean {
  if (below(ctx, x, y, z) || z <= ctx.tiles.ground(x, y) || ctx.matter.cellAt(x, y, z)) return true;
  return z <= ctx.tiles.waterLevel(x, y) && ctx.tiles.ground(x, y) < ctx.tiles.waterLevel(x, y);
}
