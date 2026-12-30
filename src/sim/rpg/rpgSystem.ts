import { blow, blowTaken } from '../rally';
import { askWhere, leftBehind } from '../wayfaring';
import type { Entity, ItemDef, ItemId, PlayerData, SimContext, SimSystem, SkillId } from '../../types';
import { hangRope } from './ropes';
import { bagOf, addItem, countItem, removeItem } from '../../types';
import { bodyOf, burdenOf, isDisabled, itemDef, raiseSkill, restStamina, feelWind, skillXp, thingDef, tooFull } from '../../content';
import { changeClothes, followerNear, hold, noteLent, putOn, sheathe } from './gearHandling';
import { outFrom, pickFromView, throwFromBag, throwHeld, tookFrom } from './throwing';
import { heave, lift, tow } from './carrying';
import { crafterWork, startWork, touchBag, watchCrafters, ordersDie, work } from './crafting';
import { noteTheft } from './placing';
import { giverGone, questCount, questProgress } from '../quests';
import { behind } from '../behind';
import { act } from '../acting';
import { routs } from '../routed';
import { readWrit } from './reading';
import { handlePiece } from './pieces';
import { ride } from './riding';
import { handle } from '../handling';

/**
 * Progression: skills that grow by doing (blade, evocation, athletics, charisma, craft, labour), picking things up, making things,
 * using and dropping items, and keeping the shared party quest log up to date.
 */
export const rpgSystem: SimSystem = (ctx: SimContext) => {
  const { state } = ctx;
  takeUsed(ctx);
  liftAll(ctx);

  // Creatures pick up and throw with the same hands players use (their brain asks via wantPick / wantThrow); a loosed launcher asks the same for anyone.
  for (const e of ctx.query.lively()) {
    const a = e.actor;
    if (e.dead && e.npc) ordersDie(ctx, e);
    if (!a || e.dead) continue;
    throwFor(ctx, e);
    if (e.player) continue;
    const pick = a.wantPick ?? null;
    if (pick !== null) pickFromView(ctx, e, pick);
    if (a.wantUse) consume(ctx, e, a.wantUse);
    if (e.npc && a.working) work(ctx, e);
    else if (e.npc && (ctx.state.tick + e.id) % 40 === 0) crafterWork(ctx, e);
    a.wantPick = null;
    a.wantUse = null;
  }

  for (const id of Object.values(state.players)) {
    const e = state.entities.get(id);
    const p = e?.player;
    if (!e || !p) continue;
    if (p.input.craft !== null) startWork(ctx, e, p.input.craft);
    work(ctx, e);
    if ((state.tick + e.id) % 10 === 0) {
      touchBag(ctx, e);
      watchCrafters(ctx, e);
    }
    handsOfPlayer(ctx, e, p);
    // Skill growth from what the player has been doing.
    const moved = Math.hypot(e.pos.x - e.prev.x, e.pos.y - e.prev.y);
    if (p.input.sprint && moved > 0.1 && e.actor) e.actor.sheet.skills.athletics.xp += 0.05;
  }

  channels(ctx);

  // Everyone's sheet: rune stones teach, skills grow by doing, and stamina comes back (players' in sim/player, with sprinting).
  for (const e of ctx.query.lively()) {
    const a = e.actor;
    if (!a || e.dead) continue;
    learnRunes(ctx, e);
    if (!e.player && e.ai?.mode !== 'flee') restStamina(ctx.content, a, ctx.dt, burdenOf(ctx.content, e));
    feelWind(ctx.content, e);
    for (const sk of Object.keys(a.sheet.skills) as SkillId[]) {
      const s = a.sheet.skills[sk];
      if (s.xp < skillXp(s.level)) continue;
      s.xp -= skillXp(s.level);
      raiseSkill(ctx.content, e, sk);
      if (e.player) ctx.emit({ type: 'skillUp', player: e.id, skill: sk, level: s.level });
    }
  }

  if (state.tick % 20 === 0) {
    routs(ctx);
    questProgress(ctx);
  }

  // Kills feed quests (Blade grows from the blows that led to them, sim/effects/guarding.ts); only what the party is behind counts.
  for (const k of state.queues.kills) {
    giverGone(ctx, k.victim);
    if (behind(ctx, k.killer)) questCount(ctx, k.def, k.victim, state.entities.get(k.victim)?.pos);
  }
  for (const ev of ctx.heard) if (ev.type === 'beaten' && behind(ctx, ev.by)) questCount(ctx, ev.def, ev.entity, ev);
};

