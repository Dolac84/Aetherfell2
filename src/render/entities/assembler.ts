// The one sprite assembler: builds any art recipe (creature, tree, prop), poses it and paints it from 8 sides, on demand
import type { ArtDef, ArtId, DressDef } from '../../types';
import type { JobPool } from '../../jobs/jobPool';
import { LOW_VIEW, lowLean, lowViewLean } from './bodyPaint';
import type { BodyPoints } from './bodyPoints';
import { type PaintArgs, type Room, flowsInAir, makePoints, paintArt, roomFor } from './paintJob';
import type { CardPic, CardSource } from './paintFinish';
import { artColours, buildArt, type Built } from './artGrow';
import type { Sprite } from './sprites';
import { rhash } from '../color';
import { type Manner, mannerOf } from '../../content/manners';
import { liesFlat, poseFrames, poseSolids, type Pose } from './posing';

export { MOVE_FRAMES, poseFrames, poseSolids, solidBox, type Pose } from './posing';

/**
 * Every procedural sprite goes through here. An individual is one of a recipe's `variants` shapes
 * (with its features); colours are regions laid over the shared picture per placed thing, so a
 * wood of oaks or a pack of wolves shares a few pictures yet no two look alike. Things with a gait
 * have walk, rest and knocked-down poses, every body move (content/moves.ts) and body state (content/postures.ts), posed in
 * posing.ts; everything else has one still pose.
 */

/** Directions a thing is drawn from (0 = seen side-on, its right side to the viewer's right). */
export const VIEW_DIRS = 8;
/** Sides of a still thing standing in the world: one pose, so twice the sides costs little and it turns smoothly as you walk round it. */
export const STILL_VIEWS = 16;
/**
 * Pictures between two of the VIEW_DIRS sides of a body that walks (it turns all the time, so near the eye it is painted
 * in half steps too: 16 sides). Half sides are asked for as `dir` x.5; far off only whole sides are asked for, so crowds
 * paint no more than before, and out of time a half side is stood in for by the whole side beside it.
 */
export const BODY_STEPS = 2;
const DEFAULT_PPM = 10;

/** One built individual, ready to pose and paint. */
export interface Assembled extends Built {
  /** Same for every individual sharing this picture (recipe, variant, features). */
  key: string;
  def: ArtDef;
  /** The colours it was built with (entry 0 unused); a placed copy normally brings its own. */
  colours: Uint32Array;
  ppm: number;
  /** Its own way of moving (none: things that do not walk). */
  manner?: Manner;
}

/** How many shapes a recipe builds. */
export function artVariants(def: ArtDef): number {
  return Math.max(1, Math.round(def.variants ?? 6));
}
/** The sides it is drawn from: its own count (1..16), else 16 for a still thing standing in the world (`still`), else 8. */
export function artViews(def: ArtDef, still = false): number {
  return Math.max(1, Math.min(STILL_VIEWS, Math.round(def.views ?? (still ? STILL_VIEWS : VIEW_DIRS))));
}
/** The seed shape `variant` of recipe `id` is built from. */
export function variantSeed(id: ArtId, variant: number): number {
  return variant * 7919 + id.length * 131 + id.charCodeAt(0);
}

/** Builds shape `variant` of recipe `id` (dress from a job adds features and colour choices). */
export function assemble(id: ArtId, def: ArtDef, variant: number, dress?: DressDef): Assembled {
  const seed = variantSeed(id, variant);
  const built = buildArt(def, seed, dress);
  return { ...built, key: `${id}|${variant}|${built.features.join(',')}`, def, colours: artColours(def, seed, dress), ppm: def.ppm ?? DEFAULT_PPM, ...(def.gait ? { manner: mannerOf((k) => rhash(seed, k, 311)) } : {}) };
}

/** The same individual with only a share of each colour region left (by region, 1 = all): leaves thin out, small things (fruit, flowers) go one by one. */
export function thinned(asm: Assembled, keep: readonly number[]): Assembled {
  const solids = asm.solids.flatMap((s, i) => {
    const k = keep[s.region] ?? 1;
    if (k >= 1) return [s];
    if (k <= 0 || (s.surface !== 'leaves' && rhash(i, s.region, 77) > k)) return [];
    return [{ ...s, keep: k }];
  });
  return { ...asm, solids };
}

/** Time (ms, from performance.now) until which painting new pictures is allowed this frame. */
let budgetEnd = Infinity;
/** Sets how long this frame may spend painting pictures it has not drawn before. */
export function artPaintBudget(ms: number): void {
  budgetEnd = performance.now() + ms;
}

