import { goOut } from '../hearthwood';
import { type ArmourStats, type DamageKind, type Effect, type ItemDef, type EffectRequest, type Entity, GROUND_Z, type MaterialDef, type ReactionDef, type SimContext } from '../../types';
import { applyToSpot } from './spotEffects';
import { rouse } from '../rest';
import { heldMeets } from '../heldReact';
import { destroy } from './destroy';
import { linkedHit } from './links';
import { hurtLimb, limbGone, limbSpot, limbStruck, knitLimbs, regrowLimbs } from '../limbs';
import { scarred } from '../rescue';
import { guardMiss, parryWindow, practise, worthPractice } from './guarding';
import { runOn } from './conduct';
import { bodyOf, dirAngle, fillText, gearEffect, itemDef, pickRegion, rolling, rowAt, statusWeakness, takeBlows, thingDef } from '../../content';

export const PHYSICAL = new Set(['cut', 'blunt', 'pierce', 'fall']);

// ---------------------------------------------------------------------------------------------
// Bodies

/** Two bodies on one side (the party and those they hired, a village…) whose faction does not hurt its own. */
/** Brain modes of one already in a fight (chasing, striking, casting, sparring or running from a foe). */
const FIGHTING: ReadonlySet<string> = new Set(['chase', 'attack', 'cast', 'spar', 'flee']);

function friendly(ctx: SimContext, src: Entity | undefined, e: Entity): boolean {
  return !!src && src !== e && src.faction === e.faction && !ctx.content.factions[e.faction]?.friendlyFire;
}

/** The effects that would hurt a friend: harm, shoves, fire and frost, and statuses that hold, slow or wound. */
function harms(ctx: SimContext, f: Effect): boolean {
  if (f.type === 'damage' || f.type === 'push' || f.type === 'heat' || f.type === 'chill') return true;
  if (f.type !== 'status') return false;
  const s = ctx.content.statuses[f.id];
  return !!s && (s.disables || s.mute === true || s.panic || s.move < 1 || s.every.some((t) => t.effects.some((x) => x.type === 'damage')));
}

