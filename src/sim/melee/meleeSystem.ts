import type { Entity, Handling, ItemDef, SimContext, SimSystem, SwingState, WeaponStats } from '../../types';
import { actorHandling, aimAngle, burdenCost, chargeTicks, dirAngle, dragAngle, feelAt, handsOf, isDisabled, itemDef, lookDrag, nearestDir, rowAt, swingSlow, thingDef, weaponStats } from '../../content';
import { giftOf, heartActs } from '../hearts';
import { openWater, splash } from '../splash';
import { strikeSurface, wearHeld, mow } from './meleeSurface';
import { flungAt, pourOut } from '../heldReact';
import { brandBlow } from './meleeBrand';
import { type Met, aimBlow, bladeMeets, lookOf } from '../bodyParts';
import { looseFrom } from './meleeShoot';

/** How hard a shove of weight 1 pushes, in m/s (the weapon's own push and the swing's knock scale it). */
const KNOCK = 2.2;

/** Held things the attack button works rather than swings. */
const worked = (d: ItemDef | undefined): boolean => !!(d?.places ?? d?.rod ?? d?.plays);

/**
 * Swings, from the first press to the last tick of recovery.
 *
 *   hold the button   → a blow is wound up: stamina drains, strength builds up to full
 *   let go            → the direction (from the mouse) is chosen and the swing is launched
 *   the swing lands   → bodies in the arc are hit, or else the wall, door or tree in front is struck
 *   hit, blocked      → hitstop freezes both for a moment (effects/ sets `freeze`, handled here by
 *                       holding the swing still)
 *
 * A swing's direction is an analog angle: everything it does is the two named ways beside it, blended.
 * What each direction does (reach, arc, damage, where it throws foes, hitstun) and how charging
 * scales a blow is data: content/rules.ts, `combat`; each weapon's handling (content/handling.ts)
 * scales that per angle (timing, damage, knockback, stamina) and for charging, impact and stamina. Creatures use the very same machinery: the AI
 * asks for a swing (and how long to wind it up) and this system carries it out.
 * Produces effect requests; the effects system does the hurting.
 */
