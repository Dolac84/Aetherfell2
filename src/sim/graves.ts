// Whose grave is whose: the name cut on each, how they went, what was laid in with them, and the flowers on it (a place's own in its record, a traveller's fall on the traveller)
import type { Entity, Grave, Location, PlaceBook, SimContext } from '../types';
import { addItem, removeItem } from '../types';
import { aName, fillText, itemDef, sway, thingDef } from '../content';
import { act } from './acting';
import { handle } from './handling';
import { bookHere, booksHere } from './homes';
import { familyName, newGiven } from './kin';
import { makeRng } from './rng';

const graveKind = (ctx: SimContext): number | undefined => ctx.content.tileIds[ctx.content.rules.after.bury.grave];

/** The mound and its marker, where the ground is open; its name is kept with it. True once it stands. */
export function layGrave(ctx: SimContext, x: number, y: number, of?: { list: Grave[]; g: Omit<Grave, 'x' | 'y'> }): boolean {
  const kind = graveKind(ctx);
  if (kind === undefined || ctx.tiles.info(x, y).solid) return false;
  ctx.tiles.setKind(x, y, kind);
  if (of) {
    of.list.push({ ...of.g, x, y });
    if (of.list.length > ctx.content.rules.graves.most) of.list.shift();
  }
  return true;
}

/** One of a place's dead, as the stone has them. */
export function graveOf(ctx: SimContext, b: PlaceBook, name: string): { list: Grave[]; g: Omit<Grave, 'x' | 'y'> } {
  const d = b.dead?.find((o) => o.name === name);
  return { list: (b.plots ??= []), g: { name, day: d?.day ?? ctx.state.weather.day, how: d?.how ?? 'gone', ...(d?.role ? { role: d.role } : {}), ...(d?.killer ? { by: d.killer } : {}), ...(d?.goods?.length ? { goods: d.goods } : {}) } };
}

/** Whose hand it was, for the stone. */
export function handOf(ctx: SimContext, id: number | null | undefined): string | undefined {
  const o = id == null ? undefined : ctx.state.entities.get(id);
  return o && (o.npc?.name ?? o.player?.name ?? o.called ?? aName(thingDef(ctx.content, o.def).name));
}

interface Found {
  g: Grave;
  list: Grave[];
  place?: number;
}

function graveAt(ctx: SimContext, x: number, y: number): Found | undefined {
  const at = (list: Grave[] | undefined, realm?: string): Grave | undefined => list?.find((g) => g.x === x && g.y === y && (realm === undefined || g.realm === realm));
  for (const [place, b] of booksHere(ctx.state, ctx.content)) {
    const g = at(b.plots);
    if (g && b.plots) return { g, list: b.plots, place };
  }
  for (const e of [...Object.values(ctx.state.players).map((id) => ctx.state.entities.get(id)), ...Object.values(ctx.state.absent)]) {
    const g = at(e?.player?.falls, ctx.state.realm);
    if (g && e?.player?.falls) return { g, list: e.player.falls };
  }
  return undefined;
}

/** What is cut on it. */
export function epitaph(ctx: SimContext, g: Grave): string {
  const T = ctx.content.talk.graves;
  const line = T.how[g.by && T.how[`${g.how}By`] ? `${g.how}By` : g.how] ?? T.how['gone'] ?? '';
  const what = g.role ? g.role : '';
  const words = fillText(line, { name: g.name, by: g.by ?? '', day: g.day, trade: what ? `, ${what}` : '' });
  return g.laid !== undefined && ctx.state.weather.day - g.laid < 3 ? `${words} ${T.flowers}` : words;
}

/** Flowers by the stone: they are really there till someone takes them or they are gone. */
export function layFlowers(ctx: SimContext, e: Entity, x: number, y: number): boolean {
  const F = ctx.content.rules.graves.flowers;
  const a = e.actor;
  if (!a) return false;
  if (a.weapon === F) {
    a.weapon = null;
    ctx.emit({ type: 'equip', entity: e.id, item: null });
  } else if (!removeItem(a.inventory, F, 1)) return false;
  const [cx, cy] = [x + 0.5, y + 0.5];
  const d = Math.hypot(e.pos.x - cx, e.pos.y - cy) || 1;
  const at = { x: cx + ((e.pos.x - cx) / d) * 0.65, y: cy + ((e.pos.y - cy) / d) * 0.65 };
  const z = ctx.tiles.ground(at.x, at.y);
  ctx.spawn('looseItem', at.x, at.y, { z, prevZ: z, item: { id: F, count: 1 } });
  act(ctx.state, e, 'layDown', 2.4);
  handle(ctx, e, 'lay', { x: at.x, y: at.y, z: z + 0.1 }, { item: F });
  ctx.emit({ type: 'laid', entity: e.id, x: at.x, y: at.y, z });
  const f = graveAt(ctx, x, y);
  if (f) f.g.laid = ctx.state.weather.day;
  return true;
}