export function applyToEntity(ctx: SimContext, e: Entity, r: EffectRequest): void {
  if (e.dead || r.exclude === e.id) return;
  if (r.spare !== undefined && e.faction === r.spare) return;
  const { state, content } = ctx;
  const { combat, reactions } = content.rules;
  const def = thingDef(content, e.def);
  if (def.body.ghost) return;
  if (def.linked) linkedHit(ctx, e, r);
  const mat = content.materials[def.material];
  // Harm its stuff takes nothing from (sound through flesh) is no blow at all.
  const idle = (f: Effect): boolean => f.type === 'damage' && mat?.resist[f.kind] === 0;
  const src = r.source !== null ? state.entities.get(r.source) : undefined;
  const downed = (e.player?.downed ?? 0) > 0;
  const scale = r.scale ?? 1;

  // 1. Guard and parry: only a melee blow coming from in front can be caught.
  let mult = 1;
  let blocked = false;
  let parried = false;
  // Caught unaware: struck from behind while in no fight at all (one busy with another foe has its guard up).
  const unaware = !!r.swing && !!src && !!e.ai && src !== e && !FIGHTING.has(e.ai.mode) && e.ai.target === null && !facing(e, src.pos.x, src.pos.y);
  if (unaware) mult = combat.unaware.damage;
  if (r.swing) {
    if (e.invuln > 0 && r.source !== e.id) return;
    const a = e.actor;
    if (a?.guard && src && facing(e, src.pos.x, src.pos.y)) {
      // Held toward the side the blow comes from it stops most of it (and can parry it); the wrong way, much gets through.
      const miss = guardMiss(ctx, a.guardAngle, r.swing, r.angle ?? dirAngle(r.swing));
      if (state.tick - a.guardSince <= parryWindow(ctx, e) && miss <= combat.parry.miss) {
        parried = true;
        practise(e, combat.practice.parry);
        addStatus(ctx, src, combat.parry.status, combat.parry.ticks);
        src.vel.x += Math.cos(e.angle) * combat.parry.shove;
        src.vel.y += Math.sin(e.angle) * combat.parry.shove;
      } else {
        blocked = true;
        mult = combat.block.damage + (combat.block.wrong - combat.block.damage) * miss;
        practise(e, combat.practice.block);
        // A wound-up blow batters a guard down: the longer it was charged, the longer the blocker reels.
        addStatus(ctx, e, combat.block.status, combat.block.ticks + Math.round((r.charge ?? 0) * combat.charge.guardBreak));
        if (e.actor) e.actor.sheet.stamina = Math.max(0, e.actor.sheet.stamina - combat.block.stamina * (1 + miss));
      }
    }
  }

  // Armour and limbs: each request's blow lands on one part of the body still there (by how much of the fight lands
  // there, leaning with the way it was swung); whatever is worn there turns it, and wears; a limb there takes the harm.
  let part: string | null | undefined;
  const struck = (): string | null => (part ??= r.aim !== undefined && def.wears?.includes(r.aim) && !limbGone(ctx, def, e, r.aim) ? r.aim : def.wears ? pickRegion(content.gear, def.wears.filter((g) => !limbGone(ctx, def, e, g)), r.swing ? (r.angle ?? dirAngle(r.swing)) : null, ctx.rng) : null);
  let guard: Guard | null | undefined;
  const piece = (): Guard | null => {
    if (guard !== undefined) return guard;
    guard = null;
    if (!e.worn || Object.keys(e.worn).length === 0) return null;
    const region = struck();
    const id = region ? e.worn[region] : undefined;
    const item = id ? itemDef(content, id) : undefined;
    if (region && id && item?.armour) guard = { region, id, armour: item.armour, def: item };
    return guard;
  };

  // 2 + 3. Material reactions and statuses.
  let dmg = 0;
  let hurt = false;
  // Harm of blows (for Blade practice), the strength of harm that may run on (shock, as it came), and what the piece struck was made of.
  let blowHarm = 0;
  const runs: { kind: DamageKind; harm: number }[] = [];
  let turned: string | undefined;
  // Harm a limb can take from this blow (only blows from somewhere, of kinds that cut), the most it could have been, how well it severs.
  const limb = { harm: 0, gap: 0, sever: 0 };
  for (const eff of friendly(ctx, src, e) ? r.effects.filter((f) => !harms(ctx, f)) : r.effects) {
    if (parried) break;
    switch (eff.type) {
      case 'damage': {
        // God mode (a debug cheat) shrugs off every kind of harm.
        if (!def.health || downed || e.player?.cheats?.god || idle(eff)) break;
        hurt = true;
        const g = piece();
        const raw = eff.amount * scale * mult * (mat?.resist[eff.kind] ?? 1) * (g?.armour.resist[eff.kind] ?? 1) * statusWeakness(content, e.status, eff.kind);
        let d = src?.player?.cheats?.oneHit ? raw + 1e4 : raw;
        if (PHYSICAL.has(eff.kind)) {
          // A point slips between plates and a hammer's weight jolts through: each kind passes its share of the armour.
          const pts = (def.health.armor + (g ? g.armour.armor * gearEffect(content.gear, g.def) * (1 - (combat.armour.pass[eff.kind] ?? 0)) : 0)) * (1 - (eff.pierce ?? 0));
          d = d * (1 - Math.min(combat.armour.most, pts * combat.armour.share)) - pts * combat.armour.flat;
        }
        if (raw > 0) {
          dmg += Math.max(1, Math.round(d));
          if (PHYSICAL.has(eff.kind) && eff.kind !== 'fall') {
            blowHarm += Math.max(1, Math.round(d));
            if (g) turned = g.def.material;
          }
          if (content.rules.conduct[eff.kind]) runs.push({ kind: eff.kind, harm: eff.amount * scale });
          const sv = r.from ? combat.sever.kinds[eff.kind] : undefined;
          if (sv) {
            limb.harm += Math.max(1, Math.round(d));
            limb.gap += eff.amount * (r.full ?? scale);
            limb.sever = Math.max(limb.sever, sv);
          }
          if (g) guard = wearDown(ctx, e, g, raw);
        }
        break;
      }
      case 'heal':
        if (!downed) {
          const was = e.hp;
          e.hp = Math.min(e.maxHp, e.hp + eff.amount * scale * (e.actor?.sheet.mends ?? 1));
          // Slow mending (a status ticking) is no moment of its own.
          if (e.hp - was >= 1) ctx.emit({ type: 'healed', entity: e.id, amount: Math.round(e.hp - was) });
        }
        break;
      case 'restore':
        if (e.actor) {
          const s = e.actor.sheet;
          if (eff.stat === 'mana') s.mana = Math.min(s.maxMana, s.mana + eff.amount * scale);
          else s.stamina = Math.min(s.maxStamina, s.stamina + eff.amount * scale);
        }
        break;
      case 'knit':
        knitLimbs(ctx, e, eff.share * scale);
        break;
      case 'regrow':
        regrowLimbs(ctx, e, eff.count);
        break;
      case 'travel':
        if (e.player && eff.x !== undefined && eff.y !== undefined) ctx.state.queues.travel.push({ to: eff.realm ?? ctx.state.realm, x: eff.x, y: eff.y, z: eff.z, by: e.id, magic: true, near: true });
        break;
      case 'sate': {
        const needs = e.actor?.sheet.needs;
        // Townsfolk eat by the portion, as their town's stores are counted (rules.places.goods.eat): any food is a meal's share.
        const least = e.npc && eff.need === 'hunger' ? (content.needs['hunger']?.folk ?? 0) / content.rules.places.goods.eat : 0;
        if (needs && eff.need in needs) needs[eff.need] = Math.max(0, (needs[eff.need] ?? 0) - Math.max(least, eff.amount) * scale);
        break;
      }
      case 'status':
        addStatus(ctx, e, eff.id, Math.round(eff.ticks * scale));
        break;
      case 'cure':
        for (const id of Object.keys(e.status)) if (content.statuses[id]?.tags.includes(eff.tag)) delete e.status[id];
        break;
      case 'push': {
        if (!r.from || e.heldBy !== null || def.body.anchored) break;
        const dx = e.pos.x - r.from.x;
        const dy = e.pos.y - r.from.y;
        const d = Math.hypot(dx, dy) || 1;
        const k = (eff.force * scale * (blocked ? 0.4 : 1)) / Math.max(0.5, (def.body.mass * (rolling(content, e.status) || 1)) / 50);
        // A shove can have its own direction (a sweep throws sideways).
        const ux = eff.angle !== undefined ? Math.cos(eff.angle) : dx / d;
        const uy = eff.angle !== undefined ? Math.sin(eff.angle) : dy / d;
        if (e.actor) {
          // Someone steering themselves would shrug a plain shove off at once: it rides along as knockback and fades.
          const kb = e.kb ?? { x: 0, y: 0 };
          kb.x += ux * k;
          kb.y += uy * k;
          e.kb = kb;
        } else {
          e.vel.x += ux * k;
          e.vel.y += uy * k;
        }
        if (eff.lift) e.vz += (eff.lift * scale) / Math.max(0.5, def.body.mass / 50);
        break;
      }
      case 'heat':
      case 'soak':
      case 'chill':
        react(ctx, e, reactions[eff.type], eff.amount, scale, mat);
        if (eff.type === 'heat') {
          const who = r.source !== null ? (ctx.state.entities.get(r.source)?.thrownBy ?? r.source) : r.lit;
          if (who === undefined) delete e.litBy;
          else e.litBy = who;
        }
        // Fire lights what is held; water or frost thrown, cast or struck at a body snuffs it (wading and rain reach the hands by touch rows).
        if (eff.type === 'heat' || r.source !== null) heldMeets(ctx, e, [eff], scale);
        if (eff.type === 'soak' && r.source !== null) goOut(ctx, e);
        break;
      case 'coat':
        coatUnder(ctx, e, { ...r, effects: [eff] });
        break;
      case 'spawn':
        for (let i = 0; i < eff.count; i++) ctx.spawn(eff.thing, e.pos.x, e.pos.y, { z: e.z + 0.5, prevZ: e.z + 0.5 });
        break;
    }
  }

  // Only what harms makes an attacker: a healer, a cook or a bed is none.
  if (e.actor && src && src !== e && r.effects.some((f) => harms(ctx, f) && !idle(f))) e.actor.lastAttacker = src.id;
  // Blade grows from blows landed on a foe fighting back, so friends in one fight each learn by what they did.
  if (src && src !== e && blowHarm > 0 && !friendly(ctx, src, e)) practise(src, blowHarm * combat.practice.harm * worthPractice(ctx, e, src));
  for (const run of runs) runOn(ctx, e, r, run.kind, run.harm);
  // A blow on a limb mostly hurts that limb: only `sever.core` of it reaches the body's own health (limbs.ts).
  const region = hurt && r.from ? struck() : null;
  const hitLimb = region && limb.harm > 0 && content.gear.regions[region]?.limb ? region : null;
  // A blow on the head counts whole: the bar must say how near the end is.
  if (hitLimb && !content.gear.regions[hitLimb]?.limb?.fatal) dmg = Math.max(1, dmg - Math.round(limb.harm * (1 - combat.sever.core)));
  const arm = region ? limbStruck(ctx, def, e, region, region === r.aim ? r.limb : undefined) : 0;
  const at = region && r.spot && region === r.aim ? r.spot : region ? limbSpot(ctx, def, e, region, arm) : { x: e.pos.x, y: e.pos.y, z: e.z + bodyOf(ctx.content, ctx.state.tick, e, def).height * 0.6 };
  const killed = dmg > 0 && e.hp - dmg <= 0;
  // Hitstop: a solid blow holds both bodies still for a moment (longer for a harder or wound-up one, a parry or a kill).
  let hold = 0;
  if (r.swing) {
    const hs = combat.hitstop;
    if (parried) hold = hs.parried;
    else if (blocked) hold = hs.blocked;
    else if (dmg > 0) hold = Math.round(Math.min(hs.max, hs.base + dmg * hs.perDamage + hs.charged * (r.charge ?? 0)) * (r.hitstop ?? 1)) + (killed ? hs.kill : 0);
    if (hold > 0) {
      e.freeze = Math.max(e.freeze ?? 0, hold);
      if (src && src !== e && src.actor) src.freeze = Math.max(src.freeze ?? 0, hold);
    }
  }
  if (hurt || r.swing) {
    // The blow's shove, as the push below will give it: which way and how hard (the crumble of a broken body reads it).
    const pf = r.swing ? r.effects.find((f) => f.type === 'push') : undefined;
    const ka = pf?.type === 'push' ? (pf.angle ?? (r.from ? Math.atan2(e.pos.y - r.from.y, e.pos.x - r.from.x) : 0)) : 0;
    const kf = pf?.type === 'push' ? pf.force * scale : 0;
    const blowKind = r.effects.find((f) => f.type === 'damage')?.kind;
    ctx.emit({
      type: 'hit',
      target: e.id,
      source: r.source ?? -1,
      damage: dmg,
      blocked,
      parried,
      ...at,
      ...(region ? { region } : {}),
      ...(turned && !blocked && !parried ? { armour: turned } : {}),
      ...(blowKind ? { kind: blowKind } : {}),
      ...(r.swing ? { dir: r.swing, angle: r.angle ?? dirAngle(r.swing), power: r.charge ?? 0, hold, killed, knock: { x: Math.cos(ka) * kf, y: Math.sin(ka) * kf } } : {}),
    });
  }
  if (dmg <= 0) return;
  e.hp -= dmg;
  if (e.ai?.asleep) rouse(ctx, e);
  // A status's slow ache does not break off eating or reading, nor hunger and cold a sleep; a blow does.
  if (r.ache && e.actor?.using) e.actor.using.hp -= dmg;
  if (r.ache && e.player?.rest && r.effects.every((f) => f.type !== 'damage' || f.kind === 'want')) e.player.rest.hp -= dmg;
  if (def.bleeds) {
    const b = ctx.content.rules.bleed;
    coatUnder(ctx, e, { target: { kind: 'entity', id: e.id }, effects: [{ type: 'coat', liquid: 'blood', amount: Math.min(b.most, dmg * b.perDamage) }], source: null, from: null });
  }
  // A blow to the body knocks the wind out of whoever takes it.
  const winds = region && r.swing ? (content.gear.regions[region]?.winds ?? 0) : 0;
  if (winds > 0 && e.actor && !e.player?.cheats?.endless) e.actor.sheet.stamina = Math.max(0, e.actor.sheet.stamina - dmg * winds);
  if (hitLimb) hurtLimb(ctx, e, hitLimb, arm, limb.harm, limb.gap, limb.sever);
  // What weighs more than a grown man in mail stands firmer, and a blow that would only make it blink does not stop it at all.
  const firm = Math.min(1, combat.poise.mass / thingDef(ctx.content, e.def).body.mass);
  const rock = (id: string, ticks: number): void => {
    const t = Math.round(ticks * firm);
    if (firm === 1 || t >= combat.poise.least) addStatus(ctx, e, id, t);
  };
  if (dmg >= combat.heavyHit.damage && e.actor) rock(combat.heavyHit.status, combat.heavyHit.ticks);
  // Hitstun: whoever takes a clean blow flinches (more for a hard, wound-up or chopping one), which also breaks their own swing.
  if (r.swing && !blocked && !parried && e.actor && !killed) {
    const hu = combat.hitstun;
    const ticks = Math.min(hu.max, hu.base + dmg * hu.perDamage + rowAt(combat.swings, r.angle ?? dirAngle(r.swing)).stun + hu.charged * (r.charge ?? 0)) * (r.hitstun ?? 1);
    rock(hu.status, ticks * (unaware ? combat.unaware.stun : 1));
  }
  e.invuln = Math.max(e.invuln, 2);
  // 4. Death or destruction.
  if (e.hp <= 0) {
    const kind = r.effects.find((f) => f.type === 'damage')?.kind;
    if (region && kind) scarred(ctx, e, region, kind, src);
    destroy(ctx, e, src ?? null);
  }
}

