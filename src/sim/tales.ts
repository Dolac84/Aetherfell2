// Tales: someone lost or killed leaves a real piece of gear with their name on it; it lies where it was lost, in a chest of the ruin they went into, or in the hand of the raider who took it (content/tales.ts)
import type { Bereft, Entity, Group, ItemId, Location, LooseStack, PlaceBook, RealmId, SimContext, Tale, Vec2 } from '../types';
import { GROUND_Z, bagOf } from '../types';
import { fillText, isYoung, itemDef, rollGear, taleNo, taleOf, taleWords, thingDef, withTale } from '../content';
import { homeBook, homeRealm, landRealm } from './homes';
import { bereftOf, familyName, houseOf, newGiven, seatName } from './kin';
import { makeRng } from './rng';
import { journal } from './scoreMarks';

export const talesOf = (ctx: Pick<SimContext, 'state'>): Tale[] => ctx.state.ledger?.tales ?? [];

function add(ctx: SimContext, t: Omit<Tale, 'id' | 'day'>): Tale {
  const L = (ctx.state.ledger ??= { books: {} });
  const list = (L.tales ??= []);
  const n = (L.taleNext = (L.taleNext ?? 0) + 1);
  const made: Tale = { id: n, day: ctx.state.weather.day, ...t };
  list.push(made);
  // Over the most kept, one that is home again goes first, then the oldest.
  if (list.length > ctx.content.tales.most) list.splice(Math.max(0, list.findIndex((x) => x.held === 'home')), 1);
  return made;
}

/** Whose it was: someone of a town of the land with people of their own there. */
function owner(ctx: SimContext, e: Entity): { dead: string; place: number; town: string; kin: Bereft } | undefined {
  const { state, content } = ctx;
  const n = e.npc;
  if (!n || n.seat === undefined || homeRealm(content, e) !== landRealm(content)) return undefined;
  const kin = bereftOf(homeBook(state, content, e), n.seat);
  const town = (state.realm === landRealm(content) ? state.locations : state.stash[landRealm(content)]?.locations)?.[n.locationId]?.name;
  return kin && town !== undefined ? { dead: n.name, place: n.locationId, town, kin } : undefined;
}

const worth = (ctx: SimContext, id: ItemId): number => itemDef(ctx.content, id)?.value ?? 0;
/** The best piece of gear a body has on it that has no name on it yet. */
const bestOf = (ctx: SimContext, ids: readonly (ItemId | null | undefined)[]): ItemId | undefined =>
  ids.filter((id): id is ItemId => !!id?.startsWith('gear:') && !itemDef(ctx.content, id)?.ammo && taleNo(id) === undefined).sort((a, b) => worth(ctx, b) - worth(ctx, a))[0];

/** Someone went out and never came home: the best they had lies where it happened, or went with the raiders whose camp is by there. */
export function lostTale(ctx: SimContext, e: Entity, at: Vec2, realm: RealmId): void {
  const who = owner(ctx, e);
  const item = bestOf(ctx, [e.actor?.weapon, e.actor?.sheathed, ...Object.values(e.worn ?? {})]);
  if (!who || !item) return;
  const band = realm === landRealm(ctx.content) ? bandBy(ctx, at, ctx.content.rules.groups.raid.near * 4) : undefined;
  add(ctx, { ...who, item, how: band ? 'taken' : 'lost', at: { x: at.x, y: at.y }, realm, ...(band ? { held: 'band', band: band.id, where: band.name } : { held: 'ground' }) });
}

/** Killed with it on them: of what falls from them, the best is theirs by name from now on. */
export function fellTale(ctx: SimContext, e: Entity, killer: Entity | undefined, drops: LooseStack[]): void {
  // A piece with a name on it always falls with whoever has it.
  for (const id of [...Object.values(e.worn ?? {}), e.actor?.weapon, e.actor?.sheathed]) {
    const t = taleOf(talesOf(ctx), id);
    if (!t || !id) continue;
    if (!drops.some((d) => d.id === id)) drops.push({ id, count: 1 });
  }
  for (const d of [...drops, ...bagOf(e)]) {
    const t = taleOf(talesOf(ctx), d.id);
    if (t) Object.assign(t, { held: 'out' });
  }
  const who = owner(ctx, e);
  const had = drops.map((d) => d.id);
  const item = who && bestOf(ctx, had);
  const d = item ? drops.find((x) => x.id === item) : undefined;
  if (!who || !item || !d) return;
  const by = killer?.player?.name ?? killer?.npc?.name;
  const band = killer?.ai?.band;
  const t = add(ctx, { ...who, item, how: 'killed', held: 'out', body: e.id, ...(by === undefined ? {} : { by }), ...(band === undefined ? {} : { band }) });
  d.id = withTale(item, t.id);
}

