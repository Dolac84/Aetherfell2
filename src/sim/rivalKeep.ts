// Someone with a score gets away: out of a fight near a traveller into the land's life as a travelling group of one, wounds, gear, name and all
import type { Vec2, Entity, Group, Score, SimContext } from '../types';
import { addItem, bagOf } from '../types';
import { canHold, fillText, itemDef, ticksPerHour } from '../content';
import { fileAway } from './world/placeSleep';
import { journal, know, lookOf, markScore, heatOf, travellerNamed } from './scoreMarks';
import { setOff } from './groupClock';
import { homeOf, homeRealm, noteHome } from './homes';
import { personOf, topScore } from './rivals';

/** Takes whoever holds a score off the world and onto a record of their own. False when they hold none (they wander off like anyone); below the land they stay put, and climb out once the party has left. */
export function getAway(ctx: SimContext, e: Entity): boolean {
  const { state, content } = ctx;
  if (!e.scores?.length || !e.ai) return false;
  if (content.realms[state.realm]?.ground !== 'surface') return true;
  rob(ctx, e);
  keepAs(ctx, e);
  state.entities.delete(e.id);
  for (const s of e.scores) {
    const p = travellerNamed(state, s.with);
    if (!p) continue;
    if (!p.player?.rivals?.[e.id]) journal(ctx, fillText(content.scores.gotAway, { name: e.called ?? '', look: lookOf(ctx, e) }));
    know(ctx, p, e);
  }
  return true;
}

/** Those who got away below the land, once the party is out of there: up into the land over the spot. */
export function climbOut(ctx: SimContext): void {
  const { state, content } = ctx;
  if (content.realms[state.realm]?.ground !== 'surface') return;
  for (const [realm, w] of Object.entries(state.stash)) {
    if (!w?.entities.some((e) => e.scores?.length && !e.dead)) continue;
    const up = w.entities.filter((e) => e.scores?.length && !e.dead && e.ai);
    w.entities = w.entities.filter((e) => !up.includes(e));
    for (const e of up) {
      if (e.npc && !e.errand) e.npc.realm = realm;
      keepAs(ctx, e);
      for (const s of e.scores ?? []) {
        const p = travellerNamed(state, s.with);
        if (p) know(ctx, p, e);
      }
    }
  }
}

/** Townsfolk (asleep: nobody near to see them go) who cannot let it lie: they shut their door and set out after the traveller, and their town remembers it. */
export function setOut(ctx: SimContext): void {
  const { state, content } = ctx;
  const R = content.scores;
  if (state.tick % R.out >= content.rules.groups.every || content.realms[state.realm]?.ground !== 'surface') return;
  const old = state.tick - R.brood * 24 * ticksPerHour(content);
  for (const list of state.asleep.values()) {
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i] as Entity;
      const s = e.scores?.length && e.npc && !e.dead && !e.errand && !e.npc.hired && e.npc.questId === null ? topScore(ctx, e) : undefined;
      if (!s || !e.ai || heatOf(ctx, e, s) < R.cold || (s.marks.at(-1)?.tick ?? 0) > old || !travellerNamed(state, s.with)) continue;
      list.splice(i, 1);
      const look = lookOf(ctx, e);
      keepAs(ctx, e);
      (e.ai.likes ??= {}).hunt = Math.max(e.ai.likes.hunt ?? 0, R.resolve);
      const p = travellerNamed(state, s.with);
      if (p) (e.ai.feels ??= {})[p.id] = -1;
      if (p) know(ctx, p, e);
      noteHome(ctx, e, { what: R.leftNote, by: e.called ?? '', who: e.id, look, whom: s.with });
    }
  }
}

/** They let it go: someone with a home is back in it, anyone else drops out of the story. False while their home's realm is not kept here (they stay on the road). */
export function goHome(ctx: SimContext, g: Group): boolean {
  const { state, content } = ctx;
  const e = g.person;
  if (!e?.npc || !e.ai) {
    closeBook(ctx, g, content.scores.quiet);
    return true;
  }
  const realm = homeRealm(content, e);
  const kept = realm === state.realm ? undefined : state.stash[realm];
  if (realm !== state.realm && !kept) return false;
  for (const s of e.scores ?? []) s.settled = true;
  delete e.ai.band;
  e.site = e.npc.locationId;
  e.pos = { ...e.npc.home };
  e.sleptAt = state.tick;
  if (kept) kept.entities.push(e);
  else fileAway(state, e, content.rules.life.area);
  noteHome(ctx, e, { what: content.scores.homeNote, by: e.called ?? '', who: e.id, look: lookOf(ctx, e), whom: e.scores?.[0]?.with ?? '' });
  closeBook(ctx, g, fillText(content.scores.wentHome, { place: homeOf(state, content, e)?.name ?? 'their own' }));
  return true;
}

/** Nothing more will come of the one this group is: every traveller's page on them says how it ended. */
export function closeBook(ctx: SimContext, g: Group, how: string): void {
  const e = personOf(ctx.state, g) ?? g.person;
  if (e) close(ctx, e.id, how);
}

function close(ctx: SimContext, who: number, how: string): void {
  const { state } = ctx;
  for (const p of [...Object.values(state.players).map((id) => state.entities.get(id)), ...Object.values(state.absent)]) {
    const n = p?.player?.rivals?.[who];
    if (n && !n.over) n.over = how;
  }
}

