// What a creature notices when it stops to think, and the small moves every behaviour shares.
import { leaderOf } from '../stances';
import { keeperOf } from '../steeds';
import type { AiMode, BehaviourDef, BehaviourKind, BrainDef, Content, Creature, Entity, SimContext, Vec2 } from '../../types';
import { TICK_RATE, unpackSpot } from '../../types';
import { bloodOf, bodyHeight, bodyOf, feelingOf, isFollower, isShut, thingDef, wantOf } from '../../content';
import { findPath, findWay } from './paths';
import { companion } from '../kin';
import { lightOn } from '../lightAt';
import { alarmOf, inGrass, sightTo } from '../sight';

/** Someone the creature can see (in range in 3D, with a clear line from eye to eye). */
export interface Seen {
  e: Entity;
  d: number;
  /** How it feels about them, -1..1: its own feeling if it has one, else its side's about their side. */
  feeling: number;
  /** They hurt this creature. */
  provoked: boolean;
  /** How much what it sees on them unsettles it (a blade out, bleeding: `rules.senses.alarm` x its own `SenseDef.alarm`), 0 for its own side. */
  alarm: number;
}

/** Everything a creature notices when it stops to think, gathered once and shared by every behaviour. */
export interface Senses {
  ctx: SimContext;
  me: Creature;
  brain: BrainDef;
  /** Its brain's behaviours in the order it tries them (behaviours.ts `ways`). */
  ways: BehaviourDef[];
  night: boolean;
  /** Lying low with the one it follows (or where told to): it leaves be any foe not yet after one of its own. */
  quiet: boolean;
  /** Metres it can notice things right now. */
  range: number;
  /** Average direction to fire nearby, and how many burning spots it saw. */
  fire: { x: number; y: number; count: number };
  /** Every other actor in range, nearest first. */
  seen: Seen[];
  /** Loose items lying in view, nearest first (only gathered for brains that `grab`). */
  items: { e: Entity; d: number }[];
  /** Other things in view that are not creatures or items (crates, pots), nearest first (for brains that `lift` or `smash`). */
  props: { e: Entity; d: number }[];
}