/** A seat stands empty: whoever comes to it next never knew the owner of anything. */
export function forgetKin(ctx: SimContext, place: number, seat: number): void {
  if (ctx.state.realm !== landRealm(ctx.content)) return;
  for (const t of talesOf(ctx)) if (t.place === place && t.kin[seat]) t.kin = Object.fromEntries(Object.entries(t.kin).filter(([k]) => Number(k) !== seat));
}

/** Nobody saw who did it: only the piece can tell. */
export function hideTale(ctx: SimContext, body: number): void {
  const t = talesOf(ctx).find((x) => x.body === body);
  if (t?.by !== undefined) t.hid = true;
}

/** A band of raiders on foot whose camp is within `reach` of a spot, the nearest. */
function bandBy(ctx: SimContext, at: Vec2, reach: number): Group | undefined {
  const { state, content } = ctx;
  const d = (g: Group): number => Math.hypot(g.home.x - at.x, g.home.y - at.y);
  return (state.groups?.list ?? []).filter((g) => {
    const k = content.groups[g.kind];
    return !g.lost && !!k?.shuns && k.way === 'ground' && !k.lone && d(g) < reach;
  }).sort((a, b) => d(a) - d(b))[0];
}

/** The losses a town already carries when it is first seen: someone's son went into the ruin with the family blade, or met a band on the road. */
export function foundTales(ctx: SimContext, loc: Location, b: PlaceBook, houses: number): void {
  const { state, content } = ctx;
  const F = content.tales.found;
  const r = makeRng({ rng: (state.seed ^ Math.imul(loc.id + 1, 0x51ab3c67)) | 0 });
  const far = (l: Location): number => Math.hypot(l.pos.x - loc.pos.x, l.pos.y - loc.pos.y);
  for (let i = Math.max(1, Math.floor(houses / F.per)); i > 0; i--) {
    const seat = r.int(houses);
    const roll = r.chance(F.chance);
    if (!roll || b.empty.includes(seat)) continue;
    const olds = state.locations.filter((l) => l.id >= 0 && F.sites.includes(l.kind) && far(l) < F.reach).sort((a, z) => far(a) - far(z)).slice(0, 3);
    const band = bandBy(ctx, loc.pos, F.bands);
    const ruin = olds.length ? r.pick(olds) : undefined;
    const taken = band && (!ruin || r.chance(F.band));
    const item = rollGear(content.gear, r, F.roll);
    if (!item || (!taken && !ruin)) continue;
    const k = b.kin?.[seat];
    const dead = `${newGiven(content, loc, r.next())} ${familyName(seatName(content, loc, b, seat))}`;
    const kin: Record<number, Bereft[number]> = { [seat]: r.pick(k?.fond ? ['parent', 'sibling'] : ['wed', 'parent', 'sibling']) };
    // Those who share the house lost them too.
    for (const [s, o] of Object.entries(b.kin ?? {})) if (Number(s) !== seat && houseOf(b, Number(s)) === houseOf(b, seat) && o.of?.includes(seat) && kin[seat] === 'wed') kin[Number(s)] = 'parent';
    add(ctx, { item, dead, place: loc.id, town: loc.name, kin, ...(taken && band ? { how: 'taken', held: 'band', band: band.id, where: band.name, at: { ...band.home }, realm: state.realm } : { how: 'delved', held: 'site', site: ruin?.id ?? 0, where: ruin?.name ?? '', at: { ...(ruin?.pos ?? loc.pos) }, realm: state.realm }) });
  }
}

/** A band set out for real: what it took is in its people's hands. */
export function bearTales(ctx: SimContext, band: Group, hands: readonly Entity[]): void {
  let i = 0;
  for (const t of talesOf(ctx)) {
    const e = t.held === 'band' && t.band === band.id ? hands[i++ % Math.max(1, hands.length)] : undefined;
    if (!e?.actor) continue;
    const id = withTale(t.item, t.id);
    const slot = itemDef(ctx.content, id)?.armour?.region;
    if (slot) e.worn = { ...(e.worn ?? {}), [slot]: id };
    else e.actor.weapon = id;
  }
}

