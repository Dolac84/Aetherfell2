// What people need (hunger, rest, company, coin, the urge to roam) and the errands that take them away to meet it
import type { BehaviourKind, Content, Effect, Entity, ErrandDef, NeedDef, NpcData, RealmId, ThingDef, Vec2 } from '../types';
import { hasTool } from './crafting';
import { limbsLost } from './hands';
import { thingDef } from './helpers';

/**
 * Needs grow by the hour and ease where the person is (`at` routine place words), by what they eat (`sate` effects on
 * food) and by errands. A pressing need makes its `drives` behaviours more wanted, so the same weighted choosing that
 * picks a fight or a routine sends the hungry to eat and the broke to work, the hunt or the deep.
 */
export const NEEDS: Record<string, NeedDef> = {
  hunger: { perDay: 0.9, folk: 0.15, drives: { sate: 1.5, chores: 2, seek: 1 }, at: { tavern: { ease: 0.5, pay: 2 } } },
  rest: { perDay: 0.7, lived: 0.2, drives: { sleep: 3, seek: 1.2 }, at: { home: { ease: 0.25 } } },
  company: { perDay: 0.5, lived: 0.2, drives: { seek: 0.6 }, at: { tavern: { ease: 0.3 }, square: { ease: 0.15 } }, among: { ease: 0.15, reach: 4 } },
  coin: { perDay: 0.5, lived: 0.35, drives: { seek: 1, errand: 0.5 }, at: { work: { ease: 0.15, earn: 2 } }, busy: { ease: 0.15, earn: 2 } },
  /** Felt, not grown (sim/world/travelNeeds.ts): it follows the air, what they wear and the fire they stand by. */
  cold: { perDay: 0, drives: { seek: 3, sleep: 0.5 }, at: { home: { ease: 0, fire: true }, tavern: { ease: 0, fire: true } } },
  roam: { perDay: 0.12, drives: { errand: 0.5 } },
};

/** Tried most pressing need first; each needs its own need past `above` to set out. */
export const ERRANDS: Record<string, ErrandDef> = {
  journey: { need: 'roam', above: 0.6, to: 'town', range: [0, 0], stay: [2, 6], risk: 0.02, eases: { roam: 1, company: 0.5 }, sell: ['material'], drawn: { wander: 0.15 }, jobs: { trader: 1.5, brewer: 0.4 }, band: 2, cart: { thing: 'handcart', loot: 'traderCart' }, story: 'journeyed' },
  mine: { need: 'coin', above: 0.75, to: 'below', realm: 'underworld', range: [0, 1200], stay: [2, 6], drawn: { hunt: 0.05 }, jobs: { smith: 0.15 }, risk: 0.05, dig: 'quarry', loot: 'mine', store: ['material'], eases: { coin: 0.4, roam: 0.3 }, camp: 'campfire', band: 2, story: 'mined' },
  hunt: { need: 'hunger', above: 0.75, to: 'wild', range: [120, 450], stay: [1, 4], prey: 'food', risk: 0.06, eases: { roam: 0.3 }, drawn: { hunt: 0.1 }, jobs: { farmer: 0.3 }, camp: 'campfire', quarry: [1, 2], store: ['food'], band: 2, story: 'hunted' },
  trap: { need: 'coin', above: 0.7, to: 'wild', range: [150, 600], stay: [2, 5], prey: 'material', risk: 0.1, eases: { coin: 0.4, roam: 0.3 }, drawn: { hunt: 0.1 }, jobs: { trader: 0.3 }, camp: 'campfire', quarry: [1, 3], store: ['material'], band: 1, story: 'trapped' },
  // Out with a sickle to where healing herbs grow, picking them by hand.
  forage: { need: 'coin', above: 0.6, to: 'wild', range: [60, 320], stay: [1, 3], grows: 'herb', risk: 0.03, dig: 'cut', loot: 'forage', store: ['material', 'food'], eases: { coin: 0.4, roam: 0.2 }, jobs: { alchemist: 1, healer: 1 }, band: 1, story: 'foraged' },
  delve: { need: 'coin', above: 0.8, to: 'below', realm: 'underworld', range: [0, 1500], stay: [3, 8], like: { do: 'hunt', least: 3 }, drawn: { hunt: 0.1, defend: 0.05 }, jobs: { smith: 0.4 }, risk: 0.15, loot: 'delve', store: ['material'], eases: { roam: 0.6, coin: 0.3 }, camp: 'campfire', band: 3, story: 'delved' },
};

/** Which errand a person sets out on now, if any: each one their need calls for (less pressing for their job), weighed by need, job and likes. */
export function pickErrand(c: Content, e: Entity): [string, ErrandDef] | undefined {
  const needs = e.actor?.sheet.needs ?? {};
  const likes = e.ai?.likes ?? {};
  let best: [string, ErrandDef] | undefined;
  let bs = 0;
  for (const [kind, d] of Object.entries(c.errands)) {
    const v = needs[d.need] ?? 0;
    const job = (e.npc ? d.jobs?.[e.npc.role] : 0) ?? 0;
    if (v < d.above / (1 + job) || (d.like && (likes[d.like.do] ?? 0) < d.like.least) || (d.dig && !hasTool(c, e, d.dig))) continue;
    let pull = 1 + job;
    for (const [k, w] of Object.entries(d.drawn ?? {})) pull += (likes[k as BehaviourKind] ?? 0) * (w ?? 0);
    if (v * pull > bs) [best, bs] = [[kind, d], v * pull];
  }
  return best;
}