export function sense(ctx: SimContext, me: Creature, brain: BrainDef, night: boolean): Senses {
  const { tiles, state } = ctx;
  const S = brain.senses;
  const range = S.sight * (night ? S.dark : 1);
  const fire = { x: 0, y: 0, count: 0 };
  for (let j = -4; j <= 4; j += 2) {
    for (let i = -4; i <= 4; i += 2) {
      if (tiles.fire(me.pos.x + i, me.pos.y + j) > 0) {
        fire.x += i;
        fire.y += j;
        fire.count++;
      }
    }
  }
  // Burning walls, roofs and floors scare them just like burning grass.
  for (const key of state.volume.burningCells) {
    const c = unpackSpot(key);
    const i = c.x + 0.5 - me.pos.x;
    const j = c.y + 0.5 - me.pos.y;
    if (Math.abs(i) <= 4.5 && Math.abs(j) <= 4.5 && Math.abs(c.z + 0.5 - me.z) <= 3) {
      fire.x += i;
      fire.y += j;
      fire.count++;
    }
  }
  const seen: Seen[] = [];
  const items: { e: Entity; d: number }[] = [];
  const props: { e: Entity; d: number }[] = [];
  if (me.ai.likes && !caught.has(me)) catchUp(ctx.content, me);
  const ways = waysOf(brain, me.ai.likes, ctx.content, me.actor.sheet.needs);
  const looks = ways.some((b) => b.do === 'grab');
  const handles = ways.some((b) => b.do === 'lift' || b.do === 'smash' || b.do === 'rob' || b.do === 'cover' || b.do === 'lure');
  const eye = me.z + bodyOf(ctx.content, ctx.state.tick, me).height * 0.85;
  // In the dark how far it sees someone hangs on the light where they stand: a torch is a beacon, the black hides.
  const far = Math.max(S.sight, range, S.nose ?? 0);
  const A = ctx.content.rules.senses.alarm;
  const tick = state.tick;
  const keep = ctx.content.rules.senses.keep * TICK_RATE;
  // Only kinds whose sight has a blind side need to remember who is about.
  const aware = S.arc < Math.PI ? (me.ai.aware ??= {}) : undefined;
  if (aware) for (const k in aware) if (tick - (aware[k] ?? 0) >= keep) delete aware[k];
  // Eyes shut: only fire (above) and its own waking reach a sleeper.
  if (me.ai.asleep) return { ctx, me, brain, ways, night, quiet: false, range, fire, seen, items, props };
  for (const o of ctx.query.near(me.pos.x, me.pos.y, far)) {
    if (looks && o.item && !o.dead && o.heldBy === null) {
      const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, o.z - me.z);
      if (d <= range && ctx.matter.clearLine(me.pos.x, me.pos.y, eye, o.pos.x, o.pos.y, o.z + 0.1)) items.push({ e: o, d });
      continue;
    }
    if (handles && o !== me && !o.actor && !o.item && !o.dead && o.heldBy === null) {
      // A ship's crew leave its own stores and fittings be (a raider would smash its own cargo and walk off the rail).
      if (me.crew && (o.aboard === me.crew.craft || o.ride?.craft === me.crew.craft)) continue;
      const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, o.z - me.z);
      if (d <= range && ctx.matter.clearLine(me.pos.x, me.pos.y, eye, o.pos.x, o.pos.y, o.z + 0.3)) props.push({ e: o, d });
      continue;
    }
    if (o === me || o.dead || !o.actor) continue;
    if (o.player && (o.player.downed > 0 || o.player.cheats?.unseen)) continue;
    // Height counts (a foe on a rampart above is farther than its shadow), and walls, floors and hills hide
    // what is behind them. Whoever just hurt it is noticed anyway.
    // Someone crouching is lower (a crate or a low wall hides them) and harder to make out at all (rules.senses.crouch), most of all in tall grass.
    const oz = o.z + bodyHeight(ctx.content, ctx.state.tick, o) * 0.85;
    const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, oz - eye);
    const provoked = me.actor.lastAttacker === o.id;
    // What is behind it is made out from less far (its kind's arc), unless it already knows they are there: whoever
    // hurt it, whoever it is after, whoever it saw a moment ago.
    const known = provoked || me.ai.target === o.id || tick - (aware?.[o.id] ?? -1e9) < keep;
    // Blood on a body is smelt round corners and in the dark.
    const smelt = S.nose !== undefined && !!o.actor.stains && d <= S.nose * bloodOf(ctx.content, o);
    if (smelt ? false : known ? d > far : d > sightTo(ctx, me, S, o.pos.x, o.pos.y, night, night ? lightOn(ctx, o) : 1) * (o.actor.crouch ? ctx.content.rules.senses.crouch * inGrass(ctx, o) : 1)) continue;
    if (!provoked && !smelt && !ctx.matter.clearLine(me.pos.x, me.pos.y, eye, o.pos.x, o.pos.y, oz)) continue;
    const fear = S.alarm > 0 && d <= A.within && o.faction !== me.faction ? (alarmOf(ctx, o, me)?.fear ?? 0) * S.alarm : 0;
    if (aware) aware[o.id] = tick;
    seen.push({ e: o, d, feeling: feelingOf(state.factions, me, o), provoked, alarm: fear });
  }
  seen.sort((a, b) => a.d - b.d);
  items.sort((a, b) => a.d - b.d);
  props.sort((a, b) => a.d - b.d);
  return { ctx, me, brain, ways, night, quiet: lyingLow(ctx, me), range, fire, seen, items, props };
}

// People whose likes were rolled before their kind learnt a new behaviour (a saved world) take their kind's for it, once.
const caught = new WeakSet<Entity>();
function catchUp(c: Content, me: Creature): void {
  caught.add(me);
  const likes = me.ai.likes;
  const kind = thingDef(c, me.def).mind?.likes;
  if (!likes || !kind) return;
  for (const [k, v] of Object.entries(kind)) if (!(k in likes) && v) likes[k as BehaviourKind] = v;
}

/**
 * The brain's behaviours in the order this creature tries them: a person's most liked first (never what they do not
 * like at all); a creature with no likes keeps its brain's own order.
 */
