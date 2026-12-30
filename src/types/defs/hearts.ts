// What a wonder's heart gives whoever stands in its reach, wherever it is carried (read by sim/hearts.ts)

/** Always on and whole right to the edge of its reach: `near` metres, and `rise` more for each metre it stands over the ground or water. */
export interface HeartDef {
  near: number;
  rise: number;
  /** Shows on your map wherever it reaches you: pick it there and the party goes to it, and may go back. Only once it is out of its wonder. */
  recall?: { home: string; back: string; dead: string; far: string; wait: string; came: string; went: string };
  /** What is harvested in reach stands ripe again next morning, whatever the season (the words that greet it). */
  regrow?: string;
  /** What a traveller makes at a workplace in reach takes this share of the materials. */
  thrift?: number;
  /** One blow of a traveller's breaks anything these tools gather from; bare hands throw whoever they hit (m/s along and up). */
  mighty?: { fells: readonly string[]; fling: number; lift: number };
  /** Travellers leap this fast (m/s), are never hurt by a fall, and no load or tow slows them. */
  leap?: number;
  /** Its note (Hz): rung as you step in and out of its reach, and under everything it does. */
  toll: number;
  enter: string;
  leave: string;
  /** Told to whoever is there when it leaves a place, and when it is set down in one. */
  gone: string;
  set: string;
}
