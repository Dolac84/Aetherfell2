// Whose this was, face to face: kin know a dead one's gear on you (or on a neighbour), its thieves want it back, and it can be given back, sold back or laid on a grave (content/tales.ts)
import type { DialogueOption, Entity, ItemId, SimContext, Tale } from '../../types';
import { addItem, bagOf, countItem, removeItem } from '../../types';
import { direction, fillText, itemDef, sway, taleNo, taleOf, taleWords, thingDef } from '../../content';
import { act, embrace } from '../acting';
import { mournersTo } from '../gathering';
import { homeRealm, landRealm } from '../homes';
import { journal } from '../scoreMarks';
import { foundOne, graveBy, grown, talesOf } from '../tales';
import { sees } from '../witness';
import { distanceWords } from './topics';

/** What was lost to them in the owner of this piece, if anything. */
const lossOf = (ctx: SimContext, e: Entity, t: Tale): Tale['kin'][number] | undefined =>
  e.npc?.seat !== undefined && e.npc.locationId === t.place && homeRealm(ctx.content, e) === landRealm(ctx.content) ? t.kin[e.npc.seat] : undefined;

/** What anyone can see on a body (in hand, at the hip, worn), and on a seller's rack. */
const shown = (e: Entity): ItemId[] => [e.actor?.weapon, e.actor?.sheathed, ...Object.values(e.worn ?? {}), ...(e.npc?.stock ?? []).map((s) => s.id)].filter((id): id is ItemId => taleNo(id) !== undefined);

const nameOf = (e: Entity): string => e.player?.name ?? e.npc?.name ?? `#${e.id}`;

const words = (ctx: SimContext, e: Entity, t: Tale): Record<string, string> => taleWords(ctx.content, t, lossOf(ctx, e, t));

function say(ctx: SimContext, e: Entity, t: Tale, lines: readonly string[]): string {
  const text = fillText(lines[ctx.rng.int(Math.max(1, lines.length))] ?? '', words(ctx, e, t));
  if (text) ctx.emit({ type: 'say', speaker: e.id, text });
  return text;
}

export function keepsakeStep(ctx: SimContext): void {
  const { state, content } = ctx;
  const T = content.tales;
  const tales = talesOf(ctx);
  if (!tales.length) return;
  for (const ev of ctx.heard) if (ev.type === 'pickup') foundOne(ctx, ev.item);
  if (state.tick % T.every !== 3 || !tales.some((t) => t.held === 'out' || t.held === 'home')) return;
  for (const h of ctx.query.lively()) {
    if (h.dead || !h.actor) continue;
    for (const id of shown(h)) {
      const t = taleOf(tales, id);
      if (t && (h.player || t.held === 'out') && !lossOf(ctx, h, t)) known(ctx, h, t, id);
    }
  }
  for (const pid of Object.values(state.players)) {
    const p = state.entities.get(pid);
    for (const o of p ? ctx.query.near(p.pos.x, p.pos.y, 8) : []) {
      const t = o.item && !o.dead && o.heldBy === null ? taleOf(tales, o.item.id) : undefined;
      if (p && t?.held === 'out') layDown(ctx, p, o, t);
    }
  }
}

/** Whoever near has cause to know it on this body, knows it: once a day each. */
function known(ctx: SimContext, h: Entity, t: Tale, id: ItemId): void {
  const { state, content } = ctx;
  const T = content.tales;
  for (const o of ctx.query.near(h.pos.x, h.pos.y, T.see)) {
    if (o === h || o.dead || !o.ai || !o.actor || o.player || o.ai.asleep) continue;
    const thief = t.band !== undefined && o.ai.band === t.band && !!h.player;
    if (!thief && !lossOf(ctx, o, t)) continue;
    const mark = `${thief ? `b${o.ai.band}` : o.npc?.seat}:${nameOf(h)}:`;
    const before = (t.knew ?? []).filter((k) => k.startsWith(mark));
    if (before.includes(mark + state.weather.day) || !sees(ctx, o, h.pos.x, h.pos.y, h.z + 1)) continue;
    if (!thief && (o.ai.mode === 'attack' || o.ai.mode === 'chase' || o.ai.mode === 'flee')) continue;
    t.knew = [...(t.knew ?? []), mark + state.weather.day].slice(-24);
    o.angle = Math.atan2(h.pos.y - o.pos.y, h.pos.x - o.pos.x);
    if (thief) {
      say(ctx, o, t, T.thief);
      o.ai.target = h.id;
      continue;
    }
    // They stop where they are, whatever they were saying or doing.
    delete o.ai.chat;
    o.ai.think = Math.max(o.ai.think, 50);
    act(state, o, 'startle', 2.4);
    if (h.player) onTraveller(ctx, o, h, t, before.length > 0);
    else onNeighbour(ctx, o, h, t, id);
  }
}