/** Other cores to paint on (none: every picture is painted here). */
let cores: Pick<JobPool, 'ask' | 'workers'> | null = null;
export function artPaintOn(pool: Pick<JobPool, 'ask' | 'workers'> | null): void {
  cores = pool;
}
/** How far (m) the thing whose picture is asked for next stands: the nearest is painted first. */
let nearness = 0;
export function artPaintNear(d: number): void {
  nearness = d;
}
/** A picture another core has not brought after this long (ms) is painted here. */
const LATE = 250;
/** With something to show meanwhile it may take this long (ms): painting it here would stop the frame. */
const LATEST = 1500;
let banksMade = 0;
/** Stands for a picture still being painted, of a thing never drawn before: draw nothing yet. */
export const NOT_YET: Sprite = { w: 1, h: 1, px: new Uint32Array(1), worldW: 0, worldH: 0 };

/**
 * Every picture of one individual, painted the first time it is needed. Frames of a pose share one
 * canvas size so the body does not jump. When the frame's painting budget is spent, an already
 * painted moment seen from the same side stands in (never another side: it would face the wrong way). With `later`,
 * pictures are painted on other cores and come a frame or two on: until then the nearest thing painted stands in, or NOT_YET.
 */
export class ArtBank {
  private pics = new Map<string, Sprite>();
  /** Pictures painted from each side: stand-ins when time runs out. */
  private sides: Sprite[][] = [];
  /** When each picture being painted elsewhere was asked for. */
  private readonly asked = new Map<string, number>();
  private readonly id = banksMade++;
  private room = new Map<Pose, Room>();
  /** What every one of its pictures is painted from: the same objects each time, so a core that holds them is not sent them again (jobKinds.ts HELD). */
  private shape?: Pick<PaintArgs, 'asm' | 'cards'>;
  /** Has cloth or hair the air moves: only then is the air part of a picture. */
  private readonly flows: boolean;
  readonly nviews: number;
  constructor(
    readonly asm: Assembled,
    private hand: number,
    /** Pictures for flat card parts (held items). */
    private cards?: CardSource,
    /** A thing standing in the world (not a craft, seen from the air): may be looked down on, by its shape. */
    grounded = false,
    /** Pictures lit by the scene (paintSolids `scene`): facing kept, no painted key light. The UI's figures pass false. */
    private readonly scene = true,
    private readonly later = false,
  ) {
    this.banded = grounded && !asm.def.gait;
    this.nviews = artViews(asm.def, this.banded);
    this.bands = this.banded ? Math.max(1, Math.min(LOW_VIEW.bands.length, Math.round(asm.def.above ?? LOW_VIEW.bands.length))) : 1;
    this.flows = flowsInAir(asm);
    this.fine = !!asm.def.gait && this.nviews > 1;
    this.lean = grounded ? lowViewLean(asm.def, poseSolids(asm, 'idle', 0)) : 0;
  }
  /** A body that walks: also painted from half sides (BODY_STEPS). */
  readonly fine: boolean;
  /** How far the view dips below level when painting this thing at least (0 for most). */
  private readonly lean: number;
  /** A still thing standing in the world: painted at the lean of how steeply it is looked down on (LOW_VIEW.bands). */
  readonly banded: boolean;
  /** How many look-down views it has (1 = level only). */
  readonly bands: number;
  /** The last picture asked for was a stand-in (painting time ran out): ask again next frame. */
  stoodIn = false;

  /** The colours this individual was built with, for a copy that brings none of its own. */
  get colours(): Uint32Array {
    return this.asm.colours;
  }

  /** Height standing still (metres). */
  get top(): number {
    return this.roomOf('idle').top;
  }

  private roomOf(pose: Pose): Room {
    let room = this.room.get(pose);
    if (!room) this.room.set(pose, (room = roomFor(this.asm, pose)));
    return room;
  }

