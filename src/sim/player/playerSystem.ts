import { markFall } from '../graves';
import type { Entity, SimContext, SimSystem } from '../../types';
import { giftOf, heartActs } from '../hearts';
import { recall } from '../recall';
import { raiseUp } from '../rescue';
import { isTowed, looses } from '../towed';
import { dropBag } from '../quests';
import { GROUND_Z, unpackSpot } from '../../types';
import { bodyLoad, bodyOf, bodyPace, burdenCost, burdenOf, carryLimit, isDisabled, liftable, restStamina, swims, thingDef, towSpeed, unsteady, wornGlider } from '../../content';
import { climbChain } from './climbing';
import { runebookHand } from './runebookHand';
import { glideStep } from './gliding';
import { footing, surfaceUnder } from '../footing';
import { lieDown, stillResting } from '../rest';

const JUMP_SPEED = 7.2;
const STRIDE = 1.7;
/** How much of your walking speed you can add in one tick while in the air. */
const AIR_CONTROL = 0.08;

/**
 * First-person control: walking, sprinting, swimming, jumping, gliding, climbing chains, carrying and throwing,
 * preparing a spell from the runebook, and poking at things (which becomes a use request for other systems).
 */
export const playerSystem: SimSystem = (ctx: SimContext) => {
  const { state, tiles, dt, content } = ctx;
  for (const id of Object.values(state.players)) {
    const e = state.entities.get(id);
    const p = e?.player;
    const a = e?.actor;
    if (!e || !p || !a || e.dead) continue;
    const def = thingDef(content, e.def);
    const input = p.input;
    if (p.cooldown > 0) p.cooldown--;
    runebookHand(ctx, e);

    if (p.downed > 0) {
      e.vel.x = 0;
      e.vel.y = 0;
      p.gliding = false;
      p.climbing = false;
      p.downed--;
      if (p.downed === 0) wake(ctx, e);
      continue;
    }
    if (p.rest ? stillResting(ctx, e) : input.rest && lieDown(ctx, e, null)) continue;

    e.angle = input.yaw + unsteady(content, e, state.tick);
    const cos = Math.cos(e.angle);
    const sin = Math.sin(e.angle);
    let mx = cos * input.forward - sin * input.strafe;
    let my = sin * input.forward + cos * input.strafe;
    // Working a station: you stand at it and your movement keys work it instead (the craft system reads them).
    const manning = p.station != null && state.entities.has(p.station);
    if (manning) {
      mx = 0;
      my = 0;
    }
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    // In the saddle your keys work the reins (sim/ai/mounted.ts): a trot, or a gallop held with sprint.
    const seated = e.seat !== undefined;
    if (seated) {
      const k = input.sprint ? content.rules.riding.gallop : content.rules.riding.trot;
      a.reins = { x: mx * k, y: my * k };
    }

    const held = a.holding !== null ? state.entities.get(a.holding) : undefined;
    const heldDef = held ? thingDef(content, held.def) : null;
    const swimming = swims(tiles, e);
    const cr = content.rules.carry;
    const limit = carryLimit(content, a.sheet);
    const towed = a.towing != null ? state.entities.get(a.towing) : undefined;
    const load = bodyLoad(content, e, heldDef);
    const tow = towed ? towSpeed(content, towed, tiles.info(towed.pos.x, towed.pos.y).material, def.body.mass) : undefined;
    // Crouching down any time on your feet; standing up again only where there is room over your head.
    const low = input.crouch && !swimming && !p.gliding && !manning;
    if (low) a.crouch = true;
    else if (a.crouch && roomToStand(ctx, e, def.body.height, def.body.radius)) delete a.crouch;
    // Deep snow, sand, mud and water drag at the feet; on ice and frost they can't stop or turn at once.
    const feet = a.onGround && !swimming ? footing(ctx, e) : null;
    const light = giftOf(ctx, e, 'leap');
    let speed = (def.actor?.speed ?? 4) * bodyPace(content, e, { held: heldDef, swimming, tow, feather: !!p.cheats?.feather || !!light, ground: feet?.step });
    const winding = a.charge != null;
    const sprinting = !seated && input.sprint && !a.crouch && a.sheet.stamina > 1 && len > 0.1 && !swimming && !winding;
    if (sprinting) speed *= content.rules.sprint.pace;
    if ((towed || load > limit / 2) && len > 0.1) a.sheet.skills.labour.xp += cr.xp;
    speed *= p.cheats?.speed ?? 1;

    // Gliding: hold jump while falling to open the glider worn on your back. Wind carries you; fires below lift you.
    const glide = wornGlider(content, e)?.glide ?? null;
    const climbing = !manning && !seated && climbChain(ctx, e, input, a.onGround, speed);
    const wantGlide = !!glide && !manning && !seated && !climbing && input.jumpHeld && !a.onGround && !swimming && (p.gliding || e.vz < 0) && !isDisabled(content, e.status);
    if (wantGlide !== p.gliding) {
      p.gliding = wantGlide;
      ctx.emit({ type: 'glide', entity: e.id, open: wantGlide });
    }
    if (seated) {
      // Carried: the mount moves, and physics sets you on its back.
    } else if (climbing) {
      // On a chain: the climbing rules set the speed.
    } else if (p.gliding && glide) {
      glideStep(e, glide, cos, sin, input.pitch, input.forward, state.weather.wind, updraft(ctx, e), dt);
    } else if (swimming) {
      e.vel.x = mx * speed;
      e.vel.y = my * speed;
    } else if (feet) {
      const tx = mx * speed;
      const ty = my * speed;
      e.vel.x = tx + (e.vel.x - tx) * feet.keep;
      e.vel.y = ty + (e.vel.y - ty) * feet.keep;
    } else {
      // In the air you keep your momentum (a leap, a fling off a plank) and can only push a little more along your keys.
      const m = Math.hypot(mx, my);
      if (m > 0.01) {
        const ux = mx / m;
        const uy = my / m;
        const gain = Math.max(0, Math.min(speed * m - (e.vel.x * ux + e.vel.y * uy), speed * AIR_CONTROL));
        e.vel.x += ux * gain;
        e.vel.y += uy * gain;
      }
    }

    // Worn plate shortens a sprint as much as it slows getting the wind back.
    if (sprinting) a.sheet.stamina = Math.max(0, a.sheet.stamina - content.rules.sprint.cost * (1 + burdenCost(content, e, content.rules.burden.rest)) * dt);
    else restStamina(content, a, dt, burdenOf(content, e));

    if (input.jump && seated) a.wantRide = -1;
    else if (input.jump && a.onGround && a.sheet.stamina > 8 && !swimming && !manning) {
      const leap = input.jumpHeld ? light : undefined;
      e.vz = leap?.gives ?? JUMP_SPEED;
      if (leap) p.leaping = true;
      a.sheet.stamina -= 8;
      ctx.emit({ type: 'jump', entity: e.id });
      if (leap) heartActs(ctx, leap.of, { x: e.pos.x, y: e.pos.y, z: e.z }, e.id);
      jumpFrom(ctx, e);
    }

    // A leap is as high as jump is held: let go early, it is no more than a hop.
    else if (p.leaping && (a.onGround || e.vz <= JUMP_SPEED || !input.jumpHeld)) {
      e.vz = Math.min(e.vz, JUMP_SPEED);
      delete p.leaping;
    }

    if (a.onGround && !seated) {
      const moved = Math.hypot(e.pos.x - e.prev.x, e.pos.y - e.prev.y);
      p.stride += moved;
      if (p.stride > STRIDE) {
        p.stride = 0;
        const tile = surfaceUnder(ctx, e);
        const surface = swimming ? 'water' : (content.materials[tile?.material ?? '']?.sound ?? 'soft');
        ctx.emit({ type: 'footstep', entity: e.id, x: e.pos.x, y: e.pos.y, surface });
      }
    }

    // Grab / throw anything you can carry.
    if (input.grab && p.cooldown === 0) {
      p.cooldown = 4;
      // The same lift and heave creatures use (sim/rpg/carrying.ts).
      if (held) a.wantHeave = { yaw: e.angle, lift: input.pitch * 0.9, power: 1 };
      else a.wantLift = pickInFront(ctx, e, 2.2, (o) => liftable(content, o) || (!!thingDef(content, o.def).hitch && (!isTowed(state, o) || !!looses(state, content, e, o))))?.id ?? a.towing ?? state.entities.get(e.seat ?? -1)?.actor?.towing ?? null;
    }

    if (input.mapGo !== null) recall(ctx, e, input.mapGo);
    if (input.interact && p.cooldown === 0) {
      p.cooldown = 4;
      const target = pickInFront(ctx, e, 2.6, (o) => {
        const od = thingDef(content, o.def);
        return (!!od.saddle && o.id !== e.seat && !o.dead) || !!od.talk || !!od.container || !!od.use || !!od.sleep || od.linked?.pull !== undefined || !!od.turns || !!od.rings || (!!od.portal && !od.portal.walk) || !!od.station || !!od.moors || !!od.store || !!o.item || !!o.player || !!o.ai?.yielded || !!o.ai?.bound;
      });
      // The first thing in the way: a raised tile, or a cell of the 3D layer between your knees and your head.
      let tx = Math.floor(e.pos.x + cos * 1.2);
      let ty = Math.floor(e.pos.y + sin * 1.2);
      let tz = GROUND_Z;
      reach: for (let s = 0.4; s <= 2.2; s += 0.3) {
        const x = Math.floor(e.pos.x + cos * s);
        const y = Math.floor(e.pos.y + sin * s);
        for (let z = Math.floor(e.z + 0.3); z <= Math.floor(e.z + 1.5); z++) {
          if (!ctx.matter.solid(x, y, z)) continue;
          [tx, ty, tz] = [x, y, z];
          break reach;
        }
        if (tiles.info(x, y).shape !== 'floor') {
          tx = x;
          ty = y;
          break;
        }
      }
      state.queues.use.push({ player: e.id, tileX: tx, tileY: ty, z: tz, entity: target ? target.id : null });
    }
  }
};