/** Once in a while: lost pieces are laid where they are as a traveller comes near, and one set down by the graves of its owner's town is home. */
export function taleStep(ctx: SimContext): void {
  const { state, content } = ctx;
  const T = content.tales;
  const tales = talesOf(ctx);
  if (!tales.length || state.tick % T.every !== 0) return;
  const players = Object.values(state.players).map((id) => state.entities.get(id)).filter((e): e is Entity => !!e && !e.dead);
  for (const t of tales) {
    // The band is no more: what it had lies where its camp was.
    if (t.held === 'band' && t.realm === state.realm && !state.groups?.list.some((g) => g.id === t.band && !g.lost)) t.held = 'ground';
    if ((t.held !== 'ground' && t.held !== 'site') || !t.at || t.realm !== state.realm) continue;
    const at = t.at;
    if (players.some((p) => Math.hypot(p.pos.x - at.x, p.pos.y - at.y) < T.near) && ctx.tiles.loaded(at.x, at.y)) lay(ctx, t, at);
  }
}

/** Into the hardest chest to get at in the old place they went into (or on the floor of it), or on the ground where they fell. */
function lay(ctx: SimContext, t: Tale, at: Vec2): void {
  const { state, content } = ctx;
  const id = withTale(t.item, t.id);
  if (t.held === 'site') {
    const loc = state.locations[t.site ?? -1];
    if (!loc?.populated) return;
    const chest = ctx.query.near(at.x, at.y, loc.radius)
      .filter((o) => !!thingDef(content, o.def).container && !!o.container && !o.container.opened && !o.dead)
      .sort((a, b) => Number(b.container?.locked ?? false) - Number(a.container?.locked ?? false) || b.z - a.z || a.id - b.id)[0];
    if (chest) {
      (chest.stored ??= []).push({ id, count: 1 });
      t.held = 'out';
      return;
    }
  }
  const spot = [0, 1.5, 3, 5, 8].flatMap((d) => [0, 1, 2, 3].map((k) => ({ x: at.x + Math.cos(k * 1.6) * d, y: at.y + Math.sin(k * 1.6) * d }))).find((p) => ctx.tiles.loaded(p.x, p.y) && !ctx.tiles.blocked(p.x, p.y) && !ctx.tiles.info(p.x, p.y).liquid) ?? at;
  const z = state.volume.standAt(spot.x, spot.y, ctx.tiles.ground(spot.x, spot.y), 0.4);
  ctx.spawn('looseItem', spot.x, spot.y, { z, prevZ: z, item: { id, count: 1 } });
  t.held = 'out';
}

/** Written down the first time a traveller has it in hand. */
export function foundOne(ctx: SimContext, id: ItemId): void {
  const t = taleOf(talesOf(ctx), id);
  if (!t) return;
  if (t.held === 'band') t.held = 'out';
  const text = fillText(ctx.content.tales.journal.found, { ...taleWords(ctx.content, t), item: (itemDef(ctx.content, id)?.name ?? '').toLowerCase() });
  if (!ctx.state.journal.some((j) => j.text === text)) journal(ctx, text);
}

/** The grave something lies by: the stone of whoever is `dead`, or any of the town's if they never got one there. */
export function graveBy(ctx: SimContext, o: Entity, loc: Location, dead: string): Vec2 | undefined {
  const kind = ctx.content.tileIds[ctx.content.rules.after.bury.grave];
  if (Math.hypot(o.pos.x - loc.pos.x, o.pos.y - loc.pos.y) > loc.radius + ctx.content.rules.after.bury.out + 20 || Math.abs(o.z - ctx.tiles.ground(o.pos.x, o.pos.y)) > 1) return undefined;
  const own = ctx.state.ledger?.books[loc.id]?.plots?.find((g) => g.name === dead);
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const [x, y] = [Math.floor(o.pos.x) + dx, Math.floor(o.pos.y) + dy];
    if (ctx.matter.info(x, y, GROUND_Z)?.code === kind && (!own || (own.x === x && own.y === y))) return { x, y };
  }
  return undefined;
}

export const grown = (e: Entity): boolean => !isYoung(e);
