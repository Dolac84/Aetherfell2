// Moves everything: gravity, ground, ice and water (floating, carried by the current), collisions with sliding, bodies pushed apart.
import { giftOf, heartActs } from '../hearts';
import type { Entity, ReadonlyTiles, ReadonlyVolume, SimContext, SimSystem, StuckState, ThingDef, TileInfo } from '../../types';
import { lyingOf } from '../rest';
import { bodyHeight, bodyOf, itemDef, motionOf, rolling, thingDef } from '../../content';
import { impacts, shotMagic } from './impacts';
import { separateBodies } from './separate';
import { drift, stirWater } from '../splash';
import { slideAt } from '../footing';
import { seaLift } from '../swell';

export const MAX_STEP = 0.55;
/** Knockback left after each tick (it fades in about a third of a second). */
const KB_FADE = 0.8;
/** The same for one rolled up in a ball. */
const KB_ROLL = 0.975;
/** Furthest a far walker moves in one paced step (m): under a wall's thickness, so none is ever stepped through. */
const WALK_STEP = 0.5;
/** Water at least this deep (m) takes a fall from any height. */
const DIVE_DEPTH = 2;
/** Longest move a flying thing makes in one go (m): under a body's width and a thin wall's. */
const FLIGHT_STEP = 0.2;
const MAX_STEPS = 16;
/** Farther than any arm's reach (m): a thing still being lifted never trails its carrier by more. */
const HOIST_REACH = 4;
/** How far ahead of a lodged thing (m, along its flight) whatever holds it is looked for: gone, it falls. */
const HOLD_DEPTH = 0.4;

function blockedAt(tiles: ReadonlyTiles, x: number, y: number, r: number): boolean {
  return tiles.blocked(x - r, y - r) || tiles.blocked(x + r, y - r) || tiles.blocked(x - r, y + r) || tiles.blocked(x + r, y + r);
}

/**
 * Top of whatever solid thing stands at this point (a tree, rock or wall), or -Infinity where
 * nothing blocks. Things with no height set block at any height.
 */
function solidTop(tiles: ReadonlyTiles, x: number, y: number): number {
  if (!tiles.blocked(x, y)) return -Infinity;
  const { height: h, drops } = tiles.info(x, y);
  if (drops) return -Infinity;
  return h > 0 ? tiles.ground(x, y) + h : Infinity;
}

/** Highest solid top under a body's footprint. */
export function topAt(tiles: ReadonlyTiles, x: number, y: number, r: number): number {
  return Math.max(solidTop(tiles, x - r, y - r), solidTop(tiles, x + r, y - r), solidTop(tiles, x - r, y + r), solidTop(tiles, x + r, y + r));
}

/** Spots round a stuck walker it may be set on, nearest first: a quarter, a half and a whole of its radius, eight ways. */
const UNSTICK = [0.25, 0.5, 1, 2, 3].flatMap((k) => Array.from({ length: 8 }, (_, i) => ({ k, a: (i * Math.PI) / 4 })));

function unstick(tiles: ReadonlyTiles, vol: ReadonlyVolume, e: Entity, r: number, clear: number, height: number, on?: number, most = 3): boolean {
  for (const { k, a } of UNSTICK) {
    if (k > most) break;
    const x = e.pos.x + Math.cos(a) * r * k;
    const y = e.pos.y + Math.sin(a) * r * k;
    if ((on === undefined && topAt(tiles, x, y, r) > clear) || volumeBlocked(vol, x, y, r * 0.8, clear, e.z + height)) continue;
    if (on !== undefined && Math.abs(vol.floorOn(on, x, y, clear) - e.z) > MAX_STEP) continue;
    e.pos.x = x;
    e.pos.y = y;
    return true;
  }
  return false;
}

/** A solid surface resting at water level (ice): you walk on it instead of wading. */
function standsOnWater(info: TileInfo): boolean {
  return info.level && !info.liquid;
}

