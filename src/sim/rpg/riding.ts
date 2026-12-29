// Getting on and off a mount and staying on: a wild one bucks until ridden out, a hard shove or a stun unseats, and one broken to the saddle joins its rider's side
import { handle, holdOf } from '../handling';
import type { Entity, SimContext } from '../../types';
import { bagOf, removeItem, ungraded } from '../../types';
import { keeperOf } from '../steeds';
import { isDisabled, isPanicking, itemDef, sway, thingDef } from '../../content';

/** One tick of riding for a body that asks to get on or off, sits astride, or carries someone (players and folk alike). */
export function ride(ctx: SimContext, e: Entity): void {
  const { state } = ctx;
  const a = e.actor;
  if (!a) return;
  const want = a.wantRide ?? null;
  a.wantRide = null;
  if (e.rider !== undefined) {
    const r = state.entities.get(e.rider);
    if (!r || r.dead || r.seat !== e.id) delete e.rider;
  }
  if (e.seat !== undefined) {
    const m = state.entities.get(e.seat);
    if (!m || m.dead || m.rider !== e.id || !thingDef(ctx.content, m.def).saddle) return getOff(ctx, e, m);
    if (want === -1) return getOff(ctx, e, m, true);
    stayOn(ctx, e, m);
    return;
  }
  if (want === null || want < 0) return;
  const m = state.entities.get(want);
  if (m && feed(ctx, e, m)) return;
  if (!m || !canMount(ctx, e, m)) return;
  handle(ctx, e, 'grip', holdOf(e, m, thingDef(ctx.content, m.def).body, 0.8), { thing: m.id });
  e.seat = m.id;
  m.rider = e.id;
  const owner = keeperOf(state, m);
  if (owner && owner !== e) {
    sway(state.factions, ctx.content.rules.people.remember, owner, e, ctx.content.rules.riding.own.grudge);
    ctx.emit({ type: 'say', speaker: owner.id, text: ctx.content.rules.riding.own.mine });
    if (owner.ai) owner.ai.think = 0;
  }
  delete a.crouch;
  delete a.reins;
  e.vel.x = m.vel.x;
  e.vel.y = m.vel.y;
  const name = thingDef(ctx.content, m.def).name;
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text: m.faction === e.faction ? `You swing up onto the ${name}.` : `You leap onto the ${name}. Hold on!` });
  ctx.emit({ type: 'jump', entity: e.id });
}

/** What is held out in the hand, if this beast eats it and could do with it: it mends, gets its wind back and comes to trust whoever feeds it; a wild one is the sooner broken. */
function feed(ctx: SimContext, e: Entity, m: Entity): boolean {
  const F = ctx.content.rules.riding.feed;
  const md = thingDef(ctx.content, m.def).saddle;
  const id = e.actor?.weapon;
  const sheet = m.actor?.sheet;
  if (!id || !md?.eats.includes(ungraded(id)) || !e.actor || !sheet || m.dead || m.rider !== undefined || Math.hypot(m.pos.x - e.pos.x, m.pos.y - e.pos.y) > ctx.content.rules.riding.reach) return false;
  const wild = m.faction !== e.faction;
  const most = md.breaks * F.last;
  if (wild ? (m.broken ?? 0) >= most : m.hp >= m.maxHp - 1 && sheet.stamina >= sheet.maxStamina * 0.8) return false;
  handle(ctx, e, 'give', holdOf(e, m, thingDef(ctx.content, m.def).body, 0.8), { item: id, thing: m.id });
  if (!removeItem(bagOf(e), id, 1)) e.actor.weapon = null;
  m.hp = Math.min(m.maxHp, m.hp + F.heal);
  sheet.stamina = Math.min(sheet.maxStamina, sheet.stamina + F.wind);
  if (sheet.needs?.hunger) sheet.needs.hunger = Math.max(0, sheet.needs.hunger - 0.4);
  sway(ctx.state.factions, ctx.content.rules.people.remember, m, e, F.trust);
  if (wild) m.broken = Math.min(most, (m.broken ?? 0) + F.calm);
  if (m.ai) {
    m.ai.mode = 'idle';
    m.ai.think = 40;
    m.angle = Math.atan2(e.pos.y - m.pos.y, e.pos.x - m.pos.x);
  }
  const what = itemDef(ctx.content, id)?.name.toLowerCase() ?? id;
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `The ${thingDef(ctx.content, m.def).name} takes the ${what} from your hand${wild ? ((m.broken ?? 0) >= most ? ', and stands quiet for you' : ', wary still') : ''}.` });
  ctx.emit({ type: 'consumed', entity: m.id, item: id, x: m.pos.x, y: m.pos.y, z: m.z + thingDef(ctx.content, m.def).body.height * 0.8 });
  return true;
}