function onTraveller(ctx: SimContext, o: Entity, h: Entity, t: Tale, again: boolean): void {
  const { state, content } = ctx;
  const T = content.tales;
  const remember = content.rules.people.remember;
  const feel = (by: number): void => sway(state.factions, remember, o, h, by);
  if (t.by === h.player?.name) {
    say(ctx, o, t, T.killer);
    feel(T.warms.killer);
    if (!t.hid || t.by === undefined) return;
    // Nobody had seen it done: the piece gives them away.
    delete t.hid;
    const L = content.rules.law;
    state.queues.places.push({ place: t.place, what: L.crimes.killed?.record ?? '', by: t.by, dead: t.dead, fine: L.crimes.killed?.fine ?? 0, ...(t.body === undefined ? {} : { of: t.body }) });
    journal(ctx, fillText(T.journal.out, { ...words(ctx, o, t), who: nameOf(o) }));
  } else if (t.held === 'home') {
    say(ctx, o, t, T.robbed);
    feel(T.warms.robbed);
  } else if (again) {
    say(ctx, o, t, T.flaunt);
    feel(T.warms.flaunt);
  } else say(ctx, o, t, T.knew);
}

const purse = (ctx: SimContext, e: Entity): number => countItem(bagOf(e), ctx.content.rules.currency) + countItem(e.npc?.stock ?? [], ctx.content.rules.currency);

function pay(ctx: SimContext, e: Entity, n: number): void {
  const coin = ctx.content.rules.currency;
  const own = Math.min(n, countItem(bagOf(e), coin));
  if (own > 0) removeItem(bagOf(e), coin, own);
  if (n > own) removeItem(e.npc?.stock ?? [], coin, n - own);
}

/** On one of their own (a guard armed from the store, a seller's rack): it is handed over, or bought if it is for sale and they can. */
function onNeighbour(ctx: SimContext, o: Entity, h: Entity, t: Tale, id: ItemId): void {
  const T = ctx.content.tales;
  say(ctx, o, t, T.folk);
  if (h.faction !== o.faction || !grown(o)) return;
  const racked = countItem(h.npc?.stock ?? [], id) > 0;
  const price = racked ? (itemDef(ctx.content, id)?.value ?? 0) : 0;
  if (price > purse(ctx, o)) return void say(ctx, o, t, T.dear);
  if (!takeFrom(ctx, h, id)) return;
  if (price > 0) {
    pay(ctx, o, price);
    addItem(h.npc?.stock ?? bagOf(h), ctx.content.rules.currency, price);
    ctx.emit({ type: 'dealt', a: h.id, b: o.id, coin: true, x: h.pos.x, y: h.pos.y, z: h.z });
  }
  act(ctx.state, h, 'reach', 1.2);
  haveBack(ctx, o, t, id);
}

/** Out of someone's hand, off their body, off their rack or out of their bag. */
function takeFrom(ctx: SimContext, e: Entity, id: ItemId): boolean {
  const a = e.actor;
  const region = Object.entries(e.worn ?? {}).find(([, w]) => w === id)?.[0];
  if (a?.weapon === id) {
    a.weapon = null;
    ctx.emit({ type: 'equip', entity: e.id, item: null });
  } else if (a?.sheathed === id) a.sheathed = null;
  else if (region !== undefined && e.worn) {
    const { [region]: _, ...rest } = e.worn;
    e.worn = rest;
    ctx.emit({ type: 'armour', entity: e.id, region, item: null });
  } else return removeItem(e.npc?.stock ?? [], id, 1) || removeItem(bagOf(e), id, 1);
  return true;
}

/** Theirs again: on them where everyone can see it, held close a while, whoever of theirs is by in their arms. */
function haveBack(ctx: SimContext, o: Entity, t: Tale, id: ItemId): void {
  const slot = itemDef(ctx.content, id)?.armour?.region;
  if (slot && !o.worn?.[slot] && thingDef(ctx.content, o.def).wears?.includes(slot)) o.worn = { ...(o.worn ?? {}), [slot]: id };
  else if (!slot && o.actor && !o.actor.sheathed && grown(o)) o.actor.sheathed = id;
  else addItem(bagOf(o), id, 1);
  t.held = 'home';
  delete t.laid;
  delete t.knew;
  const own = ctx.query.near(o.pos.x, o.pos.y, 1.5).find((k) => k !== o && !k.player && lossOf(ctx, k, t) !== undefined);
  if (!own || !embrace(ctx, o, own, 5)) act(ctx.state, o, 'cherish', 6);
  if (o.ai) o.ai.think = Math.max(o.ai.think, 60);
}

/** A traveller put it in their hands, for silver or for nothing: what they say, and what the town makes of it. */
export function broughtHome(ctx: SimContext, o: Entity, pl: Entity, t: Tale, id: ItemId, paid: boolean): string {
  const { state, content } = ctx;
  const T = content.tales;
  haveBack(ctx, o, t, id);
  sway(state.factions, content.rules.people.remember, o, pl, paid ? T.warms.sold : T.warms.given);
  const by = pl.player?.name ?? '';
  state.queues.places.push({ place: t.place, what: paid ? 'soldBack' : 'gaveBack', by, got: `${t.dead}'s ${words(ctx, o, t).item}` });
  journal(ctx, fillText(paid ? T.journal.sold : T.journal.given, { ...words(ctx, o, t), who: nameOf(o) }));
  // Whoever asked what became of them has their answer in their hands.
  for (const q of state.quests) if (q.state === 'active' && q.kin?.dead === t.dead && q.kind === 'find') q.progress = q.needed;
  const lines = paid ? T.sold : T.given;
  return fillText(lines[ctx.rng.int(lines.length)] ?? '', words(ctx, o, t));
}