/** Loose items a hand reached for go into the bag. */
export function takeUsed(ctx: SimContext): void {
  const { state } = ctx;
  for (const u of state.queues.use) {
    if (u.entity === null) continue;
    const it = state.entities.get(u.entity);
    const pl = state.entities.get(u.player);
    if (!it?.item || it.dead || !pl?.player) continue;
    handle(ctx, pl, 'take', { x: it.pos.x, y: it.pos.y, z: it.z + 0.06 }, { item: it.item.id, thing: it.id });
    addItem(bagOf(pl), it.item.id, it.item.count);
    it.dead = true;
    ctx.emit({ type: 'pickup', player: pl.id, item: it.item.id, count: it.item.count });
    tookFrom(ctx, pl, it, it.item.id, it.item.count);
  }
}

/** Everyone lifts and heaves big things the same way (players' keys and creatures' brains ask alike). */
export function liftAll(ctx: SimContext): void {
  for (const e of ctx.query.lively()) {
    const a = e.actor;
    if (!a || e.dead) continue;
    if (a.holding !== null && ctx.state.entities.get(a.holding)?.dead !== false) a.holding = null;
    if (a.wantHeave) heave(ctx, e, a.wantHeave);
    else if (a.wantLift != null) lift(ctx, e, a.wantLift);
    a.wantHeave = null;
    a.wantLift = null;
    if (a.towing != null) tow(ctx, e);
    if (a.wantRide != null || e.seat !== undefined || e.rider !== undefined) ride(ctx, e);
  }
}

/** Throws or looses what this one's hands (or its bow) asked for. */
export function throwFor(ctx: SimContext, e: Entity): void {
  const a = e.actor;
  if (a?.wantThrow) throwFromBag(ctx, e, a.wantThrow);
  if (a) a.wantThrow = null;
}

/** What a player's own hands do with their things this tick: use, place, drop, throw, sheathe, pick up, dress, stow. */
export function handsOfPlayer(ctx: SimContext, e: Entity, p: PlayerData): void {
  if (p.input.useItem) useItem(ctx, e, p, p.input.useItem);
  handlePiece(ctx, e, p);
  if (p.input.dropItem && removeItem(bagOf(e), p.input.dropItem, 1)) {
    const z = e.z + 1;
    handle(ctx, e, 'toss', { x: e.pos.x, y: e.pos.y, z });
    const at = outFrom(ctx, e, Math.cos(e.angle), Math.sin(e.angle), 0.8, z);
    ctx.spawn('looseItem', at.x, at.y, {
      z,
      prevZ: z,
      vel: { x: Math.cos(e.angle) * 2, y: Math.sin(e.angle) * 2 },
      vz: 1.5,
      item: { id: p.input.dropItem, count: 1 },
      gift: e.id,
    });
  }
  if (p.input.throwItem) throwFromBag(ctx, e, p.input.throwItem);
  if (p.input.throwHeld) throwHeld(ctx, e, p);
  if (p.input.sheathe && p.downed <= 0) sheathe(ctx, e);
  if (p.input.pickUp !== null) pickFromView(ctx, e, p.input.pickUp);
  if (p.input.wear) changeClothes(ctx, e, p, p.input.wear);
  if (p.input.stow) stow(ctx, e, p.input.stow);
}

/** Eating, drinking, reading (any item with a channel): hurt or down, it is broken off; done, it is used. */
export function channels(ctx: SimContext): void {
  for (const e of ctx.query.lively()) {
    const u = e.actor?.using;
    if (!u) continue;
    const def = itemDef(ctx.content, u.item);
    if (!def?.channel || e.dead || e.hp < u.hp || (e.player?.downed ?? 0) > 0 || isDisabled(ctx.content, e.status) || countItem(bagOf(e), u.item) < 1) {
      delete e.actor?.using;
      if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `Your ${doing(ctx, def)} is broken off.` });
    } else if (++u.t >= def.channel) consume(ctx, e, u.item, true);
  }
}

/**
 * Using an item does whatever its definition says: drink or eat it (effects on you), throw it
 * (it flies and bursts), wear it (armour, a glider on the back) or wield it (swap weapons). Keys work just by being carried.
 */