/** A person ready to be kept on a record: nothing of the fight left on them but the wounds. */
export function stow(e: Entity, band: number): void {
  delete e.ai?.mount;
  delete e.seat;
  e.status = {};
  e.vel = { x: 0, y: 0 };
  delete e.kb;
  delete e.site;
  for (const s of e.scores ?? []) delete s.said;
  if (e.actor) {
    e.actor.swing = null;
    e.actor.charge = null;
    e.actor.wantSwing = null;
    e.actor.wantGuard = false;
    e.actor.lastAttacker = null;
    e.actor.crouch = false;
  }
  const ai = e.ai;
  if (!ai) return;
  Object.assign(ai, { mode: 'idle', target: null, goal: null, think: 0, band });
  for (const k of ['path', 'aim', 'raid', 'trek', 'yielded', 'bound', 'swag', 'terms', 'beaten', 'routed', 'shaken', 'defiant', 'heard', 'trail', 'aware', 'chat', 'tend', 'balk', 'stuck', 'speaks', 'demand', 'lurk'] as const) delete ai[k];
}

/** A group of one, making off to lie low well away from whoever is nearest. */
function keepAs(ctx: SimContext, e: Entity): Group {
  const { state, content } = ctx;
  const R = content.scores;
  const G = (state.groups ??= { list: [], next: 0 });
  const at = { x: e.pos.x, y: e.pos.y };
  let from = { x: at.x - 1, y: at.y };
  let bd = Infinity;
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    const d = p ? Math.hypot(p.pos.x - at.x, p.pos.y - at.y) : Infinity;
    if (p && d > 0.5 && d < bd) [bd, from] = [d, { x: p.pos.x, y: p.pos.y }];
  }
  const a = Math.atan2(at.y - from.y, at.x - from.x);
  // Out of sight of any town, whose watch would have them: as near to straight away as that allows.
  const lair = (turn: number): Vec2 => ({ x: at.x + Math.cos(a + turn) * R.away, y: at.y + Math.sin(a + turn) * R.away });
  const clear = (p: Vec2): boolean => state.locations.every((l) => Math.hypot(l.pos.x - p.x, l.pos.y - p.y) > l.radius + R.clearOf);
  const home = lair([0, 0.6, -0.6, 1.2, -1.2].find((turn) => clear(lair(turn))) ?? 0);
  const def = content.groups[R.group];
  const needs = Object.fromEntries(Object.keys(def?.needs ?? {}).map((k) => [k, 0]));
  const g: Group = { id: G.next++, kind: R.group, name: e.called ?? '', home, needs: { ...needs, rest: 1, word: 0.8, ready: e.ai?.saw ? 1 : 0, grudge: Math.max(0, ...(e.scores ?? []).map((s) => heatOf(ctx, e, s))) }, journey: 'home', stage: 'out', from: at, to: home, start: state.tick, end: state.tick };
  G.list.push(g);
  stow(e, g.id);
  g.person = e;
  setOff(ctx, g, { id: def?.journeys.find((j) => content.journeys[j]?.to === 'home') ?? 'home', to: home }, at);
  return g;
}

const latest = (s: Score, what: string): number => s.marks.map((m) => m.what).lastIndexOf(what);

/** Whoever laid a traveller low and was not bought off helps themselves to the best thing in the bag that fell there: out of that bag, into their hands. */
function rob(ctx: SimContext, e: Entity): void {
  const { state, content } = ctx;
  const R = content.scores;
  for (const s of e.scores ?? []) {
    const p = travellerNamed(state, s.with);
    const f = p?.player?.fell;
    if (!p || !f || f.realm !== state.realm || latest(s, R.felled) <= latest(s, content.scenes.felled.marks.buy) || Math.hypot(f.x - e.pos.x, f.y - e.pos.y) > R.loot) continue;
    const bag = [...state.entities.values()].find((o) => o.def === content.rules.items.fallenBag && !o.dead && Math.hypot(o.pos.x - f.x, o.pos.y - f.y) < 3);
    const best = bag?.stored?.filter((x) => itemDef(content, x.id)?.weapon || itemDef(content, x.id)?.armour).sort((a, b) => (itemDef(content, b.id)?.value ?? 0) - (itemDef(content, a.id)?.value ?? 0))[0];
    if (!bag?.stored || !best || !e.actor) continue;
    if (--best.count <= 0) bag.stored = bag.stored.filter((x) => x !== best);
    const old = e.actor.weapon;
    if (itemDef(content, best.id)?.weapon && canHold(content, e, best.id)) {
      e.actor.weapon = best.id;
      if (old) addItem(bagOf(e), old, 1);
    } else addItem(bagOf(e), best.id, 1);
    markScore(ctx, e, p, R.took, { item: best.id });
  }
}

/** One of them is dead: a traveller who had to do with them and is by sees it end; else whoever lives near finds them, and tells of it. */
export function ended(ctx: SimContext, e: Entity, killer: Entity | undefined, place: string): void {
  const { state, content } = ctx;
  const R = content.scores;
  for (const s of e.scores ?? []) {
    const p = travellerNamed(state, s.with);
    const n = p?.player?.rivals?.[e.id];
    if (!p || !n || Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) > content.rules.awake) continue;
    n.over = fillText(killer === p ? R.killed : R.died, { place });
    journal(ctx, `${n.name}: ${n.over}`);
  }
  close(ctx, e.id, R.quiet);
  const l = state.locations.find((o) => o.name === place && content.sites[o.kind]?.villagers);
  if (e.npc?.seat !== undefined && e.site === undefined) noteHome(ctx, e, { what: 'died', seat: e.npc.seat });
  if (l && !killer?.player) state.queues.places.push({ place: l.id, what: R.deadNote, by: e.called ?? '', who: e.id, look: lookOf(ctx, e), whom: e.scores?.[0]?.with ?? '' });
}
