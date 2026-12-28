// What the first-person view is told each frame: where you look and stand, the time and the wind.
import type { RuneDrawView, SpellPagesView } from '../../types';

export interface ViewFrame {
  yaw: number;
  pitch: number;
  /** The walk's phase (a footfall each half turn) and strength (0 still, 1 walking, more running). */
  bob: number;
  bobAmp: number;
  /** Your eye's place in the world without the walk's bob (the item's weight swings against its changes of speed). */
  eye: { x: number; y: number; z: number };
  /** 0..1 between sim ticks, for your own traveller. */
  alpha: number;
  dt: number;
  time: number;
  /** The wind where you are (m/s). */
  wind: { readonly x: number; readonly y: number };
  /** Afloat in deep water. */
  swim?: boolean;
  /** Your runebook raised: the ring of runes, the pen and the line drawn, the pages of spells cast lately, or the small map over it; `fov`/`aspect` place them as the world camera does. */
  runes?: { view: RuneDrawView | null; pages?: SpellPagesView | null; map?: boolean; fov: number; aspect: number } | null;
}
