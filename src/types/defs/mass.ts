// A shape far too big for a house recipe (a giant tree, a tower, a titan's bones), as a list of parts painted in order.

/** A point of a round part: metres from the middle (x east, y south), height over the ground, and its radius there. */
export type RoundPoint = readonly [number, number, number, number];
/** Metres from the middle and over the ground. */
export type MassPoint = readonly [number, number, number];

interface PartLook {
  /** Tile id it is made of; left out, it cuts a hollow instead. */
  tile?: string;
  /** Alive: gone once the wonder's heart is taken out of it (leaves fall, a fire dies). */
  live?: boolean;
}

/**
 * Parts are painted in order, each over the last, so a hollow is cut after what it hollows. Everything below is walked
 * on, dug, burned and seen from far away as the very same shape (sim/massFill.ts fills both).
 */
export type MassPart =
  /**
   * A round (or `sides`-cornered) limb through `path`, smoothed into a curve. `wall`: hollow, its shell this thick. `flute`:
   * [ridges round it, how deep as a share]. `knuckle`: [metres between swellings along it, how much, as a share]. `square`:
   * its ends are cut flat. `copies`: `n` of them, each turned `turn` turns further round the middle and `lift` m higher.
   * `mirror`: another across the line x = 0. `name`: other parts may wind round it.
   */
  | (PartLook & { do: 'limb'; name?: string; path: readonly RoundPoint[]; wall?: number; sides?: number; flute?: readonly [number, number]; knuckle?: readonly [number, number]; square?: boolean; copies?: Copies; mirror?: boolean })
  /** A rounded lump of half-sizes `size`; `shell`: only its outer metres; `rough`: how ragged its edge (share). */
  | (PartLook & { do: 'lump'; at: MassPoint; size: MassPoint; shell?: number; rough?: number; copies?: Copies; mirror?: boolean })
  /**
   * A path winding up `round` a named limb from height `z[0]` to `z[1]`, `width` wide, outside it or `inside` its hollow,
   * rising `slope` m a metre walked, headroom kept clear. `name`: boughs may set out from it, and things stand along it.
   * `enters`: at its top it runs on into the limb's middle, this wide. `foot`: at its bottom it sets out this far from outside.
   */
  | (PartLook & { do: 'ledge'; name?: string; round: string; z: readonly [number, number]; width: number; slope: number; inside?: boolean; start?: number; enters?: number; foot?: number })
  /** A level or sloping walk through points (heights are its floor), `width` wide, headroom kept clear. */
  | (PartLook & { do: 'walk'; path: readonly MassPoint[]; width: number; copies?: Copies })
  /**
   * `count` boughs growing out of a named limb where its `ledge` passes, between heights `z`, so each can be walked out on:
   * [length] and [thickness] at the bottom and the top of that range, `rise` m a metre. `leaf`: lumps along the outer part.
   */
  | (PartLook & { do: 'boughs'; round: string; ledge: string; count: number; z: readonly [number, number]; length: readonly [number, number]; thick: readonly [number, number]; rise: number; walk: number; leaf?: { tile: string; size: readonly [number, number]; each: number; shell: number; rough: number } })
  /** `count` roots arching out of a named limb's foot into the ground. */
  | (PartLook & { do: 'roots'; round: string; count: number; length: readonly [number, number]; thick: number; from: number })
  /** Pairs of ribs off a named limb between heights `z`, curving round to the front (south): how wide and deep they reach. */
  | (PartLook & { do: 'ribs'; round: string; count: number; z: readonly [number, number]; wide: readonly [number, number]; deep: readonly [number, number]; drop: number; thick: number });

export interface Copies {
  n: number;
  turn: number;
  lift?: number;
}

/** Things standing in it: at a point on a floor, or `count` of them spread `along` a named ledge between two heights. */
export interface MassSpot {
  thing: string;
  at?: MassPoint;
  along?: { ledge: string; z: readonly [number, number]; count: number };
  chance?: number;
  /** Nearer the body the ledge winds round by this many metres (off the middle of the way). */
  aside?: number;
}

export interface MassDef {
  parts: readonly MassPart[];
  spots?: readonly MassSpot[];
  /** Edge of the blocks it is seen as from far away (m). */
  grain: number;
  /** Lights seen from far off, while its heart is in it: where, how strong (lights' worth), their reach (m) and colour. */
  beacons?: readonly { at: MassPoint; lights: number; reach: number; color: readonly [number, number, number] }[];
}