function canMount(ctx: SimContext, e: Entity, m: Entity): boolean {
  const md = thingDef(ctx.content, m.def).saddle;
  const a = e.actor;
  if (!md || !a || m.dead || m.rider !== undefined || m.seat !== undefined || m.heldBy !== null || e.dead || thingDef(ctx.content, e.def).saddle) return false;
  if (a.holding !== null || a.towing != null || (e.player?.downed ?? 0) > 0 || isDisabled(ctx.content, e.status)) return false;
  return Math.hypot(m.pos.x - e.pos.x, m.pos.y - e.pos.y) <= ctx.content.rules.riding.reach && Math.abs(m.z - e.z) < 1.2;
}

/** Sitting it out: a wild or panicking mount bucks (Athletics keeps you on), a hard knock or a stun throws you off. */
function stayOn(ctx: SimContext, e: Entity, m: Entity): void {
  const R = ctx.content.rules.riding;
  const a = e.actor;
  const md = thingDef(ctx.content, m.def).saddle;
  if (!a || !md) return;
  const kb = e.kb ? Math.hypot(e.kb.x, e.kb.y) : 0;
  if ((e.player?.downed ?? 0) > 0 || e.hp <= 0 || isDisabled(ctx.content, e.status) || kb > R.keep) return getOff(ctx, e, m);
  const wild = m.faction !== e.faction;
  a.sheet.skills.athletics.xp += R.xp * ctx.dt * (wild ? 3 : 1);
  if (!wild && !isPanicking(ctx.content, m.status) && !isDisabled(ctx.content, m.status)) return;
  const skill = Math.min(0.9, (a.sheet.skills.athletics.level - 1) * R.skill);
  if (isDisabled(ctx.content, m.status) || ctx.rng.chance(md.buck * (1 - skill) * ctx.dt)) return thrown(ctx, e, m);
  // Bucking under you: it kicks up off the ground every so often.
  if (m.actor?.onGround && ctx.rng.chance(1.5 * ctx.dt)) m.vz = 2.4;
  if (!wild) return;
  m.broken = (m.broken ?? 0) + ctx.dt;
  if (m.broken >= md.breaks) tame(ctx, e, m);
}

/** Bucked off: flung to one side over its shoulder (a shove on the effects queue, so armour, mass and the fall all count). */
function thrown(ctx: SimContext, e: Entity, m: Entity): void {
  const side = ctx.rng.chance(0.5) ? 1 : -1;
  getOff(ctx, e, m);
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'push', force: 9, lift: 3, angle: m.angle + (side * Math.PI) / 2 }], source: m.id, from: { x: m.pos.x, y: m.pos.y } });
  m.vz = Math.max(m.vz, 3);
  ctx.emit({ type: 'jump', entity: m.id });
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `The ${thingDef(ctx.content, m.def).name} throws you off!` });
}

/** Ridden out: it takes its rider's side (a follower that keeps by the party) and lets them ride it from now on. */
function tame(ctx: SimContext, e: Entity, m: Entity): void {
  m.faction = e.faction;
  delete m.broken;
  delete m.ai?.keeper;
  if (m.ai) {
    m.ai.mode = 'idle';
    m.ai.target = null;
    m.ai.think = 0;
  }
  const name = thingDef(ctx.content, m.def).name;
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `The ${name} stops fighting you: it is broken to the saddle.` });
  ctx.state.journal.push({ tick: ctx.state.tick, day: ctx.state.weather.day, text: `${e.player?.name ?? e.npc?.name ?? 'Someone'} broke a ${name} to the saddle.` });
  ctx.emit({ type: 'journal', text: `${e.player?.name ?? 'Someone'} broke a ${name} to the saddle.` });
}

/** Down off its back beside it (`leap`: a hop, keeping the speed it had); its weight then falls to the ground by physics. */
function getOff(ctx: SimContext, e: Entity, m: Entity | undefined, leap = false): void {
  delete e.seat;
  if (e.actor) delete e.actor.reins;
  if (!m) return;
  if (m.rider === e.id) delete m.rider;
  const r = thingDef(ctx.content, m.def).body.radius + thingDef(ctx.content, e.def).body.radius + 0.1;
  const a = m.angle + Math.PI / 2;
  const x = m.pos.x + Math.cos(a) * r;
  const y = m.pos.y + Math.sin(a) * r;
  if (!ctx.matter.solid(Math.floor(x), Math.floor(y), Math.floor(e.z))) {
    e.pos.x = x;
    e.pos.y = y;
  }
  if (leap) e.vz = 2.5;
  if (e.actor) e.actor.onGround = false;
}