export const meleeSystem: SimSystem = (ctx: SimContext) => {
  const { state, content } = ctx;
  const rules = content.rules.combat;
  const ch = rules.charge;
  for (const e of ctx.query.lively()) {
    const a = e.actor;
    if (!a || e.dead) continue;
    const p = e.player;
    // With both arms gone there is nothing to strike or guard with.
    const disabled = isDisabled(content, e.status) || handsOf(content, e) === 0 || (p !== undefined && (p.downed > 0 || p.gliding));
    const def = thingDef(content, e.def);
    const weapon = weaponStats(content, def, a.weapon);

    // Intent: players from input, everyone else from their controller.
    let held = false;
    let pressed = false;
    let guard = false;
    let aim = dirAngle('thrust');
    let want: number | null = null;
    if (p) {
      held = p.input.attack;
      pressed = held && !p.prevAttack;
      p.prevAttack = held;
      if (pressed && a.holding === null && itemDef(content, a.weapon ?? '')?.plays) {
        if (a.playing) delete a.playing;
        else a.playing = true;
      }
      guard = p.input.block && a.holding === null;
      // The way the view has been dragged since the blow began (still, barely moved or up = the thrust).
      const look = a.charge?.look;
      if (look) aim = aimAngle(dragAngle(lookDrag(look.yaw, look.pitch, p.input.yaw, p.input.pitch), ch.aimRadius), weapon?.swings);
    } else {
      want = a.wantSwing;
      guard = a.wantGuard;
      a.wantSwing = null;
    }
    if (disabled) {
      a.swing = null;
      a.charge = null;
      guard = false;
    }
    // Raising a guard drops a blow being wound up.
    if (guard && a.charge) a.charge = null;

    if (guard && !a.swing) {
      if (a.guard === null) {
        a.guardSince = state.tick;
        if (p) p.guardLook = { yaw: p.input.yaw, pitch: p.input.pitch };
      }
      // Held toward the way the view was dragged as it went up (barely moved: straight); a brain says where it holds it.
      const gl = p?.guardLook;
      const drag = p && gl ? lookDrag(gl.yaw, gl.pitch, p.input.yaw, p.input.pitch) : null;
      a.guardAngle = drag ? (drag.dist < ch.aimRadius ? null : drag.angle) : (a.wantGuardAngle ?? null);
      a.guard = a.guardAngle === null || a.guardAngle === undefined ? 'thrust' : nearestDir(Math.atan2(-Math.sin(a.guardAngle), Math.cos(a.guardAngle)));
    } else {
      a.guard = null;
      a.guardAngle = null;
    }

    // A press while the last blow still plays out (or in hitstop) is kept a moment, so a quick follow-up is not lost.
    if (p && pressed && (a.swing || a.charge || (e.freeze ?? 0) > 0)) {
      p.attackQueued = state.tick;
      // Where the view looked at the press: the blow it begins goes the way the view has been dragged since.
      p.attackLook = { yaw: p.input.yaw, pitch: p.input.pitch };
    }

    // Hitstop: a solid blow holds both bodies still; the swing waits where it is.
    if ((e.freeze ?? 0) > 0) continue;

    // Chaining: a kept press cuts a landed swing's follow-through short, and the next blow begins this very tick.
    let chain = 0;
    const sw0 = a.swing;
    if (p && sw0 && sw0.struck && !weapon?.shoots && !guard && !disabled && p.attackQueued !== undefined && state.tick - p.attackQueued <= rules.chain.buffer) {
      if (sw0.t >= sw0.strikeAt + Math.ceil(rules.chain.from * (sw0.recover - sw0.strikeAt)) && (a.sheet.stamina >= ch.begin || p.cheats?.endless)) {
        chain = (sw0.chain ?? 0) + 1;
        a.swing = null;
        pressed = true;
      }
    }

    // Begin winding a blow up.
    if (!a.swing && !a.charge && !disabled) {
      if (p) {
        const queued = p.attackQueued !== undefined && state.tick - p.attackQueued <= ch.buffer;
        // A building piece in hand is placed by the click (sim/rpg/pieces), a rod casts by it (sim/ecology/angling): neither is swung.
        if ((pressed || queued) && a.holding === null && !guard && !worked(itemDef(content, a.weapon ?? '')) && (a.sheet.stamina >= ch.begin || p.cheats?.endless)) {
          const look = !pressed || chain > 0 ? (p.attackLook ?? { yaw: p.input.yaw, pitch: p.input.pitch }) : { yaw: p.input.yaw, pitch: p.input.pitch };
          delete p.attackQueued;
          delete p.attackLook;
          a.charge = { dir: nearestDir(aim), angle: aim, look, t: 0, hold: 0, full: false };
          if (chain > 0) a.charge.chain = chain;
          ctx.emit({ type: 'charge', entity: e.id, stage: 'start', x: e.pos.x, y: e.pos.y });
        }
      } else if (want !== null && a.sheet.stamina >= ch.begin) {
        const ang = aimAngle(want, weapon?.swings);
        a.charge = { dir: nearestDir(ang), angle: ang, t: 0, hold: Math.max(weapon?.shoots?.set ?? 0, Math.round(a.wantCharge ?? 0)), full: false };
        if (a.charge.hold > 0) ctx.emit({ type: 'charge', entity: e.id, stage: 'start', x: e.pos.x, y: e.pos.y });
      }
    }
    if (!p) a.wantCharge = 0;

    // Winding up.
    const c = a.charge;
    if (c && !a.swing) {
      const hd = actorHandling(content, def, a.weapon);
      let release = false;
      // Holding a blow wound up wears anyone out, and is let go when there is no more wind for it.
      if (c.t >= ch.tap && !p?.cheats?.endless) {
        a.sheet.stamina = Math.max(0, a.sheet.stamina - ch.stamina * (hd?.stamina ?? 1));
        if (a.sheet.stamina <= 0 && c.t > ch.tap && c.t >= (weapon?.shoots?.set ?? 0)) release = true;
      }
      if (p) {
        if (c.look) aim = aimAngle(dragAngle(lookDrag(c.look.yaw, c.look.pitch, p.input.yaw, p.input.pitch), ch.aimRadius), weapon?.swings);
        c.angle = aim;
        c.dir = nearestDir(aim);
        // A shaft on its way to the string is set to it before it can be let go.
        if (held || c.t < (weapon?.shoots?.set ?? 0)) {
          c.t++;
        } else {
          release = true;
        }
      } else if (c.t >= c.hold) {
        release = true;
      } else {
        c.t++;
      }
      if (!c.full && c.t >= chargeTicks(ctx.content, hd, c.angle)) {
        c.full = true;
        ctx.emit({ type: 'charge', entity: e.id, stage: 'full', x: e.pos.x, y: e.pos.y });
      }
      if (release) launch(ctx, e, c.angle, c.t, weapon, hd, c.chain ?? 0);
    }

    const sw = a.swing;
    if (!sw) continue;
    sw.t++;
    if (!sw.struck && sw.t >= sw.strikeAt) {
      sw.struck = true;
      strike(ctx, e, sw);
    }
    if (sw.t >= sw.recover) a.swing = null;
  }
};

