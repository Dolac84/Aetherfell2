// One reading of how a body looks to others: blood on it, limbs gone, colours, steel, coat and worth; and the same in words
import type { Content, Entity, FactionId, SeenDef } from '../types';
import { limbsLost } from './hands';
import { itemDef } from './itemDefs';
import { aName, thingDef } from './helpers';

/** What a stain on part `region` lies on: the piece worn there (it keeps it when taken off), else the body. */
export const stainOn = (e: Entity, region: string): string => (e.worn?.[region] ?? region).split('@')[0] ?? region;

/** Blood showing on part `region`, 0..1. */
export const bloodOn = (e: Entity, region: string): number => e.actor?.stains?.[stainOn(e, region)] ?? 0;

/** The bloodiest part of what shows, 0..1. */
export function bloodOf(c: Content, e: Entity): number {
  let most = 0;
  if (e.actor?.stains) for (const r of Object.keys(c.gear.regions)) most = Math.max(most, bloodOn(e, r));
  return most;
}

/** The side whose colours are worn, if any and not its own. */
export function coloursOf(c: Content, e: Entity): FactionId | undefined {
  for (const id of Object.values(e.worn ?? {})) {
    const side = itemDef(c, id)?.side;
    if (side && side !== e.faction) return side;
  }
  return undefined;
}

function measure(c: Content, e: Entity, by: SeenDef['by']): number {
  switch (by) {
    case 'blood': return bloodOf(c, e);
    case 'lost': return limbsLost(e);
    case 'colours': return coloursOf(c, e) ? 1 : 0;
    case 'coatless': return e.worn?.torso ? 0 : 1;
    case 'plates': return Object.values(e.worn ?? {}).filter((id) => itemDef(c, id)?.material === 'metal').length;
    case 'worth': return Object.values(e.worn ?? {}).reduce((n, id) => n + (itemDef(c, id)?.value ?? 0), 0);
  }
}

/** Every row of `Content.seen` a body shows now, most striking first. */
export const looksOf = (c: Content, e: Entity): string[] => Object.keys(c.seen.rows).filter((k) => measure(c, e, c.seen.rows[k]?.by ?? 'blood') >= (c.seen.rows[k]?.least ?? 1));

/** A row's entry for this onlooker: by role, else kind, else side. */
export function forWho<T>(c: Content, m: Readonly<Record<string, T>> | undefined, e: Entity): T | undefined {
  return m && (m[e.npc?.role ?? ''] ?? m[e.def] ?? m[thingDef(c, e.def).faction ?? e.faction]);
}

/** How a look lifts or lowers `e`'s regard for `o`; those fond of them mind less, and only worry. */
export function lookFeel(c: Content, e: Entity, o: Entity): number {
  const fond = (e.ai?.feels?.[o.id] ?? 0) > c.barkRules.friend;
  const mind = c.districts[e.npc?.ward ?? '']?.mind ?? 1;
  let n = 0;
  for (const k of looksOf(c, o)) {
    const f = forWho(c, c.seen.rows[k]?.feel, e) ?? 0;
    n += f < 0 ? f * (fond ? c.seen.liked : 1) * mind : f;
  }
  return n;
}

/** What a stranger could say of them: a limb short, bloody, what they are, and what they have on. */
export function lookWords(c: Content, e: Entity): string {
  const P = c.scores.parts;
  const lost = [...Object.keys(e.severed ?? {}).map((r) => P[r]?.look).filter((w) => w !== undefined), ...(e.player?.scars?.length ? [c.scores.scarred] : [])].join(', ');
  const coat = itemDef(c, e.worn?.torso ?? '') ?? itemDef(c, e.worn?.back ?? '');
  const on = coat ? ` in ${aName(coat.name.toLowerCase())}` : '';
  const base = `${lost ? `${lost} ` : ''}${bloodOf(c, e) >= (c.seen.rows.bloodied?.least ?? 1) ? 'bloodied ' : ''}${thingDef(c, e.def).name.toLowerCase()}`;
  return `${/^(?!one)[aeiou]/i.test(base) ? 'an' : 'a'} ${base}${on}`;
}

const CLOTHES = ['torso', 'back', 'head'];

/** What a witness would know them by again: the clothes on them (`+` the coat) and the limbs they lack (`-`). */
export function marksOf(e: Entity): string[] {
  const worn = CLOTHES.flatMap((r) => (e.worn?.[r] ? [`${r === 'torso' ? '+' : ''}${stainOn(e, r)}`] : []));
  return [...worn, ...Object.entries(e.severed ?? {}).map(([r, l]) => `-${r}${l.join('+')}`)];
}

/** Would someone told of `marks` know this body by them: the same limb gone, or enough of the same clothes? */
export function looksLike(c: Content, marks: readonly string[], e: Entity): boolean {
  const now = marksOf(e);
  if (marks.some((m) => m.startsWith('-') && now.includes(m))) return true;
  const worn = marks.filter((m) => !m.startsWith('-'));
  if (!worn.length) return !now.some((m) => !m.startsWith('-'));
  // The coat is what is remembered (it is marked first): in another, they are someone else.
  if (worn[0]?.startsWith('+') && !now.includes(worn[0])) return false;
  return worn.filter((m) => now.includes(m)).length >= worn.length * c.seen.match;
}
