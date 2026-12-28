// Letting a spell go in its form: bolts, glyphs and sprites fly out, beams, waves and novas strike at once, auras and brands soak in
import type { Entity, SimContext, SpellDef } from '../../types';
import { bodyOf, spellFor } from '../../content';
import { heldMeets } from '../heldReact';
import { body, burstArea, fan, foeNear, friendsNear, hitBody, pitchTo, solidAt } from './spellAim';

const EYE = 1.45;

/** Lets a spell go from this caster, facing `e.angle` and looking up or down by `pitch`. */
export function cast(ctx: SimContext, e: Entity, def: SpellDef, pitch: number, skill: number): void {
  ctx.emit({ type: 'spellCast', entity: e.id, spell: def.id, x: e.pos.x, y: e.pos.y });
  const power = skill * def.power;
  const d = def.delivery;
  const n = def.copies;
  switch (d.type) {
    case 'cone': {
      const range = d.range * skill;
      const aim = seekAim(ctx, e, def, range, pitch).angle;
      const step = Math.acos(Math.min(0.99, d.width)) * 1.6;
      for (let k = 0; k < n; k++) cone(ctx, e, def, aim + fan(k, n, step), range, d.width, power);
      return;
    }
    case 'nova': {
      const at = def.seek > 0 ? foeNear(ctx, e, e.pos.x, e.pos.y, 12) ?? e : e;
      const radius = d.radius * Math.sqrt(skill);
      for (let k = 0; k < n; k++) nova(ctx, e, def, at, radius * (1 + k * 0.5), power * Math.pow(0.8, k));
      if (at !== e) ctx.emit({ type: 'spellBurst', spell: def.id, x: at.pos.x, y: at.pos.y, z: at.z + 0.2 });
      return;
    }
    case 'beam': {
      const aim = seekAim(ctx, e, def, d.range, pitch);
      for (let k = 0; k < n; k++) beam(ctx, e, def, aim.angle + fan(k, n, 0.12), aim.pitch, d.range, power);
      return;
    }
    case 'body':
    case 'brand': {
      const all = soakTargets(ctx, e, def);
      // Copies with no one else to go to soak into the first body twice as deep.
      const extra = Math.max(0, n - all.length);
      for (const [i, o] of all.entries()) imbue(ctx, e, o, def, power * (i === 0 ? 1 + extra * 0.5 : 1));
      return;
    }
    default: {
      const aim = seekAim(ctx, e, def, 14, pitch);
      for (let k = 0; k < n; k++) launch(ctx, e, def, aim.angle + fan(k, n, d.type === 'glyph' ? 0.35 : 0.14), aim.pitch, power);
    }
  }
}

/** Where to aim: straight ahead, or (seeking) at the nearest foe within 57° in front. */
function seekAim(ctx: SimContext, e: Entity, def: SpellDef, range: number, pitch: number): { angle: number; pitch: number } {
  if (def.seek <= 0) return { angle: e.angle, pitch };
  const f = foeNear(ctx, e, e.pos.x, e.pos.y, range, e.angle, 1);
  if (!f) return { angle: e.angle, pitch };
  return { angle: Math.atan2(f.pos.y - e.pos.y, f.pos.x - e.pos.x), pitch: pitchTo(ctx, e.pos.x, e.pos.y, e.z + EYE, f) };
}

/** Bolts, glyphs and sprites leave the hand as a projectile carrying the spell id. */
function launch(ctx: SimContext, e: Entity, def: SpellDef, angle: number, pitch: number, power: number): void {
  const d = def.delivery;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  if (d.type === 'sprite') {
    ctx.spawn('bolt', e.pos.x + cos * 0.8, e.pos.y + sin * 0.8, { z: e.z + 2, prevZ: e.z + 2, angle, projectile: { owner: e.id, spell: def.id, life: d.life, power, mode: 'sprite', wait: Math.round(d.every / 2) } });
    return;
  }
  if (d.type !== 'bolt' && d.type !== 'glyph') return;
  const hs = Math.cos(pitch) * d.speed;
  ctx.spawn('bolt', e.pos.x + cos * 0.6, e.pos.y + sin * 0.6, {
    z: e.z + EYE,
    prevZ: e.z + EYE,
    vel: { x: cos * hs, y: sin * hs },
    vz: Math.sin(pitch) * d.speed + (d.gravity > 5 ? 2 : 0),
    projectile: { owner: e.id, spell: def.id, life: d.type === 'bolt' ? d.life : 60, power, mode: 'fly' },
    angle,
  });
}