/** Rising heat: burning ground below (within ~25 m) pushes a glider up. */
function updraft(ctx: SimContext, e: Entity): number {
  const { tiles } = ctx;
  const g = tiles.ground(e.pos.x, e.pos.y);
  const height = e.z - g;
  if (height > 28) return 0;
  let heat = 0;
  for (let j = -3; j <= 3; j++) {
    for (let i = -3; i <= 3; i++) {
      const f = tiles.fire(e.pos.x + i, e.pos.y + j);
      if (f > 0) heat += f / 255;
    }
  }
  // Burning roofs and walls throw heat up too.
  for (const key of ctx.state.volume.burningCells) {
    const c = unpackSpot(key);
    if (Math.abs(c.x + 0.5 - e.pos.x) <= 3.5 && Math.abs(c.y + 0.5 - e.pos.y) <= 3.5 && c.z <= e.z) heat += ctx.state.volume.cellGet('fire', c.x, c.y, c.z) / 255;
  }
  return Math.min(9, heat * 1.4) * (1 - height / 28);
}

function wake(ctx: SimContext, e: Entity): void {
  const p = e.player;
  if (!p) return;
  // Like any body that falls, the bag stays where you fell (a friend's revive keeps it).
  dropBag(ctx, e);
  markFall(ctx, e);
  // Your waking spot by the road is on the surface: in a realm a wipe carries you out of (the underworld), you come
  // to beside a friend still on their feet instead (if none were, the party wipe has already taken you all up).
  const friend = ctx.content.realms[ctx.state.realm]?.wipe !== undefined ? standingFriend(ctx, e) : undefined;
  const town = friend ? undefined : nearestTown(ctx, e);
  const at = friend ? friend.pos : (town?.at ?? p.respawn);
  e.pos.x = at.x;
  const wokeHome = !friend && town?.home !== undefined;
  e.pos.y = at.y;
  e.prev.x = e.pos.x;
  e.prev.y = e.pos.y;
  e.z = e.prevZ = friend ? friend.z : wokeHome && town?.home !== undefined ? ctx.state.volume.standAt(at.x, at.y, Math.max(town.home, ctx.tiles.ground(at.x, at.y)), 1.8) : ctx.tiles.ground(e.pos.x, e.pos.y) + 1;
  e.vz = 0;
  raiseUp(ctx, e, ctx.content.rules.after.rescue.found);
  // Somebody there brought you in, and will tell you so.
  if (town?.place !== undefined) p.saved = { place: town.place, at: ctx.state.tick };
  const where = friend ? `come to beside ${friend.player?.name ?? 'your friend'}` : town?.place !== undefined ? `are brought in to ${town.name}` : town ? `wake in ${town.name}` : 'wake by the road';
  ctx.emit({ type: 'notice', player: e.id, text: `You ${where}, aching but alive. Your bag lies where you fell.` });
}