function useItem(ctx: SimContext, e: Entity, p: PlayerData, wanted: ItemId): void {
  // '@throwable' means "whatever I can throw".
  const id = wanted === '@throwable' ? (bagOf(e).find((s) => itemDef(ctx.content, s.id)?.thrown)?.id ?? '') : wanted;
  const def = itemDef(ctx.content, id);
  if (!def || !bagOf(e).some((s) => s.id === id)) return;
  // Armour is worn, not used up; weapons go into the hands (anything else can be put there on the paperdoll).
  if (def.armour) {
    putOn(ctx, e, id);
    if (def.glide && Object.values(e.worn ?? {}).includes(id)) ctx.emit({ type: 'notice', player: e.id, text: 'Jump, then hold Space in the air to open the glider. Fires below lift you.' });
    return;
  }
  if (def.weapon || def.places || def.rod || def.plays) {
    hold(ctx, e, id);
    if (def.rod) ctx.emit({ type: 'notice', player: e.id, text: 'Hold and let go to cast. Pull when the float goes under; haul when it tires, give line when it runs.' });
    if (def.plays) ctx.emit({ type: 'notice', player: e.id, text: 'Click to strike up a tune, and again to end it. Whoever hears it takes heart, beasts and foes hear it too.' });
    if (def.places) ctx.emit({ type: 'notice', player: e.id, text: 'Look where it goes and click to place it. T turns it, R puts it away.' });
    return;
  }
  if (def.thrown) {
    if (e.actor?.holding != null) return;
    handle(ctx, e, 'toss', { x: e.pos.x, y: e.pos.y, z: e.z + 1.2 });
    removeItem(bagOf(e), id, 1);
    const pitch = p.input.pitch * 0.9;
    const sp = def.thrown.speed * (1 + (e.actor?.sheet.stats.might ?? 5) * 0.03);
    const cos = Math.cos(e.angle);
    const sin = Math.sin(e.angle);
    const z = e.z + 1.4;
    const at = outFrom(ctx, e, cos, sin, 0.5, z);
    const it = ctx.spawn('looseItem', at.x, at.y, {
      z,
      prevZ: z,
      vel: { x: cos * sp * Math.cos(pitch) + e.vel.x, y: sin * sp * Math.cos(pitch) + e.vel.y },
      vz: 2.5 + Math.sin(pitch) * sp,
      item: { id, count: 1 },
      thrownBy: e.id,
    });
    ctx.emit({ type: 'thrown', entity: it.id, x: it.pos.x, y: it.pos.y });
    return;
  }
  if (readWrit(ctx, e, id)) return;
  if (def.picks) {
    askWhere(ctx, e, id);
    return;
  }
  if (def.use) {
    if (!consume(ctx, e, id)) return;
    const what = doing(ctx, def);
    ctx.emit({ type: 'notice', player: e.id, text: def.channel ? `${what[0].toUpperCase()}${what.slice(1)} the ${def.name.toLowerCase()}…` : `Used ${def.name.toLowerCase()}.` });
    return;
  }
  if (def.hangs) {
    hangRope(ctx, e, id, def.hangs);
    return;
  }
  if (def.blown) {
    handle(ctx, e, 'blow', { x: e.pos.x, y: e.pos.y, z: e.z + 1.5 }, { item: id });
    blowTaken(ctx, e, id);
    return;
  }
  if (def.calls) {
    handle(ctx, e, 'blow', { x: e.pos.x, y: e.pos.y, z: e.z + 1.5 }, { item: id });
    blow(ctx, e, id);
    ctx.state.queues.calls.push({ thing: def.calls, x: e.pos.x, y: e.pos.y, by: e.id, horn: id });
    ctx.emit({ type: 'call', entity: e.id, x: e.pos.x, y: e.pos.y });
    ctx.emit({ type: 'notice', player: e.id, text: `You blow the ${def.name.toLowerCase()}.` });
    return;
  }
  if (def.category === 'key') ctx.emit({ type: 'notice', player: e.id, text: 'Keys work by themselves: open the lock it fits with E.' });
  else ctx.emit({ type: 'notice', player: e.id, text: `You can't use the ${def.name.toLowerCase()} like that.` });
}

/** Rune stones in the satchel teach their rune; the stone crumbles the first time. */
function learnRunes(ctx: SimContext, e: Entity): void {
  const known = e.actor?.sheet.runes;
  if (!known) return;
  for (const s of [...bagOf(e)]) {
    const rune = itemDef(ctx.content, s.id)?.teaches;
    if (!rune || known.includes(rune)) continue;
    known.push(rune);
    removeItem(bagOf(e), s.id, 1);
    if (!e.player) continue;
    const name = ctx.content.runes[rune]?.name ?? rune;
    ctx.emit({ type: 'runeLearned', player: e.id, rune });
    ctx.state.journal.push({ tick: ctx.state.tick, day: ctx.state.weather.day, text: `${e.player.name} learned the ${name} rune.` });
  }
}