export function facing(e: Entity, x: number, y: number): boolean {
  let da = Math.atan2(y - e.pos.y, x - e.pos.x) - e.angle;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  return Math.abs(da) < 1.1;
}

/** Heat, water or cold on a body: the status the rules say it brings, scaled by the amount. */
export function react(ctx: SimContext, e: Entity, r: ReactionDef, amount: number, scale: number, mat: MaterialDef | undefined): void {
  if (r.byFlammability) {
    const chance = amount * scale * (mat?.flammability ?? 0);
    if (chance > 0 && ctx.rng.chance(Math.min(1, chance))) addStatus(ctx, e, r.status, mat?.burnTicks ?? r.ticks);
    return;
  }
  const longer = r.longerWhile && e.status[r.longerWhile.status] ? r.longerWhile.factor : 1;
  addStatus(ctx, e, r.status, Math.round(r.ticks * amount * scale * longer));
  const f = r.freezes;
  if (f && (e.status[f.while] ?? 0) > 0) addStatus(ctx, e, f.status, Math.round(f.ticks * amount * scale));
}

/** Applies a status, honouring what it cancels and what blocks it. */
export function addStatus(ctx: SimContext, e: Entity, id: string, ticks: number): void {
  const def = ctx.content.statuses[id];
  if (!def || ticks <= 0) return;
  for (const b of def.blockedBy) if ((e.status[b] ?? 0) > 0) return;
  for (const c of def.cancels) delete e.status[c];
  const had = (e.status[id] ?? 0) > 0;
  if (had && def.again) addStatus(ctx, e, def.again.status, def.again.ticks);
  e.status[id] = Math.max(e.status[id] ?? 0, ticks);
  if (!had) ctx.emit({ type: 'statusOn', entity: e.id, status: id });
}

