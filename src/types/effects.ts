import type { Vec2 } from './math';
import type { SwingDir } from './input';
import type { FactionId, RealmId, StatusId, ThingId } from './defs';
import type { BodyRegionId } from './gear';

/** Kinds of harm. Materials scale each one (stone shrugs off cuts, wood hates fire). */
export type DamageKind = 'cut' | 'blunt' | 'pierce' | 'fire' | 'cold' | 'poison' | 'fall' | 'magic' | 'shock' | 'sonic' | 'want';
export const DAMAGE_KINDS: readonly DamageKind[] = ['cut', 'blunt', 'pierce', 'fire', 'cold', 'poison', 'fall', 'magic', 'shock', 'sonic'];

/**
 * The one shared vocabulary for everything that happens. Spells, items, traps, statuses, hits and
 * breaking props all speak it, and the effects system applies it in one place.
 */
export type Effect =
  /** `pierce` (0..1) is the share of the target's armour the blow ignores (a thrust finds the gaps). */
  | { type: 'damage'; amount: number; kind: DamageKind; pierce?: number }
  | { type: 'heal'; amount: number }
  | { type: 'restore'; stat: 'mana' | 'stamina'; amount: number }
  /** Grows back this many lost limbs. */
  | { type: 'regrow'; count: number }
  /** Eases this share of what each hurt limb has taken (rest, a bandage). */
  | { type: 'knit'; share: number }
  /** Eases one of a person's needs (food sates hunger). */
  | { type: 'sate'; need: string; amount: number }
  | { type: 'status'; id: StatusId; ticks: number }
  /** Removes every status carrying this tag. */
  | { type: 'cure'; tag: string }
  /** Shoves bodies away from where the request came from; fans burning tiles the same way. */
  /** `angle` (radians) throws along that direction instead of straight away from the source (a sweep throws sideways). */
  | { type: 'push'; force: number; lift?: number; angle?: number }
  /** Ignites flammable dry tiles and bodies, melts ice. */
  | { type: 'heat'; amount: number }
  /** Wets tiles and bodies and puts fire out. */
  | { type: 'soak'; amount: number }
  /** Freezes water, chills bodies, snuffs flames. */
  | { type: 'chill'; amount: number }
  /** Spills a liquid on the ground. */
  | { type: 'coat'; liquid: 'oil' | 'blood'; amount: number }
  | { type: 'spawn'; thing: ThingId; count: number }
  /** Carries whoever stands near there; left out, to the place picked (ItemDef `picks`). */
  | { type: 'travel'; realm?: RealmId; x?: number; y?: number; z?: number }
  /** Calls out in the source's voice where it lands, heard `carry` times `rules.senses.loud.voiceThrown` metres off. */
  | { type: 'voice'; carry: number }
  /** Works what is linked (ThingDef/TileDef `linked`): `on` sets it, left out flips it (a lever pulled). A switched thing passes it on to its `Entity.link`. */
  | { type: 'signal'; on?: boolean };

export type EffectTarget =
  | { kind: 'entity'; id: number }
  | { kind: 'tile'; x: number; y: number }
  /** One cell of the 3D layer (a wall, a roof tile…): treated by the very same rules as a ground tile. */
  | { kind: 'cell'; x: number; y: number; z: number }
  /** Every tile, cell of the 3D layer and body within the radius. */
  | { kind: 'area'; x: number; y: number; z: number; radius: number };

/** One request on the effect queue. Producers push, the effects system applies all of them each tick. */
export interface EffectRequest {
  target: EffectTarget;
  effects: readonly Effect[];
  /** Entity credited for kills and stagger on parry (null for the world itself). */
  source: number | null;
  /** Heat from a fire: who lit it (no blow of theirs, but theirs to answer for). */
  lit?: number;
  /** Where the force came from — pushes go away from here. */
  from: Vec2 | null;
  /** Taken by hand, not struck: what it gives goes straight into the taker's bag. */
  hand?: true;
  /** Bodies harm running on (`rules.conduct`) has already passed through: it never comes back to them. */
  ran?: readonly number[];
  /** Melee swing direction, so guards and parries can match it. */
  swing?: SwingDir | null;
  /** The body part it lands on, whatever the way it was swung (tusks go for the legs). */
  aim?: BodyRegionId;
  /** With `aim`: which limb of that part (left out: any still there). */
  limb?: number;
  /** With `aim`: just where it met the body. */
  spot?: { x: number; y: number; z: number };
  /** The melee swing's analog angle (radians, see SwingDir): what it blends by (hitstun, where it lands). */
  angle?: number;
  /** How wound-up a melee blow was, 0 (a tap) .. 1 (fully charged): more hitstop, hitstun and guard-breaking. */
  charge?: number;
  /** Multiplies the hitstop and hitstun a melee blow causes (the weapon's heft). Default 1. */
  hitstop?: number;
  hitstun?: number;
  /** Multiplies every amount (spell power, swing strength). Default 1. */
  scale?: number;
  /** `scale` the blow would have at its strongest (a full charge on that swing): limbs measure overkill against it. */
  full?: number;
  /** Bodies of this faction are spared (friendly spells). */
  spare?: FactionId;
  /** Never affects this entity (the caster of an area). */
  exclude?: number;
  /** The slow, steady harm of a status on the body (bleeding, starving): it does not break off eating, drinking or reading. */
  ache?: true;
}
