// Town records: applies what happened at the land's places (raids, deaths, the party's deeds) and keeps the records by the clock
import { deedAgainst, pardonOf } from '../guilds';
import type { Entity, Location, PlaceBook, PlaceEvent, PlaceNote, SimContext, SimSystem } from '../../types';
import { keepNews, sway, thingDef, ticksPerHour } from '../../content';
import { makeRng } from '../rng';
import { foodIn, goodsOf, storesOf, wealthOf } from '../stores';
import { forgetKin } from '../tales';
import { BORN, bereave, bereftOf, bondOf, livedIn as housed, related, seatName } from '../kin';
import { keepStores, moveGoods } from './placeGoods';
import { fell } from '../groupClock';
import { bookHere, booksHere, homeBook, livedIn, noteHome } from '../homes';
import { behind } from '../behind';
import { aftermath } from './aftermath';

/**
 * Other systems queue notes (state.queues.places); here each is applied once through its row of content/places.ts.
 * A record is made the first time something happens at a place, so a place nothing touched costs nothing. Upkeep
 * (safety coming back, standing fading, stores kept: placeGoods.ts) runs every `rules.places.every` ticks over the records there
 * are, never per tick. A place below with folk of its own is kept the same way, its record on the place itself (`Location.book`).
 * Host only: records are saved with their realm and never sent to friends.
 */
export const placeSystem: SimSystem = (ctx: SimContext) => {
  const { state, content } = ctx;
  const notes = state.queues.places;
  for (const k of state.queues.kills) handLost(ctx, state.entities.get(k.victim));
  for (const k of state.queues.kills) deathNote(ctx, k.killer, state.entities.get(k.victim));
  for (const ev of ctx.heard) if (ev.type === 'beaten' && ev.raid) defended(ctx, ev.by, ev);
  const book = (id: number): PlaceBook | undefined => {
    const l = state.locations[id];
    return l?.id === id && livedIn(state, content, l) ? bookHere(state, content, l) : undefined;
  };
  aftermath(ctx, book);
  const land = content.realms[state.realm]?.ground === 'surface';
  if (land && state.ledger?.waiting) {
    notes.push(...state.ledger.waiting);
    delete state.ledger.waiting;
  }
  settleNotes(ctx);
  if (state.tick % content.rules.places.every === 0) {
    if (!land) for (const [, b] of booksHere(state, content)) {
      if (b.waiting) notes.push(...b.waiting);
      delete b.waiting;
    }
    upkeep(ctx);
    keepStores(ctx, book);
  }
};

/** Applies every waiting note to its place's record. */
export function settleNotes(ctx: SimContext): void {
  const notes = ctx.state.queues.places;
  for (const n of notes) apply(ctx, n);
  notes.length = 0;
}

function apply(ctx: SimContext, n: PlaceNote): void {
  const { state, content } = ctx;
  const loc = state.locations[n.place];
  const def = content.places[n.what];
  if (!loc || loc.id !== n.place || !def) return;
  // (A place below nobody lives in has nobody to keep a record.)
  if (content.realms[state.realm]?.ground !== 'surface' && !livedIn(state, content, loc)) return;
  const b = bookHere(state, content, loc);
  // A deed heard of (news, a caravan's word) counts once at a place.
  if (n.of !== undefined && def.wanted === undefined && b.log.some((e) => e.what === n.what && e.of === n.of && e.by === n.by)) return;
  if (def.safety) b.safety = clamp(b.safety + def.safety, 0, 1);
  if (def.standing && n.by !== undefined) stand(ctx, b, n.by, def.standing * (n.much ?? 1));
  const kin = n.kin ?? (def.told ? bereftOf(b, n.seat) : undefined);
  if (n.seat !== undefined) {
    if (def.mourned && n.by !== undefined) blame(ctx, b, loc, n.seat, n.by, def.mourned);
    bereave(b, n.seat);
    forgetKin(ctx, n.place, n.seat);
    if (n.seat < BORN && !b.empty.includes(n.seat)) b.empty.push(n.seat);
  }
  if (def.buries && b.dead) b.dead = b.dead.filter((d) => d.name !== n.by);
  if (b.dead && !b.dead.length) delete b.dead;
  if (def.wanted !== undefined && n.by !== undefined) owe(b, n.by, def.wanted ? Math.round((n.fine ?? 0) * (1 - pardonOf(ctx, n.by))) : 0);
  if (def.wanted && n.by !== undefined) deedAgainst(ctx, n.what, n.by);
  if (def.bounty && n.by !== undefined) owe(b, n.by, def.bounty);
  if (n.goods?.length || def.take || def.coin || n.pay) moveGoods(ctx, n, def);
  if (def.sees && n.by !== undefined && (b.cover?.[n.by]?.until ?? 0) <= state.tick) (b.seen ??= {})[n.by] = state.tick;
  if (!def.told) return;
  const day = state.weather.day;
  // The same thing by the same hand on the same day is one memory (a fight of many blows).
  const same = b.log.find((e) => e.what === n.what && e.by === n.by && e.day === day);
  if (same && (same.kin || !kin)) return;
  if (same) return void Object.assign(same, { kin, dead: n.dead ?? n.by });
  // What a quest made of it needs: who raided and how many, where the lost were last.
  b.log.push({ what: n.what, day, ...(n.by === undefined ? {} : { by: n.by }), ...(kin ? { kin, dead: n.dead ?? n.by ?? '' } : {}), ...(n.foe ? { foe: n.foe, n: n.n ?? 1 } : {}), ...(n.band === undefined ? {} : { band: n.band }), ...(n.who === undefined ? {} : { who: n.who, look: n.look ?? '', whom: n.whom ?? '' }), ...(n.who === undefined && n.look ? { look: n.look } : {}), ...(n.got === undefined ? {} : { got: n.got, fear: n.fear ?? '' }), ...(n.at ? { at: n.at, realm: n.realm } : {}), ...(n.of === undefined ? {} : { of: n.of }) });
  const homely = def.homely ? b.log.filter((e) => content.places[e.what]?.homely) : [];
  if (homely.length > 2) b.log.splice(b.log.indexOf(homely[0] as PlaceEvent), 1);
  if (b.log.length > content.rules.places.log) b.log.shift();
}

