// Picks the picture for any entity drawn from art (creature, person, prop): which individual, pose, frame and side
import { storied, storyOf } from './storyDress';
import type { ArtDef, ArtId, BodyLook, DressDef, Entity, SpellDef, SwingDir } from '../../types';
import { CONTENT, isFloored, looseTime, motionOf, thingDef } from '../../content';
import { rhash } from '../color';
import { sideFrom, type Projection } from '../raycaster/camera';
import { lowLean, viewBand } from './bodyPaint';
import { ArtBank, type Assembled, BODY_STEPS, MOVE_FRAMES, artVariants, NOT_YET, assemble, poseFrames, variantSeed, type Pose } from './assembler';
import { liesFlat, movingLegFrames } from './posing';
import { airFor, bodyCues, postureFor, postureFrame, type CueWorld } from './bodyCues';
import { artColours, artFeatures } from './artGrow';
import { dressed, outfitted } from './gearArt';
import { limbAlone } from './limbArt';
import { keepStill, turnedBy } from './keepStill';
import { type Still, newStill } from '../raycaster/stillness';
import { isMirrored, mirrorDir, mirrorLost, mirrorSide, mirrorSprite } from './spriteMirror';
import { itemCard } from './itemCard';
import { type BodyTurn, turnBody } from './bodyTurn';
import type { Sprite } from './sprites';

/**
 * The move a body is in and which of its pictures (assembler MOVE_FRAMES) shows now, from the sim's
 * own timing: winding up while charging (held once wound), the swing up to the tick the blow lands
 * (`strikeAt`), then follow-through and settling until it can act again (`recover`). A throw has no
 * sim timing (the item leaves at once), so it plays from the release for its move's `time`.
 */
export function moveFrame(e: Entity, threwAt: number | undefined, time: number): [Pose, number] | null {
  const a = e.actor;
  const sw = a?.swing;
  if (sw) {
    if (sw.t < sw.strikeAt) return [sw.dir, sw.power > 0 || sw.t >= sw.strikeAt * 0.5 ? 2 : 1];
    const r = (sw.t - sw.strikeAt) / Math.max(1, sw.recover - sw.strikeAt);
    return [sw.dir, r < 0.3 ? 3 : r < 0.65 ? 4 : 5];
  }
  const ch = a?.charge;
  if (ch) return [ch.dir, ch.t < CONTENT.rules.combat.charge.full * 0.4 ? 0 : 1];
  if (threwAt === undefined) return null;
  const u = Number.isNaN(threwAt) ? 0 : (time - threwAt) / (CONTENT.moves.throw.time ?? 0.5);
  if (u >= 1) return null;
  return ['throw', u < 0.15 ? 3 : u < 0.55 ? 4 : 5];
}

/** What is drawn of an entity this frame. */
interface Picked {
  sprite: Sprite;
  scale: number;
  colours: Uint32Array;
  still?: Still | null;
}

interface Tracked {
  /** Its recipe, bare of gear (a lost limb is painted from it). */
  art: ArtId;
  bare: ArtDef;
  role?: string;
  def: ArtDef;
  variant: number;
  /** The chosen look it was made for ('' = rolled). */
  look: string;
  /** Picture key (recipe, variant, features). */
  key: string;
  /** Its own colours, laid over the shared picture. */
  colours: Uint32Array;
  scale: number;
  /** Distance walked, in strides. */
  phase: number;
  /** Metres walked and climbed, and seconds off the ground: what drives its body states. */
  walked: number;
  climbed: number;
  z: number;
  off: number;
  /** Its own resting angle, for things that do not walk. */
  spin: number;
  /** How its head, chest and hips turn one after another (bodies that walk on their own). */
  turn?: BodyTurn;
  /** The side shown last (-1 = none yet): it is kept until the view is clearly past the line to the next side. */
  dir: number;
  /** Drawn as a mirror image (spriteMirror.ts). */
  mirror?: boolean;
  /** The lean band shown last (-1 = none yet), kept the same way. */
  band: number;
  last: number;
  /** The picture shown last (held while frozen). */
  held?: Picked;
  /** How it stands, for a thing that keeps still as you walk round it. */
  still: Still | null;
  /** How much of it may be its solid self now (someone lying in it: none), and until when it is lain in. */
  solid: number;
  lainIn: number;
  /** Until when that picture stands unasked (FAR_LOOK). */
  until: number;
}

