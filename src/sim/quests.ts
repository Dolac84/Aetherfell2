// Quests as one set of goal checks for every row of content/quests.ts: when one may be put, how it is made, counted and worded
import { countriesRound } from './world/countries';
import type { Entity, Location, PlaceEvent, Quest, QuestDef, SimContext } from '../types';
import { standingOf } from '../types';
import { fillText, itemDef, kindCount, pluralName, thingDef, wardOf } from '../content';
import { groupAt } from './groupClock';
import { bookAt, landRealm } from './homes';
import { herdLeft, isHerd } from './herds';
import { goodsOf, storesOf, takeFrom } from './stores';

const note = (ctx: SimContext, text: string): void => {
  ctx.state.journal.push({ tick: ctx.state.tick, day: ctx.state.weather.day, text });
  ctx.emit({ type: 'journal', text });
};

/** Within `near` m of a place's edge. */
const nearPlace = (l: Location, near: number, x: number, y: number): boolean => Math.hypot(x - l.pos.x, y - l.pos.y) <= l.radius + near;

/** How many of a kind of creature are about a place now (alive and not beaten, within `near` of its edge). */
function about(ctx: SimContext, l: Location, kind: string, near: number): number {
  let n = 0;
  for (const e of ctx.state.entities.values()) if (e.def === kind && !e.dead && !e.ai?.beaten && nearPlace(l, near, e.pos.x, e.pos.y)) n++;
  return n;
}

/** Whether none of a kind are left about a place, seen or unseen: none awake or asleep there, no band of them, their stretch of the wild empty. */
function noneLeft(ctx: SimContext, l: Location, kind: string, near: number): boolean {
  const { state, content } = ctx;
  if (about(ctx, l, kind, near) > 0) return false;
  for (const list of state.asleep.values()) for (const e of list) if (e.def === kind && !e.dead && nearPlace(l, near, e.pos.x, e.pos.y)) return false;
  for (const g of state.groups?.list ?? []) {
    if (g.lost || g.live || content.groups[g.kind]?.member !== kind) continue;
    const at = groupAt(g, state.tick);
    if (nearPlace(l, near, at.x, at.y)) return false;
  }
  return !isHerd(ctx, kind) || herdLeft(ctx, kind, l.pos.x, l.pos.y) < 1;
}

/** The middle of the nearest stretch of a far country round here (none near enough to be talked of). */
export function wayTo(ctx: SimContext, from: { x: number; y: number }, land: string): { x: number; y: number } | undefined {
  if (ctx.content.realms[ctx.state.realm]?.ground !== 'surface') return undefined;
  return countriesRound(ctx.state.seed, from.x, from.y, 1).filter((k) => k.id === land).sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
}

/**
 * What a row asks of a place now, if the world shows the need: an event's foe, lost one or caravan, else a standing
 * job's creature really about, goods really short in the store, a place of the kind still unfound.
 */
function need(ctx: SimContext, l: Location, def: QuestDef, ev?: PlaceEvent): { target: string; needed: number } | undefined {
  const { state, content } = ctx;
  const count = def.count ?? 1;
  if (def.goal === 'cull') {
    const target = def.target ?? ev?.foe;
    if (!target) return undefined;
    if (ev) return { target, needed: Math.max(1, Math.min(def.most ?? count, ev.n ?? 1)) };
    if (def.near === undefined) return { target, needed: count };
    const seen = about(ctx, l, target, def.near);
    return seen > 0 ? { target, needed: Math.min(count, seen) } : undefined;
  }
  if (def.goal === 'fetch') {
    if (!def.target) return undefined;
    // What only a far country has is asked for outside it, by folk near enough to have heard of it.
    if (def.from && (l.country === def.from || !wayTo(ctx, l.pos, def.from))) return undefined;
    // Asked only while the store is short of it (an event row: its trouble is the shortage).
    return ev || kindCount(content, goodsOf(state, content, l.id, true), def.target) < count ? { target: def.target, needed: count } : undefined;
  }
  if (def.goal === 'find') return ev?.by && ev.at ? { target: ev.by, needed: 1 } : undefined;
  if (def.goal === 'escort') {
    const band = state.groups?.list.find((x) => x.id === ev?.band);
    return ev?.by && band && !band.lost && band.stage === 'there' && band.target === l.id ? { target: ev.by, needed: 1 } : undefined;
  }
  return undefined;
}

/** The best name the party has at a place (pay and how often folk ask go up with it). */
export function bestStanding(ctx: SimContext, place: number): number {
  const b = bookAt(ctx.state, ctx.content, ctx.state.realm, place);
  let best = 0;
  for (const id of Object.values(ctx.state.players)) best = Math.max(best, standingOf(b, ctx.state.entities.get(id)?.player?.name));
  return best;
}

