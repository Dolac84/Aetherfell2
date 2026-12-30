// What becomes of a place adventurers put down at: its chests emptied and urns broken by them (far off by the dice, up close by hand), what they found sold on; and those who died there lying where they fell
import type { Content, Creature, Entity, Group, ItemId, JourneyDef, ItemStack, Location, Rng, SimContext, ThingDef, Vec2 } from '../types';
import { addItem, bagOf, countItem, removeItem, ungraded } from '../types';
import { composeName, dirAngle, hash3, isCreature, itemDef, rollLoot, thingDef, ticksPerHour } from '../content';
import { act } from './acting';
import { bookHere, booksHere, laidBy } from './homes';
import { homeTown } from './groupMarks';
import { dice } from './groupChoice';

/** Seconds a hand gives one find before trying another (a chest behind a fallen wall). */
const PATIENCE = 45;

/** Something there worth having for those who come after what lies in a place: a shut chest, a loose thing, a pot with something in it. */
const holds = (def: ThingDef | undefined): boolean => !!def && !def.brain && (!!def.container || (!!def.onDestroy?.loot && !def.onDestroy.effects?.length));
const isFind = (c: Content, e: Entity): boolean => !e.dead && e.heldBy === null && !e.ride && (e.item ? e.item.id !== c.rules.currency || e.item.count > 0 : holds(thingDef(c, e.def)) && !e.container?.opened);
/** Keys are no use to anyone once the chest is open, and silver goes in their own pockets. */
export const worthSelling = (c: Content, id: ItemId): boolean => id !== c.rules.currency && itemDef(c, id)?.category !== 'key';

const keyFor = (c: Content, def: ThingDef): boolean => !!def.onDestroy?.loot && !!c.loot[def.onDestroy.loot]?.entries.some((x) => itemDef(c, x.item)?.category === 'key');
const lootOf = (c: Content, def: ThingDef, r: Rng, deep = 0): ItemStack[] => {
  const id = def.container?.loot ?? def.onDestroy?.loot;
  return id ? rollLoot(c, id, r, deep) : [];
};

/** Whether adventurers had this one (the `n`-th of row `row` of a place's things) before anyone raised the place; a chest and its key go together. */
export function pickedOver(ctx: SimContext, loc: Location, share: number | undefined, thing: string, row: number, n: number): boolean {
  if (!share) return false;
  const def = thingDef(ctx.content, thing);
  const locks = !!def.container?.lock || keyFor(ctx.content, def);
  return hash3(ctx.state.seed ^ 0xde1e, loc.id, locks ? 0 : row * 31 + n + 1, 5) < share;
}

/** Far off, those who went ashore carry off `share` of what lies at a place, and see off as much of what lived there. */
export function takeFinds(ctx: SimContext, g: Group, loc: Location, share: number, r: Rng = dice(ctx.state, g.id, g.end ^ 0xde1e)): void {
  const { state, content } = ctx;
  const got: ItemStack[] = [];
  if (loc.populated || loc.filled !== undefined) {
    const lists = [...state.asleep.values()];
    const there = [...state.entities.values(), ...lists.flat()].filter((e) => e.site === loc.id && !e.dead);
    const locked = there.find((e) => e.container?.locked && isFind(content, e));
    const had = !!locked && r.chance(share);
    const gone = new Set<Entity>();
    for (const e of there) {
      const def = thingDef(content, e.def);
      if (isCreature(e)) {
        // (Its folk and whoever a traveller could see are left be.)
        if (!e.npc && !state.entities.has(e.id) && r.chance(share)) gone.add(e);
        continue;
      }
      if (!isFind(content, e) || (e === locked || (locked && keyFor(content, def)) ? !had : !r.chance(share))) continue;
      got.push(...(e.item ? [{ id: e.item.id, count: e.item.count }] : lootOf(content, def, r, e.deep)));
      if (e.container) e.container = { ...e.container, opened: true, locked: false };
      else gone.add(e);
    }
    for (const e of gone) state.entities.delete(e.id);
    for (const l of lists) for (let i = l.length - 1; i >= 0; i--) if (gone.has(l[i] as Entity)) l.splice(i, 1);
  } else {
    // Nobody has been there yet: it is raised already gone through (world/worldPopulate.ts).
    const b = bookHere(state, content, loc);
    if (!b.picked) {
      b.picked = share;
      for (const [row, p] of (content.sites[loc.kind]?.population ?? []).entries()) for (let n = 0; n < p.count; n++) {
        if (p.build || (!p.item && !holds(thingDef(content, p.thing))) || !pickedOver(ctx, loc, share, p.thing, row, n) || !r.chance(p.chance)) continue;
        got.push(...(p.item ? [{ ...p.item }] : lootOf(content, thingDef(content, p.thing), r)));
      }
    }
  }
  for (const s of got) if (worthSelling(content, s.id)) addItem((g.cargo ??= []), s.id, s.count);
  noteHaul(g, got.filter((s) => worthSelling(content, s.id)).map((s) => s.id));
}

