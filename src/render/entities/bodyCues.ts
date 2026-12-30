// What a body is doing that its picture shows (swims, gliding, climbing, in the air, casting, working, sidestepping, squared up to a foe), read from its own state so every player sees it on every body, and the body state (content/postures.ts) that plays it
import type { BodyCue, Entity, PostureDef, ReadonlyTiles, SpellDef } from '../../types';
import { CONTENT, actTime, beatRow, castManner, castProgress, limps, spellFor, swims, thingDef } from '../../content';
import type { Assembled } from './assembler';
import { airKey } from './posing';

/** The world round a body, as far as its picture cares. */
export interface CueWorld {
  tiles: ReadonlyTiles;
  wind: { x: number; y: number };
  /** Every thing, to find what a body fights (its head turns to watch it). */
  things?: ReadonlyMap<number, Entity>;
  /** The sim's tick: acts keep their time by it, in step with their sounds and motes. */
  tick?: number;
}

/** Seconds off the ground before a body shows it is in the air (a step down a stair is not a jump). */
const AIR_AFTER = 0.12;

const cues = new Set<BodyCue>();
let stanceNow: string | undefined;
/** The spell in hand, gathering or going, and how far along. */
let castNow: { form: SpellDef['delivery']['type']; phase: 'gather' | 'loose'; big: boolean; u: number } | undefined;
/** A spell this much bigger in its way than a plain one is thrown with the whole arm. */
const BIG_FROM = 1.15;
function casting(spell: SpellDef, phase: 'gather' | 'loose', u: number): NonNullable<typeof castNow> {
  const { hand } = castManner(CONTENT, spell);
  return { form: spell.delivery.type, phase, big: hand.size > BIG_FROM, u: phase === 'gather' ? castProgress(hand, u) : u };
}
/** Ticks a cry at a foe shows on a body. */
const SHOUT = 16;
/** Metres from the fitting it keeps within which a body standing still is at it (keepers stand a little behind). */
const AT_FITTING = 1.8;

/** How a body stands at the fitting it keeps or works (its post's stance, else the fitting's), when it is there and still. */
function manning(e: Entity, world: CueWorld | undefined): string | undefined {
  if (e.actor?.playing && Math.hypot(e.vel.x, e.vel.y) < 0.3) return 'play';
  const act = e.actor?.act;
  // Hands at work stay on the work while they talk.
  if (act) return act.stance === 'talk' ? (atFitting(e, world) ?? act.stance) : act.stance;
  return atFitting(e, world);
}
function atFitting(e: Entity, world: CueWorld | undefined): string | undefined {
  const id = e.player?.station ?? e.crew?.fit;
  const fit = id != null ? world?.things?.get(id) : undefined;
  if (!fit || Math.hypot(e.vel.x, e.vel.y) > 0.3) return undefined;
  if (!e.player && Math.hypot(fit.pos.x - e.pos.x, fit.pos.y - e.pos.y) > AT_FITTING) return undefined;
  const def = thingDef(CONTENT, fit.def);
  const own = e.crew ? CONTENT.crewPosts[e.crew.post]?.stance : undefined;
  return own ?? (def.rests && Math.abs(fit.control?.v ?? 0) < 0.05 ? def.rests : def.stance);
}
/** Its cues now (the set, and the stance postureFor reads, are reused: read them at once). */
/** `sidestep`: its hips are square to where it faces while it goes sideways (bodyTurn.ts); `loosed`: a spell just let go, `u` (0..1) of the way through. */
export function bodyCues(e: Entity, world: CueWorld | undefined, offGround: number, sidestep = false, loosed?: { spell: SpellDef; u: number }): ReadonlySet<BodyCue> {
  cues.clear();
  const a = e.actor;
  if (Math.hypot(e.vel.x, e.vel.y) > 0.3) cues.add('moving');
  if (e.player?.gliding) cues.add('gliding');
  if (e.player?.climbing) cues.add('climbing');
  const ch = a?.sheet.channel;
  const held = ch ? spellFor(CONTENT, ch.spell) : null;
  castNow = held && ch ? casting(held, 'gather', ch.t / held.channel) : loosed ? casting(loosed.spell, 'loose', loosed.u) : undefined;
  if (ch || castNow || a?.sheet.drawing) cues.add('casting');
  if (a?.working) cues.add('working');
  if (a?.crouch) cues.add('crouching');
  if (e.seat !== undefined) cues.add('riding');
  if (e.player?.rest || e.ai?.asleep) cues.add('sleeping');
  if (e.ai?.bound) cues.add('bound');
  else if (e.ai?.yielded) cues.add('yielding');
  if (e.ai?.swag?.length) cues.add('laden');
  if (e.npc && CONTENT.roles[e.npc.role]?.old) cues.add('aged');
  if (e.bond?.stage === 'cowed') cues.add('cowed');
  else if (e.bond && e.bond.stage !== 'sworn') cues.add('doubting');
  if (e.ai?.cry !== undefined && world?.tick !== undefined && world.tick - e.ai.cry < SHOUT) cues.add('shouting');
  if (sidestep) cues.add('sidestep');
  if (limps(CONTENT, e.status)) cues.add('lame');
  if ((e.status[CONTENT.rules.wind.status] ?? 0) > 0) cues.add('winded');
  // Staggered by a blow (hitstun): it reels back.
  for (const id in e.status) if ((e.status[id] ?? 0) > 0 && CONTENT.statuses[id]?.tags?.includes('stun')) cues.add('reeling');
  stanceNow = manning(e, world);
  if (stanceNow) cues.add('manning');
  // Squared up, a blow keeps the guard's footing under it (the arms play the blow over it).
  if (a && !e.ai?.yielded && squaredUp(e, world)) cues.add('fighting');
  if (world && swims(world.tiles, e)) cues.add('swimming');
  else if (a && !a.onGround && !a.aloft && offGround >= AIR_AFTER) cues.add('airborne');
  return cues;
}