function cone(ctx: SimContext, e: Entity, def: SpellDef, angle: number, range: number, width: number, power: number): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (const o of ctx.query.near(e.pos.x, e.pos.y, range)) {
    if (o === e || o.dead || o.heldBy !== null) continue;
    const dx = o.pos.x - e.pos.x;
    const dy = o.pos.y - e.pos.y;
    const d = Math.hypot(dx, dy) || 1;
    if ((dx * cos + dy * sin) / d < width) continue;
    hitBody(ctx, e, o, def, (1 - d / range) * power);
  }
  // Tiles in the cone get the burst effects (Air fans flames downwind).
  if (def.burst.effects.length) {
    for (let s = 1.5; s < range; s += 1) {
      for (let w = -s * 0.5; w <= s * 0.5; w += 1) {
        const x = e.pos.x + cos * s - sin * w;
        const y = e.pos.y + sin * s + cos * w;
        ctx.state.queues.effects.push({ target: { kind: 'tile', x, y }, effects: def.burst.effects, source: e.id, from: { x: e.pos.x, y: e.pos.y }, scale: power });
      }
    }
  }
  if (def.zone > 0) zone(ctx, e, def, e.pos.x + cos * range * 0.55, e.pos.y + sin * range * 0.55, e.z + 0.3, power);
}

/** A ring bursting out around `at` (the caster, or a foe it sought): every body inside gets the hit, the ground the burst. */
function nova(ctx: SimContext, e: Entity, def: SpellDef, at: Entity, radius: number, power: number): void {
  const { x, y } = at.pos;
  for (const o of ctx.query.near(x, y, radius)) {
    if (o === e || o.dead || o.heldBy !== null) continue;
    const d = Math.hypot(o.pos.x - x, o.pos.y - y);
    hitBody(ctx, e, o, def, power * (1 - (d / radius) * 0.5), { x, y });
  }
  burstArea(ctx, def, e, x, y, at.z, radius, power, e.id);
  if (def.zone > 0) zone(ctx, e, def, x, y, at.z + 0.3, power);
}

/** A line struck at once: the first body or wall in the way takes it, and it bursts there. */
function beam(ctx: SimContext, e: Entity, def: SpellDef, angle: number, pitch: number, range: number, power: number): void {
  const dx = Math.cos(angle) * Math.cos(pitch);
  const dy = Math.sin(angle) * Math.cos(pitch);
  const dz = Math.sin(pitch);
  const x0 = e.pos.x + Math.cos(angle) * 0.5;
  const y0 = e.pos.y + Math.sin(angle) * 0.5;
  const z0 = e.z + EYE;
  const thick = 0.3 * def.area;
  let t = 0;
  let struck: Entity | undefined;
  for (; t < range; t += 0.25) {
    const x = x0 + dx * t;
    const y = y0 + dy * t;
    const z = z0 + dz * t;
    if (solidAt(ctx, x, y, z)) {
      t = Math.max(0, t - 0.2);
      break;
    }
    for (const o of ctx.query.near(x, y, 1.5)) {
      if (o === e || !body(ctx, o)) continue;
      const b = bodyOf(ctx.content, ctx.state.tick, o);
      if (z < o.z - 0.2 || z > o.z + b.height + 0.2 || Math.hypot(o.pos.x - x, o.pos.y - y) > b.radius + thick) continue;
      struck = o;
      break;
    }
    if (struck) break;
  }
  t = Math.min(t, range);
  const tx = x0 + dx * t;
  const ty = y0 + dy * t;
  const tz = z0 + dz * t;
  ctx.emit({ type: 'spellBeam', spell: def.id, x: x0, y: y0, z: z0, tx, ty, tz });
  ctx.emit({ type: 'spellBurst', spell: def.id, x: tx, y: ty, z: tz });
  if (struck) hitBody(ctx, e, struck, def, power);
  burstArea(ctx, def, e, tx, ty, tz, def.burst.radius, power);
  if (def.zone > 0) zone(ctx, e, def, tx, ty, tz, power);
}