  /**
   * Frame `frame` of `pose` from side `dir`, in the air past it (`air`, posing.airKey), looked down on at lean band `band`,
   * its parts turned by `twist` (key `tk`: bodyTurn.ts).
   */
  sprite(pose: Pose, frame: number, dir: number, air = 0, band = 0, twist?: Readonly<Record<string, number>>, tk = ''): Sprite {
    const nf = poseFrames(this.asm.def, pose);
    const f = ((frame % nf) + nf) % nf;
    const n = this.nviews;
    const k = this.fine ? BODY_STEPS : 1;
    const d = n === 1 ? 0 : ((((Math.round(dir * k) / k) % n) + n) % n);
    const a = this.flows ? air : 0;
    const lean = this.banded ? Math.max(this.lean, LOW_VIEW.bands[Math.min(band, this.bands - 1)] ?? 0) : liesFlat(pose) ? lowLean(band) : this.lean;
    const key = `${pose}|${a}|${f}|${d}|${lean}|${tk}`;
    const hit = this.pics.get(key);
    this.stoodIn = false;
    if (hit) return hit;
    const side = Math.round(d * k);
    const now = performance.now();
    const spent = now > budgetEnd;
    const away = this.later && !!cores?.workers;
    if (away && !spent && !this.asked.has(key)) {
      this.asked.set(key, now);
      const args = this.paintArgs(pose, f, a, d, lean, twist);
      cores?.ask('paint', `paint${this.id}|${key}`, args, nearness, 0, (made) => this.keep(key, side, pose, made));
    }
    const waited = away ? now - (this.asked.get(key) ?? now) : Infinity;
    if (spent || waited < LATEST) {
      this.stoodIn = true;
      const s = this.standIn(pose, a, f, d, lean, tk, nf, side) ?? (away && (spent || waited < LATE) ? this.nearestSide(side) ?? NOT_YET : undefined);
      if (s) return s;
    }
    this.stoodIn = false;
    return this.keep(key, side, pose, paintArt({ ...this.paintArgs(pose, f, a, d, lean, twist), room: this.roomOf(pose) }));
  }

  private solid: BodyPoints | null = null;
  /** The thing as one solid set of pixels (ArtDef.still), or null until another core has made it. */
  points(): BodyPoints | null {
    if (this.solid) return this.solid;
    const args = { asm: this.paintArgs('idle', 0, 0, 0, 0).asm };
    if (!this.later || !cores?.workers) return performance.now() > budgetEnd ? null : (this.solid = makePoints(args));
    if (!this.asked.has('points')) {
      this.asked.set('points', performance.now());
      cores.ask('points', `points${this.id}`, args, nearness, 0, (made) => (this.solid = made));
    }
    return null;
  }

  private keep(key: string, side: number, pose: Pose, { sprite: s, room }: { sprite: Sprite; room: Room }): Sprite {
    this.asked.delete(key);
    if (!this.room.has(pose)) this.room.set(pose, room);
    const had = this.pics.get(key);
    if (had) return had;
    this.pics.set(key, s);
    (this.sides[side] ??= []).push(s);
    return s;
  }

  private paintArgs(pose: Pose, f: number, a: number, d: number, lean: number, twist?: Readonly<Record<string, number>>): PaintArgs {
    if (!this.shape) {
      const cards: Record<string, CardPic | undefined> = {};
      if (this.cards) for (const s of this.asm.solids) if (s.card) cards[s.card] = this.cards(s.card, this.asm.ppm);
      const { solids, joints, def, ppm, manner } = this.asm;
      this.shape = { asm: { solids, joints, def, ppm, ...(manner ? { manner } : {}) }, cards };
    }
    const room = this.room.get(pose);
    return { asm: this.shape.asm, pose, frame: f, air: a, ...(twist ? { twist } : {}), ...(room ? { room } : {}), psi: (d / this.nviews) * Math.PI * 2, hand: this.hand, lean, scene: this.scene, cards: this.shape.cards };
  }

  /**
   * A picture that FACES THE SAME WAY (this moment untwisted, a half side's whole side beside it, another moment of this
   * pose, then of any pose), so it never turns sideways; one side it was never drawn from has none.
   */
  private standIn(pose: Pose, a: number, f: number, d: number, lean: number, tk: string, nf: number, side: number): Sprite | undefined {
    const n = this.nviews;
    const plain = tk ? this.pics.get(`${pose}|${a}|${f}|${d}|${lean}|`) : undefined;
    if (plain) return plain;
    if (d % 1) {
      const whole = this.pics.get(`${pose}|${a}|${f}|${Math.floor(d)}|${lean}|${tk}`) ?? this.pics.get(`${pose}|${a}|${f}|${Math.ceil(d) % n}|${lean}|${tk}`);
      if (whole) return whole;
    }
    for (let j = 1; j < nf; j++) {
      const near = this.pics.get(`${pose}|${a}|${(f + j) % nf}|${d}|${lean}|${tk}`) ?? this.pics.get(`${pose}|${a}|${(f + j) % nf}|${d}|${lean}|`);
      if (near) return near;
    }
    const drawn = this.sides[side] ?? (d % 1 ? this.sides[side - 1] ?? this.sides[(side + 1) % (n * BODY_STEPS)] : undefined);
    return drawn?.at(-1);
  }

  /** The picture from the side nearest to `side` it was ever drawn from: for the moment until the right one comes. */
  private nearestSide(side: number): Sprite | undefined {
    const all = this.nviews * (this.fine ? BODY_STEPS : 1);
    for (let j = 1; j <= all / 2; j++) {
      const s = (this.sides[(side + j) % all] ?? this.sides[(side - j + all) % all])?.at(-1);
      if (s) return s;
    }
    return undefined;
  }
}