/**
 * Where you come to: the home you made in this world (bed or hearth set down, `state.homes`), else the square of the
 * peopled place the party has found that lies nearer where you fell than the road you set out from.
 */
export function nearestTown(ctx: SimContext, e: Entity): { at: { x: number; y: number }; name: string; home?: number; place?: number } | undefined {
  const p = e.player;
  if (!p) return undefined;
  let home: { at: { x: number; y: number }; name: string; home?: number } | undefined;
  let hd = Infinity;
  for (const h of ctx.state.homes ?? []) {
    const d = Math.hypot(h.x - e.pos.x, h.y - e.pos.y);
    if (h.realm === ctx.state.realm && h.owners.includes(p.peerId) && d < hd) [home, hd] = [{ at: { x: h.x, y: h.y }, name: 'your home', home: h.z }, d];
  }
  if (home) return home;
  let best: { at: { x: number; y: number }; name: string; home?: number; place?: number } | undefined;
  let bestD = Math.hypot(p.respawn.x - e.pos.x, p.respawn.y - e.pos.y);
  for (const l of ctx.state.locations) {
    const sq = l.landmarks?.square;
    if (!l.discovered || !sq || !ctx.content.sites[l.kind]?.villagers?.length) continue;
    const d = Math.hypot(sq.x - e.pos.x, sq.y - e.pos.y);
    if (d < bestD) {
      best = { at: sq, name: l.name, place: l.id };
      bestD = d;
    }
  }
  return best;
}

