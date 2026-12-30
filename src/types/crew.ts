// Ships' crews as data: the posts a crew member keeps aboard, who crews which kind of ship, and the walkways between decks
import type { ThingId } from './defs/ids';

/** One post aboard: the fittings it is kept at, and how. Crew members are ordinary people; this only says where they go while all is calm. */
export interface CrewPostDef {
  /** Fittings (thing ids) it is kept by: the first not already taken by a shipmate on the same post. */
  at: readonly ThingId[];
  /** Works the station it stands at: at the helm, it flies the ship's course with the wheel and levers. */
  works?: boolean;
  /** Kept at night too; otherwise its keeper sleeps in a hammock after dark (`rest`). */
  night?: boolean;
  /** Seconds between moving on to another of its fittings (a deckhand going about the ship); absent: stays put. */
  roam?: number;
  /** Faces out over the side rather than toward its fitting (a lookout). */
  lookout?: boolean;
  /** How its keeper stands at their fitting, over the fitting's own `stance` (a lookout shading their eyes). */
  stance?: string;
  /** Drops this to bail once she has shipped water (at any `bails` station of hers). */
  bails?: boolean;
  /** Throws her grapnel over a craft she is laid alongside of, and goes over after it. */
  boards?: boolean;
  /** A passenger's: keeps near the player of its side who is aboard (a party member riding along), keeping no fitting. */
  follows?: boolean;
}

/** A crew member: their craft and post; `fit` the fitting they are kept by now and when they next move on; `via` the next walkway point (craft metres). */
export interface CrewData {
  craft: number;
  post: string;
  fit?: number;
  next?: number;
  via?: readonly [number, number, number] | null;
  /** Closest it has come to `via` (m) and the tick it last got closer: no nearer for a while, the way is found again. */
  gain?: readonly [number, number];
  /** On the rope ladder, going up... */
  climb?: boolean;
  /** ...or down it, going ashore. */
  down?: boolean;
  /** Ashore while the ship waits (a journey's `ashore` posts): about this spot, until called back aboard. */
  ashore?: { x: number; y: number };
  /** Over the side in one long step, clearing height `over`, to a spot (the world's metres, or the craft `on`'s own): pier to deck, deck to deck, deck to shallows. */
  hop?: { to: readonly [number, number, number]; on?: number; over: number; since: number; was?: number; rose?: number };
  /** On foot off the ship: the way found to where they are walking (ashore, or back to the ladder), waypoints left. */
  walk?: { to: { x: number; y: number }; path: { x: number; y: number }[]; gain?: readonly [number, number] };
}

/** Where a crewed ship is bound: flown by whoever is at its helm (null: holds where it is). `land` settles there. */
export interface CourseData {
  x: number;
  y: number;
  land: boolean;
  /** Cruised at this height (m) up in the clouds until near enough to come down. */
  high?: number;
  /** At sea: a craft to lay her alongside of, and the most speed wanted (towing a net). */
  by?: number;
  slow?: number;
}

/** Walkways between a ship's decks (craft metres: x, y, deck height): points, and which pairs are joined by a clear way. */
export interface DeckWalk {
  points: readonly (readonly [number, number, number])[];
  links: readonly (readonly [number, number])[];
}