/** The realm a person on an errand is in now: past its `door` point (or there) its realm, else the one they set out from. */
export function errandRealm(c: Content, e: Entity, home: RealmId = 'overworld'): RealmId {
  const er = e.errand;
  const r = er ? c.errands[er.kind]?.realm : undefined;
  if (!er || !r || er.door === undefined) return home;
  if (er.stage === 'there' || er.stage === 'lost') return r;
  const ahead = er.stage === 'out' ? er.next : er.way.length - 1 - er.next;
  return (er.stage === 'out' ? ahead > er.door : ahead >= er.door) ? r : home;
}

export function ticksPerHour(c: Content): number {
  return (c.rules.day.minutes * 60 * 20) / 24;
}

/** Each need grown by `hours` of time (needs run 0..1). */
export function growNeeds(c: Content, needs: Record<string, number>, hours: number): void {
  for (const [id, def] of Object.entries(c.needs)) needs[id] = Math.min(1, (needs[id] ?? 0) + ((def.folk ?? def.perDay) * hours) / 24);
}

/** Needs past `above`, most pressing first. */
export function pressing(needs: Record<string, number> | undefined, above: number): [string, number][] {
  return Object.entries(needs ?? {}).filter(([, v]) => v >= above).sort((a, b) => b[1] - a[1]);
}

/** How much a person wants a behaviour: their like, raised by each need that drives it. */
export function wantOf(c: Content, like: number, kind: BehaviourKind, needs: Record<string, number> | undefined): number {
  if (!needs || like <= 0) return like;
  let m = 1;
  for (const id in needs) m += (needs[id] ?? 0) * (c.needs[id]?.drives[kind] ?? 0);
  return like * m;
}

/** Their own spot for a place word; 'work' is the first place of their role's morning routine. */
export function needSpot(c: Content, n: NpcData, word: string): Vec2 | undefined {
  const w = word === 'work' ? c.roles[n.role]?.routine?.morning?.[0] : word;
  return w ? n.haunts[w] : undefined;
}

/**
 * How much is lasting about a person, so whether a save must keep them: Infinity for what must stay (hired, a quest,
 * an errand, a lost limb, goods being made for you), else a deal struck, wounds plus feelings; under `rules.life.faint` they are remade from the seed instead.
 */
export function lasting(c: Content, e: Entity): number {
  if (!e.npc || e.npc.seat === undefined || e.errand || e.npc.questId !== null || e.faction !== c.rules.factions.folk) return Infinity;
  if (limbsLost(e) > 0 || e.actor?.working?.for !== undefined) return Infinity;
  // Someone you dealt with has your silver, a barer rack or other arms: made anew they would have forgotten the deal.
  let s = e.npc.dealt ? 1 : 0;
  s += e.maxHp > 0 ? 1 - e.hp / e.maxHp : 0;
  for (const v of Object.values(e.ai?.feels ?? {})) s += Math.abs(v);
  return s;
}

/** A child still growing. */
export const isYoung = (e: Entity): boolean => e.npc?.born !== undefined;

/** How big someone stands against a grown body: a child grows a little every day. */
export function grownBy(c: Content, tick: number, e: Entity): number {
  const born = e.npc?.born;
  if (born === undefined) return 1;
  const F = c.rules.family;
  const k = Math.max(0, Math.min(1, (tick - born) / (F.grown * 24 * ticksPerHour(c))));
  return F.size[0] + (F.size[1] - F.size[0]) * k;
}

/** A thing's body as it is now: what blows, shots, spells and other bodies meet. A child's (its def is the grown size) is as big as it is drawn. */
export function bodyOf(c: Content, tick: number, e: Entity, d: ThingDef = thingDef(c, e.def)): ThingDef['body'] {
  if (!isYoung(e)) return d.body;
  const k = grownBy(c, tick, e);
  return { ...d.body, radius: d.body.radius * k, height: d.body.height * k };
}

/** How tall a body stands now, lower while it crouches (rules.crouch). */
export function bodyHeight(c: Content, tick: number, e: Entity, d?: ThingDef): number {
  return bodyOf(c, tick, e, d).height * (e.actor?.crouch ? c.rules.crouch.height : 1);
}

/** Food whose every sated need is already below rules.travel.full: a full belly takes no more. */
export function tooFull(c: Content, e: Entity, use: readonly Effect[] | undefined): boolean {
  const needs = e.actor?.sheet.needs;
  const sates = (use ?? []).flatMap((f) => (f.type === 'sate' ? [f.need] : []));
  return !!needs && sates.length > 0 && sates.every((n) => (needs[n] ?? 0) < c.rules.travel.full);
}