/** Ground you rest on here: terrain, ice, or the water surface (you wade and swim instead of sinking). */
function floorAt(ctx: SimContext, e: Entity, d: ThingDef): number {
  const { tiles } = ctx;
  if (tiles.info(e.pos.x, e.pos.y).drops) return -Infinity;
  const g = tiles.ground(e.pos.x, e.pos.y);
  // The surface of the water here: sea level, or the height of the river or lake (a bridge or ice rests on it too).
  const lvl = tiles.waterLevel(e.pos.x, e.pos.y);
  if (g >= lvl) return g;
  if (standsOnWater(tiles.info(e.pos.x, e.pos.y))) return lvl;
  if (d.body.sinks || (d.actor?.swim && e.actor?.aloft)) return g;
  // Bodies float with their head above water; small things bob on the surface.
  const float = d.actor ? -Math.min(1.1, bodyOf(ctx.content, ctx.state.tick, e, d).height * 0.62) : -0.1;
  return Math.max(g, lvl + float + (lvl === 0 ? seaLift(ctx, e.pos.x, e.pos.y) : 0));
}

/** Highest floor of the 3D layer under a body's footprint that it can reach (at or below its feet plus a step). */
function volumeFloor(vol: ReadonlyVolume, x: number, y: number, r: number, zMax: number): number {
  if (vol.bricks.size === 0) return -Infinity;
  return Math.max(vol.floorBelow(x, y, zMax), vol.floorBelow(x - r, y - r, zMax), vol.floorBelow(x + r, y - r, zMax), vol.floorBelow(x - r, y + r, zMax), vol.floorBelow(x + r, y + r, zMax));
}

/** Is a body at (x, y) with its feet at `z0` and head at `z1` inside something solid in the 3D layer? */
export function volumeBlocked(vol: ReadonlyVolume, x: number, y: number, r: number, z0: number, z1: number): boolean {
  if (vol.bricks.size === 0) return false;
  // Its middle too: a mast or post thinner than a body stands between its corners.
  return vol.solidBetween(x, y, z0, z1) || vol.solidBetween(x - r, y - r, z0, z1) || vol.solidBetween(x + r, y - r, z0, z1) || vol.solidBetween(x - r, y + r, z0, z1) || vol.solidBetween(x + r, y + r, z0, z1);
}

/** Where the head would be after a step: a walker on rising ground is lifted with it (else it walks its head into a low roof). */
function headAt(tiles: ReadonlyTiles, e: Entity, h: number, x: number, y: number): number {
  return (e.actor && e.actor.onGround ? Math.max(e.z, tiles.ground(x, y)) : e.z) + h;
}

/** Floor under a body: the ground, the top of a tree, rock or wall, or a floor, stair or roof of the 3D layer. */
function floorUnder(ctx: SimContext, vol: ReadonlyVolume, e: Entity, d: ThingDef): number {
  const { tiles } = ctx;
  const { radius } = bodyOf(ctx.content, ctx.state.tick, e, d);
  const base = floorAt(ctx, e, d);
  const top = topAt(tiles, e.pos.x, e.pos.y, radius);
  const ground = top > base && top <= e.z + MAX_STEP ? top : base;
  const up = volumeFloor(vol, e.pos.x, e.pos.y, radius * 0.8, e.z + MAX_STEP);
  return up > ground ? up : ground;
}

/**
 * Moves everything: gravity, ground, ice and water, tile collisions with sliding, steep-slope
 * blocking, pushing solid bodies apart, carried objects, and thrown things that hurt what they hit
 * or burst on impact.
 */
