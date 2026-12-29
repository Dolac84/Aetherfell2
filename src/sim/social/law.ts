// The law in the land's places: what a town's folk see anyone do to it (kill, take, break, burn, trespass), that town judges from a data row, and its watch comes
import { openGrave } from '../graves';
import { markScore } from '../scoreMarks';
import type { Content, CrimeDef, DialogueOption, Entity, LawSignal, Location, PlaceBook, SimContext, SimState } from '../../types';
import { GROUND_Z, addItem, bagOf, countItem, removeItem, standingOf } from '../../types';
import { fillText, hash3, isMute, itemDef, sway, thingDef, wardOf } from '../../content';
import { seenBy } from '../witness';
import { ownerOf } from '../whose';
import { hideTale } from '../tales';
import { breakPeace, sheltered, wardWays } from '../wards';
import { knowFace, knownTo, noteLook, takenFor } from '../looks';

type Spot = { x: number; y: number; z: number };
import { byIt, deed, remember } from './news';
import { bookHere, booksHere, homeBook, homeOf, landRealm, livedIn } from '../homes';

/**
 * What is a place's is its own (`site` on a thing, sim/whose.ts for its fields and buildings): anyone not of that place
 * killing one of its folk, taking its things, breaking or burning its property or lying in its beds is a deed of
 * `rules.law.crimes` (one row per deed, by what the law hears: `on`) if one of its people sees it (sim/witness.ts). Seen,
 * the witness cries out and remembers it (news, which spreads). A traveller's deed is noted (content/places.ts: standing
 * and what is owed its watch) and its watch near by come to them (sim/ai/watch.ts `arrest`): pay, or fight them; anyone
 * else's turns the watch on them. Its own folk (while on its side), its watch and open foes (raiders) are not judged. Only that place judges;
 * other places hear of it by news (sim/social/news.ts) and by caravans (sim/places/bands.ts). Rare events and a look every
 * `rules.law.every` ticks at the few books that are owed: nothing per tick.
 */
export function lawStep(ctx: SimContext): void {
  const { state, content } = ctx;
  const folk = content.rules.factions.folk;
  for (const k of state.queues.kills) {
    if (k.burnt && !byIt(ctx, k)) continue;
    const v = state.entities.get(k.victim);
    if (v?.npc && v.faction === folk) wrong(ctx, k.killer, 'kill', v.npc.locationId, v, 0, v);
    else if (v && !v.actor && v.site !== undefined) wrong(ctx, k.killer, 'break', v.site, v, 0);
  }
  for (const ev of ctx.heard) {
    const v = ev.type === 'hit' && !ev.blocked && !ev.parried ? state.entities.get(ev.target) : undefined;
    // A hand in your purse is the first blow: what you do about it is an answer.
    if (ev.type === 'filched') blow(ctx, ev.entity, ev.player);
    if (ev.type === 'hit' && !ev.blocked) blow(ctx, ev.source, ev.target);
    if (ev.type === 'hit' && v?.npc && !v.dead && v.faction === folk) wrong(ctx, ev.source, 'hurt', v.npc.locationId, v, 0, v);
    else if (ev.type === 'took') wrong(ctx, ev.entity, 'take', ev.place, ev, (itemDef(content, ev.item)?.value ?? 0) * ev.count);
    else if (ev.type === 'tied') {
      if (ev.loose && ev.place !== undefined) wrong(ctx, ev.by, 'free', ev.place, ev, 0);
    } else if (ev.type === 'castOff') {
      if (ev.place !== undefined) wrong(ctx, ev.entity, 'take', ev.place, ev, ev.worth);
    } else if (ev.type === 'used') wrong(ctx, ev.entity, 'use', ev.place, ev, 0);
    else if ((ev.type === 'tileBroken' || ev.type === 'ignited') && ev.by !== undefined) {
      const z = ev.z ?? GROUND_Z;
      const tile = ev.type === 'tileBroken' ? ev.tile : (ctx.matter.info(ev.x, ev.y, z)?.code ?? -1);
      const dug = ev.type === 'tileBroken' && content.tiles[ev.tile]?.epitaph ? openGrave(ctx, ev.x, ev.y) : undefined;
      if (dug !== undefined) {
        wrong(ctx, ev.by, 'dig', dug, { x: ev.x + 0.5, y: ev.y + 0.5, z: ctx.tiles.ground(ev.x + 0.5, ev.y + 0.5) }, 0);
        continue;
      }
      const place = ownerOf(ctx, ev.x, ev.y, z, tile);
      // A crop cut is goods taken, not a wall broken.
      const crop = ev.type === 'tileBroken' && content.tiles[ev.tile]?.sown !== undefined;
      if (place >= 0) wrong(ctx, ev.by, ev.type === 'ignited' ? 'burn' : crop ? 'take' : 'break', place, { x: ev.x + 0.5, y: ev.y + 0.5, z: z === GROUND_Z ? ctx.tiles.ground(ev.x + 0.5, ev.y + 0.5) : z }, 0);
    }
  }
  if (state.tick % content.rules.law.every === 0) callWatch(ctx);
}