/** What a thing wears, worked out once per sim tick (`age` moves on each tick), not once per drawn frame. */
interface Dressed {
  e: Entity;
  age: number;
  bare: ArtDef;
  role?: string;
  def: ArtDef;
  outfitId: string | undefined;
  dress: DressDef | undefined;
  lookKey: string;
}

const dresses = new Map<string, DressDef | undefined>();

/** Which of their district's ways of dressing are theirs (a uniform is the same anywhere, a child's things are a child's). */
function wardFeatures(e: Entity): string[] | undefined {
  const n = e.npc;
  const ward = CONTENT.districts[n?.ward ?? ''];
  if (!n || !ward?.colors || CONTENT.roles[n.role]?.arms || n.role === 'child') return undefined;
  return Object.keys(ward.features ?? {}).filter((f, i) => rhash(n.seat ?? e.id, i + 1, 217) < ward.features![f]!);
}

/** One of these wears the same as another with the same key. */
const folkKey = (e: Entity): string => (e.npc ? `${e.npc.role}|${e.npc.country ?? ''}|${wardFeatures(e)?.concat(e.npc.ward ?? '').join() ?? ''}` : '');

/** What someone of the land wears: their trade's dress, in the colours of the country they were born to and of the district they live in. */
export function folkDress(e: Entity): DressDef | undefined {
  const n = e.npc;
  if (!n) return undefined;
  const role = CONTENT.roles[n.role]?.dress;
  const own = CONTENT.countries[n.country ?? '']?.folk.dress;
  const has = wardFeatures(e);
  if (!own && !has) return role;
  const key = folkKey(e);
  if (!dresses.has(key)) dresses.set(key, { ...role, colors: { ...role?.colors, ...own, ...(has && CONTENT.districts[n.ward ?? '']?.colors) }, ...(has ? { features: [...new Set([...(role?.features ?? []), ...has])] } : {}) });
  return dresses.get(key);
}

/** A traveller's chosen look laid over its dress: exact colours, features on or off, stretched taller or wider. */
export function lookDress(look: BodyLook | undefined, dress: DressDef | undefined): DressDef | undefined {
  if (!look) return dress;
  const colors: Record<string, readonly string[]> = { ...dress?.colors };
  for (const [slot, c] of Object.entries(look.colors)) colors[slot] = [c];
  const off = [...CONTENT.making.features, ...Object.keys(CONTENT.making.styles)].filter((f) => !look.features.includes(f));
  return { ...dress, colors, features: [...(dress?.features ?? []), ...look.features], without: [...(dress?.without ?? []), ...off], stretch: [look.wide, look.tall, look.wide] };
}

/** How far past the halfway line between two sides (in sides) the view must go before the picture turns, so it never flickers there. */
const SIDE_STICK = 0.2;
/** Within this many metres of the eye a body's upper-body twist is painted; past it the twist is too few pixels to see. */
const TWIST_NEAR = 10;
/** Within this many metres of the eye a walking body is shown from half sides as well (16 in all). */
const FINE_NEAR = 16;
/**
 * Past FINE_NEAR a body's picture is chosen anew this often (s): the sim moves on no faster, and a stride's pictures last
 * longer. It still glides every frame; blows, and pictures standing in for one being painted, are asked for every frame.
 */
const FAR_LOOK = 0.05;
/** A bed being got into turns to its picture (which the sleeper is laid on) in this long (s), and back. */
const LIE_DOWN = 0.4;

/**
 * Every entity with an art recipe goes through here. Things with a gait face where they go and
 * walk, rest, strike or lie down, read from plain sim facts (speed, a swing in progress, being
 * downed); everything else sits at its own angle. Animation state lives only here (render side).
 */
/** Pictures banks kept (one per shape, outfit and hand). */
const BANKS = 2000;

