// Fish as data: what swims where, when it bites and on what, how it schools and how hard it fights; and a line in the water
import type { ItemId, RealmId } from './defs';

/** One kind of fish, by the item it is once caught (content/fish.ts). */
export interface FishDef {
  water: 'sea' | 'fresh';
  /** The realms whose water it lives in (default: the surface alone). */
  realms?: readonly RealmId[];
  /** Water it keeps to, shallowest and deepest (m). */
  depth: readonly [number, number];
  /** How readily it takes, against the others there. */
  common: number;
  /** Times as ready by night (default 1), and in rain. */
  night?: number;
  rain?: number;
  /** What brings it on: a tag of the bait on the hook, or 'bare', against its `common`. */
  bait: Readonly<Record<string, number>>;
  /** Lightest and heaviest (kg). */
  kg: readonly [number, number];
  /** How hard it pulls, 0..1. */
  fight: number;
  /** Runs in shoals at the surface: seen from afar, netted by the hundredweight. */
  shoals?: true;
  /** How many a stretch of water (rules.herds) holds. */
  stock: number;
}

/** A rod (ItemDef.rod): how far it casts, what the line bears, how it is wound. */
export interface RodDef {
  /** Metres a second at a full cast. */
  cast: number;
  line: number;
  /** How much strain it stands against a hard fish (1 plain). */
  bears: number;
  wind: number;
}

/** Fishing by line, net and shoal (rules.fishing). */
export interface FishingRules {
  /** Seconds between bites in empty water and in a thick shoal; how long a bite may be struck. */
  bite: readonly [number, number];
  strike: number;
  /** Ticks held for a full cast. */
  draw: number;
  /** Least water (m) a float swims in. */
  least: number;
  /** Bait tags, the best first. */
  baits: readonly string[];
  xp: number;
  /** Shoals: size of the square each keeps to, share of squares with one, its radius, how far it wanders and hours a round takes. */
  shoal: { cell: number; share: number; radius: number; roam: number; hours: number };
  /** A net: fish a second at a full shoal and at best speed, that speed (m/s), and most it holds. */
  net: { rate: number; speed: number; holds: number };
}

/** A float on the water at the end of someone's line. */
export interface CastData {
  by: number;
  bait?: ItemId;
  /** Lies in the water (else still flying, or on dry ground). */
  wet?: true;
  /** A fish: until `until` it only mouths the bait; struck, it is `on`. */
  fish?: { id: ItemId; kg: number; until: number; on?: true; run: boolean; turn: number; tired: number; dir: number };
  /** Strain on the line, 0..1 (it parts), and ticks it has hung slack. */
  strain: number;
  slack: number;
}