/** What the law calls it, by whom it was done to (a deed to one the place cherishes has its own row). */
export function crimeOf(c: Content, on: LawSignal, whom?: Entity): string | undefined {
  const dear = !!whom && !!thingDef(c, whom.def).cherished;
  return Object.keys(c.rules.law.crimes).find((k) => c.rules.law.crimes[k]?.on === on && !!c.rules.law.crimes[k].cherished === dear);
}

/** Between any two: who struck the first blow of it, and when the last fell. */
const FIRST = new WeakMap<SimState, Map<string, { by: number; at: number }>>();
const pair = (a: number, b: number): string => `${Math.min(a, b)}:${Math.max(a, b)}`;

function blow(ctx: SimContext, by: number, to: number): void {
  const { state } = ctx;
  const from = state.entities.get(by)?.thrownBy ?? by;
  if (from === to || !state.entities.get(from)?.actor || !state.entities.get(to)?.actor) return;
  const gap = ctx.content.rules.law.answer * 20;
  let first = FIRST.get(state);
  if (!first) FIRST.set(state, (first = new Map()));
  if (first.size > 300) for (const [k, f] of first) if (state.tick - f.at > gap) first.delete(k);
  const f = first.get(pair(from, to));
  first.set(pair(from, to), { by: f && state.tick - f.at <= gap ? f.by : from, at: state.tick });
}

/** Did they strike the doer first? */
const answered = (ctx: SimContext, doer: Entity, whom: Entity): boolean => {
  const f = FIRST.get(ctx.state)?.get(pair(doer.id, whom.id));
  return !!f && f.by === whom.id;
};

/** Who did it (a thrown thing's thrower), if they are someone the place's law judges for it. */
function wrong(ctx: SimContext, by: number, on: LawSignal, place: number, at: Spot | Entity, worth: number, whom?: Entity): void {
  const { state, content } = ctx;
  const L = content.rules.law;
  const hand = state.entities.get(by);
  const doer = hand?.thrownBy != null ? state.entities.get(hand.thrownBy) : hand;
  if (!doer?.actor || doer.dead || doer === whom || !lived(ctx, place)) return;
  if (doer.player && (on === 'hurt' || on === 'kill') && !(whom && answered(ctx, doer, whom))) breakPeace(ctx, doer);
  if (!doer.player) {
    const folk = content.rules.factions.folk;
    if (!thingDef(content, doer.def).talk || (doer.npc?.locationId === place && doer.faction === folk) || L.watch.includes(doer.npc?.role ?? '')) return;
    if (doer.faction !== folk && (state.factions[folk]?.[doer.faction] ?? 0) < 0) return;
  }
  if (on === 'hurt' && whom && (answered(ctx, doer, whom) || ctx.query.near(whom.pos.x, whom.pos.y, L.melee).some((o) => o.ai?.raid && !o.dead))) return;
  // Whoever comes at you may be hit back.
  if (on === 'hurt' && whom?.ai && (whom.ai.target === doer.id && (whom.ai.doing === 'hunt' || whom.ai.doing === 'defend'))) return;
  const did = crimeOf(content, on, whom);
  const row = did ? L.crimes[did] : undefined;
  if (!did || !row) return;
  judge(ctx, doer, did, row, place, at, row.worth ? Math.max(L.least, Math.round(worth * row.worth)) : (row.fine ?? 0));
}

/** The last time each doer was judged for each deed at each place (a spree is one cry, one note). */
const SPREE = new WeakMap<SimState, Map<string, number>>();

