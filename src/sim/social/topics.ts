// Daggerfall-style topics: the "Where is..." and "Tell me about..." menus, and the answers townsfolk give from what they know.
import { standing } from '../stances';
import type { DialogueOption, Entity, SimContext } from '../../types';
import { direction, fillText, hauntNow } from '../../content';

/** Most places or people a menu lists, nearest first (one number key each, with room for going back). */
const PEOPLE = 8;

export { direction };

export function distanceWords(ctx: SimContext, d: number): string {
  const rows = ctx.content.talk.dist;
  return (rows.find(([m]) => d < m) ?? rows[rows.length - 1])?.[1] ?? 'a long road';
}

function capital(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function placeName(ctx: SimContext, key: string): string {
  return ctx.content.structures[key]?.name ?? key;
}

/** The other folk of the speaker's place, nearest first. */
function townsfolk(ctx: SimContext, npc: Entity): Entity[] {
  const loc = npc.npc?.locationId;
  const out: Entity[] = [];
  for (const e of ctx.state.entities.values()) if (e !== npc && e.npc && !e.dead && e.npc.locationId === loc) out.push(e);
  return out.sort((a, b) => Math.hypot(a.pos.x - npc.pos.x, a.pos.y - npc.pos.y) - Math.hypot(b.pos.x - npc.pos.x, b.pos.y - npc.pos.y));
}

/** Names of the open grounds a city lays first (its castle grounds, cathedral close): the sights folk name before any shop. */
let greatNames: { of: SimContext['content']; names: Set<string> } | null = null;
function greatGrounds(ctx: SimContext): Set<string> {
  if (greatNames?.of !== ctx.content) {
    const names = new Set<string>();
    for (const site of Object.values(ctx.content.sites)) {
      const l = site?.layout;
      if (l && 'grounds' in l) for (const k of l.grounds?.kinds ?? []) if (k.first) names.add(k.name);
    }
    greatNames = { of: ctx.content, names };
  }
  return greatNames.names;
}

/** The options of a submenu ('where': the town's places and people; 'about': them, the news and what they think of others). */
export function submenu(ctx: SimContext, npc: Entity, which: string): DialogueOption[] {
  const ask = ctx.content.talk.ask;
  const back: DialogueOption = { label: ask.back, action: 'back' };
  if (which === 'where') return [...places(ctx, npc), ...people(ctx, npc, 'person'), back];
  if (which === 'about') {
    return [{ label: ask.rumour, action: 'rumour' }, { label: ask.self, action: 'self' }, { label: ask.need, action: 'need' }, { label: ask.me, action: 'me' }, ...people(ctx, npc, 'opinion'), back];
  }
  return [back];
}

function places(ctx: SimContext, npc: Entity): DialogueOption[] {
  const marks = ctx.state.locations.find((l) => l.id === npc.npc?.locationId)?.landmarks ?? {};
  // The town's great sights first (its open grounds, its centrepiece), then the nearest buildings of each kind.
  const great = (k: string): number => (greatGrounds(ctx).has(k) || ctx.content.structures[k]?.companions ? 0 : 1);
  const near = Object.entries(marks).sort(([ka, a], [kb, b]) => great(ka) - great(kb) || Math.hypot(a.x - npc.pos.x, a.y - npc.pos.y) - Math.hypot(b.x - npc.pos.x, b.y - npc.pos.y));
  return near.slice(0, PEOPLE).map(([k]) => ({ label: `The ${placeName(ctx, k)}`, action: 'place', arg: k }));
}

function people(ctx: SimContext, npc: Entity, action: 'person' | 'opinion'): DialogueOption[] {
  return townsfolk(ctx, npc).slice(0, PEOPLE).map((e) => ({ label: `${e.npc?.name ?? 'Someone'} the ${e.npc?.role ?? 'villager'}`, action, arg: String(e.id) }));
}

/** Where a place or person is. Folk who think poorly of the asker keep it to themselves. */
export function answer(ctx: SimContext, npc: Entity, asker: Entity, opt: DialogueOption): string {
  const talk = ctx.content.talk;
  const { rng } = ctx;
  const pick = (lines: readonly string[]): string => lines[rng.int(lines.length)] ?? '';
  if (standing(ctx, npc, asker).trust < ctx.content.stances.rows.wary.trust) return pick(talk.refuse);
  if (opt.action === 'place') {
    const key = opt.arg ?? 'square';
    const at = ctx.state.locations.find((l) => l.id === npc.npc?.locationId)?.landmarks?.[key];
    if (!at) return pick(talk.refuse);
    const d = Math.hypot(at.x - npc.pos.x, at.y - npc.pos.y);
    return capital(fillText(pick(talk.place), { what: placeName(ctx, key), dir: direction(npc.pos, at), dist: distanceWords(ctx, d) }));
  }
  const who = ctx.state.entities.get(Number(opt.arg));
  if (!who?.npc) return pick(talk.refuse);
  if (who === npc) return talk.me;
  const word = hauntNow(ctx.content, ctx.state, who);
  const at = word === 'field' ? talk.at.edge : word === 'home' || word === 'square' || word === 'edge' ? talk.at[word] : fillText(talk.at.building, { what: placeName(ctx, word) });
  const d = Math.hypot(who.pos.x - npc.pos.x, who.pos.y - npc.pos.y);
  return capital(fillText(pick(talk.person), { name: who.npc.name, role: who.npc.role, at, dir: direction(npc.pos, who.pos), dist: distanceWords(ctx, d) }));
}