/** How wound up a blow held for `t` ticks is, 0 (a tap) .. 1 (full strength). */
export function chargeFraction(ctx: SimContext, t: number, hd: Handling | null, angle: number): number {
  const ch = ctx.content.rules.combat.charge;
  if (t <= ch.tap) return 0;
  return Math.min(1, (t - ch.tap) / Math.max(1, chargeTicks(ctx.content, hd, angle) - ch.tap));
}

/** Lets a wound-up blow go: sets the swing in motion. A quick tap still has most of its windup ahead; a charged blow snaps out. */
function launch(ctx: SimContext, e: Entity, angle: number, held: number, weapon: WeaponStats | null, hd: Handling | null, chain = 0): void {
  const a = e.actor;
  if (!a) return;
  const rules = ctx.content.rules.combat;
  const sh = rowAt(rules.swings, angle);
  const frac = chargeFraction(ctx, held, hd, angle);
  if (weapon?.shoots) {
    looseFrom(ctx, e, weapon, weapon.shoots, frac, angle);
    return;
  }
  const slow = (weapon?.speed ?? 1) * swingSlow(ctx.content, e.status);
  const ang = hd ? feelAt(hd, angle) : undefined;
  const dir = nearestDir(angle);
  // A practised hand gets a blow away quicker.
  const blade = a.sheet.skills.blade.level;
  const flow = (chain > 0 ? rules.chain.windup : 1) * (1 - Math.min(rules.skill.most, (blade - 1) * rules.skill.windup));
  const strikeAt = frac > 0 ? Math.max(1, Math.round(rules.charge.snap * (ang?.swing ?? 1))) : Math.max(1, Math.round(sh.windup * slow * (ang?.windup ?? 1) * flow) - held);
  const recover = strikeAt + Math.round(sh.recover * slow * (ang?.swing ?? 1) * (1 + frac * 0.35));
  const s = e.actor?.sheet;
  if (s && !e.player?.cheats?.endless) s.stamina = Math.max(0, s.stamina - sh.stamina * (1 + frac * 0.5) * (hd?.stamina ?? 1) * (ang?.stamina ?? 1) * (chain > 0 ? rules.chain.stamina : 1) * (1 + burdenCost(ctx.content, e, ctx.content.rules.burden.swing)));
  a.charge = null;
  a.swing = { dir, angle, t: 0, strikeAt, recover, struck: false, power: frac };
  if (chain > 0) a.swing.chain = chain;
  const foe = e.ai?.target != null ? ctx.state.entities.get(e.ai.target) : undefined;
  if (foe && weapon) a.swing.aim = aimBlow(ctx, e, foe, angle, weapon.reach * sh.reach, thingDef(ctx.content, e.def).mind?.style?.read ?? 0);
  ctx.emit({ type: 'swing', entity: e.id, dir, angle, x: e.pos.x, y: e.pos.y, power: frac });
}