/** A deed done at a place: seen, it is that place's to judge; unseen, only what the row says (a body found). */
function judge(ctx: SimContext, doer: Entity, did: string, row: CrimeDef, place: number, at: Spot | Entity, fine: number): void {
  const { state, content } = ctx;
  const T = content.talk.law;
  const spot = 'pos' in at ? { x: at.pos.x, y: at.pos.y, z: at.z } : at;
  // The one it was done to can tell who did it, if nobody else saw.
  const victim = 'pos' in at ? at : undefined;
  const w = seenBy(ctx, spot.x, spot.y, spot.z, doer, content.rules.factions.folk, victim) ?? (victim?.dead || (victim && isMute(content, victim.status)) ? undefined : victim);
  const name = doer.player?.name;
  const loc = state.locations[place];
  const guarded = watched(ctx, loc);
  if (!w) {
    if (row.unseen) state.queues.places.push({ place, what: row.unseen });
    if (row.unseen && victim) hideTale(ctx, victim.id);
    if (row.unseen && doer.player) ctx.emit({ type: 'notice', player: doer.id, text: T.unseen });
    return;
  }
  // Where the watch is no friend of theirs, a small wrong to somebody else is nobody's business.
  if (doer.player && row.petty && w !== victim && hash3(Math.floor(state.tick / content.rules.law.hush), w.id, 95, state.seed) < (wardOf(content, w)?.hush ?? 0)) {
    ctx.emit({ type: 'say', speaker: w.id, text: T.blind[w.id % T.blind.length] ?? '' });
    return;
  }
  let sprees = SPREE.get(state);
  if (!sprees) SPREE.set(state, (sprees = new Map()));
  const key = `${doer.id}:${did}:${place}`;
  const again = state.tick - (sprees.get(key) ?? -Infinity) < content.rules.law.hush;
  sprees.set(key, state.tick);
  const whom = 'pos' in at ? at : w;
  if (!again) {
    remember(ctx, w, deed(ctx, did, doer, whom));
    if (content.scores.deeds[did]) markScore(ctx, w, doer, content.scores.deeds[did]);
    const cry = (guarded ? T.cry[did] : T.lone[did]) ?? [];
    if (cry.length && w !== victim) ctx.emit({ type: 'say', speaker: w.id, text: cry[ctx.rng.int(cry.length)] ?? '' });
    if (row.journal) ctx.emit({ type: 'journal', text: T.seen });
  }
  if (name === undefined) {
    if (loc) turnWatch(ctx, loc, doer, w, row.cherished);
    return;
  }
  state.queues.places.push({ place, what: again ? content.rules.law.again : row.record, by: name, fine: guarded ? fine : 0, of: whom.id, look: loc ? noteLook(ctx, bookHere(state, content, loc), doer).words : undefined });
  knowFace(w, doer);
  if (victim) knowFace(victim, doer);
  // Nobody to fetch and no fine to pay: blood is answered by everyone near.
  if (loc && !guarded) {
    if (row.on === 'kill' || row.cherished) turnWatch(ctx, loc, doer, w, true);
  } else if (loc) summon(ctx, loc, doer);
}

/** Someone who is not a traveller has no slate to pay: the witness and the place's watch near by (`all`: everyone of it) turn on them. */
function turnWatch(ctx: SimContext, loc: Location, doer: Entity, w: Entity, all = false): void {
  const { state, content } = ctx;
  const R = content.rules.people.remember;
  sway(state.factions, R, w, doer, -1);
  for (const g of ctx.query.near(doer.pos.x, doer.pos.y, content.rules.law.call)) {
    if (!g.ai || g.dead || g.npc?.locationId !== loc.id || (!all && !content.rules.law.watch.includes(g.npc.role))) continue;
    sway(state.factions, R, g, doer, -2);
    g.ai.think = 0;
  }
}

