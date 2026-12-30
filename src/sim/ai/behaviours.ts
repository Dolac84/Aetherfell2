import { leaderOf } from '../stances';
import type { BehaviourDef, BehaviourKind, Entity } from '../../types';
import { startDrawing } from './spellDrawing';
import { ownSaddle, saddleFor } from './mounted';
import { TICK_RATE } from '../../types';
import { handsOf, hauntNow, isFollower, isMute, isPanicking, looksDangerous, spellFor, spellKey, thingDef } from '../../content';
import { type Senses, busy, clearShot, go, goVia, isEnemy, leadOf, runAlong, runFrom } from './senses';
import { charge } from './charging';
import { atBay, heldOff } from './firelight';
import { keepWatch } from './nightWatch';
import { grab, shootAt, throwAt } from './handling';
import { heaveAt, liftUp, smash } from './carrying';
import { engage } from './tactics';
import { cover, giveUp, lure, mend, yielded } from './wiles';
import { errand, sate, seek } from './needsWays';
import { flock, spook } from './flocking';
import { bites, dive, feed, haul, prowl, ram, scent } from './swimming';
import { amble, curl, forage } from './foraging';
import { spin } from './weaving';
import { breach, kindle, march, rob } from './raiding';
import { delve } from './delvers';
import { boardWith } from './crewing';
import { cutLoose, led, shed } from './captive';
import { track } from './tracking';
import { breaksOff } from './nerve';
import { caughtUp, getAway, hunterOf } from './flight';
import { demand } from './demanding';
import { draining } from '../odds';
import { arrest } from './watch';
import { filch } from './filching';
import { lapse, tend } from './tending';
import { play } from './playing';
import { chores } from './chores';
import { bearLight } from './lightBearing';
import { sleep, sleepOn } from './sleeping';
import { freeSteed, keeperOf } from '../steeds';

/**
 * The shared library of behaviours every creature brain picks from (content/living.ts).
 * Each behaviour looks at what the creature senses and either takes charge (sets how it moves and
 * where to, returns true) or passes (returns false) so the next behaviour in the brain's list gets
 * a turn. Behaviours never check what kind of creature they belong to, only what it senses.
 */

/**
 * Pack hunting (`hunt.pack`): whoever finds the prey calls the others to it, and each goes to a place of its own on a ring
 * round it. True while the ring is still closing; nobody waits once the prey has hurt one, comes at them, or the wait is over.
 */
function ringed(s: Senses, P: { call: number; ring: number; wait: number }, prey: Entity, d: number): boolean {
  const { me, ctx } = s;
  const { tick } = ctx.state;
  const pack = ctx.query.lively().filter((o) => o.ai && !o.dead && o.def === me.def && o.faction === me.faction && Math.hypot(o.pos.x - prey.pos.x, o.pos.y - prey.pos.y) < P.call);
  if (me.ai.ringing?.on !== prey.id) {
    me.ai.ringing = { on: prey.id, at: tick };
    ctx.emit({ type: 'growl', entity: me.id, x: me.pos.x, y: me.pos.y, call: true });
    for (const o of pack) if (o !== me && o.ai && o.ai.ringing?.on !== prey.id) o.ai.heard = { x: prey.pos.x, y: prey.pos.y, at: tick };
  }
  // The first to find it sets the clock for all.
  const since = Math.min(...pack.map((o) => (o.ai?.ringing?.on === prey.id ? o.ai.ringing.at : tick)));
  if (pack.length < 2 || tick - since > P.wait * TICK_RATE || pack.some((o) => o.hp < o.maxHp) || d < P.ring * 0.4) return false;
  pack.sort((a, z) => a.id - z.id);
  const lead = pack.find((o) => o.ai?.ringing?.at === since) ?? me;
  const spot = (o: Entity): { x: number; y: number } => {
    const a = Math.atan2(lead.pos.y - prey.pos.y, lead.pos.x - prey.pos.x) + ((pack.indexOf(o) - pack.indexOf(lead)) * Math.PI * 2) / pack.length;
    return { x: prey.pos.x + Math.cos(a) * P.ring, y: prey.pos.y + Math.sin(a) * P.ring };
  };
  if (pack.every((o) => Math.hypot(o.pos.x - spot(o).x, o.pos.y - spot(o).y) < P.ring * 0.45)) return false;
  const to = spot(me);
  // Round the ring, never through the middle of it.
  const now = Math.atan2(me.pos.y - prey.pos.y, me.pos.x - prey.pos.x);
  const turn = Math.atan2(Math.sin(Math.atan2(to.y - prey.pos.y, to.x - prey.pos.x) - now), Math.cos(Math.atan2(to.y - prey.pos.y, to.x - prey.pos.x) - now));
  const a = now + Math.max(-0.7, Math.min(0.7, turn));
  return go(s, 'goto', { x: prey.pos.x + Math.cos(a) * P.ring, y: prey.pos.y + Math.sin(a) * P.ring }, prey.id);
}