export function waysOf(brain: BrainDef, likes: Partial<Record<BehaviourKind, number>> | undefined, c?: Content, needs?: Record<string, number>): BehaviourDef[] {
  if (!likes) return brain.behaviours;
  // Pressing needs raise the behaviours they drive (content/needs.ts).
  // Each want worked out once (not once per comparison).
  const liked = (b: BehaviourDef): number => likes['like' in b && b.like ? b.like : b.do] ?? 0;
  const scored = brain.behaviours.filter((b) => liked(b) > 0).map((b) => ({ b, w: c ? wantOf(c, liked(b), b.do, needs) : liked(b) }));
  return scored.sort((x, y) => y.w - x.w).map((s) => s.b);
}

/** Sets how the creature moves and where to. Anything but a chase drops its target. */
export function go(s: Senses, mode: AiMode, goal: Vec2 | null, target: number | null = null): true {
  const ai = s.me.ai;
  ai.mode = mode;
  ai.goal = goal;
  ai.target = target;
  delete ai.path;
  delete ai.aim;
  return true;
}

/** Like `go`, but walks a found way there (round houses, in through doors); straight at it when none is found. With `z` it is a spot on that floor: no way up, it stays where it is for now. */
export function goVia(s: Senses, mode: AiMode, to: Vec2, z?: number): true {
  const ai = s.me.ai;
  // A spot close by that it was held fast short of a moment ago: wait here beside it rather than push at it again.
  const b = ai.balk;
  if (b) {
    if (s.ctx.state.tick >= b.until) delete ai.balk;
    else if (Math.abs(b.x - to.x) + Math.abs(b.y - to.y) < 1 && Math.hypot(to.x - s.me.pos.x, to.y - s.me.pos.y) < 8) return go(s, 'idle', null);
  }
  // Already walking a found way to that spot: keep it (a search opens thousands of cells; a stuck walker drops its way).
  if (ai.mode === mode && ai.path && ai.aim && Math.abs(ai.aim.x - to.x) + Math.abs(ai.aim.y - to.y) < 1) return true;
  // Heading straight there because no way was found last time: look again only now and then.
  if (ai.mode === mode && !ai.path && ai.goal && Math.abs(ai.goal.x - to.x) + Math.abs(ai.goal.y - to.y) < 1 && !s.ctx.rng.chance(0.2)) return true;
  const wide = bodyOf(s.ctx.content, s.ctx.state.tick, s.me).radius;
  const path = z === undefined && s.me.aboard === undefined ? findWay(s.ctx, s.me.pos, to, s.me.z, s.me.npc?.role, wide) : findPath(s.ctx, s.me.pos, to, s.me.z, s.me.npc?.role, z, wide);
  if (!path && z !== undefined) {
    ai.balk = { x: to.x, y: to.y, until: s.ctx.state.tick + 600 };
    return go(s, 'idle', null);
  }
  const first = path?.[0];
  if (!path || !first) return go(s, mode, to);
  go(s, mode, first);
  s.me.ai.path = path.slice(1);
  s.me.ai.aim = { x: to.x, y: to.y };
  return true;
}

/** Runs `distance` metres along (dx, dy), or in a random direction if that is zero. */
export function runAlong(s: Senses, dx: number, dy: number, distance: number): true {
  const { rng } = s.ctx;
  let ax = dx;
  let ay = dy;
  if (ax === 0 && ay === 0) {
    ax = rng.range(-1, 1);
    ay = rng.range(-1, 1);
  }
  const l = Math.hypot(ax, ay) || 1;
  return go(s, 'flee', { x: s.me.pos.x + (ax / l) * distance, y: s.me.pos.y + (ay / l) * distance });
}

export function runFrom(s: Senses, from: Entity, distance: number): true {
  return runAlong(s, s.me.pos.x - from.pos.x, s.me.pos.y - from.pos.y, distance);
}