/** The few places that are owed: each one's watch near a traveller who owes it come to them. */
function callWatch(ctx: SimContext): void {
  const { state, content } = ctx;
  for (const [id, b] of booksHere(state, content)) {
    if (!b.wanted) continue;
    const loc = state.locations[id];
    if (!loc || loc.id !== id) continue;
    for (const pid of Object.values(state.players)) {
      const p = state.entities.get(pid);
      if (!p?.player) continue;
      const own = b.wanted[p.player.name];
      const as = own ? undefined : takenFor(ctx, b, p);
      if (!(own ?? b.wanted[as ?? '']) || Math.hypot(p.pos.x - loc.pos.x, p.pos.y - loc.pos.y) > loc.radius + content.rules.law.call) continue;
      // Paid this tick: the ledger hears of it only when the place queue runs.
      if (state.queues.places.some((q) => q.what === 'paid' && q.place === loc.id && q.by === (as ?? p.player?.name))) continue;
      summon(ctx, loc, p, as);
    }
  }
}

/** Every guard of the place within `call` metres of the traveller who would know them (by face, or by the look they were told of) sets out to stop them; one still on the way who no longer would gives up. `as`: whom they are taken for. */
function summon(ctx: SimContext, loc: Location, p: Entity, as?: string): void {
  const { state, content } = ctx;
  const L = content.rules.law;
  if (sheltered(content, p)) return;
  for (const g of ctx.query.near(p.pos.x, p.pos.y, L.call)) {
    const ai = g.ai;
    if (!ai || g.dead || g.npc?.locationId !== loc.id || !L.watch.includes(g.npc.role)) continue;
    const known = as !== undefined || knownTo(ctx, g, p);
    if (!known && ai.arrest?.who === p.id && !ai.arrest.said && !ai.arrest.order) delete ai.arrest;
    if (!known || ai.arrest?.who === p.id || (ai.feels?.[p.id] ?? 0) < -0.5) continue;
    ai.arrest = { who: p.id, until: state.tick + Math.round(L.wait * 20), ...(as === undefined ? {} : { as }) };
    ai.think = 0;
  }
}

/** What a traveller owes a place's watch, if anything. */
function owed(ctx: SimContext, place: number, name: string): number | undefined {
  return (ctx.state.locations[place] && bookHere(ctx.state, ctx.content, ctx.state.locations[place]).wanted?.[name]);
}

/** A lived-in place (one with folk of its own), whose things and folk the law keeps. */
function lived(ctx: SimContext, place: number): boolean {
  const loc = ctx.state.locations[place];
  return !!loc && loc.id === place && livedIn(ctx.state, ctx.content, loc);
}

/** Whether a place has a watch to call: below the land its folk have only each other. */
const watched = (ctx: SimContext, loc: Location | undefined): boolean => ctx.state.realm === landRealm(ctx.content) || !!ctx.content.sites[loc?.kind ?? '']?.under?.folk?.roles.some((r) => ctx.content.rules.law.watch.includes(r));

function bookOf(ctx: SimContext, npc: Entity): PlaceBook | undefined {
  return homeBook(ctx.state, ctx.content, npc);
}

/** Folk of a place that thinks this badly of the party will not talk: what they say instead. Its watch still takes what is owed. */
export function shunned(ctx: SimContext, npc: Entity, pl: Entity): string | null {
  const b = bookOf(ctx, npc);
  if (watchOwed(ctx, npc, pl) || !knownTo(ctx, npc, pl)) return null;
  const lines = npc.npc?.realm ? ctx.content.talk.law.shunLone : ctx.content.talk.law.shun;
  return standingOf(b, pl.player?.name) <= ctx.content.rules.law.shun ? (lines[npc.id % lines.length] ?? null) : null;
}

/** A guard reminds whoever owes their watch. */
export function oweWords(ctx: SimContext, npc: Entity, pl: Entity): string {
  const fine = watchOwed(ctx, npc, pl);
  return fine ? fillText(ctx.content.talk.law.owe, { fine }) : '';
}

/** What a guard would have of this traveller: their own fine if they are known for it, else that of whoever they are taken for. */
function watchOwed(ctx: SimContext, npc: Entity, pl: Entity): number {
  return slateOf(ctx, npc, pl)?.fine ?? 0;
}

/** Whose slate a guard holds a traveller to, and what is on it now. `owned`: the traveller owns up to it, known or not. */
export function slateOf(ctx: SimContext, npc: Entity, pl: Entity, owned = false): { name: string; fine: number } | undefined {
  if (!npc.npc || !pl.player || !ctx.content.rules.law.watch.includes(npc.npc.role)) return undefined;
  const b = bookOf(ctx, npc);
  const own = b?.wanted?.[pl.player.name];
  if (own) return owned || knownTo(ctx, npc, pl) ? { name: pl.player.name, fine: own } : undefined;
  const as = (npc.ai?.arrest?.who === pl.id ? npc.ai.arrest.as : undefined) ?? takenFor(ctx, b, pl);
  return as === undefined ? undefined : { name: as, fine: b?.wanted?.[as] ?? 0 };
}