/** These are among what it sells from now on, wherever it lands. */
export function noteHaul(g: Group, ids: readonly ItemId[]): void {
  if (ids.length) g.haul = [...new Set([...(g.haul ?? []), ...ids.map(ungraded)])];
}

/** What its hands found up close goes down as the company's. */
export function pool(ctx: SimContext, g: Group, hands: readonly Entity[]): void {
  for (const e of hands) if (e.ai?.finds) {
    noteHaul(g, e.ai.finds.filter((id) => worthSelling(ctx.content, id)));
    delete e.ai.finds;
  }
}

/** Far off at a town: a seller there takes the finds onto their rack (a town nobody has seen yet has no racks: they are kept for the next). What is left of its goods is given back, for the store. */
export function sellFinds(ctx: SimContext, g: Group, loc: Location): ItemStack[] {
  const { state, content } = ctx;
  const cargo = g.cargo ?? [];
  const finds = cargo.filter((s) => g.haul?.includes(ungraded(s.id)));
  const rest = cargo.filter((s) => !finds.includes(s));
  delete g.cargo;
  if (!finds.length) return rest;
  const sellers = [...state.entities.values(), ...[...state.asleep.values()].flat()].filter((e) => e.npc?.locationId === loc.id && !e.dead && e.site !== undefined && !!content.roles[e.npc.role]?.stock?.length);
  if (!sellers.length) {
    g.cargo = finds;
    return rest;
  }
  const r = dice(state, g.id, state.tick ^ 0x5e11);
  for (const s of finds) {
    const kind = itemDef(content, s.id)?.category;
    const keen = sellers.filter((e) => kind && content.roles[e.npc?.role ?? '']?.trade?.favours?.includes(kind));
    addItem(r.pick(keen.length ? keen : sellers).npc?.stock ?? [], s.id, s.count);
  }
  delete g.haul;
  return rest;
}

/** It went badly in there: those who went in never came out, with what they had picked up; the rest fly home without them. */
export function fallThere(ctx: SimContext, g: Group, loc: Location, share: number, r: Rng): void {
  const { state, content } = ctx;
  const j = content.journeys[g.journey];
  const def = content.groups[g.kind];
  if (!def) return;
  const before = g.haul;
  const held = g.cargo;
  delete g.cargo;
  takeFinds(ctx, g, loc, share * 0.5, r);
  const goods = g.cargo ?? [];
  [g.cargo, g.haul] = [held, before];
  const who = Array.from({ length: Math.max(1, (j?.ashore?.length ?? 2) - r.int(2)) }, () => composeName(content.nameStyles.folk, (l) => r.pick(l)).name);
  (bookHere(state, content, loc).fallen ??= []).push({ who, body: def.member, goods, tick: state.tick });
  const home = homeTown(ctx, g);
  if (home && j?.missed) state.queues.places.push({ place: home.id, what: j.missed, by: who[0] ?? g.name, got: g.name, at: { x: loc.pos.x, y: loc.pos.y }, realm: state.realm });
}

