// Builds entities from their definitions: the shared body parts, a character sheet for every actor, and what a new body comes with
import type { BodyLook, Content, Entity, Making, MakingRules, PersonMind, Rng, Sheet, SkillId, SpawnInit, ThingId } from '../types';
import { addItem } from '../types';
import { newPlayer } from './simState';
import { itemDef, raiseSkill, rollLoot, rollOutfit, thingDef, parseGear, wardOf } from '../content';

/** Builds an entity from its definition. Only instance data lives on the entity. */
export function makeEntity(content: Content, id: number, def: ThingId, x: number, y: number, init: SpawnInit = {}): Entity {
  const d = thingDef(content, def);
  const hp = d.health?.hp ?? 1;
  const base: Entity = {
    id,
    def,
    pos: { x, y },
    prev: { x, y },
    vel: { x: 0, y: 0 },
    z: 0,
    prevZ: 0,
    vz: 0,
    angle: 0,
    hp,
    maxHp: hp,
    faction: d.faction ?? content.rules.factions.default,
    status: {},
    invuln: 0,
    dead: false,
    heldBy: null,
    thrownBy: null,
    age: 0,
    cooldown: 0,
  };
  if (d.actor) {
    // Off its feet until physics first finds its floor: only then may a standing body rest between physics turns.
    base.actor = { weapon: null, inventory: [], swing: null, guard: null, guardSince: 0, lastAttacker: null, onGround: false, wantSwing: null, wantGuard: false, holding: null, sheet: newSheet(content, d.mind) };
  }
  if (d.brain) base.ai = { mode: 'wander', target: null, goal: null, think: 0, home: { x, y } };
  if (d.container) base.container = { opened: false, locked: !!d.container.lock };
  if (d.station) base.control = { v: 0, by: null };
  if (d.craft) base.craft = { bare: true, anchor: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0 }, vz: 0, spin: 0, prevYaw: base.angle, goal: null };
  if (d.store) base.stored = [];
  return { ...base, ...init, id, def, pos: { x, y }, prev: { x, y } };
}

/**
 * Whatever a newly made body comes with: worn and held gear from its outfit (unless it was handed
 * its own), a bag filled from its `carries` loot table, and a person's own likes.
 */