export function lawOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const T = ctx.content.talk.law;
  const fine = watchOwed(ctx, npc, pl);
  const owns = fine ? undefined : slateOf(ctx, npc, pl, true);
  const out: DialogueOption[] = fine ? [{ label: fillText(T.pay, { fine }), action: 'payFine' }] : owns ? [{ label: fillText(T.own, { fine: owns.fine }), action: 'payFine' }] : [];
  if (turnsOut(ctx, npc, pl)) out.push({ label: fillText(T.leave, { fee: ctx.content.rules.law.grounds.leave }), action: 'leave' });
  for (const f of wantedFriends(ctx, npc, pl)) {
    const owes = owedBy(ctx, npc, f);
    out.push({ label: fillText(T.payFor, { who: f.player?.name ?? '', fine: owes }), action: 'payFor', arg: f.player?.name }, { label: fillText(T.point, { who: f.player?.name ?? '' }), action: 'pointOut', arg: f.player?.name });
  }
  return out;
}

/** Is this one of the watch, before a traveller with no business where they stand? */
const turnsOut = (ctx: SimContext, npc: Entity, pl: Entity): boolean => !!pl.player?.ward?.barred && npc.npc?.locationId === pl.player.ward.place && !npc.npc.realm && ctx.content.rules.law.watch.includes(npc.npc.role);

/** Silver in a guard's own hand, and they never saw you: a day's leave of the private ground you stand on. */
export function buyLeave(ctx: SimContext, npc: Entity, pl: Entity): string {
  const T = ctx.content.talk.law;
  const coin = ctx.content.rules.currency;
  const fee = ctx.content.rules.law.grounds.leave;
  const ward = pl.player?.ward;
  if (!ward || !pl.player || !turnsOut(ctx, npc, pl)) return '';
  if (countItem(bagOf(pl), coin) < fee) return T.broke;
  removeItem(bagOf(pl), coin, fee);
  addItem(bagOf(npc), coin, fee);
  pl.player.leave = { place: ward.place, ward: ward.name, day: ctx.state.weather.day };
  delete ward.barred;
  for (const g of ctx.query.near(pl.pos.x, pl.pos.y, ctx.content.rules.law.call)) if (g.ai?.arrest?.who === pl.id && g.ai.arrest.order === 'grounds') delete g.ai.arrest;
  return T.left;
}

/** Someone who lives on private ground, or keeps it, has a stranger there turned out by the nearest of the watch (sim/ai/watch.ts `arrest`): true once one is on the way. */
export function turnOut(ctx: SimContext, e: Entity, p: Entity): boolean {
  const { state, content } = ctx;
  const L = content.rules.law;
  const ward = p.player?.ward;
  if (!ward?.barred || e.npc?.locationId !== ward.place || e.npc.realm || (e.npc.ward !== ward.name && !L.watch.includes(e.npc.role))) return false;
  if (!p.player || owed(ctx, ward.place, p.player.name)) return false;
  const watch = ctx.query.near(p.pos.x, p.pos.y, L.call).filter((g) => g.ai && !g.dead && !g.ai.asleep && g.npc?.locationId === ward.place && L.watch.includes(g.npc.role));
  if (watch.some((g) => g.ai?.arrest?.who === p.id)) return false;
  const d = (g: Entity): number => Math.hypot(g.pos.x - p.pos.x, g.pos.y - p.pos.y);
  const g = watch.filter((o) => !o.ai?.arrest).sort((a, b) => d(a) - d(b) || a.id - b.id)[0];
  if (!g?.ai) return false;
  g.ai.arrest = { who: p.id, fine: wardWays(content, p)?.keep?.fine ?? 0, until: state.tick + Math.round((L.grounds.wait + d(g) / 3) * 20), order: 'grounds' };
  g.ai.think = 0;
  return true;
}