/** A deed's standing on its doer, and a share on each friend travelling with them (only a player's deeds rub off). */
function stand(ctx: SimContext, b: PlaceBook, by: string, d: number): void {
  const { state, content } = ctx;
  const S = content.rules.places.share;
  b.standing[by] = clamp((b.standing[by] ?? 0) + d, -1, 1);
  const doer = Object.values(state.players).map((id) => state.entities.get(id)).find((e) => e?.player?.name === by);
  if (!doer) return;
  for (const id of Object.values(state.players)) {
    const f = state.entities.get(id);
    const nm = f?.player?.name;
    if (!f || nm === undefined || f === doer || f.dead || Math.hypot(f.pos.x - doer.pos.x, f.pos.y - doer.pos.y) > S.reach) continue;
    b.standing[nm] = clamp((b.standing[nm] ?? 0) + d * S.of, -1, 1);
  }
}

/** What `by` owes this place's watch: more by `fine`, or nothing (paid off, 0). */
function owe(b: PlaceBook, by: string, fine: number): void {
  const w = (b.wanted ??= {});
  if (fine > 0) w[by] = (w[by] ?? 0) + fine;
  else {
    delete w[by];
    delete b.looks?.[by];
    if (b.pointed) b.pointed = b.pointed.filter((n) => n !== by);
    if (!b.pointed?.length) delete b.pointed;
  }
  if (!Object.keys(w).length) delete b.wanted;
}

/** A death with credit: the folk of a place mourn their own (a traveller's killing is the law's: sim/social/law.ts); a raider downed by a traveller near a place is a defence. */
function deathNote(ctx: SimContext, killer: number, v: Entity | undefined): void {
  const { state, content } = ctx;
  if (!v) return;
  const k = state.entities.get(killer);
  const by = k?.player?.name ?? k?.npc?.name ?? (k ? aName(thingDef(content, k.def).name) : undefined);
  if (v.npc && v.faction === content.rules.factions.folk) {
    // (Their seat is emptied by the death's own note: whom they leave is read before that.)
    const kin = bereftOf(homeBook(state, content, v), v.npc.seat);
    if (!k?.player) noteHome(ctx, v, { what: 'killed', dead: v.npc.name, ...(kin ? { kin } : {}), ...(by === undefined ? {} : { by }), ...(k && !k.npc ? { foe: k.def, n: 1 } : {}) });
    return;
  }
  if (v.ai?.band !== undefined && state.groups) fell(ctx, state.groups, v.ai.band, v.id);
  // One that gave up or ran was thanked for already.
  if (v.ai?.raid && !v.ai.beaten) defended(ctx, killer, v.pos);
}

