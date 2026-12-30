// What a split party's games tell each other: the save host and each realm's runner (who runs what, the shared record, copies, carried links)
import type { Departure, RealmId, WeatherState } from '../types';
import { PREFIX } from '../net/peerSetup';
import type { IdGrant, SharedNews, SharedRecord } from '../sim/shared';

/**
 * Party business, always inside a `{ t: 'party', msg }` on a road (net/net.ts hands such roads to the party layer).
 * `realm` + `turn` name one runner's time running one realm: the save host alone moves a realm's turn on, and anything
 * that carries an old turn is from a runner that no longer runs it.
 */
export type PartyMsg =
  /** Runner → save host, the first message on its party road. */
  | { k: 'hello'; realm: RealmId; turn: number; player: string; from?: number }
  /** Runner → save host: its shared news not yet answered, oldest first. */
  | { k: 'news'; realm: RealmId; turn: number; news: SharedNews[] }
  /** Runner → save host: piece `i` of `of` of its squeezed copy number `n` (realmMirror). */
  | { k: 'copy'; realm: RealmId; turn: number; n: number; i: number; of: number; bytes: Uint8Array }
  /** Runner → save host: the lasting ids of the friends whose characters are in its realm (playing or away). */
  | { k: 'here'; realm: RealmId; turn: number; friends: string[] }
  /** Runner → save host: its id grant is running low. */
  | { k: 'low'; realm: RealmId; turn: number }
  /**
   * Save host → runner: the master shared record with the newest of its news merged (`seen`), and the clock's weather.
   * The journal only from line `journalFrom` on (the runner has the lines before from earlier records).
   */
  | { k: 'record'; record: SharedRecord; journalFrom: number; seen: number; weather: WeatherState }
  /** Runner → save host: who in its realm is still on their feet, and how many fast steps of sleep it has run (partyRest.ts). */
  | { k: 'rest'; realm: RealmId; turn: number; awake: string[]; ran: number }
  /** Save host → runner: the same of all the other realms together (`ran`: the slowest). */
  | { k: 'nap'; awake: string[]; ran: number }
  /** Save host → runner: the next ids to give out. */
  | { k: 'grant'; grant: IdGrant }
  /** Save host → runner: a copy went missing, start the next one from nothing. */
  | { k: 'again' }
  /** Save host → a runner whose turn has passed: it no longer runs that realm. */
  | { k: 'off'; realm: RealmId; turn: number }
  /** Save host → a friend (on its road as a guest, or held at the door): run this realm from now on, as `player`, at `station`. */
  | { k: 'run'; realm: RealmId; turn: number; station: string; player: string; pack: Uint8Array; grant: IdGrant; record: SharedRecord; weather: WeatherState; arrive?: Departure[] }
  /**
   * Runner → save host: travellers left its realm (`dep`) for another. With `pack`, the runner's own player went too
   * and the realm goes with this message, for whichever friend still in it knocks first (or for later, if none is).
   */
  | { k: 'cross'; realm: RealmId; turn: number; dep: Departure; pack?: Uint8Array }
  /** Save host → runner: travellers from another realm come into yours. */
  | { k: 'arrive'; dep: Departure }
  /** Save host → runner: the save host is coming into your realm, hand it over (answered by `given`). */
  | { k: 'give'; realm: RealmId; turn: number }
  /** Runner → save host: the realm, handed over as it stands; everyone of it comes in through the save host's door. */
  | { k: 'given'; realm: RealmId; turn: number; pack: Uint8Array }
  /** Both ways on a party road: a friend's link the save host carries (`id` names it; `open` = their hello, `gone` = closed). */
  | { k: 'via'; id: string; data?: unknown; open?: boolean; gone?: boolean };

/** A friend told to knock again while a realm changes hands does so after this long (ms). */
export const SOON = 600;

/** A realm runner's id on the meeting server for one turn. */
export function realmStation(code: string, realm: RealmId, turn: number): string {
  return `${PREFIX}${code}-${realm}-${turn}`;
}

const int = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const str = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const bytes = (v: unknown): boolean => v instanceof Uint8Array || v instanceof ArrayBuffer;
const record = (v: unknown): boolean => obj(v) && Array.isArray(v.journal) && Array.isArray(v.quests) && obj(v.factions) && Array.isArray(v.homes);
const grant = (v: unknown): boolean => obj(v) && Array.isArray(v.things) && Array.isArray(v.quests) && [...v.things, ...v.quests].length === 4 && [...v.things, ...v.quests].every(int);
const news = (v: unknown): boolean => obj(v) && int(v.n) && Array.isArray(v.journal);
const names = (v: unknown): boolean => Array.isArray(v) && v.length <= 64 && v.every((n) => typeof n === 'string' && n.length <= 64);
const num = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
const body = (v: unknown): boolean => obj(v) && int(v.id) && obj(v.pos) && num(v.pos.x) && num(v.pos.y) && str(v.def);
/** Travellers between realms: the way they took, their characters (by player), and what went with them. */
const departure = (v: unknown): boolean =>
  obj(v) &&
  obj(v.ticket) &&
  str(v.ticket.to) &&
  num(v.ticket.x) &&
  num(v.ticket.y) &&
  str(v.from) &&
  int(v.tick) &&
  obj(v.players) &&
  Object.keys(v.players).length <= 64 &&
  Object.values(v.players).every((e) => body(e) && obj((e as { player?: unknown }).player)) &&
  Array.isArray(v.things) &&
  v.things.length <= 4096 &&
  v.things.every(body);

/** Whether a message from another game of the party has the shape its kind needs (anything else is let go). */
export function isPartyMessage(v: unknown): v is PartyMsg {
  if (!obj(v)) return false;
  const realmed = str(v.realm) && int(v.turn);
  switch (v.k) {
    case 'hello':
      return realmed && str(v.player) && (v.from === undefined || int(v.from));
    case 'news':
      return realmed && Array.isArray(v.news) && v.news.length <= 1000 && v.news.every(news);
    case 'copy':
      return realmed && int(v.n) && int(v.i) && int(v.of) && v.i < v.of && v.of <= 4096 && bytes(v.bytes);
    case 'here':
      return realmed && Array.isArray(v.friends) && v.friends.length <= 64 && v.friends.every((f) => str(f));
    case 'low':
      return realmed;
    case 'record':
      return record(v.record) && int(v.journalFrom) && int(v.seen) && obj(v.weather);
    case 'grant':
      return grant(v.grant);
    case 'rest':
      return realmed && names(v.awake) && int(v.ran);
    case 'nap':
      return names(v.awake) && int(v.ran);
    case 'again':
      return true;
    case 'off':
      return realmed;
    case 'run':
      return realmed && str(v.station, 128) && str(v.player, 128) && bytes(v.pack) && grant(v.grant) && record(v.record) && obj(v.weather) && (v.arrive === undefined || (Array.isArray(v.arrive) && v.arrive.length <= 64 && v.arrive.every(departure)));
    case 'cross':
      return realmed && departure(v.dep) && (v.pack === undefined || bytes(v.pack));
    case 'arrive':
      return departure(v.dep);
    case 'give':
      return realmed;
    case 'given':
      return realmed && bytes(v.pack);
    case 'via':
      return str(v.id, 128);
    default:
      return false;
  }
}

/** Bytes as they arrived (a road may hand an ArrayBuffer). */
export function asBytes(v: Uint8Array | ArrayBuffer): Uint8Array {
  return v instanceof Uint8Array ? v : new Uint8Array(v);
}