export const physicsSystem: SimSystem = (ctx: SimContext) => {
  const { state, tiles, content } = ctx;
  const rest = Math.max(1, content.rules.lod.rest);
  // Lively things, and resting ones whose turn it is (lod.rest): a city's thousands of props cost nothing in between.
  for (const list of [ctx.query.lively(), ctx.query.resting()]) for (const e of list) {
    // Bodies far from every player sleep: their ground may not even be loaded, and asking for it would regrow it every tick.
    // Fittings bolted to a craft are set in place by the craft's motion (craftMotion.ts): nothing here moves them.
    if (e.dead || (e.ride && !e.actor && e.heldBy === null) || e.seat !== undefined || (e.actor && lyingOf(e)?.bed != null)) continue;
    // At rest (a still thing, or folk standing on their feet): looked at once every `lod.rest` ticks (times the pace
    // further off), so a lost floor still drops it.
    if (e.heldBy === null && e.stuck?.in === undefined && (still(e) || standing(e)) && e.thrownBy === null && (state.tick + e.id) % (rest * ctx.every(e.pos.x, e.pos.y)) !== 0) continue;
    if (!ctx.awake(e.pos.x, e.pos.y)) continue;
    // Folk walking on the ground far off move every few ticks, that many ticks at once (never so far a step skips a wall).
    const pace = e.actor && !e.player && !e.kb && e.actor.onGround && e.vz === 0 ? walkPace(ctx, e) : 1;
    if ((state.tick + e.id) % pace !== 0) continue;
    const dt = ctx.dt * pace;
    const d = thingDef(content, e.def);
    if (e.heldBy !== null) {
      const h = state.entities.get(e.heldBy);
      if (!h || h.dead) {
        e.heldBy = null;
      } else {
        const hr = bodyOf(content, state.tick, h).radius;
        const { radius } = bodyOf(content, state.tick, e, d);
        const tx = h.pos.x + Math.cos(h.angle) * (hr + radius + 0.35);
        const ty = h.pos.y + Math.sin(h.angle) * (hr + radius + 0.35);
        // Just taken hold of: it stays where it stood until the arms are round it, then comes up with them.
        // Its carrier whisked away (a way into another realm) before it was up: it is with them at once.
        if (e.hoist && Math.hypot(tx - e.pos.x, ty - e.pos.y) > HOIST_REACH) delete e.hoist;
        const o = e.hoist;
        const k = !o ? 1 : o.wait > 0 ? 0 : 1.5 / (o.up + 1.5);
        if (o && (o.wait > 0 ? o.wait-- : o.up--) <= 1 && o.up <= 0) delete e.hoist;
        const nx = e.pos.x + (tx - e.pos.x) * k;
        const ny = e.pos.y + (ty - e.pos.y) * k;
        if (!blockedAt(tiles, nx, ny, radius * 0.8)) {
          e.pos.x = nx;
          e.pos.y = ny;
        }
        e.z += (h.z + 0.9 - e.z) * k;
        e.vz = 0;
        e.vel.x = h.vel.x;
        e.vel.y = h.vel.y;
        continue;
      }
    }
    if (e.stuck && held(ctx, e, e.stuck)) continue;
    if (d.body.ghost || e.player?.cheats?.noclip) {
      // Light things (and noclip cheaters) drift freely; their own systems decide when they land.
      e.pos.x += e.vel.x * dt;
      e.pos.y += e.vel.y * dt;
      e.z += e.vz * dt;
      continue;
    }
    // Hitstop: held in mid-air for a moment, knockback and all.
    if ((e.freeze ?? 0) > 0) continue;
    if (d.body.anchored && e.vel.x === 0 && e.vel.y === 0 && e.vz === 0) continue;

    // Fast loose things move in short steps, so an arrow never passes through a thin wall or a body between two ticks.
    const steps = e.actor ? 1 : Math.min(MAX_STEPS, Math.max(1, Math.ceil((Math.hypot(e.vel.x, e.vel.y, e.vz) * dt) / FLIGHT_STEP)));
    for (let i = 0; i < steps && !e.dead && !e.stuck; i++) move(ctx, e, d, dt / steps);
  }

  for (const e of ctx.query.lively()) if (e.actor && !e.dead) abed(ctx, e);
  // Riders last, on their mounts where these were just moved to.
  for (const e of ctx.query.lively()) if (e.seat !== undefined && !e.dead) seat(ctx, e);
  separateBodies(ctx);
};

