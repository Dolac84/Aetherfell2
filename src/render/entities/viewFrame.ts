// What the first-person view is told each frame: where you look and stand, the time and the wind.
import type { BagView, RuneDrawView, SpellPagesView } from '../../types';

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
  /** Your runebook raised: the ring of runes, the pen and the line drawn, the pages of spells cast lately, the small map over it, or the full map streaming out of it or back (`flow` 0..1 how thick); `fov`/`aspect` place them as the world camera does. */
  runes?: { view: RuneDrawView | null; pages?: SpellPagesView | null; map?: boolean; pour?: { flow: number; back: boolean } | null; fov: number; aspect: number } | null;
  /** Your bag held open, as the interface has it. */
  bag?: BagView | null;
  /** The world's tick, for what keeps time with what others see and hear of you. */
  tick?: number;
  /** Where a place in the world is seen: right and up of the middle (screen heights) and m ahead, with the world's focal length (screen heights); null behind you. */
  place?: (x: number, y: number, z: number) => { x: number; y: number; depth: number; focal: number } | null;
  /** The big thing carried in both arms, where it is drawn. */
  load?: { x: number; y: number; z: number; radius: number; height: number } | null;
}
