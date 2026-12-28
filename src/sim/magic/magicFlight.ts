// Spells out in the world: bolts flying (and steering), glyphs waiting on the ground, lingering bursts, sprites following and shooting
import type { Entity, SimContext, SpellDef } from '../../types';
import { bodyOf, spellFor } from '../../content';
import { shoot, zone } from './magicCast';
import { body, burstArea, foeNear, hitBody, solidAt } from './spellAim';

/** Moves every spell projectile one tick on. */
export function stepFlight(ctx: SimContext, e: Entity): void {
  const pr = e.projectile;
  if (!pr) return;
  const def = spellFor(ctx.content, pr.spell);
  const owner = ctx.state.entities.get(pr.owner);
  if (!def) {
    e.dead = true;
    return;
  }
  const power = pr.power ?? 1;
  pr.life--;
  switch (pr.mode ?? 'fly') {
    case 'zone':
      if ((pr.wait = (pr.wait ?? 0) - 1) <= 0) {
        pr.wait = 10;
        burstArea(ctx, def, owner, e.pos.x, e.pos.y, e.z, Math.max(1, def.burst.radius), power * 0.4);
      }
      if (pr.life <= 0) e.dead = true;
      return;
    case 'rest':
      rest(ctx, e, def, owner, power);
      return;
    case 'sprite':
      sprite(ctx, e, def, owner, power);
      return;
    case 'fly':
      fly(ctx, e, def, owner, power);
  }
}

/** Metres between the points a bolt feels for walls at. */
const FEEL = 0.2;

function fly(ctx: SimContext, e: Entity, def: SpellDef, owner: Entity | undefined, power: number): void {
  const pr = e.projectile;
  const d = def.delivery;
  if (!pr || (d.type !== 'bolt' && d.type !== 'glyph')) {
    e.dead = true;
    return;
  }
  const dt = ctx.dt;
  e.vz -= d.gravity * dt;
  if (def.seek > 0 && d.type === 'bolt' && owner) steer(ctx, e, owner, def.seek);
  let land = pr.life <= 0;
  // Bolts burst on walls, trees and the ground, and on cells of the 3D layer, felt for all along the way they came so a fast bolt cannot skip a thin wall, a shut door or a sail.
  const far = Math.hypot(e.vel.x, e.vel.y, e.vz) * dt;
  for (let k = Math.ceil(far / FEEL) - 1; k >= 0 && !land; k--) {
    const back = Math.min(1, (k * FEEL) / far) * dt;
    const [x, y, z] = [e.pos.x - e.vel.x * back, e.pos.y - e.vel.y * back, e.z - e.vz * back];
    if (!(k > 0 ? ctx.matter.cellAt(x, y, z) : solidAt(ctx, x, y, z))) continue;
    [e.pos.x, e.pos.y, e.z] = [x, y, z];
    land = true;
  }
  let struck = false;
  if (!land) {
    for (const o of ctx.query.near(e.pos.x, e.pos.y, 1.2)) {
      if (o.id === pr.owner || !body(ctx, o)) continue;
      const b = bodyOf(ctx.content, ctx.state.tick, o);
      if (e.z < o.z - 0.2 || e.z > o.z + b.height + 0.3) continue;
      if (Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) > b.radius + 0.4) continue;
      if (owner) hitBody(ctx, owner, o, def, power, { x: e.pos.x - e.vel.x, y: e.pos.y - e.vel.y });
      struck = land = true;
      break;
    }
  }
  if (!land) return;
  // Step back out of the wall so the effect lands on the near side.
  let bx = e.pos.x;
  let by = e.pos.y;
  let bz = e.z;
  for (let k = 0; k < 10 && solidAt(ctx, bx, by, bz); k++) {
    bx -= e.vel.x * dt * 0.1;
    by -= e.vel.y * dt * 0.1;
    bz -= e.vz * dt * 0.1;
  }
  if (d.type === 'glyph' && !struck) {
    // A glyph settles where it lands and waits.
    e.pos.x = bx;
    e.pos.y = by;
    e.z = bz;
    // On the ground, a floor of cells or the water's face, never sunk below it.
    const floor = Math.max(ctx.tiles.ground(bx, by), ctx.tiles.waterLevel(bx, by));
    e.z = Math.max(floor, e.z) + 0.1;
    e.vel.x = e.vel.y = e.vz = 0;
    pr.mode = 'rest';
    pr.life = d.life;
    pr.wait = 12;
    return;
  }
  burst(ctx, e, def, owner, bx, by, bz, power);
}

/** Lets the spell burst here: the event, the burst effects and, lingering, a zone. */
function burst(ctx: SimContext, e: Entity, def: SpellDef, owner: Entity | undefined, x: number, y: number, z: number, power: number): void {
  e.dead = true;
  ctx.emit({ type: 'spellBurst', spell: def.id, x, y, z });
  burstArea(ctx, def, owner, x, y, z, def.burst.radius, power);
  zone(ctx, owner, def, x, y, z, power);
}