/** Gone in the dark, far from anyone: they lie where they fell, with what they had found. */
export function fallHere(ctx: SimContext, g: Group, at: Vec2): void {
  const G = ctx.state.groups;
  const def = ctx.content.groups[g.kind];
  if (!G || !def || !g.size) return;
  const last = def.marks?.last;
  const text = last ? `${(g.roster ?? [g.name]).join(', ')}. ${g.journey === def.marks?.strays ? last.strayed : last.slain}` : '';
  (G.fallen ??= []).push({ x: at.x, y: at.y, body: def.member, n: g.size, goods: g.cargo ?? [], ...(g.roster ? { who: g.roster } : {}), ...(last ? { last: { thing: last.thing, text } } : {}) });
  if (G.fallen.length > 12) G.fallen.shift();
  delete g.cargo;
}

/** Working a hall with a traveller by: now and then one of them prises something out of the stones, for whichever of them picks it up first (a stranger too). */
export function prise(ctx: SimContext, g: Group, d: NonNullable<JourneyDef['digs']>, hands: readonly Entity[]): void {
  const { state, content } = ctx;
  if ((g.dug ?? 0) >= d.rolls) return;
  const r = dice(state, g.id, state.tick);
  const e = hands.filter((h) => h.ai?.seek?.at && h.ai.seek.id === undefined && (h.ai.mode === 'goto' || h.ai.mode === 'idle' || h.ai.mode === 'wander'))[0];
  const looks = (content.journeys[g.journey]?.stay[0] ?? 1) * ticksPerHour(content) / content.rules.groups.every;
  if (!e || !r.chance((d.rolls * 1.6) / looks)) return;
  g.dug = (g.dug ?? 0) + 1;
  act(state, e, 'reach', 1.6);
  const at = { x: e.pos.x + Math.cos(e.angle) * 0.7, y: e.pos.y + Math.sin(e.angle) * 0.7 };
  ctx.emit({ type: 'living', act: 'topple', entity: e.id, x: at.x, y: at.y, z: e.z });
  ctx.dropItems(at.x, at.y, e.z + 0.3, rollLoot(content, d.loot, r, 0).filter((s) => worthSelling(content, s.id)));
}

/** Far off in some hall: what they come by, by the dice, less what they have dug out already. */
export function digUp(ctx: SimContext, g: Group, d: NonNullable<JourneyDef['digs']>, r: Rng): void {
  const got = Array.from({ length: Math.max(0, d.rolls - (g.dug ?? 0)) }, () => rollLoot(ctx.content, d.loot, r, 0)).flat().filter((s) => worthSelling(ctx.content, s.id));
  for (const s of got) addItem((g.cargo ??= []), s.id, s.count);
  noteHaul(g, got.map((s) => s.id));
}

/** One of the dead, lying by a spot with these goods in their pack: they fall where they fell (the pack spills as any death's does). */
function lay(ctx: SimContext, body: string, by: Vec2, a: number, goods: readonly ItemStack[], label?: string): void {
  const { state, content } = ctx;
  const at = [3, 4.5, 6, 8].map((d) => ({ x: by.x + Math.cos(a) * d, y: by.y + Math.sin(a) * d })).find((p) => ctx.tiles.loaded(p.x, p.y) && !ctx.tiles.blocked(p.x, p.y) && !ctx.tiles.info(p.x, p.y).liquid) ?? by;
  const z = state.volume.standAt(at.x, at.y, ctx.tiles.ground(at.x, at.y), thingDef(content, body).body.height);
  const e = ctx.spawn(body, at.x, at.y, { z, prevZ: z, ...(label === undefined ? {} : { label }) });
  for (const s of goods) addItem(bagOf(e), s.id, s.count);
  state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount: e.maxHp * 20, kind: 'cut' }], source: null, from: null });
}