/** The nearest other traveller in this world who is on their feet. */
function standingFriend(ctx: SimContext, e: Entity): Entity | undefined {
  let best: Entity | undefined;
  let bestD = Infinity;
  for (const id of Object.values(ctx.state.players)) {
    const o = ctx.state.entities.get(id);
    if (!o?.player || o === e || o.dead || o.player.downed > 0) continue;
    const d = Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y);
    if (d < bestD) {
      best = o;
      bestD = d;
    }
  }
  return best;
}

function pickInFront(ctx: SimContext, e: Entity, reach: number, ok: (o: Entity) => boolean): Entity | null {
  let best: Entity | null = null;
  let bestScore = Infinity;
  for (const o of ctx.query.near(e.pos.x, e.pos.y, reach + 0.5)) {
    if (o === e || o.dead || !ok(o)) continue;
    // Not through a floor or ceiling: things a storey up or down are out of reach.
    if (Math.abs(o.z - e.z) > 2) continue;
    const dx = o.pos.x - e.pos.x;
    const dy = o.pos.y - e.pos.y;
    const d = Math.hypot(dx, dy);
    if (d > reach + bodyOf(ctx.content, ctx.state.tick, o).radius) continue;
    let da = Math.atan2(dy, dx) - e.angle;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > 0.75 && d > 0.8) continue;
    const score = d + Math.abs(da) * 2;
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

/** Jumping from something that flings (a launching plank): its effects land on the jumper, pushed away from it. */
function jumpFrom(ctx: SimContext, e: Entity): void {
  for (const o of ctx.query.near(e.pos.x, e.pos.y, 2)) {
    const od = thingDef(ctx.content, o.def);
    if (!od.onJump || o.dead || Math.abs(o.z - e.z) > 0.6) continue;
    if (Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) > od.body.radius) continue;
    // Pushed out along its facing, from its far back edge.
    const back = od.body.radius + 0.5;
    ctx.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: od.onJump, source: o.id, from: { x: o.pos.x - Math.cos(o.angle) * back, y: o.pos.y - Math.sin(o.angle) * back } });
    return;
  }
}

/** Whether a crouching body has the headroom to stand up where it is (no floor, beam or roof of the 3D layer in the way). */
function roomToStand(ctx: SimContext, e: Entity, height: number, radius: number): boolean {
  const vol = ctx.state.volume;
  const r = radius * 0.5;
  const z0 = e.z + height * ctx.content.rules.crouch.height;
  const z1 = e.z + height;
  return !(vol.solidBetween(e.pos.x - r, e.pos.y - r, z0, z1) || vol.solidBetween(e.pos.x + r, e.pos.y - r, z0, z1) || vol.solidBetween(e.pos.x - r, e.pos.y + r, z0, z1) || vol.solidBetween(e.pos.x + r, e.pos.y + r, z0, z1));
}
