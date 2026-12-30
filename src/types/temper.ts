// A creature's state of mind as others hear it, and the calls of a war horn
/** Uneasy at something unseen; shouting at a mark to stand and pay; set on a foe; has lost one; running for its life. */
export type Temper = 'wary' | 'hail' | 'roused' | 'lost' | 'afraid';

/** Set on, break off, come to me. */
export type HornCall = 'charge' | 'away' | 'gather';

/** What its mind was last at, what it is about to let out and when, and the tick it last let each mood out. */
export interface TemperState {
  now: Temper | 'calm';
  foe?: number;
  due?: { mood: Temper; at: number; answer?: true };
  said: Partial<Record<Temper, number>>;
}
