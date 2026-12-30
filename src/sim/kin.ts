// Who is whose in a place: family names, sweethearts, parents and whose house each lives in, kept in the place's record by seat
import type { Bereft, Content, Entity, Kin, Location, PlaceBook, SimContext, SimState } from '../types';
import { composeName, dayPart, isYoung, ticksPerHour } from '../content';
import { homeBook } from './homes';
import { makeRng } from './rng';

/** Seats from here on are people born in the place (below it: the seats its houses came with). */
export const BORN = 100_000;

export const kinOf = (state: SimState, c: Content, e: Entity): Kin | undefined => (e.npc?.seat === undefined ? undefined : homeBook(state, c, e)?.kin?.[e.npc.seat]);

/** The seat whose house a seat's holder lives in. */
export const houseOf = (b: PlaceBook | undefined, seat: number): number => b?.kin?.[seat]?.home ?? seat;

/** Whether anyone living has this seat's house for a home. */
export function livedIn(b: PlaceBook, house: number): boolean {
  if (house < BORN && !b.empty.includes(house) && houseOf(b, house) === house) return true;
  for (const k of Object.values(b.kin ?? {})) if (k.home === house) return true;
  return false;
}

export function headsIn(b: PlaceBook, house: number): number {
  let n = house < BORN && !b.empty.includes(house) && houseOf(b, house) === house ? 1 : 0;
  for (const [s, k] of Object.entries(b.kin ?? {})) if (k.home === house && Number(s) !== house) n++;
  return n;
}

/** The parts of the name a seat's holder has from the seed (`gen` newcomers have held it before). */
function seedName(c: Content, loc: Location, seat: number): Record<string, string> {
  const gen = loc.kin?.[seat] ?? 0;
  return composeName(c.nameStyles[c.sites[loc.kind]?.folk ?? 'folk'], (list, slot) => list[(loc.id * 7 + seat * 3 + Math.max(0, slot) * 13 + gen * 17) % list.length]).words;
}

export function seatName(c: Content, loc: Location, b: PlaceBook | undefined, seat: number): string {
  const k = b?.kin?.[seat];
  const w = seedName(c, loc, seat);
  return `${k?.given ?? w['given'] ?? 'Nell'} ${k?.family ?? w['family'] ?? ''}`.trim();
}

export const familyName = (name: string): string => name.slice(name.lastIndexOf(' ') + 1);
export const givenName = (name: string): string => name.split(' ')[0] ?? name;

export function newGiven(c: Content, loc: Location, roll: number): string {
  const list = c.nameStyles[c.sites[loc.kind]?.folk ?? 'folk']?.parts['given'] ?? ['Nell'];
  return list[Math.floor(roll * list.length)] ?? 'Nell';
}

/** Share a parent, or one is the other's parent. */
export function related(b: PlaceBook, a: number, z: number): boolean {
  const [ka, kz] = [b.kin?.[a], b.kin?.[z]];
  return !!ka?.of?.includes(z) || !!kz?.of?.includes(a) || !!ka?.of?.some((p) => kz?.of?.includes(p));
}

/** How far two people have come: 0 nothing, up to 1; `wed`. */
export function bondOf(b: PlaceBook | undefined, a: number | undefined, z: number | undefined): Kin['fond'] | undefined {
  const f = a === undefined ? undefined : b?.kin?.[a]?.fond;
  return f && f.seat === z ? f : undefined;
}

export function setBond(b: PlaceBook, a: number, z: number, n: number, wed = false): void {
  const kin = (b.kin ??= {});
  for (const [x, y] of [[a, z], [z, a]] as const) {
    const k = (kin[x] ??= {});
    if (n <= 0) delete k.fond;
    else k.fond = { seat: y, n: Math.min(1, n), ...(wed ? { wed: true as const } : {}) };
  }
}

/**
 * The families a place already has when it is first seen, from its seed: couples sharing a name and a house (the other's
 * stands empty), children of every age, and others part way to it. `houses` are the seats of its dwellings, in order.
 */