/** A traveller comes to where some of them died: they are there. */
export function layOut(ctx: SimContext, players: readonly Entity[]): void {
  const { state, content } = ctx;
  const by = (p: Vec2, reach: number): boolean => players.some((e) => Math.hypot(e.pos.x - p.x, e.pos.y - p.y) < reach);
  const G = state.groups;
  if (G?.fallen) {
    const left = G.fallen.filter((f) => {
      if (!by(f, 90) || !ctx.tiles.loaded(f.x, f.y)) return true;
      if (f.last) ctx.spawn(f.last.thing, f.x, f.y, { label: f.last.text });
      for (let k = 0; k < f.n; k++) lay(ctx, f.body, f, k * 2.4, f.goods.filter((_, n) => n % f.n === k), f.who?.[k]);
      return false;
    });
    if (left.length) G.fallen = left;
    else delete G.fallen;
  }
  for (const [key, b] of booksHere(state, content)) {
    if (!b.fallen) continue;
    const loc = state.locations[key];
    if (!loc?.populated || !by(loc.pos, loc.radius + content.rules.groups.raid.near)) continue;
    let i = 0;
    for (const f of b.fallen) for (const [k, name] of f.who.entries()) lay(ctx, f.body, loc.pos, i++ * 2.4 + loc.id, f.goods.filter((_, n) => n % f.who.length === k), name);
    delete b.fallen;
  }
}

/** The find a hand ashore after them goes for: the nearest it has not given up on, that none of its mates has in hand. */
export function findFor(ctx: SimContext, e: Creature): Entity | undefined {
  const k = e.ai.seek;
  const { state, content } = ctx;
  const loc = k && (k.at ? { pos: k.at, radius: k.reach ?? 10 } : state.locations[k.place]);
  if (!k || !loc) return undefined;
  const now = k.id === undefined ? undefined : state.entities.get(k.id);
  if (now && isFind(content, now) && state.tick < (k.until ?? 0)) return now;
  if (now && k.id !== undefined && isFind(content, now)) (k.skip ??= []).push(k.id);
  delete k.id;
  if ((state.tick + e.id) % 10) return undefined;
  const near = ctx.query.near(loc.pos.x, loc.pos.y, loc.radius + 4);
  const theirs = new Set(near.flatMap((o) => (o !== e && o.ai?.seek?.id !== undefined ? [o.ai.seek.id] : [])));
  let bd = Infinity;
  let best: Entity | undefined;
  for (const o of near) {
    if ((!k.at && o.site !== k.place && !o.item) || (k.at && laidBy(state, o)) || o.aboard !== undefined || !isFind(content, o) || theirs.has(o.id) || k.skip?.includes(o.id)) continue;
    const d = Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y);
    if (d < bd) [best, bd] = [o, d];
  }
  if (best) [k.id, k.until] = [best.id, state.tick + Math.round(PATIENCE / ctx.dt)];
  return best;
}

/** How near a hand stands to work at a find (m). */
export const atFind = (ctx: SimContext, find: Entity): number => (find.item ? 0.9 : thingDef(ctx.content, find.def).body.radius + 0.75);

/** Beside it: picked up, opened by hand (with the key, if it is locked), or broken open with what they carry. */
export function takeUp(ctx: SimContext, e: Creature, find: Entity): void {
  const { state, content } = ctx;
  const got = (e.ai.finds ??= []);
  if (find.item) {
    got.push(find.item.id);
    e.actor.wantPick = find.id;
    act(state, e, 'reach', 0.8);
    return;
  }
  const c = thingDef(content, find.def).container;
  const bag = bagOf(e);
  if (c && find.container && (!find.container.locked || (c.lock && countItem(bag, c.lock) > 0))) {
    if (find.container.locked && c.lock) removeItem(bag, c.lock, 1);
    find.container = { ...find.container, opened: true, locked: false };
    act(state, e, 'reach', 1.4);
    ctx.emit({ type: 'containerOpened', entity: find.id, x: find.pos.x, y: find.pos.y });
    for (const s of [...rollLoot(content, c.loot, ctx.rng, find.deep), ...(find.stored?.splice(0) ?? [])]) {
      addItem(bag, s.id, s.count);
      got.push(s.id);
    }
    return;
  }
  const a = e.actor;
  if (a.swing || a.charge || a.wantSwing !== null) return;
  a.wantSwing = dirAngle('overhead');
  a.wantCharge = 0;
}