/** The other players who owe this guard's watch, within its place's reach (talk to the watch about them). */
function wantedFriends(ctx: SimContext, npc: Entity, pl: Entity): Entity[] {
  const { state, content } = ctx;
  const loc = homeOf(state, content, npc);
  if (!loc || !npc.npc || !content.rules.law.watch.includes(npc.npc.role)) return [];
  const out: Entity[] = [];
  for (const id of Object.values(state.players)) {
    const f = state.entities.get(id);
    if (!f?.player || f === pl || f.dead || !owedBy(ctx, npc, f)) continue;
    if (Math.hypot(f.pos.x - loc.pos.x, f.pos.y - loc.pos.y) <= loc.radius + content.rules.places.reach) out.push(f);
  }
  return out;
}

function owedBy(ctx: SimContext, npc: Entity, f: Entity): number {
  return f.player ? (bookOf(ctx, npc)?.wanted?.[f.player.name] ?? 0) : 0;
}

/** Paying a friend's fine (`payFor`) squares their slate as if they had paid, and the town thinks better of you; pointing them out (`pointOut`) sends this guard and the watch near them after them. */
export function forFriend(ctx: SimContext, npc: Entity, pl: Entity, action: 'payFor' | 'pointOut', who: string | undefined): string {
  const T = ctx.content.talk.law;
  const f = wantedFriends(ctx, npc, pl).find((e) => e.player?.name === who);
  const loc = homeOf(ctx.state, ctx.content, npc);
  if (!f || !loc || !npc.npc || !pl.player || who === undefined) return '';
  const fine = owedBy(ctx, npc, f);
  if (action === 'payFor') {
    if (!payOff(ctx, npc.npc.locationId, pl, who, fine)) return T.broke;
    ctx.state.queues.places.push({ place: loc.id, what: 'paidFor', by: pl.player.name });
    return fillText(T.paidFor, { who });
  }
  const b = bookOf(ctx, npc);
  const known = !!b?.pointed?.includes(who);
  if (b && !known) {
    (b.pointed ??= []).push(who);
    ctx.state.queues.places.push({ place: loc.id, what: 'pointed', by: pl.player.name });
  }
  for (const g of ctx.query.near(f.pos.x, f.pos.y, ctx.content.rules.law.call)) if (g.npc?.locationId === loc.id && ctx.content.rules.law.watch.includes(g.npc.role)) knowFace(g, f);
  if (npc.ai && npc.ai.arrest?.who !== f.id) [npc.ai.arrest, npc.ai.think] = [{ who: f.id, until: ctx.state.tick + Math.round(ctx.content.rules.law.wait * 20) }, 0];
  summon(ctx, loc, f);
  return fillText(known ? T.known : T.pointed, { who });
}

/** Paying the watch what is owed: silver into the place's purse, the slate wiped, and its guards stand down. */
export function payFine(ctx: SimContext, npc: Entity, pl: Entity): string {
  const T = ctx.content.talk.law;
  const slate = slateOf(ctx, npc, pl, true);
  if (!slate || !npc.npc) return '';
  return payOff(ctx, npc.npc.locationId, pl, slate.name, slate.fine) ? T.paid : T.broke;
}

/** `payer`'s silver into the place's purse for what `owes` owes: their slate wiped, and the guards after them (near them and the payer) stand down. */
function payOff(ctx: SimContext, place: number, payer: Entity, name: string, fine: number): boolean {
  const coin = ctx.content.rules.currency;
  if (countItem(bagOf(payer), coin) < fine) return false;
  removeItem(bagOf(payer), coin, fine);
  ctx.state.queues.places.push({ place, what: 'paid', by: name, pay: fine });
  const owes = Object.values(ctx.state.players).map((id) => ctx.state.entities.get(id)).find((e) => e?.player?.name === name);
  const near = new Set([...(owes ? ctx.query.near(owes.pos.x, owes.pos.y, ctx.content.rules.law.call) : []), ...ctx.query.near(payer.pos.x, payer.pos.y, ctx.content.rules.law.call)]);
  for (const g of near) {
    if (g.npc?.locationId !== place || !g.ai) continue;
    for (const o of [owes, payer]) {
      if (!o || (o === payer && o !== owes && g.ai.arrest?.as !== name)) continue;
      if (g.ai.arrest?.who === o.id) delete g.ai.arrest;
      if (g.ai.feels && (g.ai.feels[o.id] ?? 0) < 0) delete g.ai.feels[o.id];
    }
  }
  return true;
}