/** E at a grave: flowers in the hand are laid on it, else it is read. Its kin, seeing flowers on it, think the better of whoever brought them. */
export function atGrave(ctx: SimContext, pl: Entity, x: number, y: number): void {
  const T = ctx.content.talk.graves;
  const R = ctx.content.rules.graves;
  const f = graveAt(ctx, x, y);
  if (pl.actor?.weapon === R.flowers && layFlowers(ctx, pl, x, y)) {
    if (!f) return;
    const kin = ctx.query.near(x, y, R.near).filter((o) => !!o.npc && !!o.ai && !o.dead && !o.ai.asleep && familyName(o.npc.name) === familyName(f.g.name));
    for (const o of kin) sway(ctx.state.factions, ctx.content.rules.people.remember, o, pl, R.warms);
    if (kin[0]) ctx.emit({ type: 'say', speaker: kin[0].id, text: fillText(T.thanks[ctx.rng.int(T.thanks.length)] ?? '', { name: f.g.name }) });
    return;
  }
  handle(ctx, pl, 'touch', { x: x + 0.5, y: y + 0.5, z: ctx.tiles.ground(x + 0.5, y + 0.5) + 0.7 });
  ctx.emit({ type: 'notice', player: pl.id, text: f ? epitaph(ctx, f.g) : T.worn });
}

/** Dug up: what was laid in with them comes to light, and the stone is nobody's now. Whose place it was, if any. */
export function openGrave(ctx: SimContext, x: number, y: number): number | undefined {
  const f = graveAt(ctx, x, y);
  if (!f) return undefined;
  f.list.splice(f.list.indexOf(f.g), 1);
  if (f.g.goods?.length) ctx.dropItems(x + 0.5, y + 0.5, ctx.tiles.ground(x + 0.5, y + 0.5) + 0.3, f.g.goods);
  return f.place;
}

/** Where a traveller fell a marker goes up beside their bag, with what did it. */
export function markFall(ctx: SimContext, e: Entity): void {
  const p = e.player;
  if (!p) return;
  const by = p.struck;
  delete p.struck;
  const on = ctx.content.rules.after.bury.on;
  const g = ctx.tiles.ground(e.pos.x, e.pos.y);
  if (Math.abs(e.z - g) > 1.5) return;
  for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [0, 2], [-2, 0], [0, -2]] as const) {
    const [x, y] = [Math.floor(e.pos.x) + i, Math.floor(e.pos.y) + j];
    if (!on.some((n) => ctx.content.tileIds[n] === ctx.tiles.kind(x, y)) || ctx.query.near(x + 0.5, y + 0.5, 0.7).some((o) => o !== e && !o.dead)) continue;
    if (layGrave(ctx, x, y, { list: (p.falls ??= []), g: { name: p.name, realm: ctx.state.realm, day: ctx.state.weather.day, how: 'fell', ...(by ? { by } : {}) } })) return;
  }
}

/** Those who died before anyone now living can say when: a few graves by a peopled place from the start, of the families still there. */
export function oldGraves(ctx: SimContext, loc: Location, spot: (k: number) => { x: number; y: number; k: number } | undefined): void {
  const { state, content } = ctx;
  const b = bookHere(state, content, loc);
  if (b.plots || !loc.populated) return;
  const folk = ctx.query.near(loc.pos.x, loc.pos.y, loc.radius + 20).filter((e) => e.npc?.locationId === loc.id && !e.dead).sort((p, q) => p.id - q.id);
  const r = makeRng({ rng: (state.seed ^ Math.imul(loc.id + 1, 0x51d7348d)) | 0 });
  const n = Math.min(content.rules.graves.old, Math.ceil(folk.length / 5));
  let k = b.graves ?? 0;
  for (let i = 0; i < n; i++) {
    const of = folk[r.int(folk.length)]?.npc;
    const at = spot(k);
    if (!of || !at) return;
    const list = (b.plots ??= []);
    layGrave(ctx, at.x, at.y, { list, g: { name: `${newGiven(content, loc, r.next())} ${familyName(of.name)}`, role: of.role, day: 0, how: r.chance(0.5) ? 'old' : 'oldBed' } });
    b.graves = k = at.k + 1;
  }
}

/** A grave due flowers from its kin: every day while it is fresh, now and then after. */
export const dueFlowers = (ctx: SimContext, g: Grave): boolean => {
  const { day } = ctx.state.weather;
  const R = ctx.content.rules.graves;
  return day - (g.laid ?? -Infinity) >= (g.day > 0 && day - g.day < R.fresh ? 1 : R.every);
};

/** What they fought or worked with, if whoever buries them finds it by the body, goes in the ground with them. */
export function graveGoods(ctx: SimContext, me: Entity, b: PlaceBook | undefined, name: string, x: number, y: number): void {
  const d = b?.dead?.find((o) => o.name === name);
  if (!d || d.goods) return;
  d.goods = [];
  const kept = ctx.query.near(x + 0.5, y + 0.5, 2.6).find((o) => {
    const def = o.item && !o.dead && o.heldBy === null ? itemDef(ctx.content, o.item.id) : undefined;
    return !!def && !def.burns && (!!def.armour || !!def.plays || def.category === 'weapon' || def.category === 'tool');
  });
  if (!kept?.item) return;
  kept.dead = true;
  addItem(d.goods, kept.item.id, kept.item.count);
  act(ctx.state, me, 'layDown', 2);
}
