// Talking folk: a chat under way, a deed heard of, and the extras of someone you can talk to (home, haunts, stock)
import type { Vec2 } from './math';
import type { ItemStack } from './items';
import type { CountryId } from './worldgen';
import type { FactionId, ItemId, RealmId, RoleId } from './defs';


/** Where a talk has got to: `then` is the word back when the asker's reply asked something or made an offer. */
export type ChatPart = 'hello' | 'helloBack' | 'ask' | 'answer' | 'react' | 'then' | 'bye' | 'byeBack' | 'over';

export interface Chat {
  with: number;
  lead: boolean;
  part: ChatPart;
  /** Tick the next line is due: the last one has been said by then. */
  next: number;
  /** Topics asked so far; the last is the one being talked of. */
  topics: string[];
  /** Who asked it, and who spoke last. */
  asks?: number;
  last?: number;
  /** What the last line called for (`|cue` in its words). */
  cue?: string;
  /** Whom an 'opinion' topic asks about; the news just told, and by whom it was. */
  about?: number;
  told?: News;
  /** How the last answer went, best word for it first, and the goods spoken of in a sale. */
  kinds?: string[];
  /** An answer in it went badly. */
  sour?: true;
  deal?: { id: string; price: number };
  /** Begun while the crowd around had its say: talked through unheard (no bubbles, nothing overheard). */
  hushed?: boolean;
}

/** A deed someone saw or heard of: who did it, to whom, where and on which day. Names are kept as the dead are removed. */
export interface News {
  did: string;
  doer: number;
  doerName: string;
  whom: number;
  whomName: string;
  whomSide: FactionId;
  place: string;
  day: number;
  /** Who told them of it; missing if they saw it (or did it) themselves. */
  from?: string;
  /** The other had struck first. */
  fair?: true;
}

/** A role id from content/roles.ts. */
export type NpcRole = RoleId;

/** Extras for a creature you can talk to and that keeps a home and work place (villagers today). */
export interface NpcData {
  name: string;
  /** In a traveller's pay: who hired them (a player's key in `state.players`), a day's wage, the day last paid and the dawns gone unpaid. */
  hired?: { by: string; wage: number; paid: number; owed: number; /** The arms and clothes they came with, and those of them you have taken: theirs again when you part. */ own?: ItemId[]; took?: ItemId[] };
  role: NpcRole;
  /** A traveller has dealt with them (a trade, an order, a hire): what changed hands is theirs to keep, so a save keeps them. */
  dealt?: boolean;
  /** What their own hands have taken to the store of the day's work so far; the rest comes home with them at dusk. */
  brought?: Record<ItemId, number>;
  home: Vec2;
  /** Their own spot at each place word of their routine ('home', 'square', 'tavern'...). */
  haunts: Record<string, Vec2>;
  /** Their house's door, if home is indoors: the spot outside it, the spot just inside, and the room's cells. Used to walk in and out. `shared`: how many households live in that room. */
  door?: { out: Vec2; in: Vec2; room: { x0: number; y0: number; x1: number; y1: number }; shared?: number };
  locationId: number;
  /** The country they were born to, wherever they live now (what they wear and are called). */
  country?: CountryId;
  /** The realm `locationId` is a place of (left out: the land). */
  realm?: RealmId;
  /** The last quest they put to travellers, if any. */
  questId: number | null;
  /** What they have told the party already (news, places, rumours by key): each is told once. */
  told?: string[];
  /** Their place in the place's list of folk (sim/world/worldPopulate.ts seatsOf): one remade from the seed takes it again. */
  seat?: number;
  /** A child still growing: the tick it was born (its size follows). */
  born?: number;
  stock: ItemStack[];
  /** The district of a city they live in (content/districts.ts). */
  ward?: string;
  /** Until this tick they leave the doors they keep open (someone asked them to let them through). */
  letThrough?: number;
}