/** The piece of armour a blow landed on. */
export interface Guard {
  region: string;
  id: string;
  armour: ArmourStats;
  def: ItemDef;
}

/** A piece that turned a blow wears: heavy blows wear it more; at nothing left it breaks. Returns the piece as it is now (null if gone). */
export function wearDown(ctx: SimContext, e: Entity, g: Guard, harm: number): Guard | null {
  const { content } = ctx;
  if (!e.worn) return null;
  const id = takeBlows(content, g.id, 1 + Math.floor(harm / content.gear.rules.heavyBlow));
  if (!id) {
    delete e.worn[g.region];
    ctx.emit({ type: 'armour', entity: e.id, region: g.region, item: null, broke: true });
    ctx.breakItem(g.id, e.pos.x, e.pos.y, e.z + 1, e.id);
    return null;
  }
  e.worn[g.region] = id;
  const item = itemDef(content, id);
  // A traveller feels a piece giving way before it goes (a smith or tailor can mend it, sim/social/services.ts).
  const W = content.gear.rules;
  const before = (g.def.wear ?? 0) / Math.max(1, g.def.durability ?? 1);
  const after = (item?.wear ?? 0) / Math.max(1, item?.durability ?? 1);
  if (e.player && item && before > W.warn && after <= W.warn) ctx.emit({ type: 'notice', player: e.id, text: fillText(W.warnText, { item: item.name.toLowerCase() }) });
  return item?.armour ? { region: g.region, id, armour: item.armour, def: item } : null;
}

/** A film spilt by or onto a body lands on what it stands on: the floor cell under it, or the ground (or water) there. */
function coatUnder(ctx: SimContext, e: Entity, r: EffectRequest): void {
  const cell = ctx.matter.cellAt(e.pos.x, e.pos.y, e.z - 0.05);
  if (cell) applyToSpot(ctx, cell.x, cell.y, cell.z, r);
  else applyToSpot(ctx, Math.floor(e.pos.x), Math.floor(e.pos.y), GROUND_Z, r);
}