export function dress(content: Content, e: Entity, rng: Rng): void {
  const d = content.things[e.def];
  let withs: string[] = [];
  // City folk go about in what their part of town can afford (a uniform is the same anywhere), with the purse to match.
  const ward = content.roles[e.npc?.role ?? '']?.arms ? undefined : wardOf(content, e);
  if (d?.outfit && !e.worn && !e.actor?.weapon) {
    const got = rollOutfit(content.gear, rng, ward?.wears ?? d.outfit, d.wears ?? []);
    if (got.worn) e.worn = got.worn;
    if (got.held && e.actor) e.actor.weapon = got.held;
    withs = got.with;
  }
  if (d?.carries && e.actor && e.actor.inventory.length === 0) for (const s of rollLoot(content, d.carries, rng, e.deep)) addItem(e.actor.inventory, s.id, s.id === content.rules.currency ? Math.max(1, Math.round(s.count * (ward?.purse ?? 1))) : s.count);
  for (const l of withs) if (e.actor) for (const s of rollLoot(content, l, rng, e.deep)) addItem(e.actor.inventory, s.id, s.count);
  // A person's likes stray a little from their kind's, so no two act quite alike.
  if (d?.mind && e.ai && !e.ai.likes) {
    const spread = content.rules.people.spread;
    e.ai.likes = Object.fromEntries(Object.entries(d.mind.likes).map(([k, v]) => [k, (v ?? 0) * (1 + rng.range(-spread, spread))]));
  }
  // People start part way into each need, so a town does not all go hungry at once (from their id: the shared dice are left alone).
  if (d?.mind && e.actor && !e.actor.sheet.needs) e.actor.sheet.needs = Object.fromEntries(Object.keys(content.needs).filter((k) => content.needs[k]!.perDay > 0).map((k, i) => [k, (((Math.imul(e.id + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0) % 1000) / 2000]));
}

/** A fresh character sheet (content.rules.sheet), with the runes and spells a person's mind starts out knowing. */
export function newSheet(content: Content, mind?: PersonMind): Sheet {
  const r = content.rules.sheet;
  const skills = Object.fromEntries(Object.keys(content.rules.skills).map((k) => [k, { level: 1, xp: 0 }])) as Record<SkillId, { level: number; xp: number }>;
  const sheet: Sheet = { stamina: r.stamina, maxStamina: r.stamina, mana: r.mana, maxMana: r.mana, runes: [...(mind?.runes ?? [])], prepared: [], stats: { ...r.stats }, skills };
  if (mind?.spells) sheet.spells = mind.spells.map((s) => ({ ...s, runes: [...s.runes] }));
  return sheet;
}

/** A new traveller's kit from content.rules.start, or from what they chose (`making`, checked against content.making). */
export function startKit(content: Content, e: Entity, making?: Making): void {
  const st = content.rules.start;
  const mk = content.making;
  const own = (o: object, k: unknown): boolean => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const armour = making && own(mk.armours, making.armour) ? mk.armours[making.armour] : undefined;
  if (e.actor) {
    e.actor.sheet.runes = [...content.startingRunes];
    e.actor.sheet.prepared = st.prepared.filter((r) => content.startingRunes.includes(r));
    e.actor.inventory = st.inventory.map((s) => ({ ...s }));
    if (st.wield) e.actor.weapon = st.wield;
    if (making) {
      const origin = own(mk.origins, making.origin) ? mk.origins[making.origin as string] : undefined;
      if (origin) {
        const st = e.actor.sheet.stats;
        st.might += origin.stats.might ?? 0;
        st.grace += origin.stats.grace ?? 0;
        st.will += origin.stats.will ?? 0;
        for (const s of origin.kit) if (own(content.items, s.id)) addItem(e.actor.inventory, s.id, s.count);
      }
      if (mk.weapons.includes(making.weapon)) e.actor.weapon = making.weapon;
      const skills = [...new Set(making.skills)].filter((s): s is SkillId => own(content.rules.skills, s)).slice(0, mk.picks);
      for (const sk of skills) for (let i = 0; i < mk.boost; i++) raiseSkill(content, e, sk);
      e.hp = e.maxHp;
      e.actor.sheet.stamina = e.actor.sheet.maxStamina;
      e.actor.sheet.mana = e.actor.sheet.maxMana;
    }
  }
  if (making && e.player) e.player.look = cleanLook(mk, making.look);
  for (const id of armour ? [...armour.worn, ...mk.wornToo] : st.worn) {
    const region = itemDef(content, id)?.armour?.region;
    // Each traveller's own cut (gear make): two in the same kit are not one to look at, nor to whoever is after one of them.
    const own = e.player && parseGear(content.gear, id) && !id.includes('~') ? `${id}~${1 + (nameHash(e.player.name) % 99991)}` : id;
    if (region) (e.worn ??= {})[region] = own;
  }
}

const nameHash = (s: string): number => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** A traveller made from these choices, standing alone (the making screen shows it before setting out). */
export function previewTraveller(content: Content, making: Making): Entity {
  const e = makeEntity(content, 1, 'player', 0, 0, { player: newPlayer('preview', '', { x: 0, y: 0 }) });
  startKit(content, e, making);
  return e;
}

/** A chosen look kept to what the making screen offers (it may come from a friend's machine). */
function cleanLook(mk: MakingRules, l: BodyLook): BodyLook {
  const near = (list: readonly number[], v: number): number => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), 1);
  const colors: Record<string, string> = {};
  for (const [slot, list] of Object.entries(mk.colors)) {
    const c = l.colors?.[slot];
    if (typeof c === 'string' && list.includes(c)) colors[slot] = c;
  }
  return {
    shape: Math.max(0, Math.min(63, Math.floor(Number(l.shape) || 0))),
    tall: near(mk.tall, Number(l.tall) || 1),
    wide: near(mk.wide, Number(l.wide) || 1),
    colors,
    features: [...mk.features, ...Object.entries(mk.styles).flatMap(([g, ways]) => ways.map((w) => `${g}.${w}`))].filter((f) => Array.isArray(l.features) && l.features.includes(f)),
  };
}