/** Turns a bolt towards the nearest foe ahead of it, `seek` radians-ish a tick at most. */
function steer(ctx: SimContext, e: Entity, owner: Entity, seek: number): void {
  const hs = Math.hypot(e.vel.x, e.vel.y);
  if (hs < 0.1) return;
  const heading = Math.atan2(e.vel.y, e.vel.x);
  const f = foeNear(ctx, owner, e.pos.x, e.pos.y, 12, heading, 1.2);
  if (!f) return;
  const want = Math.atan2(f.pos.y - e.pos.y, f.pos.x - e.pos.x);
  const diff = Math.atan2(Math.sin(want - heading), Math.cos(want - heading));
  const turn = Math.max(-0.12 * seek, Math.min(0.12 * seek, diff));
  const a = heading + turn;
  e.vel.x = Math.cos(a) * hs;
  e.vel.y = Math.sin(a) * hs;
  const h = bodyOf(ctx.content, ctx.state.tick, f).height;
  const dz = f.z + h * 0.6 - e.z;
  e.vz += (Math.sign(dz) * Math.min(Math.abs(dz) * 4, hs * 0.5) - e.vz) * 0.15 * seek;
  e.angle = a;
}

/** A glyph on the ground: arms, maybe creeps towards a foe, and bursts on whatever not of its side comes near. */
function rest(ctx: SimContext, e: Entity, def: SpellDef, owner: Entity | undefined, power: number): void {
  const pr = e.projectile;
  const d = def.delivery;
  if (!pr || d.type !== 'glyph' || pr.life <= 0 || !owner) {
    e.dead = true;
    return;
  }
  if ((pr.wait ?? 0) > 0) {
    pr.wait = (pr.wait ?? 0) - 1;
    return;
  }
  let near: Entity | undefined;
  let nd = d.trigger;
  for (const o of ctx.query.near(e.pos.x, e.pos.y, d.trigger + 1)) {
    if (o === owner || o.faction === owner.faction || !body(ctx, o)) continue;
    const dist = Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y);
    if (dist <= nd && Math.abs(o.z - e.z) < 2) {
      nd = dist;
      near = o;
    }
  }
  if (near) {
    hitBody(ctx, owner, near, def, power, { x: e.pos.x, y: e.pos.y });
    burst(ctx, e, def, owner, e.pos.x, e.pos.y, e.z + 0.2, power);
    return;
  }
  if (def.seek > 0) {
    const f = foeNear(ctx, owner, e.pos.x, e.pos.y, 6);
    if (f) {
      const a = Math.atan2(f.pos.y - e.pos.y, f.pos.x - e.pos.x);
      const step = 1.5 * def.seek * ctx.dt;
      const nx = e.pos.x + Math.cos(a) * step;
      const ny = e.pos.y + Math.sin(a) * step;
      if (!ctx.tiles.blocked(nx, ny)) {
        e.pos.x = nx;
        e.pos.y = ny;
        e.z = Math.max(ctx.tiles.ground(nx, ny), ctx.tiles.waterLevel(nx, ny), e.z - 0.1) + 0.1;
      }
    }
  }
}

/** A sprite (physics moves it by `vel`, as every ghost): drifts beside its owner and shoots at whatever fights the owner's side. */
function sprite(ctx: SimContext, e: Entity, def: SpellDef, owner: Entity | undefined, power: number): void {
  const pr = e.projectile;
  const d = def.delivery;
  if (!pr || d.type !== 'sprite' || pr.life <= 0 || !owner || owner.dead) {
    if (pr && d.type === 'sprite') ctx.emit({ type: 'spellBurst', spell: def.id, x: e.pos.x, y: e.pos.y, z: e.z });
    e.dead = true;
    return;
  }
  // It roams on its own (slow curves of its own per sprite) within `roam` of its owner, leaning ahead of them so they see it.
  const t = ctx.state.tick * ctx.dt + e.id * 1.7;
  const r = d.roam * (0.6 + 0.4 * Math.sin(t * 0.7));
  const a = owner.angle + Math.sin(t * 0.5) * 0.9 + Math.sin(t * 1.3) * 0.3;
  const tx = owner.pos.x + Math.cos(a) * r;
  const ty = owner.pos.y + Math.sin(a) * r;
  const tz = owner.z + 1.5 + Math.sin(t * 0.9) * 0.35;
  const k = Math.min(1, d.speed * ctx.dt);
  e.vel.x = (tx - e.pos.x) * k / ctx.dt;
  e.vel.y = (ty - e.pos.y) * k / ctx.dt;
  e.vz = (tz - e.z) * k / ctx.dt;
  if ((pr.wait = (pr.wait ?? 0) - 1) > 0) return;
  const foe = foeNear(ctx, owner, e.pos.x, e.pos.y, d.range, undefined, Math.PI, true);
  if (!foe) {
    pr.wait = 4;
    return;
  }
  pr.wait = d.every;
  shoot(ctx, e, owner, def, foe, power);
}
