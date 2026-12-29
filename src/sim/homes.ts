// Which realm a place number belongs to: every realm numbers its places from 0, so a person's home, its record and the land's places are asked for here
import type { Content, Entity, Location, PlaceBook, PlaceNote, RealmId, SimContext, SimState } from '../types';
import { newBook } from '../types';
import { fileAway } from './world/placeSleep';
import { emptyRealm } from './world/realms';

/** The realm of the open land (towns' records and travelling groups are its own). */
export const landRealm = (c: Content): RealmId => Object.keys(c.realms).find((k) => c.realms[k]?.ground === 'surface') ?? 'land';

export const homeRealm = (c: Content, e: Entity): RealmId => e.npc?.realm ?? landRealm(c);

/** A realm's places, the party's own realm or one set aside (none kept here: none). */
export function placesOf(state: SimState, realm: RealmId): readonly Location[] {
  return state.realm === realm ? state.locations : (state.stash[realm]?.locations ?? []);
}

/** A place's record: the land's are in the ledger, a place below keeps its own. */
export function bookAt(state: SimState, c: Content, realm: RealmId, place: number): PlaceBook | undefined {
  return realm === landRealm(c) ? state.ledger?.books[place] : placesOf(state, realm)[place]?.book;
}

/** Whether a place has folk of its own in the party's realm: a town of the land, or a fallen one below with dwellers in it. */
export const livedIn = (state: SimState, c: Content, l: Location): boolean => l.id >= 0 && (state.realm === landRealm(c) ? !!c.sites[l.kind]?.villagers?.length : !!c.sites[l.kind]?.under?.folk);

/** The record of a place of the party's realm, made on first need. */
export function bookHere(state: SimState, c: Content, l: Location): PlaceBook {
  if (state.realm === landRealm(c)) return ((state.ledger ??= { books: {} }).books[l.id] ??= newBook(state.tick));
  return (l.book ??= newBook(state.tick));
}

/** Every record kept in the party's realm, by place. */
export function booksHere(state: SimState, c: Content): [number, PlaceBook][] {
  if (state.realm === landRealm(c)) return Object.entries(state.ledger?.books ?? {}).map(([id, b]) => [Number(id), b]);
  return state.locations.flatMap((l): [number, PlaceBook][] => (l.book ? [[l.id, l.book]] : []));
}

export const homeOf = (state: SimState, c: Content, e: Entity): Location | undefined => (e.npc ? placesOf(state, homeRealm(c, e))[e.npc.locationId] : undefined);

export const homeBook = (state: SimState, c: Content, e: Entity): PlaceBook | undefined => (e.npc ? bookAt(state, c, homeRealm(c, e), e.npc.locationId) : undefined);

/** A note for the record of a person's own place, wherever the party is. */
export function noteHome(ctx: SimContext, e: Entity, n: Omit<PlaceNote, 'place'>): void {
  const { state, content } = ctx;
  if (!e.npc) return;
  const realm = homeRealm(content, e);
  const note = { place: e.npc.locationId, ...n };
  if (state.realm === realm) state.queues.places.push(note);
  else if (realm !== landRealm(content)) {
    const b = bookAt(state, content, realm, e.npc.locationId);
    if (b) (b.waiting ??= []).push(note);
  } else if (state.ledger) (state.ledger.waiting ??= []).push(note);
}

/**
 * The land as its groups and records see it while the party is out of it: its places, people and stores from where they
 * are set aside, notes for its records in `ledger.waiting`. Runs `work` on that; whoever it puts to bed goes into the
 * realm they belong to. False when the land is not kept here (a friend runs it).
 */
export function onLand(ctx: SimContext, work: (land: SimContext) => void): boolean {
  const { state, content } = ctx;
  const realm = landRealm(content);
  const kept = state.stash[realm];
  if (!kept) return false;
  const L = (state.ledger ??= { books: {} });
  const entities = new Map(kept.entities.map((e) => [e.id, e]));
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    if (p) entities.set(id, p);
  }
  const here = emptyRealm(state.tick);
  const asleep = new Map<number, Entity[]>();
  const stash = { ...state.stash, [state.realm]: here };
  delete stash[realm];
  const groups = (kept.groups ??= { list: [], next: 0 });
  work({ ...ctx, state: { ...state, realm, locations: kept.locations, groups, entities, asleep, stash, queues: { ...state.queues, places: (L.waiting ??= []) } } });
  for (const list of asleep.values()) kept.entities.push(...list);
  for (const e of here.entities) fileAway(state, e, content.rules.life.area);
  return true;
}

/** Something laid down where travellers live: about a home of theirs, or on the deck of a craft. It is theirs, and stays. */
export function laidBy(state: SimState, e: Entity): boolean {
  return (e.aboard ?? null) !== null || !!state.homes?.some((h) => h.realm === state.realm && Math.hypot(h.x - e.pos.x, h.y - e.pos.y) < h.radius);
}