export class ArtSprites {
  private banks = new Map<string, { bank: ArtBank; used: number }>();
  private tracked = new Map<number, Tracked>();
  private readonly dressedNow = new Map<number, Dressed>();
  private stills = new Map<ArtId, Uint32Array>();
  private lastPrune = 0;
  /** The way to the sun or moon (raycaster/tileBillboards.ts keeps it). */
  light: { readonly x: number; readonly y: number } = { x: 0, y: 0 };
  /** When each thrower let go (NaN until its next picture takes the time). */
  private throws = new Map<number, number>();
  /** The spell each caster has just let go, and when (as `throws`). */
  private loosed = new Map<number, { spell: SpellDef; at: number }>();
  /** Pixels per metre times `detail`: the paperdoll paints the same bodies finer than the world does, and unlit by the scene (`scene` false: light painted in). */
  constructor(
    private readonly detail = 1,
    private readonly scene = true,
  ) {}

  /** Limb `k` of `region` of `e` alone, in what is worn there, from the side it was last seen: what flies off as it is cut. */
  limb(e: Entity, region: string, k: number): { sprite: Sprite; scale: number; colours: Uint32Array } | null {
    const tr = this.tracked.get(e.id);
    const flip = !!tr?.mirror;
    const [j] = flip ? (mirrorLost({ [region]: [k] })[region] ?? [k]) : [k];
    const alone = tr ? limbAlone(tr.bare, region, j ?? k) : null;
    if (!tr || !alone) return null;
    const def = dressed(`${tr.art}#${region}${j}`, alone, e.worn ?? {}, null, null).def;
    const bank = new ArtBank(assemble(tr.art, def, tr.variant, folkDress(e)), 1, itemCard, false, this.scene);
    const dir = (bank.nviews - Math.max(0, tr.dir)) % bank.nviews;
    const sprite = flip ? mirrorSprite(bank.sprite('idle', 0, mirrorSide(dir, bank.nviews))) : bank.sprite('idle', 0, dir);
    return { sprite, scale: tr.scale, colours: tr.colours };
  }

  /** Someone let an item go (the 'thrown' event): they play the throw from its release. */
  thrown(id: number): void {
    this.throws.set(id, NaN);
  }

  /** Someone let a spell go (the 'spellCast' event): the hand follows it out. */
  castOff(id: number, spell: SpellDef): void {
    this.loosed.set(id, { spell, at: NaN });
  }

  /** One still picture of a recipe that looks the same from every side (a chain link), in its own colours. */
  still(id: ArtId): { sprite: Sprite; colours: Uint32Array } | null {
    const def = CONTENT.art[id];
    if (!def) return null;
    let held = this.banks.get(`still|${id}`);
    if (!held) {
      held = { bank: new ArtBank(assemble(id, def, 0), 1, itemCard, false, this.scene), used: 0 };
      this.banks.set(`still|${id}`, held);
    }
    held.used = Infinity;
    const bank = held.bank;
    let colours = this.stills.get(id);
    if (!colours) {
      colours = artColours(def, 7);
      this.stills.set(id, colours);
    }
    return { sprite: bank.sprite('idle', 0, 0), colours };
  }

  /** How far a still thing is looked down on in its picture just now (radians). */
  leanOn(id: number): number {
    return lowLean(this.tracked.get(id)?.band ?? 0);
  }

  /** Someone lies in it: until they are out it is a picture, that they are laid on. */
  lieIn(id: number, time: number): void {
    const bed = this.tracked.get(id);
    if (bed) bed.lainIn = time + LIE_DOWN;
  }