/**
 * A blow whose tip passes under the water's surface throws it about, by the swing's path (`tip` in the swing rules)
 * and the weapon's weight, reach and pace: a sweep sprays sideways, a chop slaps down, a slow heavy blade heaves more.
 */
function stirWater(ctx: SimContext, e: Entity, sw: SwingState, reach: number, side: number, pace: number): void {
  const sh = rowAt(ctx.content.rules.combat.swings, sw.angle);
  const cos = Math.cos(e.angle);
  const sin = Math.sin(e.angle);
  const x = e.pos.x + cos * reach * 0.75;
  const y = e.pos.y + sin * reach * 0.75;
  const lvl = openWater(ctx.tiles, x, y);
  if (lvl === null || e.z + sh.tip.low >= lvl) return;
  const v = (reach * sh.tip.speed * (1 + sw.power * 0.5)) / Math.max(0.3, pace);
  const kx = cos * sh.knock.along - sin * side * sh.knock.side;
  const ky = sin * sh.knock.along + cos * side * sh.knock.side;
  const h = (v * (1 - sh.tip.dive)) / (Math.hypot(kx, ky) || 1);
  const mass = (e.actor?.weapon ? itemDef(ctx.content, e.actor.weapon)?.weight : undefined) ?? thingDef(ctx.content, e.def).body.mass * 0.03;
  splash(ctx, x, y, lvl, mass, 0.1 + reach * 0.1, kx * h, ky * h, -v * sh.tip.dive);
}

/** Whether a swing may hit this body: not itself, nobody carried, nothing without health, not a friend. */
function hittable(ctx: SimContext, e: Entity, o: Entity): boolean {
  if (o === e || o.dead || o.heldBy !== null) return false;
  const od = thingDef(ctx.content, o.def);
  if (!od.health || od.body.ghost) return false;
  // Sides spare their own unless the faction does not mind (wild animals).
  if (e.faction === o.faction && !ctx.content.factions[e.faction]?.friendlyFire) return false;
  return true;
}