/** Moves one stack between the bag and a store within reach (a ship's hold, or a party member's bag): in while there is room, or back out. */
function stow(ctx: SimContext, e: Entity, s: { entity: number; item: ItemId; put: boolean }): void {
  const mate = followerNear(ctx, e, s.entity);
  const t = mate ?? ctx.state.entities.get(s.entity);
  const room = t && !mate ? thingDef(ctx.content, t.def).store : undefined;
  const kept = mate ? bagOf(mate) : t?.stored;
  if (!t || !kept || (!mate && !room) || t.dead || Math.hypot(t.pos.x - e.pos.x, t.pos.y - e.pos.y) > 3.5 || Math.abs(t.z - e.z) > 2.5) return;
  const from = s.put ? bagOf(e) : kept;
  const to = s.put ? kept : bagOf(e);
  const n = countItem(from, s.item);
  if (n === 0) return;
  // A hand's pay is theirs, not a second pocket of yours.
  if (mate?.npc?.hired && !s.put && s.item === ctx.content.rules.currency) {
    ctx.emit({ type: 'say', speaker: mate.id, text: ctx.content.talk.party.purse });
    return;
  }
  if (room && s.put && !to.some((x) => x.id === s.item) && to.length >= room.slots) {
    ctx.emit({ type: 'notice', player: e.id, text: 'The hold is full.' });
    return;
  }
  removeItem(from, s.item, n);
  addItem(to, s.item, n);
  if (mate) noteLent(mate, s.item, n, s.put);
  if (room && s.put && t.site !== undefined) ctx.emit({ type: 'returned', entity: e.id, place: t.site, item: s.item, count: n, x: t.pos.x, y: t.pos.y, z: t.z });
  if (room && !s.put) noteTheft(ctx, e, t);
  if (room && !s.put) tookFrom(ctx, e, t, s.item, n);
  if (room?.spent && kept.length === 0) t.dead = true;
}

/** What one is doing while this item channels: 'eating', 'drinking', else 'reading' (rules.items.doing). */
function doing(ctx: SimContext, def: ItemDef | undefined): string {
  return (def && ctx.content.rules.items.doing[def.category]) ?? 'reading';
}

/** Drinks or eats one of this item from the bag: its `use` effects land on the user (players and creatures alike).
 * False if it was refused (a full belly, the party apart). */
function consume(ctx: SimContext, e: Entity, id: ItemId, done = false): boolean {
  const def = itemDef(ctx.content, id);
  const a = e.actor;
  if (!def?.use || !a || !bagOf(e).some((s) => s.id === id)) return false;
  if (tooFull(ctx.content, e, def.use)) {
    delete a.using;
    ctx.emit({ type: 'notice', player: e.id, text: `You are too full for the ${def.name.toLowerCase()}.` });
    return false;
  }
  const to = a.using?.to;
  const away = to ? leftBehind(ctx, e, to.realm) : [];
  if (away.length > 0) {
    delete a.using;
    ctx.emit({ type: 'notice', player: e.id, text: `Wait for ${away.join(' and ')} — the whole party must be near to go together.` });
    return false;
  }
  if (def.channel && !done) {
    if (a.using?.item === id) return false;
    a.using = { item: id, t: 0, hp: e.hp };
    if (def.category === 'potion' || def.category === 'food') act(ctx.state, e, 'eat', def.channel * ctx.dt);
    ctx.emit({ type: 'charge', entity: e.id, stage: 'start', x: e.pos.x, y: e.pos.y });
    return true;
  }
  delete a.using;
  removeItem(bagOf(e), id, 1);
  const use = to ? def.use.map((f) => (f.type === 'travel' && f.x === undefined ? { ...f, ...to } : f)) : def.use;
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: use, source: e.id, from: null });
  if (e.npc && (def.category === 'potion' || def.category === 'food')) act(ctx.state, e, 'eat', 2.7);
  ctx.emit({ type: 'consumed', entity: e.id, item: id, x: e.pos.x, y: e.pos.y, z: e.z + bodyOf(ctx.content, ctx.state.tick, e).height * 0.85 });
  return true;
}