type Behaviour<K extends BehaviourKind> = (s: Senses, b: Extract<BehaviourDef, { do: K }>) => boolean;

/** How long (ticks) something hurt from out of sight keeps running from where it came. */
const STUNG = 200;

/** The library. Adding a behaviour: add its shape to BehaviourDef in types/defs.ts, then one entry here. */
export const BEHAVIOURS: { [K in BehaviourKind]: Behaviour<K> } = {
  panic(s) {
    if (!isPanicking(s.ctx.content, s.me.status)) return false;
    return runAlong(s, -s.fire.x, -s.fire.y, 14);
  },

  fleeFire(s, b) {
    // Folk sent to put a fire out stand up to it (sim/ai/tending.ts).
    if (s.fire.count === 0 || s.me.ai.tend?.job === 'douse' || !s.ctx.rng.chance(b.chance)) return false;
    return runAlong(s, -s.fire.x, -s.fire.y, b.distance);
  },

  retreat(s, b) {
    if (s.me.ai.yielded || s.me.hp >= s.me.maxHp * b.below && handsOf(s.ctx.content, s.me) > 0) return false;
    const enemy = s.seen.find((o) => isEnemy(s, o));
    if (enemy) return b.nerve ? breaksOff(s, enemy, b.nerve) && getAway(s, enemy.e, b.distance) : runFrom(s, enemy.e, b.distance);
    // Its back is turned, but it knows who is after it, and runs until they are shaken off (sim/routed.ts).
    const after = hunterOf(s);
    const bleeds = !!b.nerve && draining(s.ctx, s.me) > 0;
    if (after && !caughtUp(s) && (!bleeds || Math.hypot(after.pos.x - s.me.pos.x, after.pos.y - s.me.pos.y) < (b.nerve?.bind ?? 0))) return getAway(s, after, b.distance);
    if (bleeds) return false;
    // Nobody in sight, but it was hurt a moment ago: away from where that came from.
    const h = s.me.ai.heard;
    if (!h?.hurt || s.ctx.state.tick - h.at > STUNG) return false;
    return busy(s, 'retreat', 'flee') || runAlong(s, s.me.pos.x - h.x, s.me.pos.y - h.y, b.distance);
  },

  avoid(s, b) {
    if (b.untilProvoked && s.me.actor.lastAttacker !== null) return false;
    const reach = s.range * b.within;
    const scary = s.seen.find((o) => o.d < reach && o.e.faction !== s.me.faction && o.feeling - o.alarm < b.trust && looksDangerous(s.ctx.content, o.e));
    return scary ? runFrom(s, scary.e, b.distance) : false;
  },

  charge,

  hunt(s, b) {
    const { me, ctx } = s;
    const ai = me.ai;
    // Its prey just fell (the dead leave the world at once): it has eaten, and lets other beasts go by for a while (`sated`), though never a player.
    if (b.sated && ai.doing === 'hunt' && ai.target !== null && !ctx.state.entities.get(ai.target)?.actor) ai.fed = ctx.state.tick + b.sated * TICK_RATE;
    if (ai.fed !== undefined && ctx.state.tick >= ai.fed) delete ai.fed;
    const mass = thingDef(ctx.content, me.def).body.mass;
    // Something on the wing is out of reach of anything that cannot fly after it (a walker would only leap at the air).
    const sw = thingDef(ctx.content, me.def).actor?.swim;
    const reach = (o: Entity): boolean => (sw && !sw.shore ? bites(ctx, sw, o) : !o.actor?.aloft || !!me.actor.aloft);
    const prey = s.seen.find((o) => isEnemy(s, o) && reach(o.e) && (o.provoked || ((ai.fed === undefined || (!!o.e.player && !b.spares)) && (b.upTo === undefined || thingDef(ctx.content, o.e.def).body.mass <= mass * b.upTo) && (b.within === undefined || o.d < s.range * b.within))));
    const held = prey && b.shy ? heldOff(s, b.shy, prey.e) : undefined;
    if (held !== undefined) return held;
    if (prey) return (b.pack && ringed(s, b.pack, prey.e, prey.d)) || engage(s, prey.e, b.style);
    const trail = b.blood && sw && ai.fed === undefined ? scent(s, sw, b.blood) : undefined;
    if (!trail) return false;
    // Right at the source of it, it needs no eyes.
    return Math.hypot(trail.pos.x - me.pos.x, trail.pos.y - me.pos.y) < 8 ? engage(s, trail, b.style) : go(s, 'goto', { x: trail.pos.x, y: trail.pos.y });
  },

  cast(s, b) {
    const a = s.me.actor;
    const sheet = a.sheet;
    // Already channelling: stay with it until the magic system lets it go.
    if ((sheet.channel || s.me.ai.draw) && s.me.ai.mode === 'cast') return true;
    if ((a.castCooldown ?? 0) > 0 || !sheet.spells?.length || isMute(s.ctx.content, s.me.status)) return false;
    const foe = s.seen.find((o) => isEnemy(s, o) && clearShot(s, o.e));
    if (!foe) return false;
    const { rng } = s.ctx;
    for (const sp of sheet.spells) {
      if (foe.d < sp.range[0] || foe.d > sp.range[1] || !sp.runes.every((r) => sheet.runes.includes(r))) continue;
      const def = spellFor(s.ctx.content, spellKey(sp.runes));
      if (!def || sheet.mana < def.cost || !rng.chance(sp.chance)) continue;
      // The one it has ready it just casts, as a player does; another it draws first.
      a.castCooldown = def.channel + b.cooldown[0] + rng.int(b.cooldown[1] - b.cooldown[0] + 1);
      if (spellKey(sheet.prepared) === spellKey(sp.runes)) a.wantCast = true;
      else startDrawing(s.me, sp.runes);
      return go(s, 'cast', null, foe.e.id);
    }
    return false;
  },

  follow(s, b) {
    const { me, ctx } = s;
    const stage = me.bond ? ctx.content.stances.rows[me.bond.stage] : undefined;
    // Done following: up to their face to say why, then waiting there for an answer (sim/social/reckoning.ts).
    if (stage && !stage.follows) {
      const to = leaderOf(ctx, me);
      if (!to || me.bond?.said || Math.hypot(to.pos.x - me.pos.x, to.pos.y - me.pos.y) <= ctx.content.stances.hands.near) return go(s, 'idle', null);
      return goVia(s, 'goto', { x: to.pos.x, y: to.pos.y });
    }
    const post = isFollower(ctx.content, me) ? me.ai.post : undefined;
    const by = leadOf(ctx, me);
    if ((!by && !post) || me.ai.tend?.job === 'rescue') return false;
    const ld = by ? Math.hypot(by.pos.x - me.pos.x, by.pos.y - me.pos.y) : 0;
    const heart = post ?? (by as Entity).pos;
    if (by?.player && !post && (by.player.rest || me.ai.vigil) && isFollower(ctx.content, me) && keepWatch(s, by)) return true;
    // Whatever their side hates, or anything going for one of their own, near the one they follow.
    const foe = (stage && !stage.fights) || (me.npc && !isFollower(ctx.content, me)) ? undefined : s.seen.find((o) => {
      const aim = o.e.ai?.target;
      const theirs = aim !== null && aim !== undefined && ctx.state.entities.get(aim)?.faction === me.faction;
      // What the light keeps off is left to go round out there.
      return !atBay(ctx, o.e) && (isEnemy(s, o) || theirs) && Math.hypot(o.e.pos.x - heart.x, o.e.pos.y - heart.y) < b.guard;
    });
    if (foe) return engage(s, foe.e, b.style);
    // Down low with them, or where told to hide.
    if (s.quiet && !thingDef(ctx.content, me.def).saddle) me.actor.crouch = true;
    if (post) {
      if (me.seat !== undefined) me.actor.wantRide = -1;
      // Told to wait: back to the spot after a fight, and there a look round now and then.
      if (post.craft !== undefined ? me.aboard === post.craft : Math.hypot(post.x - me.pos.x, post.y - me.pos.y) < 1.2) {
        if (ctx.rng.chance(0.15)) me.angle += ctx.rng.range(-1.6, 1.6);
        return go(s, 'idle', null);
      }
      return goVia(s, 'goto', post);
    }
    if (!by) return false;
    const near = (s.quiet ? b.near * 0.6 : b.near) * (stage?.slack ?? 1);
    // Their lead in the saddle: up onto a spare mount of theirs nearby (sim/ai/mounted.ts), else on foot after them.
    const spare = saddleFor(ctx, me, by);
    if (spare) return go(s, 'goto', { x: spare.pos.x, y: spare.pos.y });
    // Gone aboard a ship: up its ladder after them and about the deck (sim/ai/crewing.ts).
    if (boardWith(ctx, me, by)) return go(s, 'idle', null);
    // A spot a little short of them, on this side (not into their back).
    const k = ld > 0 ? (near * 0.6) / ld : 0;
    const spot = { x: by.pos.x + (me.pos.x - by.pos.x) * k, y: by.pos.y + (me.pos.y - by.pos.y) * k };
    if (ld > b.far * (stage?.slack ?? 1) || (ld > near && busy(s, 'follow', 'run'))) {
      // Keep the way found while it still leads close to them.
      const end = me.ai.aim ?? me.ai.goal;
      if (busy(s, 'follow', 'run') && end && Math.hypot(end.x - by.pos.x, end.y - by.pos.y) < near) return true;
      return goVia(s, 'run', spot);
    }
    if (ld > near) return go(s, 'goto', spot);
    me.angle = Math.atan2(by.pos.y - me.pos.y, by.pos.x - me.pos.x);
    return go(s, 'idle', null);
  },

  light: (s, b) => bearLight(s, b),
  sleep: (s, b) => sleep(s, b),

  defend(s, b) {
    const foe = s.seen.find((o) => o.provoked && !yielded(o.e));
    return foe ? engage(s, foe.e, b.style) : false;
  },

  routine(s, b) {
    const n = s.me.npc;
    // Someone out on a score of their own keeps no hours at home.
    if (!n || s.me.ai.band !== undefined) return false;
    // At work on a recipe: stay at the bench until it is done, and go back to it if something drew them off (the work waits there).
    const w = s.me.actor?.working;
    if (w) return Math.hypot(w.x - s.me.pos.x, w.y - s.me.pos.y) <= s.ctx.content.rules.crafting.reach * 0.7 ? go(s, 'idle', null) : goVia(s, 'goto', { x: w.x, y: w.y });
    const { rng } = s.ctx;
    const ai = s.me.ai;
    const at = hauntNow(s.ctx.content, s.ctx.state, s.me);
    const spot = n.haunts[at] ?? n.home;
    // Under a roof they keep to a step or two; in the open they potter about more.
    const roofed = s.ctx.tiles.loaded(spot.x, spot.y) && s.ctx.state.volume.topAt(spot.x, spot.y) > s.ctx.tiles.ground(spot.x, spot.y) + 2;
    const reach = roofed ? 1 : b.potter;
    // On the way somewhere: keep going, unless the day moved on and that is no longer the place.
    const end = ai.aim ?? ai.goal;
    // (Heading straight at it because no way was found: now and then look for one again.)
    const lost = ai.path === undefined && rng.chance(0.05);
    if (busy(s, 'routine', 'goto') && end && !lost && Math.hypot(end.x - spot.x, end.y - spot.y) < reach + 0.7) return true;
    if (Math.hypot(spot.x - s.me.pos.x, spot.y - s.me.pos.y) > 1.2) return goVia(s, 'goto', spot);
    // There: now and then potter off a little way (and come back), or stop and face whoever else is about, as if talking.
    if (rng.chance(b.chance)) return goVia(s, 'goto', { x: spot.x + rng.range(-reach, reach), y: spot.y + rng.range(-reach, reach) });
    const friend = s.seen.find((o) => o.d < 3.5 && o.e.npc && o.feeling >= 0);
    if (friend) s.me.angle = Math.atan2(friend.e.pos.y - s.me.pos.y, friend.e.pos.x - s.me.pos.x);
    return go(s, 'idle', null);
  },

  play: (s, b) => play(s, b),

  graze(s, b) {
    if (busy(s, 'wander', 'wander') || !s.ctx.rng.chance(b.chance)) return false;
    const [lo, hi] = b.ticks;
    s.me.ai.think = lo + s.ctx.rng.int(hi - lo + 1);
    return go(s, 'graze', null);
  },

  heed(s, b) {
    const { me, ctx } = s;
    const h = me.ai.heard;
    // Someone sent on a job, out on an errand, marching with a band or at a ship's post keeps to it (shot at, all but the crew leave it).
    if (!h || me.crew || (me.ai.routed !== undefined && !me.ai.shaken) || (!h.hurt && (me.ai.tend || me.ai.arrest || me.errand || (me.ai.band !== undefined && !h.called)))) return false;
    // Got there (or gave up): whatever it was is in sight now, or nothing was.
    if (ctx.state.tick - h.at > b.ticks || Math.hypot(h.x - me.pos.x, h.y - me.pos.y) < 2.5) {
      delete me.ai.heard;
      return false;
    }
    return busy(s, 'heed', 'goto') || goVia(s, 'goto', { x: h.x, y: h.y });
  },

  track,

  forage,
  amble,
  curl,
  spin,

  lurk(s, b) {
    if (busy(s, 'lurk', 'wander')) return true;
    const { rng } = s.ctx;
    const home = s.me.ai.home;
    if (rng.chance(b.chance)) return go(s, 'wander', { x: home.x + rng.range(-b.roam, b.roam), y: home.y + rng.range(-b.roam, b.roam) });
    return go(s, 'idle', null);
  },

  grab,

  throw: throwAt,
  shoot: shootAt,
  lift: liftUp,
  heave: heaveAt,
  smash,
  kindle,
  rob,
  breach,
  march,
  delve,
  arrest,
  demand,
  tend,
  filch,
  chores,
  mend,
  yield: giveUp,
  cover,
  lure,
  sate,
  seek,
  errand,
  spook,
  flock,
  feed,
  ram,
  prowl,
  haul,
  dive,

  wander(s, b) {
    const { rng } = s.ctx;
    if (busy(s, 'wander', 'wander') && !rng.chance(b.chance)) return true;
    const home = s.me.ai.home;
    return go(s, 'wander', { x: home.x + rng.range(-b.roam, b.roam), y: home.y + rng.range(-b.roam, b.roam) });
  },
};

/** Runs one behaviour with its settings. */
export function attempt(s: Senses, b: BehaviourDef): boolean {
  const run = BEHAVIOURS[b.do] as unknown as (s: Senses, b: BehaviourDef) => boolean;
  return run(s, b);
}

/** Tries its behaviours in turn and lets the first one that applies take charge. */
export function decide(s: Senses): void {
  const ai = s.me.ai;
  // A guard stays up only while a behaviour keeps raising it (tactics.ts).
  s.me.actor.wantGuard = false;
  // So does anyone crouched (`follow`, `yield`).
  if (s.me.actor.crouch) s.me.actor.crouch = false;
  if (ai.asleep && sleepOn(s)) return;
  if (ai.keeper !== undefined && !keeperOf(s.ctx.state, s.me)) freeSteed(s.ctx, s.me);
  if (ai.bound && led(s)) return;
  if (ai.mount !== undefined && ownSaddle(s)) return;
  shed(s);
  if (ai.raid && cutLoose(s)) return;
  lapse(s);
  for (const b of s.ways) {
    if (attempt(s, b)) {
      ai.doing = b.do;
      return;
    }
  }
  go(s, 'idle', null);
  delete ai.doing;
}