/** Someone in a bed lies on top of it, head to its head end; two lie side by side. */
function abed(ctx: SimContext, e: Entity): void {
  const l = lyingOf(e);
  const bed = ctx.state.entities.get(l?.bed ?? -1);
  const sl = bed && thingDef(ctx.content, bed.def).sleep;
  if (!l || !bed || bed.dead || !sl) return;
  const side = sl.holds < 2 ? 0 : l.over ? 0.22 : -0.22;
  const [cos, sin] = [Math.cos(bed.angle), Math.sin(bed.angle)];
  e.pos.x = bed.pos.x + cos * sl.lie.along - sin * side;
  e.pos.y = bed.pos.y + sin * sl.lie.along + cos * side;
  e.z = bed.z + sl.lie.up;
  e.angle = bed.angle;
  e.vel.x = e.vel.y = e.vz = 0;
  if (e.actor) e.actor.onGround = true;
}

function seat(ctx: SimContext, e: Entity): void {
  const m = ctx.state.entities.get(e.seat ?? -1);
  if (!m || m.dead) return;
  e.pos.x = m.pos.x;
  e.pos.y = m.pos.y;
  e.z = m.z + (thingDef(ctx.content, m.def).saddle?.seat ?? 1);
  e.vel.x = m.vel.x;
  e.vel.y = m.vel.y;
  e.vz = m.vz;
  if (e.actor) e.actor.onGround = !!m.actor?.onGround;
}

/**
 * A lodged thing stays: in a body it rides along (set where it went in, turned with the body); in a wall, floor or the
 * ground it stays put while that is still there. Its body dead or fallen, or what held it gone, it falls loose.
 */
function held(ctx: SimContext, e: Entity, st: StuckState): boolean {
  if (st.in !== undefined) {
    const h = ctx.state.entities.get(st.in);
    if (h && !h.dead && !((h.player?.downed ?? 0) > 0) && st.at) {
      const c = Math.cos(h.angle);
      const s = Math.sin(h.angle);
      e.pos.x = h.pos.x + st.at.x * c - st.at.y * s;
      e.pos.y = h.pos.y + st.at.x * s + st.at.y * c;
      e.z = h.z + st.at.z;
      e.vel.x = h.vel.x;
      e.vel.y = h.vel.y;
      return true;
    }
  } else {
    const { tiles } = ctx;
    const x = e.pos.x + st.d.x * HOLD_DEPTH;
    const y = e.pos.y + st.d.y * HOLD_DEPTH;
    const z = e.z + st.d.z * HOLD_DEPTH;
    const g = tiles.ground(x, y);
    if (z <= g + 0.05 || (tiles.blocked(x, y) && z < g + tiles.info(x, y).height) || ctx.state.volume.solidBetween(x, y, z - 0.1, z + 0.1)) return true;
  }
  delete e.stuck;
  e.vel.x = e.vel.y = 0;
  e.vz = -0.01;
  return false;
}

/** How far round where a shot bites in its magic reaches (m). */
const SHOT_SPLASH = 0.6;

/** Something flying point-first and fast enough (`ItemDef.flies`) goes into what it struck and stays, pointing the way it flew. */
function lodge(ctx: SimContext, e: Entity, speed: number): boolean {
  const f = e.item && e.thrownBy !== null ? itemDef(ctx.content, e.item.id)?.flies : undefined;
  if (!f || speed < f.stick) return false;
  const k = 1 / Math.max(1e-3, speed);
  e.stuck = { d: { x: e.vel.x * k, y: e.vel.y * k, z: e.vz * k } };
  // What the shot carries works on the wall or ground it bites into (fire takes in timber, frost on stone); harm and shoves are for bodies.
  const matter = shotMagic(ctx, e).filter((f) => f.type === 'heat' || f.type === 'chill' || f.type === 'soak' || f.type === 'coat');
  if (matter.length) ctx.state.queues.effects.push({ target: { kind: 'area', x: e.pos.x, y: e.pos.y, z: e.z, radius: SHOT_SPLASH }, effects: matter, source: e.thrownBy, from: null });
  e.vel.x = e.vel.y = e.vz = 0;
  e.thrownBy = null;
  delete e.sentBy;
  ctx.emit({ type: 'lodge', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z, soft: false, speed });
  return true;
}