/** A quest of row `key` put by `giver` for place `place`, its pay set aside from the purse; none if the world shows no need. */
export function makeQuest(ctx: SimContext, place: number, key: string, giver: Entity, ev?: PlaceEvent): Quest | undefined {
  const { state, content } = ctx;
  const def = content.quests[key];
  const l = state.locations[place];
  if (!def || !l || l.id !== place || !giver.npc) return undefined;
  if (def.sites && !def.sites.includes(l.kind)) return undefined;
  const n = need(ctx, l, def, ev);
  if (!n) return undefined;
  // Pay by the job: so much a head (by how hard the foe is to bring down) or a portion, more the better they know you.
  const hard = def.goal === 'cull' ? (thingDef(content, n.target)?.health?.hp ?? 100) / 100 : 1;
  const liked = 1 + content.rules.places.quests.liked * bestStanding(ctx, place);
  // The rich pay in silver, the poor in what they think of you (DistrictWays.thanks).
  const lean = 1 + content.rules.places.quests.wealth * ((wardOf(content, giver)?.wealth ?? 0.5) - 0.5);
  const pay = Math.round((def.reward + (def.each ?? 0) * n.needed * hard) * liked * lean);
  // A place with stores pays out of its purse; folk with none (the dwellers below) pay as they promise.
  const reward = storesOf(state, content, place).length ? takeFrom(state, content, place, content.rules.currency, pay) : pay;
  if (reward <= 0) return undefined;
  const band = def.goal === 'escort' ? state.groups?.list.find((x) => x.id === ev?.band) : undefined;
  return {
    id: state.nextQuestId++,
    title: fillText(def.title, { place: l.name, by: ev?.by ?? '' }),
    giver: giver.id,
    giverName: giver.npc.name,
    kind: def.goal,
    job: key,
    targetKind: n.target,
    ...(def.what ? { what: def.what } : {}),
    targetLocation: place,
    home: { realm: state.realm, name: l.name, at: { x: l.pos.x, y: l.pos.y } },
    needed: n.needed,
    progress: 0,
    state: 'offered',
    reward,
    ...(ev?.at ? { at: { x: ev.at.x, y: ev.at.y }, realm: ev.realm } : {}),
    ...(band ? { band: band.id, came: band.came ?? 0 } : {}),
  };
}

/** The place that asked, while the party is in its realm. */
const askedBy = (ctx: SimContext, q: Quest): Location | undefined => ((q.home?.realm ?? landRealm(ctx.content)) === ctx.state.realm ? ctx.state.locations[q.targetLocation ?? -1] : undefined);

/** What a quest asks, in a few words for the journal ("Kill 3 wolves", "Bring 2 wolf pelts"). */
export function questGoal(ctx: SimContext, q: Quest): { goal: string; plural: string } {
  if (q.kind === 'cull') {
    const plural = pluralName(thingDef(ctx.content, q.targetKind));
    return { goal: `Deal with ${q.needed} ${plural}${q.job && ctx.content.quests[q.job]?.near !== undefined ? ` near ${q.home?.name ?? 'there'}` : ''}`, plural };
  }
  if (q.kind === 'fetch') {
    const name = (itemDef(ctx.content, q.targetKind)?.name ?? q.targetKind).toLowerCase();
    const plural = q.needed > 1 && !name.endsWith('s') && itemDef(ctx.content, q.targetKind) ? `${name}s` : name;
    return { goal: `Bring ${q.needed} ${plural}`, plural };
  }
  if (q.kind === 'find') return { goal: `Find where ${q.targetKind} was last`, plural: q.targetKind };
  if (q.kind === 'escort') return { goal: `See ${q.targetKind} safe to their stop`, plural: q.targetKind };
  return { goal: `Find ${q.what ?? 'the place'}`, plural: q.what ?? 'the place' };
}

/** One the party killed or beat (sim/behind.ts, sim/routed.ts) counts once toward the culls it fits (a job about a place: only near it). */
export function questCount(ctx: SimContext, def: string, who: number, at: { x: number; y: number } | undefined): void {
  const { state, content } = ctx;
  for (const q of state.quests) {
    if (q.state !== 'active' || q.kind !== 'cull' || q.targetKind !== def || q.progress >= q.needed || q.counted?.includes(who)) continue;
    const near = q.job ? content.quests[q.job]?.near : undefined;
    const l = askedBy(ctx, q);
    if (near !== undefined && at && !(l && nearPlace(l, near, at.x, at.y))) continue;
    q.progress++;
    (q.counted ??= []).push(who);
    if (q.progress >= q.needed) note(ctx, `Quest: enough ${pluralName(thingDef(content, q.targetKind))} are dealt with. Return to ${q.giverName}.`);
    else for (const id of Object.values(state.players)) ctx.emit({ type: 'notice', player: id, text: `${q.title}: ${q.progress} of ${q.needed}` });
  }
}