  /** Its picture seen by camera `p`, or turned to side `p.dir` (a portrait, like the paperdoll's). `made`: built already (an item, itemLying.ts). */
  pick(e: Entity, id: ArtId, bare: ArtDef, p: Projection | { dir: number }, time: number, world?: CueWorld, made?: Assembled): Picked {
    let tr = this.tracked.get(e.id);
    if (tr?.held && time < tr.until && time >= tr.last && tr.bare === bare && !e.actor?.swing && !e.actor?.charge && 'cam' in p && (e.pos.x - p.cam.x) ** 2 + (e.pos.y - p.cam.y) ** 2 > FINE_NEAR * FINE_NEAR) return tr.held;
    // What it wears and holds is drawn on it (gearArt.ts); the individual underneath stays the same.
    const look = e.player?.look;
    let dn = this.dressedNow.get(e.id);
    if (!dn || dn.e !== e || dn.age !== e.age || dn.bare !== bare || dn.role !== e.npc?.role) {
      const outfit = outfitted(id, bare, e);
      const role = folkDress(e);
      const story = storyOf(e);
      dn = {
        e,
        age: e.age,
        bare,
        role: e.npc?.role,
        def: outfit?.def ?? bare,
        outfitId: outfit?.id,
        dress: storied(lookDress(look, outfit?.hides.length ? { ...role, without: [...(role?.without ?? []), ...outfit.hides] } : role), story),
        lookKey: (look ? `${look.tall},${look.wide},${Object.values(look.colors).join('')},${look.features.join()}` : folkKey(e)) + story.key,
      };
      this.dressedNow.set(e.id, dn);
    }
    const { def, dress, lookKey } = dn;
    // A chest that opens changes recipe: it takes new colours with it.
    if (!tr || tr.def !== def || tr.look !== lookKey || (look && tr.variant !== look.shape % artVariants(def))) {
      const variant = look ? look.shape % artVariants(def) : Math.floor(rhash(e.id, 1, 211) * artVariants(def));
      const features = artFeatures(def, variantSeed(id, variant), dress);
      tr = {
        look: lookKey,
        art: id,
        bare,
        def,
        variant,
        key: `${dn.outfitId ?? id}|${variant}|${features.join(',')}${look ? `|${look.tall},${look.wide}` : ''}`,
        colours: made?.colours ?? artColours(def, e.id * 31 + 7, dress),
        scale: 1 + (rhash(e.id, 3, 55) - 0.5) * 2 * (def.vary ?? 0),
        phase: rhash(e.id, 4, 55),
        walked: 0,
        climbed: 0,
        z: e.z,
        off: 0,
        // Fixed things (stations, furniture) and crafts (the far airship picture) face the way they were set; loose ones lie any which way.
        spin: def.gait || thingDef(CONTENT, e.def).body.anchored || thingDef(CONTENT, e.def).craft ? 0 : rhash(e.id, 2, 211) * Math.PI * 2,
        dir: -1,
        band: -1,
        last: time,
        until: 0,
        // Opened or turned, it stands as it did until its new pixels are made.
        still: def.still && !def.gait && this.detail === 1 && this.scene ? { ...(tr?.still ?? newStill(true)), nextShown: -1, castShown: -1 } : null,
        solid: tr?.solid ?? 1,
        lainIn: tr?.lainIn ?? 0,
      };
      this.tracked.set(e.id, tr);
    }
    let held = this.banks.get(tr.key);
    if (!held) {
      // Pictures are shared by every individual of the same shape; colours come per individual.
      // Full: the longest unseen quarter goes (clearing all made a crowded city repaint everyone over and over).
      if (this.banks.size >= BANKS) {
        const old = [...this.banks].sort((a, b) => a[1].used - b[1].used);
        for (let i = 0; i < BANKS / 4; i++) this.banks.delete(old[i]?.[0] ?? '');
      }
      const asm = made ?? assemble(id, def, tr.variant, dress);
      held = { bank: new ArtBank(this.detail === 1 ? asm : { ...asm, ppm: asm.ppm * this.detail }, 1, itemCard, !thingDef(CONTENT, e.def).craft, this.scene, this.scene), used: time };
      this.banks.set(tr.key, held);
    }
    held.used = time;
    const bank = held.bank;
    const dt = Math.min(0.1, Math.max(0, time - tr.last));
    tr.last = time;
    // Frozen solid (a `still` status): the picture holds exactly as it was.
    let still = false;
    for (const id in e.status) if ((e.status[id] ?? 0) > 0 && CONTENT.statuses[id]?.still) still = true;
    if (still && tr.held && tr.held.sprite !== NOT_YET) return tr.held;
    const speed = Math.hypot(e.vel.x, e.vel.y);
    const td = thingDef(CONTENT, e.def);
    let turned: ReturnType<typeof turnBody>[1] | undefined;
    // Lying down it faces the way it lies, all of it: no feet to stay planted.
    const lying = e.player?.rest ?? e.ai?.asleep;
    if (lying) tr.turn = undefined;
    if (def.gait && e.actor && !lying) {
      const foe = e.ai?.target != null ? world?.things?.get(e.ai.target) : undefined;
      [tr.turn, turned] = turnBody(tr.turn, e, motionOf(CONTENT, td), dt, foe?.pos);
    }
    // Shuffling round on the spot steps the feet as the hips swing (about a footprint's width per radian).
    const stepping = !!turned && turned.shuffle > 1.2;
    const moving = !!def.gait && (speed > 0.3 || stepping);
    if (def.gait) {
      const went = speed > 0.3 ? speed : stepping ? (turned?.shuffle ?? 0) * td.body.radius : 0;
      tr.phase += ((turned?.back ? -dt : dt) * went) / def.gait.stride;
      tr.walked += dt * speed;
      tr.climbed += Math.min(1, Math.abs(e.z - tr.z));
      // vz exactly 0 off the ground: nothing moves it (a body the physics is not running), not a leap.
      tr.off = e.actor && !e.actor.onGround && e.vz !== 0 ? tr.off + dt : 0;
    }
    tr.z = e.z;
    const facing = turned ? turned.facing : moving ? Math.atan2(e.vel.y, e.vel.x) : e.angle + tr.spin;

    // Downed, then a blow or throw, then a body state (content/postures.ts), then walking or resting; a state laid `over` goes on top.
    let pose: Pose = 'idle';
    let frame = 0;
    const flip = isMirrored(e);
    tr.mirror = flip;
    const act = def.gait ? moveFrame(e, this.throws.get(e.id), time) : null;
    if (act && flip) act[0] = mirrorDir(act[0] as SwingDir);
    let loosed: { spell: SpellDef; u: number } | undefined;
    const go = this.loosed.get(e.id);
    if (go) {
      if (Number.isNaN(go.at)) go.at = time;
      const u = (time - go.at) / looseTime(CONTENT, go.spell);
      if (u >= 1 || u < 0) this.loosed.delete(e.id);
      else loosed = { spell: go.spell, u };
    }
    const cues = def.gait ? bodyCues(e, world, tr.off, turned?.side, loosed) : undefined;
    const seed = rhash(e.id, 5, 55);
    const state = cues ? postureFor(bank.asm, cues, false) : undefined;
    const ps = state ? CONTENT.postures[state] : undefined;
    if (def.gait && isFloored(CONTENT, e)) pose = 'down';
    else if (act) {
      [pose, frame] = act;
      // A blow plays on the arms, chest and head over legs that go on walking, sidestepping or standing guard.
      const legs = state && ps ? state : moving ? 'walk' : undefined;
      if (legs) {
        const nl = movingLegFrames(def, legs);
        const lf = state && ps ? Math.floor((postureFrame(ps, e, time, tr.walked, tr.climbed, seed, world?.tick) * nl) / ps.frames) : Math.floor(tr.phase * nl);
        frame += (((lf % nl) + nl) % nl) * MOVE_FRAMES;
        pose = `${legs}*${pose}`;
      }
    } else if (state && ps) {
      pose = state;
      frame = postureFrame(ps, e, time, tr.walked, tr.climbed, seed, world?.tick);
    } else if (moving) {
      pose = 'walk';
      frame = Math.floor(tr.phase * poseFrames(def, 'walk'));
    } else {
      frame = Math.floor((time * 0.7 + seed) * poseFrames(def, 'idle'));
    }
    const over = cues && pose !== 'down' && !act ? postureFor(bank.asm, cues, true) : undefined;
    const os = over ? CONTENT.postures[over] : undefined;
    if (over && os) {
      const nb = poseFrames(def, pose);
      frame = (((frame % nb) + nb) % nb) * os.frames + postureFrame(os, e, time, tr.walked, tr.climbed, seed, world?.tick);
      pose = `${pose}+${over}`;
    }
    const air = cues ? airFor(e, world, cues, facing) : 0;

    // Which side of it the camera sees.
    let dir = 0;
    let turnedTo = 0;
    if ('dir' in p) dir = p.dir;
    else if (bank.nviews > 1) {
      const a = facing;
      const { rx, ry } = sideFrom(p, e.pos.x, e.pos.y);
      const rf = rx * Math.cos(a) + ry * Math.sin(a);
      const rs = -rx * Math.sin(a) + ry * Math.cos(a);
      const n = bank.nviews;
      // A walking body near the eye is shown from half sides too (BODY_STEPS); farther, whole sides only.
      // A blow is over in moments: it keeps to whole sides (its pictures are many and each is seen only briefly).
      const k = bank.fine && !act && (e.pos.x - p.cam.x) ** 2 + (e.pos.y - p.cam.y) ** 2 < FINE_NEAR * FINE_NEAR ? BODY_STEPS : 1;
      const v = (Math.atan2(rs, rf) / (Math.PI * 2)) * n;
      turnedTo = -v;
      let off = v - tr.dir;
      off -= Math.round(off / n) * n;
      if (tr.dir < 0 || tr.still || Math.abs(off) > (0.5 + SIDE_STICK) / k || (k === 1 && tr.dir % 1 !== 0)) tr.dir = ((((Math.round(v * k) / k) % n) + n) % n);
      dir = tr.dir;
    }
    // How steeply the eye looks down on a still thing (to its middle) picks how far down it is painted from.
    if ((bank.banded || liesFlat(pose)) && !('dir' in p)) tr.band = viewBand(Math.atan2(p.cam.z - e.z - (bank.banded ? bank.top * 0.5 : 0), Math.hypot(e.pos.x - p.cam.x, e.pos.y - p.cam.y)), tr.band);
    // In a bed it is looked down on just as the bed is.
    if (lying?.bed != null) tr.band = this.tracked.get(lying.bed)?.band ?? tr.band;

    const th = this.throws.get(e.id);
    if (th !== undefined && Number.isNaN(th)) this.throws.set(e.id, time);
    if (time - this.lastPrune > 5) {
      for (const [eid, t] of this.throws) if (time - t > 2) this.throws.delete(eid);
      for (const [eid, l] of this.loosed) if (!(time - l.at < 2)) this.loosed.delete(eid);
      this.lastPrune = time;
      for (const [eid, t] of this.tracked) if (time - t.last > 10) this.tracked.delete(eid), this.dressedNow.delete(eid);
    }
    // A twist shows only near (a few pixels at most past TWIST_NEAR): farther bodies share their untwisted pictures.
    const near = !!turned && !act && 'cam' in p && (e.pos.x - p.cam.x) ** 2 + (e.pos.y - p.cam.y) ** 2 < TWIST_NEAR * TWIST_NEAR;
    const band = Math.max(0, tr.band);
    // The world's angles grow to the right, a picture's sides to the left.
    if (!('dir' in p)) dir = (bank.nviews - dir) % bank.nviews;
    const side = flip && bank.nviews > 1 ? mirrorSide(dir, bank.nviews) : dir;
    const twist = turned && flip ? Object.fromEntries(Object.entries(turned.twist).map(([r, a]) => [r, -a])) : turned?.twist;
    const seen = near && turned && twist ? bank.sprite(pose, frame, side, air, band, twist, flip && turned.key ? `${turned.key}~` : turned.key) : bank.sprite(pose, frame, side, air, band);
    if (tr.still && seen !== NOT_YET && 'cam' in p) {
      tr.solid = Math.min(1, Math.max(0, tr.solid + (time < tr.lainIn ? -dt : dt) / LIE_DOWN));
      const { light } = this;
      const lit = -turnedBy(facing, -light.x, -light.y, 1, bank.nviews);
      const d = Math.hypot(e.pos.x - p.cam.x, e.pos.y - p.cam.y);
      keepStill(tr.still, bank, { yaw: facing, turned: turnedTo, side: dir, band, d, crowd: 1, most: tr.solid, light, lit, own: !bank.stoodIn });
    }
    tr.held = { sprite: flip && seen !== NOT_YET ? mirrorSprite(seen) : seen, scale: tr.scale, colours: tr.colours, still: tr.still };
    // Each on its own beat, so a crowd never asks all at once.
    tr.until = act || bank.stoodIn || seen === NOT_YET ? 0 : time + FAR_LOOK * (0.6 + 0.4 * seed);
    return tr.held;
  }
}