function strike(ctx: SimContext, e: Entity, sw: SwingState): void {
  const a = e.actor;
  if (!a) return;
  const { content } = ctx;
  const rules = content.rules.combat;
  const def = thingDef(content, e.def);
  const base = weaponStats(content, def, a.weapon);
  const hd = actorHandling(content, def, a.weapon);
  if (!base || !hd) return;
  const ang = feelAt(hd, sw.angle);
  // This angle may hit with another part of it (the back of an axe).
  const w = ang.kind && ang.kind !== base.kind ? { ...base, kind: ang.kind } : base;
  const sh = rowAt(rules.swings, sw.angle);
  const frac = sw.power;
  const reach = w.reach * sh.reach * (1 + frac * (rules.charge.reach - 1));
  const might = e.actor?.sheet.stats.might ?? 4;
  const blade = e.actor?.sheet.skills.blade.level ?? 1;
  const prowess = 1 + might * 0.04 + (blade - 1) * 0.06;
  const skill = prowess * (1 + frac * (hd.chargeDamage - 1));
  const cos = Math.cos(e.angle);
  const sin = Math.sin(e.angle);
  // Which way "to the right" is from where this one faces; a blade moving left throws foes to the left (a chop or thrust: neither).
  const across = Math.cos(sw.angle);
  const side = Math.abs(across) < 0.05 ? 0 : Math.sign(across);
  stirWater(ctx, e, sw, reach, side, base.speed ?? 1);
  if (w.kind === 'cut') mow(ctx, e, sw, reach, sh.arc, w.damage * skill);

  // The blade's own path through the look says who it meets and where: squarely before a graze, then in the order it comes to them.
  const look = lookOf(ctx, e);
  const caught: { o: Entity; d: number; dx: number; dy: number; met: Met }[] = [];
  for (const o of ctx.query.near(e.pos.x, e.pos.y, reach * 1.5 + 1)) {
    if (!hittable(ctx, e, o)) continue;
    const met = bladeMeets(ctx, e, o, look, sw.angle, reach);
    if (!met) continue;
    const dx = o.pos.x - e.pos.x;
    const dy = o.pos.y - e.pos.y;
    caught.push({ o, d: Math.hypot(dx, dy), dx, dy, met });
  }
  caught.sort((x, y) => x.met.tier - y.met.tier || x.met.turn - y.met.turn || x.met.out - y.met.out);
  // Bare hands near the titan's heart throw whoever they hit clean off their feet.
  const hurl = e.player && !e.actor?.weapon ? giftOf(ctx, e, 'mighty') : undefined;
  let landed = 0;
  for (const { o, d, dx, dy, met } of caught) {
    if (landed >= Math.round(sh.targets)) break;
    const ux = dx / (d || 1);
    const uy = dy / (d || 1);
    // Away from you, plus along the sweep: that is where the blow throws them.
    const kx = ux * sh.knock.along + -sin * side * sh.knock.side;
    const ky = uy * sh.knock.along + cos * side * sh.knock.side;
    const mag = Math.hypot(kx, ky);
    // Running or dropping into a blow carries the body's own speed into its harm (not its shove: knockback stays as tuned).
    const along = (e.vel.x + (e.kb?.x ?? 0)) * ux + (e.vel.y + (e.kb?.y ?? 0)) * uy + Math.max(0, -e.vz) * rules.momentum.drop;
    const rush = Math.min(rules.momentum.most, 1 + Math.max(0, along) * rules.momentum.per);
    const force = KNOCK * w.push * mag * ang.knock * (1 + frac * (rules.charge.push - 1));
    ctx.state.queues.effects.push({
      target: { kind: 'entity', id: o.id },
      // The blow itself, then whatever else the weapon carries (venom, frost, fire…).
      effects: [
        { type: 'damage', amount: w.damage, kind: w.kind, pierce: sh.pierce },
        { type: 'push', force: hurl ? hurl.gives.fling : force, lift: hurl ? hurl.gives.lift : sh.knock.lift + frac * 0.6, angle: mag > 0.001 ? Math.atan2(ky, kx) : undefined },
        ...(w.effects ?? []),
      ],
      scale: sh.damage * ang.damage * skill * rush * (0.9 + ctx.rng.next() * 0.2),
      full: sh.damage * ang.damage * prowess * hd.chargeDamage * 1.1,
      source: e.id,
      from: { x: e.pos.x, y: e.pos.y },
      swing: sw.dir,
      angle: sw.angle,
      ...(met.region ? { aim: met.region, ...(met.limb !== undefined ? { limb: met.limb } : {}), spot: { x: met.x, y: met.y, z: met.z } } : {}),
      charge: frac,
      hitstop: hd.hitstop,
      hitstun: hd.hitstun,
    });
    brandBlow(ctx, e, o);
    if (hurl && o.actor) heartActs(ctx, hurl.of, { x: o.pos.x, y: o.pos.y, z: o.z + 0.9 }, e.id);
    landed++;
  }
  if (landed > 0) wearHeld(ctx, e, landed, e.pos.x + cos * reach * 0.6, e.pos.y + sin * reach * 0.6);
  // Nobody there: what is in front of you? A wall, a door, a tree…
  const at = flungAt(ctx, e, reach);
  if (!pourOut(ctx, e, at.x, at.y, at.z) && landed === 0) strikeSurface(ctx, e, sw, w, reach, skill * ang.damage);
}