/** A burst left working where it landed (Linger): pulses its burst until it fades. */
export function zone(ctx: SimContext, owner: Entity | undefined, def: SpellDef, x: number, y: number, z: number, power: number): void {
  if (def.zone <= 0 || !owner) return;
  ctx.spawn('bolt', x, y, { z, prevZ: z, projectile: { owner: owner.id, spell: def.id, life: def.zone, power, mode: 'zone', wait: 10 } });
}

/**
 * Who an aura or brand soaks into: the caster first (or, seeking, the nearest friends), one more
 * friend per extra copy, and every friend within the Wide reach.
 */
function soakTargets(ctx: SimContext, e: Entity, def: SpellDef): Entity[] {
  const reach = 2.5 * (def.area - 1);
  const friends = friendsNear(ctx, e, Math.max(10, reach));
  const pick = def.seek > 0 && friends.length ? friends.slice(0, def.copies) : [e, ...friends.slice(0, def.copies - 1)];
  for (const f of friends) if (!pick.includes(f) && Math.hypot(f.pos.x - e.pos.x, f.pos.y - e.pos.y) <= reach) pick.push(f);
  return pick;
}

function imbue(ctx: SimContext, e: Entity, o: Entity, def: SpellDef, power: number): void {
  const a = o.actor;
  const d = def.delivery;
  if (!a) return;
  if (d.type === 'body') a.aura = { spell: def.id, owner: e.id, ticks: d.ticks, power, left: 0 };
  else if (d.type === 'brand') {
    a.brand = { spell: def.id, owner: e.id, ticks: d.ticks, power, left: d.charges };
    // Soaking into the hand, a brand meets what the hand holds: fire lights a doused torch, water or frost snuffs a lit one.
    heldMeets(ctx, o, def.hit, power);
  }
  if (o !== e) ctx.emit({ type: 'spellBurst', spell: def.id, x: o.pos.x, y: o.pos.y, z: o.z + 1 });
}

/** A sprite's shot: a bolt of its elements at the foe, from the sprite. */
export function shoot(ctx: SimContext, from: Entity, owner: Entity, def: SpellDef, foe: Entity, power: number): void {
  const shot = def.shot ? spellFor(ctx.content, def.shot) : null;
  if (!shot || shot.delivery.type !== 'bolt') return;
  const angle = Math.atan2(foe.pos.y - from.pos.y, foe.pos.x - from.pos.x);
  from.angle = angle;
  ctx.emit({ type: 'spellCast', entity: from.id, spell: shot.id, x: from.pos.x, y: from.pos.y });
  const pitch = pitchTo(ctx, from.pos.x, from.pos.y, from.z, foe);
  const sp = shot.delivery.speed;
  const hs = Math.cos(pitch) * sp;
  ctx.spawn('bolt', from.pos.x + Math.cos(angle) * 0.3, from.pos.y + Math.sin(angle) * 0.3, {
    z: from.z,
    prevZ: from.z,
    vel: { x: Math.cos(angle) * hs, y: Math.sin(angle) * hs },
    vz: Math.sin(pitch) * sp + (shot.delivery.gravity > 5 ? 2 : 0),
    projectile: { owner: owner.id, spell: shot.id, life: shot.delivery.life, power: power * shot.power, mode: 'fly' },
    angle,
  });
}