/** One move of a body over `dt`: sliding along walls, falling, landing, and striking whatever it flies into. */
function move(ctx: SimContext, e: Entity, d: ThingDef, dt: number): boolean {
  const { tiles } = ctx;
  const vol = ctx.state.volume;
  // Who threw it, as it was before this tick (landing can end the throw).
  const thrower = e.thrownBy;
  const speed0 = Math.hypot(e.vel.x, e.vel.y, e.vz);
  let struck = false;
  const h = bodyHeight(ctx.content, ctx.state.tick, e, d);
  const { radius } = bodyOf(ctx.content, ctx.state.tick, e, d);

  // A walker caught inside something of the 3D layer (raised round them, or put down inside a floor) climbs out on top; on a craft whose mast or rail swung into them, they are put beside it.
  if (e.actor && volumeBlocked(vol, e.pos.x, e.pos.y, radius * 0.5, e.z + (e.actor.aloft ? 0.05 : MAX_STEP), e.z + h * 0.9) && !(e.aboard != null && unstick(tiles, vol, e, radius, e.z + MAX_STEP, h, e.aboard))) {
    const top = vol.standAt(e.pos.x, e.pos.y, e.z, h);
    // (Never up a mast: with no room beside it they wait for some.)
    if (e.aboard == null || top - e.z <= h) {
      e.z = e.prevZ = top;
      e.vz = 0;
    }
  }
  // Its middle clear but a shoulder in a wall or under a low floor (off a stair's side): every step would still touch it, so it is eased out beside it.
  else if (e.actor && !e.actor.aloft && volumeBlocked(vol, e.pos.x, e.pos.y, radius * 0.8, e.z + MAX_STEP, e.z + h)) unstick(tiles, vol, e, radius, e.z + MAX_STEP, h, e.aboard ?? undefined, 1);
  const floor0 = floorUnder(ctx, vol, e, d);
  const onGround0 = e.z <= floor0 + 0.05;
  // A big beast is as wide against trees and rocks as against walls (and as its own steering feels for): it fits a gap one square wide.
  const r = e.actor ? Math.min(radius, Math.max(0.4, radius * 0.8)) : radius;
  // Solid things only block below their top; walkers and gliders can step up a little onto them (a flyer in the air steps on nothing).
  const clear = e.z + (e.actor && !e.actor.aloft ? MAX_STEP : 0.05);
  // Aboard a craft, the land's trees and rocks under the hull do not stand in the way on its deck.
  const land = e.aboard != null ? Infinity : clear;
  // Horizontal movement with sliding along walls.
  // Knockback rides on top of the body's own velocity.
  // So does the current of running water (things it carries keep its speed in their own).
  const flow = drift(ctx, e, d, dt);
  const kx = (e.kb?.x ?? 0) + flow.x;
  const ky = (e.kb?.y ?? 0) + flow.y;
  // A walker with its middle clear but its edge inside a wall of the ground (set down or shoved there) would stand stuck
  // for good, every step still touching that wall: it is set just clear of it, to the nearest spot round it that is free.
  // The same for one whose very square turned into something low and solid (a grave dug where a mourner stood); inside a high wall it stays.
  if (e.actor && topAt(tiles, e.pos.x, e.pos.y, r) > land && !(solidTop(tiles, e.pos.x, e.pos.y) > e.z + h)) unstick(tiles, vol, e, r, clear, h);
  const nx = e.pos.x + (e.vel.x + kx) * dt;
  if (!(topAt(tiles, nx, e.pos.y, r) > land) && !volumeBlocked(vol, nx, e.pos.y, radius * 0.8, clear, headAt(tiles, e, h, nx, e.pos.y)) && !(onGround0 && e.actor && tiles.ground(nx, e.pos.y) - floor0 > MAX_STEP)) {
    e.pos.x = nx;
  } else if (lodge(ctx, e, speed0)) {
    struck = true;
  } else {
    struck = bounce(ctx, e, d, 'x') || struck;
  }
  const ny = e.pos.y + (e.vel.y + ky) * dt;
  if (!(topAt(tiles, e.pos.x, ny, r) > land) && !volumeBlocked(vol, e.pos.x, ny, radius * 0.8, clear, headAt(tiles, e, h, e.pos.x, ny)) && !(onGround0 && e.actor && tiles.ground(e.pos.x, ny) - floor0 > MAX_STEP)) {
    e.pos.y = ny;
  } else if (lodge(ctx, e, speed0)) {
    struck = true;
  } else {
    struck = bounce(ctx, e, d, 'y') || struck;
  }

  // Knockback fades against the ground; a body flung into the air keeps it until it lands.
  if (e.kb && onGround0) {
    const fade = rolling(ctx.content, e.status) ? KB_ROLL : KB_FADE;
    e.kb.x *= fade;
    e.kb.y *= fade;
    if (Math.abs(e.kb.x) + Math.abs(e.kb.y) < 0.2) delete e.kb;
  }

  if (e.stuck) return impacts(ctx, e, d, struck, speed0, thrower);
  // Vertical. Gliders sink slowly; the player system sets their fall speed.
  const floor = floorUnder(ctx, vol, e, d);
  // Gliders, climbers (on a chain), flying creatures and flyers (a debug cheat) steer their own climb and fall.
  if (!e.player?.gliding && !e.player?.climbing && !e.crew?.climb && !e.crew?.down && !e.crew?.hop && !e.player?.cheats?.fly && !e.actor?.aloft) e.vz -= ctx.content.rules.gravity * dt;
  const z0 = e.z;
  e.z += e.vz * dt;
  stirWater(ctx, e, d, z0);
  if (e.vz > 0 && vol.bricks.size > 0) {
    // Heads bump on ceilings, rafters and the undersides of floors above.
    const rr = r * 0.8;
    const from = e.z + 0.3;
    const roof = Math.min(vol.ceilingAbove(e.pos.x, e.pos.y, from), vol.ceilingAbove(e.pos.x - rr, e.pos.y - rr, from), vol.ceilingAbove(e.pos.x + rr, e.pos.y - rr, from), vol.ceilingAbove(e.pos.x - rr, e.pos.y + rr, from), vol.ceilingAbove(e.pos.x + rr, e.pos.y + rr, from));
    if (e.z + h > roof) {
      e.z = roof - h - 0.01;
      e.vz = 0;
    }
  }
  if (e.z <= floor) {
    // Point-first into soil, sand or a floor (not water, where it floats).
    if (tiles.waterLevel(e.pos.x, e.pos.y) <= floor - 0.05 && lodge(ctx, e, speed0)) {
      e.z = floor;
      return impacts(ctx, e, d, true, speed0, thrower);
    }
    if (e.vz < -7) {
      ctx.emit({ type: 'land', entity: e.id, speed: -e.vz });
      if (!e.actor && d.body.mass >= 1) ctx.emit({ type: 'impact', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z + d.body.height * 0.5, strength: Math.min(1, (-e.vz * d.body.mass) / 300) });
      const fall = e.actor ? motionOf(ctx.content, d).fall : undefined;
      if (fall && -e.vz > fall.safe && !plunge(tiles, e, floor)) {
        const light = giftOf(ctx, e, 'leap');
        if (light) heartActs(ctx, light.of, { x: e.pos.x, y: e.pos.y, z: floor }, e.id);
        else hurt(ctx, e.id, e.id, Math.round((-e.vz - fall.safe) * fall.share * e.maxHp), 'fall');
      }
    }
    if (e.vz < -3 && e.thrownBy !== null) struck = true;
    e.z = floor;
    e.vz = 0;
    if (!e.actor) {
      // Things slide a long way on slick ground (ice, frost); afloat, the water's drag (drift) slows them instead.
      const f = flow.wet ? 1 : Math.pow(slideAt(ctx, e.pos.x, e.pos.y, e.z), dt);
      e.vel.x *= f;
      e.vel.y *= f;
      // (In the surf nothing comes to rest: the next wave has it.)
      if (!flow.surf && Math.abs(e.vel.x) + Math.abs(e.vel.y) < 0.05) {
        e.vel.x = 0;
        e.vel.y = 0;
        if (e.item && e.thrownBy !== null) e.gift = e.thrownBy;
        e.thrownBy = null;
      }
    }
  }
  if (e.actor) e.actor.onGround = e.z <= floor + 0.05;

  return impacts(ctx, e, d, struck, speed0, thrower);
}