/** A quest giver died: their job, taken on or not, has nobody left to be done for (the journal says so if it was taken on). */
export function giverGone(ctx: SimContext, id: number): void {
  for (const q of ctx.state.quests) {
    if (q.giver !== id || q.state === 'done' || q.state === 'lost') continue;
    if (q.state === 'active') note(ctx, `Quest lost: ${q.title}. ${q.giverName} is dead, and nobody else will pay for it.`);
    q.state = 'lost';
  }
}

/**
 * The checks that are not kills: a cull is done once none are left about, a fetch counts the most any traveller carries (handed over when reporting back), an
 * escort when its caravan reaches its stop
 * with a traveller by, a find when a traveller reaches the spot. Also lets a fallen bag's mark go once it is emptied.
 */
export function questProgress(ctx: SimContext): void {
  const { state, content } = ctx;
  for (const q of state.quests) {
    if (q.state !== 'active') continue;
    const before = q.progress;
    if (q.kind === 'fetch') {
      let most = 0;
      for (const id of Object.values(state.players)) {
        const inv = state.entities.get(id)?.actor?.inventory;
        if (inv) most = Math.max(most, kindCount(content, inv, q.targetKind));
      }
      q.progress = Math.min(q.needed, most);
    } else if (q.kind === 'cull' && q.progress > 0 && q.progress < q.needed) {
      // The party had a hand in it and none are left about (looked for by someone who is there): the job is done.
      const near = q.job ? content.quests[q.job]?.near : undefined;
      const l = askedBy(ctx, q);
      const there = near !== undefined && !!l && Object.values(state.players).some((id) => {
        const p = state.entities.get(id);
        return !!p && nearPlace(l, near, p.pos.x, p.pos.y);
      });
      if (!there || !l || near === undefined || !noneLeft(ctx, l, q.targetKind, near)) continue;
      q.progress = q.needed;
      note(ctx, `Quest: no ${pluralName(thingDef(content, q.targetKind))} are left about ${l.name}. Return to ${q.giverName}.`);
      continue;
    } else if (q.kind === 'escort' && q.progress < q.needed && (q.realm ?? 'overworld') === state.realm) {
      const b = state.groups?.list.find((x) => x.id === q.band);
      if (!b || b.lost || ((b.came ?? 0) > (q.came ?? 0) && !b.seen)) {
        q.state = 'lost';
        note(ctx, `Quest failed: ${q.targetKind} did not come safe to their stop.`);
        continue;
      }
      if ((b.came ?? 0) > (q.came ?? 0)) q.progress = q.needed;
    } else if (q.kind === 'find' && q.at && q.progress < q.needed && (q.realm ?? 'overworld') === state.realm) {
      const reach = content.rules.places.quests.reach;
      for (const id of Object.values(state.players)) {
        const p = state.entities.get(id);
        if (p && Math.hypot(p.pos.x - q.at.x, p.pos.y - q.at.y) < reach) q.progress = q.needed;
      }
    }
    if (before < q.needed && q.progress >= q.needed) {
      const found = q.job ? content.quests[q.job]?.found : undefined;
      note(ctx, q.kind === 'fetch' ? `Quest: you have what ${q.giverName} asked for. Bring it back.` : found ? `Quest: ${fillText(found, { by: q.targetKind, giver: q.giverName })}` : `Quest: you found ${q.what ?? 'the place'}. Return to ${q.giverName}.`);
    }
  }
  // A fallen bag's mark stays until the bag there is emptied (taken up, or its goods taken out), judged by someone close by.
  const bag = content.rules.items.fallenBag;
  const players = Object.values(state.players).map((id) => state.entities.get(id)).filter((e): e is Entity => !!e);
  for (const pl of players) {
    const f = pl.player?.fell;
    if (!pl.player || !f || f.realm !== state.realm || !players.some((o) => Math.hypot(o.pos.x - f.x, o.pos.y - f.y) < 24)) continue;
    if (![...state.entities.values()].some((e) => e.def === bag && (e.stored?.length ?? 0) > 0 && Math.hypot(e.pos.x - f.x, e.pos.y - f.y) < 3)) delete pl.player.fell;
  }
}

/** Drops a fallen traveller's whole bag where they lie, and marks the spot for them. */
export function dropBag(ctx: SimContext, e: Entity): void {
  const bag = e.actor?.inventory.splice(0) ?? [];
  if (!bag.length) return;
  ctx.spawn(ctx.content.rules.items.fallenBag, e.pos.x, e.pos.y, { z: e.z, prevZ: e.z, stored: bag });
  if (e.player) e.player.fell = { realm: ctx.state.realm, x: e.pos.x, y: e.pos.y };
}