export function foundFamilies(ctx: SimContext, loc: Location, b: PlaceBook, houses: readonly HouseSpot[]): void {
  if (b.kin) return;
  const { state, content } = ctx;
  const F = content.rules.family;
  const kin: Record<number, Kin> = (b.kin = {});
  const r = makeRng({ rng: (state.seed ^ Math.imul(loc.id + 1, 0x3c6ef372)) | 0 });
  const grown = F.grown * ticksPerHour(content) * 24;
  let single: number | undefined;
  for (let i = 0; i < houses.length; i++) {
    const [h, next] = [houses[i], houses[i + 1]];
    if (h && next && r.chance(F.found.wed)) {
      const [i2, family] = [i + 1, familyName(seatName(content, loc, b, i))];
      setBond(b, i, i2, 1, true);
      kin[i2] = { ...kin[i2], family, home: i };
      (b.houses ??= {})[i2] = next;
      const most = Math.min(F.found.children, Math.floor(roomOf(h, F.space)) - 2);
      for (let n = r.int(Math.max(0, most) + 1); n > 0; n--) {
        kin[newSeat(b)] = { given: newGiven(content, loc, r.next()), family, home: i, of: [i, i2], born: Math.round(state.tick - r.next() * grown * 0.95) };
      }
      i++;
      continue;
    }
    if (single !== undefined && r.chance(F.found.court)) {
      setBond(b, single, i, r.range(F.spark, 0.8));
      single = undefined;
    } else single = i;
  }
}

export type HouseSpot = NonNullable<PlaceBook['houses']>[number];

/** How many a house has room for. */
export function roomOf(h: Pick<HouseSpot, 'door'>, space: number): number {
  const q = h.door?.room;
  return q ? ((q.x1 - q.x0 + 1) * (q.y1 - q.y0 + 1)) / space / (h.door?.shared ?? 1) : 0;
}

export function newSeat(b: PlaceBook): number {
  b.births = (b.births ?? 0) + 1;
  return BORN + b.births;
}

/** Those a seat's holder leaves behind, and what each loses in them. */
export function bereftOf(b: PlaceBook | undefined, seat: number | undefined): Bereft | undefined {
  if (!b?.kin || seat === undefined) return undefined;
  const out: Record<number, Bereft[number]> = {};
  const dead = b.kin[seat];
  for (const [key, k] of Object.entries(b.kin)) {
    const s = Number(key);
    if (s === seat) continue;
    if (k.fond?.seat === seat && k.fond.wed) out[s] = 'wed';
    else if (dead?.of?.includes(s)) out[s] = 'child';
    else if (k.of?.includes(seat)) out[s] = 'parent';
    else if (related(b, s, seat)) out[s] = 'sibling';
  }
  return Object.keys(out).length ? out : undefined;
}

/** Someone's seat is given up (dead or lost): whoever they were with is alone again. */
export function bereave(b: PlaceBook, seat: number): void {
  const f = b.kin?.[seat]?.fond;
  if (f && b.kin?.[f.seat]?.fond?.seat === seat) {
    const k = b.kin[f.seat] as Kin;
    delete k.fond;
    delete k.due;
  }
  if (b.kin) delete b.kin[seat];
}

// Who holds which seat among those in the world now, looked over once a second.
const index = new WeakMap<SimState, { tick: number; by: Map<string, Entity> }>();
export function atSeat(state: SimState, of: Entity, seat: number | undefined): Entity | undefined {
  if (seat === undefined || !of.npc) return undefined;
  let ix = index.get(state);
  if (!ix || state.tick - ix.tick >= 20 || state.tick < ix.tick) {
    const by = new Map<string, Entity>();
    for (const e of state.entities.values()) if (e.npc?.seat !== undefined && !e.dead) by.set(`${e.npc.realm ?? ''}:${e.npc.locationId}:${e.npc.seat}`, e);
    index.set(state, (ix = { tick: state.tick, by }));
  }
  const e = ix.by.get(`${of.npc.realm ?? ''}:${of.npc.locationId}:${seat}`);
  return e && !e.dead && state.entities.get(e.id) === e ? e : undefined;
}

/**
 * Whom someone goes about with: a child its parent (the older ones play on their own of an afternoon), and of an evening
 * one of two sweethearts, or of a couple, the other. None if that one is away, far off or on the road.
 */
export function companion(ctx: SimContext, e: Entity): Entity | undefined {
  const { state, content } = ctx;
  const seat = e.npc?.seat;
  const k = seat === undefined || e.errand ? undefined : kinOf(state, content, e);
  if (!k || seat === undefined) return undefined;
  const F = content.rules.family;
  const part = dayPart(content.rules.day, state.weather);
  const by = (s: number | undefined): Entity | undefined => {
    const o = atSeat(state, e, s);
    return o && o.site !== undefined && !o.errand && !o.ai?.raid && Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) < F.reach ? o : undefined;
  };
  if (isYoung(e)) {
    if (part === 'night' || (part === 'afternoon' && state.tick - (e.npc?.born ?? 0) > F.grown * ticksPerHour(content) * 24 * F.clings)) return undefined;
    const [a, z] = k.of ?? [];
    return seat % 2 ? (by(a) ?? by(z)) : (by(z) ?? by(a));
  }
  return part === 'evening' && k.fond && k.fond.seat < seat ? by(k.fond.seat) : undefined;
}