/** Of what was just put in the trade box, the pieces that were their own dead's: theirs to keep, never for the rack. */
export function tradedBack(ctx: SimContext, npc: Entity, pl: Entity, give: readonly { id: ItemId }[], paid: boolean): string | undefined {
  let said: string | undefined;
  for (const s of give) {
    const t = taleOf(talesOf(ctx), s.id);
    if (t && lossOf(ctx, npc, t) && takeFrom(ctx, npc, s.id)) said = broughtHome(ctx, npc, pl, t, s.id, paid);
  }
  return said;
}

function layDown(ctx: SimContext, p: Entity, o: Entity, t: Tale): void {
  const { state, content } = ctx;
  const loc = state.realm === landRealm(content) ? state.locations[t.place] : undefined;
  const g = loc ? graveBy(ctx, o, loc, t.dead) : undefined;
  if (!loc || !g) return;
  t.held = 'home';
  t.laid = true;
  delete t.knew;
  const come = mournersTo(ctx, t.place, t.dead, g.x, g.y);
  const kin = come.find((e) => lossOf(ctx, e, t)) ?? come[0];
  if (kin) say(ctx, kin, t, content.tales.laid);
  for (const e of come) if (lossOf(ctx, e, t)) sway(state.factions, content.rules.people.remember, e, p, content.tales.warms.given);
  state.queues.places.push({ place: t.place, what: 'laidBack', by: p.player?.name ?? '', got: `${t.dead}'s ${taleWords(content, t).item}` });
  journal(ctx, fillText(content.tales.journal.laid, taleWords(content, t)));
}

const has = (pl: Entity, t: Tale): ItemId | undefined => [...shown(pl), ...bagOf(pl).map((s) => s.id)].find((id) => taleNo(id) === t.id);

const priceOf = (ctx: SimContext, npc: Entity, id: ItemId): number => Math.min(purse(ctx, npc), Math.round((itemDef(ctx.content, id)?.value ?? 0) * ctx.content.tales.price));

export function keepsakeOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const A = ctx.content.tales.ask;
  const out: DialogueOption[] = [];
  for (const t of talesOf(ctx)) {
    if (!lossOf(ctx, npc, t) || t.by === pl.player?.name) continue;
    const id = has(pl, t);
    const w = words(ctx, npc, t);
    if (id) {
      out.push({ label: fillText(A.give, w), action: 'keepsake', arg: `give:${t.id}` });
      const n = priceOf(ctx, npc, id);
      if (t.held === 'out' && n > 0) out.push({ label: fillText(A.sell, { ...w, n }), action: 'keepsake', arg: `sell:${t.id}` });
    } else if (t.held !== 'home') out.push({ label: A.who, action: 'keepsake', arg: `who:${t.id}` });
  }
  return out;
}

export function keepsakeChoice(ctx: SimContext, npc: Entity, pl: Entity, arg = ''): string {
  const { state, content } = ctx;
  const [what, no] = arg.split(':');
  const t = talesOf(ctx).find((x) => x.id === Number(no));
  if (!t || !lossOf(ctx, npc, t)) return '';
  if (what === 'who') {
    const at = t.at ?? npc.pos;
    const w = { ...words(ctx, npc, t), dir: direction(npc.pos, at), dist: distanceWords(ctx, Math.hypot(at.x - npc.pos.x, at.y - npc.pos.y)) };
    const text = fillText(content.tales.ways[t.how]?.tells ?? '', w);
    act(state, npc, 'mourn', 4);
    if (!t.told) {
      t.told = true;
      journal(ctx, `${nameOf(npc)} of ${t.town}: "${text}"`);
      const l = t.site === undefined ? undefined : state.locations[t.site];
      if (l && !l.discovered) {
        l.discovered = true;
        ctx.emit({ type: 'discovered', locationId: l.id, name: l.name, x: l.pos.x, y: l.pos.y });
      }
    }
    return text;
  }
  const id = has(pl, t);
  if (!id) return '';
  const n = what === 'sell' ? priceOf(ctx, npc, id) : 0;
  if (what === 'sell' && n <= 0) return fillText(content.tales.ask.poor, words(ctx, npc, t));
  if (!takeFrom(ctx, pl, id)) return '';
  t.told = true;
  act(state, pl, 'reach', 1.2);
  if (n > 0) {
    pay(ctx, npc, n);
    addItem(bagOf(pl), content.rules.currency, n);
    ctx.emit({ type: 'dealt', a: npc.id, b: pl.id, coin: true, x: npc.pos.x, y: npc.pos.y, z: npc.z });
  }
  return broughtHome(ctx, npc, pl, t, id, n > 0);
}