/** Whom one goes with: a child its parent, a sweetheart the other; else, for a follower, the nearest traveller of its side. */
export function leadOf(ctx: SimContext, me: Entity): Entity | undefined {
  if (me.ai?.bound) return ctx.state.entities.get(me.ai.bound.by);
  // A band's beast keeps by its own rider.
  if (me.ai?.keeper !== undefined) return keeperOf(ctx.state, me);
  if (me.npc && !isFollower(ctx.content, me)) return companion(ctx, me);
  // Their own traveller; while that one is away, the nearest friend of theirs.
  const own = leaderOf(ctx, me);
  if (own?.player && !own.dead) return own;
  let lead: Entity | undefined;
  let ld = Infinity;
  for (const id of Object.values(ctx.state.players)) {
    const p = ctx.state.entities.get(id);
    const d = p && p.faction === me.faction ? Math.hypot(p.pos.x - me.pos.x, p.pos.y - me.pos.y) : Infinity;
    if (p && d < ld) [lead, ld] = [p, d];
  }
  return lead;
}

function lyingLow(ctx: SimContext, me: Creature): boolean {
  if (!isFollower(ctx.content, me)) return false;
  return me.ai.post ? !!me.ai.post.low : !!leadOf(ctx, me)?.actor?.crouch;
}

/** Has it turned on one of ours, or is keeping the peace its work? */
const standsUp = (s: Senses, o: Seen): boolean => {
  const t = o.e.ai?.target;
  return o.e.npc?.role === 'guard' || (t != null && s.ctx.state.entities.get(t)?.faction === s.me.faction);
};

export function isEnemy(s: Senses, o: Seen): boolean {
  // One that has had enough and is leaving starts nothing (sim/routed.ts).
  if (s.me.ai.beaten && !s.me.ai.yielded && !o.provoked) return false;
  // One who has given up the fight (behaviour `yield`) is no one's foe while it stays down.
  if (o.e.ai?.yielded || o.e.ai?.bound) return false;
  // Shut up in its shell, it is no meal: not worth a hunter's teeth.
  if (!o.provoked && isShut(s.ctx.content, o.e.status)) return false;
  // Boarders and boarded keep to the terms while neither strikes the other (sim/craft/seaChase.ts).
  if (!o.provoked && ((s.me.ai.terms !== undefined && o.e.aboard === s.me.ai.terms) || (o.e.ai?.terms !== undefined && s.me.aboard === o.e.ai.terms))) return false;
  // Robbers who have named their price let the traveller answer (sim/ai/demanding.ts).
  if (!o.provoked && s.me.ai.demand?.who === o.e.id) return false;
  // Robbers come for goods, not blood: on their way they start nothing with townsfolk, and on a raid they cut down who stands to them, not who runs, hides or only happens to be there, and nobody once laden or off home.
  const me = s.me.ai;
  if ((me.band !== undefined || me.raid) && o.e.npc && o.e.site !== undefined && !o.provoked) {
    const r = me.raid;
    if (!r || r.prey === undefined && (s.ctx.state.tick >= r.until || (r.robbed ?? 0) >= 4 || o.e.ai?.mode === 'flee' || !!o.e.ai?.asleep || !standsUp(s, o))) return false;
  }
  // One here for the goods leaves the street to the others: it fights only who has struck it and is still on it.
  if (me.raid?.take && s.ctx.state.tick < me.raid.until && !(o.provoked && o.d < 5)) return false;
  // Lying low, only what is after one of their own, or was just struck by one, gets them up.
  const ours = (id: number | null | undefined): boolean => id != null && s.ctx.state.entities.get(id)?.faction === s.me.faction;
  if (s.quiet && !ours(o.e.ai?.target) && !ours(o.e.actor?.lastAttacker)) return false;
  return o.provoked || (o.e.faction !== s.me.faction && o.feeling < s.brain.hate);
}

/** Still on its way somewhere it chose earlier with the same behaviour. */
export function busy(s: Senses, kind: BehaviourKind, mode: AiMode): boolean {
  const ai = s.me.ai;
  return ai.doing === kind && ai.mode === mode && ai.goal !== null;
}

/** Nothing solid between the creature's eye and the other's chest (walls, ground, 3D cells). */
export function clearShot(s: Senses, o: Entity): boolean {
  const { me, ctx } = s;
  // In 3D, eye to chest: on a floor above the ground, what stands on the ground below is no obstacle.
  const eye = me.z + bodyOf(ctx.content, ctx.state.tick, me).height * 0.85;
  const chest = o.z + bodyOf(ctx.content, ctx.state.tick, o).height * 0.6;
  return ctx.matter.clearLine(me.pos.x, me.pos.y, eye, o.pos.x, o.pos.y, chest);
}
