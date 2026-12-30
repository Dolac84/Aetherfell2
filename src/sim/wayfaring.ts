// Travel scrolls: the discovered places a reader can name, the page they pick one from, and who goes along.
import type { DialogueOption, DialogueView, Entity, ItemId, KnownPlace, Location, RealmId, SimContext, Vec2 } from '../types';
import { bagOf } from '../types';
import { direction, fillText, itemDef } from '../content';
import { landRealm } from './homes';
import { strayed } from './recall';
import { distanceWords } from './social/topics';

/** Places a page lists: a number key each, and one for turning it. */
const PAGE = 8;

/** Set down this far outside a place nobody has a square in. */
const EDGE = 6;

const lived = (ctx: SimContext, kind: string): boolean => !!ctx.content.sites[kind]?.villagers?.length;

const known = (l: Location, home: boolean): KnownPlace => {
  const sq = home ? l.landmarks?.['square'] : undefined;
  return { id: l.id, name: l.name, kind: l.kind, x: (sq ?? l.pos).x, y: (sq ?? l.pos).y, ...(sq ? {} : { edge: l.radius + EDGE }) };
};

/** The land's places the party has discovered. Below, they are as the reader remembers them (the land may run on another machine). */
export function knownPlaces(ctx: SimContext, e: Entity): KnownPlace[] {
  const { state, content } = ctx;
  const land = landRealm(content);
  const list = state.realm === land ? state.locations : e.player?.places ? undefined : state.stash[land]?.locations;
  const all = list ? list.filter((l) => l.discovered).map((l) => known(l, lived(ctx, l.kind))) : (e.player?.places ?? []);
  const far = (k: KnownPlace): number => Math.hypot(k.x - e.pos.x, k.y - e.pos.y);
  return all.sort((a, b) => Number(lived(ctx, b.kind)) - Number(lived(ctx, a.kind)) || far(a) - far(b) || a.id - b.id);
}

/** Travellers leaving the land take its places along in their heads. */
export function rememberPlaces(ctx: SimContext, ids: readonly number[]): void {
  if (ctx.state.realm !== landRealm(ctx.content)) return;
  for (const id of ids) {
    const e = ctx.state.entities.get(id);
    if (e?.player) e.player.places = knownPlaces(ctx, e);
  }
}

/** Who must come nearer before the reader can go: a party that can't part leaves a realm together; within one, whoever is near goes. */
export const leftBehind = (ctx: SimContext, e: Entity, to: RealmId): string[] => (ctx.parting || to === ctx.state.realm ? [] : strayed(ctx, e));

/** Opens the scroll: the page of places to pick from. */
export function askWhere(ctx: SimContext, e: Entity, id: ItemId): void {
  if (!e.player || e.actor?.using) return;
  if (knownPlaces(ctx, e).length === 0) {
    ctx.emit({ type: 'notice', player: e.id, text: ctx.content.talk.scroll.none });
    return;
  }
  e.player.dialogue = page(ctx, e, id, 0);
}

function page(ctx: SimContext, e: Entity, id: ItemId, from: number): DialogueView {
  const S = ctx.content.talk.scroll;
  const all = knownPlaces(ctx, e);
  const at = from < all.length ? from : 0;
  const options: DialogueOption[] = all.slice(at, at + PAGE).map((k) => {
    const d = Math.hypot(k.x - e.pos.x, k.y - e.pos.y);
    return { label: fillText(S.place, { name: k.name, dist: distanceWords(ctx, d), dir: direction(e.pos, k) }), action: 'goTo', arg: String(k.id) };
  });
  if (all.length > PAGE) options.push({ label: at + PAGE < all.length ? S.more : S.again, action: 'farther', arg: String(at + PAGE) });
  options.push({ label: S.no, action: 'farewell' });
  return { speaker: e.id, speakerName: itemDef(ctx.content, id)?.name ?? '', role: S.title, mood: '', text: S.ask, options, log: [] };
}

/** What the reader does with the open page: a place picked begins the reading. */
export function pickPlace(ctx: SimContext, e: Entity, opt: DialogueOption | undefined): DialogueView | null {
  const d = e.player?.dialogue;
  const a = e.actor;
  const id = bagOf(e).find((s) => itemDef(ctx.content, s.id)?.picks)?.id;
  if (!d || !a || !id || e.dead || (e.player?.downed ?? 0) > 0) return null;
  if (!opt) return d;
  if (opt.action === 'farther') return page(ctx, e, id, Number(opt.arg));
  const k = opt.action === 'goTo' ? knownPlaces(ctx, e).find((p) => String(p.id) === opt.arg) : undefined;
  if (!k) return null;
  const S = ctx.content.talk.scroll;
  const realm = landRealm(ctx.content);
  const away = leftBehind(ctx, e, realm);
  if (away.length > 0) return { ...d, text: fillText(S.wait, { who: away.join(' and ') }) };
  a.using = { item: id, t: 0, hp: e.hp, to: { realm, ...landing(k, e.pos) } };
  ctx.emit({ type: 'charge', entity: e.id, stage: 'start', x: e.pos.x, y: e.pos.y });
  for (const pid of Object.values(ctx.state.players)) {
    ctx.emit({ type: 'notice', player: pid, text: fillText(pid === e.id ? S.reads : S.friend, { name: e.player?.name ?? '', place: k.name }) });
  }
  return null;
}

/** In a town its square; anywhere else just outside, on the reader's side. */
function landing(k: KnownPlace, from: Vec2): Vec2 {
  if (!k.edge) return { x: k.x, y: k.y };
  const a = Math.atan2(from.y - k.y, from.x - k.x);
  return { x: k.x + Math.cos(a) * k.edge, y: k.y + Math.sin(a) * k.edge };
}
