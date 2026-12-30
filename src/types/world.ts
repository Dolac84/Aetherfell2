import type { Bereft } from './families';
import type { Vec2 } from './math';

import type { RealmId, SiteId } from './defs';
import type { PlaceBook } from './places';
import type { CountryId } from './worldgen';

export type LocationKind = SiteId;

/** Where a boat comes in at a place: how she lies there, and the way from there out to the open sea. */
export interface Landfall {
  at: Vec2;
  yaw: number;
  out: Vec2[];
}

/** A named place in the world. Registered by the world system as players come near. */
export interface Location {
  id: number;
  kind: LocationKind;
  name: string;
  pos: Vec2;
  radius: number;
  /** The far country it stands in: its folk live by that country's ways (content/countries.ts). */
  country?: CountryId;
  discovered: boolean;
  /** Spots by it the party has read of (a band's camp named in a letter): marked and named on the map. */
  heard?: { x: number; y: number; name: string }[];
  /** Entities for this place have been spawned. */
  populated: boolean;
  /** How many of the place's planned buildings (or of its patch going up) have been raised so far (a few at a time). */
  built?: number;
  /** How many of its people and things have moved in so far (a few a tick), while it fills. */
  filled?: number;
  /** A place wider than the fill distance goes up in 64 m patches round the players: those standing (packed keys)... */
  raised?: number[];
  /** ...and the one going up now. */
  patch?: number;
  /** Where the party stood as the buildings going up now began: they rise nearest that spot first. */
  from?: { x: number; y: number };
  /** Where its buildings stand, by recipe id (plus 'square'): the spot outside a door. Townsfolk give directions to these. */
  landmarks?: Record<string, Vec2>;
  /** Where it can be come at from the sea (sim/world/ports.ts), once looked at: the free berth at its pier, and a beach to run up on (`pier` null: none, absent: not looked for yet). */
  falls?: { pier?: Landfall | null; beach?: Landfall };
  /** Its harbour's posts and boats are put out (sim/world/moorings.ts). */
  moored?: boolean;
  /** Folk seats left out of a save (nothing lasting about them): remade from the seed as the party comes near. */
  dropped?: number[];
  /** Newcomers who took a seat after its last holder died, by seat: they get their own name (sim/places). */
  kin?: Record<number, number>;
  /** A place below: its own record (the land's places have theirs in the ledger). */
  book?: PlaceBook;
}

export interface JournalEntry {
  tick: number;
  day: number;
  text: string;
}

/** `lost`: whoever gave it died before it was done, so nobody is left to report to (it drops out of the journal's list). */
export type QuestState = 'offered' | 'active' | 'done' | 'lost';

export interface Quest {
  id: number;
  title: string;
  giver: number;
  giverName: string;
  kind: 'cull' | 'fetch' | 'find' | 'escort';
  /** Its row of content/quests.ts (its words and rules). */
  job?: string;
  /** How far and which way, as the giver told it (find). */
  where?: string;
  /** Creature to cull, item (or kind of item) to fetch, or whom to find. */
  targetKind: string;
  /** Find: the spot to reach, and its realm (left out: the land). */
  at?: Vec2;
  realm?: RealmId;
  /** Escort: the band (a caravan) to see safe to its next stop, and how many stops it had made when it was asked. */
  band?: number;
  came?: number;
  /** Explore: how the journal names the place. */
  what?: string;
  /** Tick it was taken on. */
  since?: number;
  /** Put by kin of one dead or missing: who that was, what they were to the giver, and all the kin (they remember who helped). */
  kin?: { dead: string; as: Bereft[number]; seats: number[] };
  targetLocation: number | null;
  /** The place that asked (`targetLocation` is its number in this realm). */
  home?: { realm: RealmId; name: string; at: Vec2 };
  needed: number;
  progress: number;
  /** Cull: the creatures already counted (beaten, then killed: once). */
  counted?: number[];
  state: QuestState;
  reward: number;
}

export interface WeatherState {
  /** 0..1 through the day; 0.25 sunrise, 0.5 noon, 0.75 sunset. */
  time: number;
  day: number;
  /** Wind direction (unit-ish) times strength in m/s. */
  wind: Vec2;
  windTarget: Vec2;
  /** Debug only (the weather cheat): pins the air's wetness everywhere (0..1); absent = the air mass decides spot by spot. */
  hold?: number;
  /** 0..1 strength of tonight's aurora. */
  aurora: number;
  /** Falling stars tonight, times the usual (absent = 1): a shower on some nights. */
  shower?: number;
  /** Ticks until the wind turns. */
  nextShift: number;
  /** How far the wind has carried the clouds so far (metres): everyone sees the same sky. */
  drift?: Vec2;
}