/** A hired hand dead in a traveller's pay, wherever it was: word gets home, their seat stands empty, and folk hold it against who took them. */
function handLost(ctx: SimContext, v: Entity | undefined): void {
  const h = v?.npc?.hired;
  if (!v?.npc || !h) return;
  const by = ctx.state.entities.get(ctx.state.players[h.by] ?? -1)?.player?.name;
  if (by !== undefined) noteHome(ctx, v, { what: 'handLost', by, got: v.npc.name, ...(v.npc.seat === undefined ? {} : { seat: v.npc.seat }) });
}

/** The kin of one lost in a traveller's pay think the worse of that traveller, and know why. */
function blame(ctx: SimContext, b: PlaceBook, loc: Location, seat: number, by: string, much: number): void {
  const { state, content } = ctx;
  const who = Object.values(state.players).map((id) => state.entities.get(id)).find((e) => e?.player?.name === by);
  if (!who) return;
  for (const e of [...state.entities.values(), ...[...state.asleep.values()].flat()]) {
    const s = e.npc?.locationId === loc.id && !e.dead ? e.npc.seat : undefined;
    if (s !== undefined && s !== seat && (related(b, s, seat) || bondOf(b, s, seat)?.wed)) {
      sway(state.factions, content.rules.people.remember, e, who, -much);
      keepNews(content, e, { did: 'lostHand', doer: who.id, doerName: by, whom: BORN + seat, whomName: seatName(content, loc, b, seat), whomSide: content.rules.factions.folk, place: loc.name, day: state.weather.day });
    }
  }
}

/** A raider dealt with at a place by the party or someone in its pay: the place thanks the traveller behind it. */
function defended(ctx: SimContext, who: number, at: { x: number; y: number }): void {
  const { state, content } = ctx;
  const by = behind(ctx, who)?.player?.name;
  if (by === undefined) return;
  const R = content.rules.places;
  const near = state.locations.find((l) => Math.hypot(l.pos.x - at.x, l.pos.y - at.y) < l.radius + R.reach && livedIn(state, content, l));
  if (near) state.queues.places.push({ place: near.id, what: 'defended', by });
}

/** Quiet time: safety comes back and the party's name here fades toward nothing, by the days gone since the last look. */
function upkeep(ctx: SimContext): void {
  const { state, content } = ctx;
  const R = content.rules.places;
  const perDay = ticksPerHour(content) * 24;
  for (const [id, b] of booksHere(state, content)) {
    const days = (state.tick - b.kept) / perDay;
    b.kept = state.tick;
    if (days <= 0) continue;
    b.safety = Math.min(1, b.safety + R.calm * days);
    for (const [nm, v] of Object.entries(b.standing)) {
      const left = v > 0 ? Math.max(0, v - R.forget * days) : Math.min(0, v + R.forget * days);
      if (left) b.standing[nm] = left;
      else delete b.standing[nm];
    }
    // Newcomers come to a hurting place too, only fewer: as many as it feels safe below `settle.safety`, and more where times are good; few where the larder is bare.
    if (b.empty.length) settle(ctx, id, b, days * Math.min(1, b.safety / R.settle.safety) * clamp(wealthOf(state, content, id), R.wealth[0], R.wealth[1]) * (foodIn(content, goodsOf(state, content, id, true)) || !storesOf(state, content, id).length ? 1 : 0.2));
  }
}

/** A safe place takes in a newcomer to an empty seat now and then: remade from the seed with a name of their own as the party comes near. */
function settle(ctx: SimContext, id: number, b: PlaceBook, days: number): void {
  const { state, content } = ctx;
  const loc = state.locations[id];
  if (!loc || loc.id !== id) return;
  const r = makeRng({ rng: (state.seed ^ Math.imul(id + 1, 0x2c1b3c6d) ^ state.tick) | 0 });
  const S = content.rules.places.settle;
  if (!r.chance(Math.min(1, S.perDay * (1 + S.each * (b.empty.length - 1)) * days))) return;
  // An empty house to come to (kin of the dead may still live in theirs; one whose door is known is filled by sim/families.ts).
  const seat = b.empty.find((q) => !b.houses?.[q] && !housed(b, q));
  if (seat === undefined) return;
  b.empty.splice(b.empty.indexOf(seat), 1);
  (loc.kin ??= {})[seat] = (loc.kin[seat] ?? 0) + 1;
  (loc.dropped ??= []).push(seat);
  state.queues.places.push({ place: id, what: 'settled' });
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const aName = (n: string): string => `${/^[aeiou]/i.test(n) ? 'an' : 'a'} ${n.toLowerCase()}`;