/** Metres from its foe within which a body closing in on it squares up (further off, it runs at it). */
const SQUARE_UP = 4;
/** In a fight with its foe close: circling it, or closing in on it at arm's length. */
function squaredUp(e: Entity, world: CueWorld | undefined): boolean {
  const ai = e.ai;
  if (!ai || ai.target === null) return false;
  if (ai.mode === 'spar') return true;
  if (ai.mode !== 'chase' && ai.mode !== 'attack') return false;
  const foe = world?.things?.get(ai.target);
  return !!foe && Math.hypot(foe.pos.x - e.pos.x, foe.pos.y - e.pos.y) < SQUARE_UP;
}

const roleSets = new WeakMap<Assembled, Set<string>>();
let rows: [string, PostureDef][] | undefined;
/** The first body state this body can show (it carries every role the state turns) whose cues all hold: laid over (`over`) or not. */
export function postureFor(asm: Assembled, now: ReadonlySet<BodyCue>, over: boolean): string | undefined {
  let has = roleSets.get(asm);
  if (!has) roleSets.set(asm, (has = new Set(asm.joints.map((j) => j.part.act ?? ''))));
  rows ??= Object.entries(CONTENT.postures);
  for (const [id, p] of rows) {
    if (!!p.over !== over || !p.when.every((c) => now.has(c)) || p.unless?.some((c) => now.has(c)) || (p.stance !== undefined && p.stance !== stanceNow)) continue;
    if (p.cast && (!castNow || p.cast.form !== castNow.form || p.cast.phase !== castNow.phase || p.cast.big !== castNow.big)) continue;
    if (Object.keys(p.roles).every((r) => has.has(r))) return id;
  }
  return undefined;
}

/** Where round its cycle a body state is (frame, wrapped), from what drives it: time, metres walked or climbed, or vertical speed. */
export function postureFrame(p: PostureDef, e: Entity, time: number, walked: number, climbed: number, seed: number, tick?: number): number {
  let f: number;
  const beat = p.beat && tick !== undefined ? beatRow(CONTENT, e) : undefined;
  if (beat?.row === p && tick !== undefined) [time, seed] = [actTime(beat.since, tick), 0];
  if (p.drive === 'cast') f = Math.min(p.frames - 1, Math.floor((castNow?.u ?? 0) * p.frames));
  else if (p.drive === 'rise') f = Math.round(Math.min(1, Math.max(0, (p.pace - e.vz) / (2 * p.pace))) * (p.frames - 1));
  else f = Math.floor(((p.drive === 'ground' ? walked : p.drive === 'height' ? climbed : time) / p.pace + seed) * p.frames);
  return ((f % p.frames) + p.frames) % p.frames;
}

/** The air past a body facing `facing` (radians), as a picture key: the wind less its own motion; in water only its motion. */
export function airFor(e: Entity, world: CueWorld | undefined, now: ReadonlySet<BodyCue>, facing: number): number {
  if (!world) return 0;
  const still = now.has('swimming');
  const ax = (still ? 0 : world.wind.x) - e.vel.x;
  const ay = (still ? 0 : world.wind.y) - e.vel.y;
  const c = Math.cos(facing);
  const s = Math.sin(facing);
  return airKey(ax * c + ay * s, -ax * s + ay * c);
}
