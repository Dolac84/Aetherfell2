// What makes a surface's pattern as it lies in the world (never a repeating picture): patches, blades, ripples, how stones are laid
import type { RGB } from './tiles';

/** Places that differ from the ground round them: bare earth, lush or dry growth, damp hollows, moss between stones. */
export interface GroundPatch {
  /** Metres across, about. */
  readonly size: number;
  /** Share of the ground they cover, 0..1. */
  readonly share: number;
  /** How gently they fade into the rest: 0.02 a ragged rim, 0.3 a drift. */
  readonly soft: number;
  readonly colour: RGB;
  /** How much of the ground's own light and dark still shows in them (1 = only tinted). */
  readonly keep?: number;
  /** cm they stand over (or lie under) the rest. */
  readonly rise?: number;
  /** Nothing grows there: no blades, no turning with the year. */
  readonly bare?: boolean;
  /** Only in the joints of laid stones, or only on the stones. */
  readonly on?: 'all' | 'joints' | 'stones';
}

/** Blades or straws lying over the ground, one texel wide, thick in tufts. */
export interface GroundBlades {
  /** Texels long (up to 6). */
  readonly long: number;
  /** cm the tips stand up. */
  readonly tall: number;
  /** 0..1 how thick they lie. */
  readonly dense: number;
  /** They hang straight down (thatch) instead of lying over the land. */
  readonly hang?: boolean;
  /** 0 = all combed one way (the way wanders over the land), 1 = every way. */
  readonly loose: number;
  /** Added at the tips, taken away at the roots. */
  readonly tone: RGB;
}

/** Low crests the wind or water has drawn in it, wandering and forking, in some places and not in others. */
export interface GroundRipples {
  /** Texels from crest to crest. */
  readonly wave: number;
  readonly tall: number;
  readonly share: number;
  readonly tone: RGB;
}

/** How a surface's `bricks` layer lies. */
export interface GroundLay {
  /** `coursed`: in rows, each half a stone along from the last; `stacked`: joint over joint; `mixed`: big and small slabs fitted together; `scattered`: rounded stones of every size. */
  readonly style: 'coursed' | 'stacked' | 'mixed' | 'scattered';
  /** 0 = dead straight, 1 = as uneven as it can be. */
  readonly jitter: number;
  /** Texels across a scattered stone, about. */
  readonly size?: number;
  /** Share of stones gone (most where the way is worn). */
  readonly missing?: number;
  /** cm a stone may have sunk or heaved. */
  readonly sunk?: number;
}

/** A ground's look over the land, on top of its surface's own layers. */
export interface GroundLook {
  readonly patches?: readonly GroundPatch[];
  readonly blades?: GroundBlades;
  readonly ripples?: GroundRipples;
  readonly lay?: GroundLay;
}