/** Landing in water deep enough to take the fall (not on ice, not on a floor over it): a dive, not a crash. */
function plunge(tiles: ReadonlyTiles, e: Entity, floor: number): boolean {
  const lvl = tiles.waterLevel(e.pos.x, e.pos.y);
  return floor < lvl && lvl - tiles.ground(e.pos.x, e.pos.y) >= DIVE_DEPTH && !standsOnWater(tiles.info(e.pos.x, e.pos.y));
}

function hurt(ctx: SimContext, target: number, source: number, amount: number, kind: 'blunt' | 'fall'): void {
  if (amount <= 0) return;
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: target }, effects: [{ type: 'damage', amount, kind }], source, from: null });
}

/** Returns true when the bump was hard enough to count as a strike. */
function bounce(ctx: SimContext, e: Entity, d: ThingDef, axis: 'x' | 'y'): boolean {
  const v = axis === 'x' ? e.vel.x : e.vel.y;
  let hard = false;
  if (!e.actor && Math.abs(v) > 6) {
    hard = true;
    ctx.emit({ type: 'impact', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z + d.body.height * 0.5, strength: Math.min(1, (Math.abs(v) * d.body.mass) / 250) });
    if (d.health && d.carry) hurt(ctx, e.id, e.thrownBy ?? e.id, Math.round(Math.abs(v) * 3), 'blunt');
  }
  if (!e.actor && Math.abs(v) > 3 && e.thrownBy !== null) hard = true;
  if (e.actor && e.kb) {
    // A body thrown into a wall (knockback, not its own walking) slams: a thud and blunt harm by speed and weight.
    const k = axis === 'x' ? e.kb.x : e.kb.y;
    const sl = ctx.content.rules.combat.slam;
    const over = Math.abs(k) - sl.speed;
    if (over > 0) {
      hard = true;
      ctx.emit({ type: 'impact', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z + d.body.height * 0.5, strength: Math.min(1, Math.abs(k) / sl.strength) });
      hurt(ctx, e.id, e.actor.lastAttacker ?? e.id, Math.round(over * sl.harm * (d.body.mass / 70)), 'blunt');
    }
    if (axis === 'x') e.kb.x = 0;
    else e.kb.y = 0;
  }
  if (axis === 'x') e.vel.x = e.actor ? 0 : -e.vel.x * 0.3;
  else e.vel.y = e.actor ? 0 : -e.vel.y * 0.3;
  return hard;
}

/** Ticks a far walker's move takes at once: the pace there, halved until one move stays under WALK_STEP. */
function walkPace(ctx: SimContext, e: Entity): number {
  const v = Math.hypot(e.vel.x, e.vel.y) * ctx.dt;
  let k = ctx.every(e.pos.x, e.pos.y);
  while (k > 1 && v * k > WALK_STEP) k >>= 1;
  return k;
}

/** Still, and not a creature: two such things never push each other, so only moving bodies look for neighbours. */
export function still(e: Entity): boolean {
  return !e.actor && e.vel.x === 0 && e.vel.y === 0 && e.vz === 0 && !e.kb;
}

/** Folk (not a player) standing on the ground, not moving: their brain sets a speed before they step again. */
function standing(e: Entity): boolean {
  return !!e.actor && !e.player && e.actor.onGround && !e.actor.aloft && e.vel.x === 0 && e.vel.y === 0 && e.vz === 0 && !e.kb;
}
