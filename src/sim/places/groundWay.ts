// The ground way of a travelling group: near a traveller its members and camp are set out where its record says, walked on its journey for real, and folded back into the record once nobody is near
import type { Entity, Group, GroupWay, SimContext, Vec2 } from '../../types';
import { arrive, finish, keepRoad, leftOf, legAt, legTicks, lose, setOff, waitsForFare } from '../groupClock';
import { bankSwag, dealAt, endDeals, gather, goodsOf, handOut, loadUp } from '../groupGoods';
import { getAway, stow } from '../rivalKeep';
import { prise } from '../delving';
import { dice } from '../groupChoice';
import { giveSteeds, keeperOf, leadHerd, mounted } from '../steeds';
import { goByMarks, homeLeg, ledOut } from '../trailMarks';
import { drawCrowd, hears, spotsRound, stageOf } from '../stage';
import { addItem, bagOf } from '../../types';
import { composeName, dayPart, isCreature, thingDef } from '../../content';
import { boundFor } from '../bound';
import { bearTales } from '../tales';

/** At its camp (a journey that stays home, or makes camp where it stops): its camp's things are set out round its middle. */
function atCamp(ctx: SimContext, b: Group): boolean {
  const j = ctx.content.journeys[b.journey];
  return b.stage === 'there' && (j?.to === 'home' || !!j?.camps);
}

/** A thing or person of a group set down where there is room to stand. */
function put(ctx: SimContext, thing: string, x: number, y: number): Entity | null {
  if (ctx.tiles.blocked(x, y) || ctx.tiles.info(x, y).liquid) return null;
  const z = ctx.tiles.ground(x, y);
  return ctx.spawn(thing, x, y, { z, prevZ: z });
}

/** Its camp set out round its middle; the ids of what is there now. */
function pitch(ctx: SimContext, b: Group): number[] {
  const ids: number[] = [];
  for (const g of ctx.content.groups[b.kind]?.pitch ?? []) {
    if (g.stash && b.looted) continue;
    const e = put(ctx, g.thing, b.home.x + g.at[0], b.home.y + g.at[1]);
    if (e) ids.push(e.id);
    if (e && g.stash) {
      b.stash = e.id;
      if (b.loot) e.stored = b.loot;
      delete b.loot;
    }
  }
  return ids;
}

/** Someone who got away, back in the world as they are: the same body, wounds, gear and memories. */
function comeBack(ctx: SimContext, b: Group, middle: Vec2): boolean {
  const e = b.person;
  if (!e?.ai) return false;
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4;
    const x = middle.x + Math.cos(a) * (1.8 + i * 0.4);
    const y = middle.y + Math.sin(a) * (1.8 + i * 0.4);
    if (ctx.tiles.blocked(x, y) || ctx.tiles.info(x, y).liquid) continue;
    e.pos = { x, y };
    e.prev = { x, y };
    e.z = e.prevZ = ctx.tiles.ground(x, y);
    e.ai.home = { x: middle.x, y: middle.y };
    if (b.stage === 'out') e.ai.trek = nextStop(b);
    ctx.state.entities.set(e.id, e);
    const writ = ctx.content.groups[b.kind]?.writ;
    if (writ && !bagOf(e).some((s) => s.id === `${writ}#${b.id}`)) addItem(bagOf(e), `${writ}#${b.id}`, 1);
    delete b.person;
    b.live = [e.id, ...(atCamp(ctx, b) ? pitch(ctx, b) : [])];
    return true;
  }
  return false;
}

/** Where its members walk next: the next point of its road, or its leg's end. */
const nextStop = (b: Group): Vec2 => ({ ...(b.via?.[0] ?? b.to) });

/** On the road and about: its leg starts again from where it is now, along its road found afresh (the ways near a traveller are routed, so it walks on them, not beside them). */
function rebase(ctx: SimContext, b: Group, at: Vec2): void {
  if (b.stage !== 'out') return;
  keepRoad(ctx, b, at);
  b.from = { ...at };
  b.start = ctx.state.tick;
  b.end = ctx.state.tick + legTicks(ctx, b, at, b.to);
}

/** What its people are called: the same whenever it is asked. */
function rollCall(ctx: SimContext, b: Group, style: string): string[] {
  const r = dice(ctx.state, b.id, 0x9a3e);
  return Array.from({ length: b.size ?? 1 }, () => composeName(ctx.content.nameStyles[style], (l) => r.pick(l)).name);
}

/** Sets a group out where its record puts it: its camp if it is at home, its members round it (making for their leg's end if on the road). */
function make(ctx: SimContext, b: Group): boolean {
  const { state, content } = ctx;
  const def = content.groups[b.kind];
  const { at } = legAt(b, state.tick);
  const middle = atCamp(ctx, b) ? b.home : at;
  if (!def || !ctx.tiles.loaded(middle.x, middle.y)) return false;
  rebase(ctx, b, at);
  if (def.lone) return comeBack(ctx, b, middle);
  const ids: number[] = atCamp(ctx, b) ? pitch(ctx, b) : [];
  const size = b.size ?? 1;
  if (def.folk) b.roster ??= rollCall(ctx, b, def.folk);
  for (let i = 0, tries = 0; i < size && tries < size * 6; tries++) {
    const a = (tries / Math.max(1, size)) * Math.PI * 2 + b.id;
    const r = atCamp(ctx, b) ? 3.5 + (tries % 3) : 1.5 + (tries % 4);
    const e = put(ctx, def.member, middle.x + Math.cos(a) * r, middle.y + Math.sin(a) * r);
    if (!e) continue;
    ids.push(e.id);
    i++;
    if (!e.ai) continue;
    e.ai.band = b.id;
    const called = b.roster?.[i - 1];
    if (called) e.called = called;
    e.ai.home = { x: middle.x, y: middle.y };
    if (b.stage === 'out') e.ai.trek = nextStop(b);
  }
  if (!ids.length) return false;
  b.live = ids;
  if (def.mounts) {
    const horses = mounted(content, b) ? giveSteeds(ctx, members(ctx, b), def.mounts, b.stage === 'out') : [];
    b.horses = horses.length;
    ids.push(...horses);
  }
  if (def.leads) {
    b.horses ??= def.leads.count[0] + (b.id % (def.leads.count[1] - def.leads.count[0] + 1));
    ids.push(...leadHerd(ctx, members(ctx, b), def.leads.thing, b.horses));
  }
  const writ = def.writ;
  const first = members(ctx, b)[0];
  if (writ && first) addItem(bagOf(first), `${writ}#${b.id}`, 1);
  for (const e of def.carries ? members(ctx, b) : []) addItem(bagOf(e), def.carries ?? '', 1);
  if (def.light && first) addItem(bagOf(first), def.light, 2);
  bearTales(ctx, b, members(ctx, b));
  handOut(b, members(ctx, b));
  if (b.stage === 'there' && b.target !== undefined) dealAt(ctx, b, members(ctx, b), b.target, middle);
  if (b.stage === 'there') delveHere(ctx, b, middle);
  return true;
}

/** Come to work a hall: each of them after what lies there (sim/delving.ts, behaviour `delve`). */
function delveHere(ctx: SimContext, b: Group, at: Vec2): void {
  const digs = ctx.content.journeys[b.journey]?.digs;
  if (digs) b.dug ??= b.cargo?.length ? digs.rolls : 0;
  for (const e of digs ? members(ctx, b) : []) if (e.ai) e.ai.seek = { place: -1, at: { x: at.x, y: at.y }, reach: digs?.reach ?? 10 };
}

/** Its members still about and standing. */
function members(ctx: SimContext, b: Group): Entity[] {
  const out: Entity[] = [];
  for (const id of b.live ?? []) {
    const e = ctx.state.entities.get(id);
    if (e && !e.dead && e.ai?.band === b.id) out.push(e);
  }
  return out;
}

/** One of its members' own beasts. */
function theirs(ctx: SimContext, b: Group, id: number): boolean {
  const m = ctx.state.entities.get(id);
  return !!m && !m.dead && keeperOf(ctx.state, m)?.ai?.band === b.id;
}

/**
 * One look at a group about: gone once none of it stands; on the road, there once its middle is (seen: a traveller
 * was by); at the end of its stay, off again. Folded back into its record (where they stand, how many) once nobody
 * is near. Returns false once it is a record again (or gone).
 */
function keep(ctx: SimContext, b: Group, players: readonly Entity[]): boolean {
  const { state, content } = ctx;
  const hands = members(ctx, b);
  if (!hands.length) {
    lose(ctx, b);
    return false;
  }
  b.size = hands.length;
  if (b.roster) b.roster = hands.map((e) => e.called ?? '');
  if (b.horses !== undefined) b.horses = (b.live ?? []).filter((id) => theirs(ctx, b, id)).length;
  let cx = 0;
  let cy = 0;
  for (const e of hands) [cx, cy] = [cx + e.pos.x / hands.length, cy + e.pos.y / hands.length];
  const mid = { x: cx, y: cy };
  goByMarks(ctx, b, mid);
  // A raid ended: the raiders take up their journey again.
  for (const e of hands) if (e.ai?.raid && state.tick >= e.ai.raid.until) delete e.ai.raid;
  if (b.stage === 'out') {
    // Along its road a point at a time: the next once the middle of the band is by this one.
    while (b.via?.[0] && Math.hypot(b.via[0].x - cx, b.via[0].y - cy) < 10) b.via.shift();
    if (b.via && !b.via.length) delete b.via;
    stuck(ctx, b, hands, mid);
    for (const e of hands) if (e.ai && !e.ai.raid) e.ai.trek = nextStop(b);
    if (b.stage === 'out' && Math.hypot(b.to.x - cx, b.to.y - cy) < 10) there(ctx, b, mid);
    ward(ctx, b, hands, mid);
  } else if (state.tick >= b.end && b.led === undefined && !hands.some((e) => e.ai?.raid) && !waitsForFare(ctx, b, mid)) {
    endDeals(hands);
    for (const e of hands) if (e.ai) delete e.ai.seek;
    leaveCamp(ctx, b);
    finish(ctx, b, mid, goodsOf(ctx, b, hands));
    for (const e of hands) if (e.ai) e.ai.trek = nextStop(b);
  } else if (ledOut(ctx, b, hands, mid)) {
    // Lost, and led out by a traveller.
  } else if (ward(ctx, b, hands, mid)) {
    // Keeping the peace: after the raiders.
  } else if (content.journeys[b.journey]?.show) show(ctx, b, hands, mid);
  else for (const e of hands) {
    // Come to trade: to the one each deals with (sim/social/visits.ts strikes the deal there).
    const s = e.ai?.deal ? state.entities.get(e.ai.deal.with) : undefined;
    if (e.ai && s) e.ai.trek = { x: s.pos.x, y: s.pos.y };
    else if (e.ai?.trek && b.stage === 'there') delete e.ai.trek;
  }
  if (b.stash !== undefined && b.stage === 'there') bankSwag(ctx, b, hands);
  const digs = b.stage === 'there' && b.led === undefined ? content.journeys[b.journey]?.digs : undefined;
  if (digs) prise(ctx, b, digs, hands);
  if (content.groups[b.kind]?.leads) loadUp(ctx, b, hands);
  const near = players.some((p) => Math.hypot(p.pos.x - cx, p.pos.y - cy) < (content.rules.groups.ways[content.groups[b.kind]?.way ?? '']?.fold ?? 0));
  if (near) return true;
  fold(ctx, b, mid);
  return false;
}

/**
 * Getting no nearer its leg's end (a river, a wall, a cliff in the way): first it looks for another road from where it
 * stands and its people find their ways afresh; still stuck, it turns back for home; stuck on the way home, it makes camp
 * where it stands. Never there by the clock: wherever it gets to, it walked.
 */
function stuck(ctx: SimContext, b: Group, hands: readonly Entity[], mid: Vec2): void {
  const S = ctx.content.rules.groups.stuck;
  const left = leftOf(b, mid);
  const st = (b.stall ??= { left, looks: 0, tries: 0 });
  if (left < st.left - S.gain) [st.left, st.looks] = [left, 0];
  else if (++st.looks >= S.looks) {
    st.looks = 0;
    st.left = left;
    st.tries++;
    for (const e of hands) if (e.ai) delete e.ai.path;
    if (st.tries < S.back) {
      rebase(ctx, b, mid);
    } else if (ctx.content.journeys[b.journey]?.to !== 'home') setOff(ctx, b, homeLeg(ctx, b), mid);
    else {
      b.home = { ...mid };
      b.to = { ...mid };
      there(ctx, b, mid);
    }
  }
}

/**
 * A show in the place it came to, in its tavern of an afternoon and evening: its members play (ai.tend 'perform'), and
 * free folk of the place within `reach` come in to watch, unless the place is too afraid to come out. The most watchers
 * at once is its crowd (what its take eases).
 */
function show(ctx: SimContext, b: Group, hands: readonly Entity[], mid: Vec2): void {
  const { state, content } = ctx;
  const S = content.journeys[b.journey]?.show;
  const R = content.rules.groups.show;
  const loc = b.target !== undefined ? state.locations[b.target] : undefined;
  if (!S || !loc) return;
  if (!R.parts.includes(dayPart(content.rules.day, state.weather)) || (state.ledger?.books[loc.id]?.safety ?? 1) < R.safe) return;
  const until = Math.min(b.end, state.tick + R.every * 3);
  const crew = hands.filter((e) => e.ai && !e.ai.raid && e.ai.mode !== 'attack' && e.ai.mode !== 'flee');
  const was = crew.map((e) => e.ai?.tend).find((t) => t?.job === 'perform' && t.gx !== undefined);
  const stage = was ? { x: was.gx ?? 0, y: was.gy ?? 0, z: was.z } : stageOf(ctx, loc, mid);
  const spots = [stage, ...spotsRound(ctx, stage, [1.1, 2.2], crew.length - 1, [stage])];
  crew.forEach((e, i) => {
    const p = spots[i] ?? stage;
    if (e.ai) e.ai.tend = e.ai.tend?.job === 'perform' ? { ...e.ai.tend, until } : { job: 'perform', place: loc.id, x: p.x, y: p.y, z: stage.z, until, gx: stage.x, gy: stage.y };
  });
  let n = drawCrowd(ctx, loc.id, stage, R.reach, R.ring, S.most, until, spots);
  // Travellers in the room count too.
  for (const p of ctx.query.near(stage.x, stage.y, R.ring[1] + 2)) if (p.player && !p.dead && hears(ctx, stage, { x: p.pos.x, y: p.pos.y, z: p.z })) n++;
  b.crowd = Math.max(b.crowd ?? 0, n);
}

/** How far off (m) one on the run is headed off where they are bound rather than run after. */
const HEAD_OFF = 12;

/**
 * A warding band (a patrol) goes after the raiders about within its `wards` of it: at a run, each of its people for one of
 * their own while there are enough to go round, and at where that raider is bound, not where they were. Near enough to see
 * them, its brains fight it out. False when none is about.
 */
function ward(ctx: SimContext, b: Group, hands: readonly Entity[], mid: Vec2): boolean {
  const w = ctx.content.journeys[b.journey]?.wards;
  if (!w) return false;
  const foes = ctx.query.near(mid.x, mid.y, w).filter((e) => !!e.ai?.raid && !e.dead && e.ai.band !== b.id);
  const free = hands.filter((e) => e.ai && !e.ai.raid);
  if (!foes.length) {
    for (const e of hands) if (e.ai) delete e.ai.haste;
    return false;
  }
  const left = new Set(foes);
  for (const e of free) {
    const d = (o: Entity): number => Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y);
    const foe = (left.size ? [...left] : foes).reduce((a, o) => (d(o) < d(a) ? o : a));
    left.delete(foe);
    if (e.ai) [e.ai.trek, e.ai.haste] = [headOff(ctx, e, foe, d(foe)), true];
  }
  return true;
}

/** Where to run to meet someone: right at them close by; farther off, ahead of them on the way to where they are bound, by as far as they get meanwhile. */
function headOff(ctx: SimContext, e: Entity, foe: Entity, d: number): Vec2 {
  const at = { x: foe.pos.x, y: foe.pos.y };
  const to = d > HEAD_OFF && isCreature(foe) && Math.hypot(foe.vel.x, foe.vel.y) > 0.5 ? boundFor(ctx, foe) : undefined;
  const far = to ? Math.hypot(to.x - at.x, to.y - at.y) : 0;
  if (!to || far < 1) return at;
  const pace = Math.max(1, thingDef(ctx.content, e.def).actor?.speed ?? 3);
  const lead = Math.min(1, (Math.hypot(foe.vel.x, foe.vel.y) * d) / pace / far);
  return { x: at.x + (to.x - at.x) * lead, y: at.y + (to.y - at.y) * lead };
}

/** Come to the end of its leg with a traveller by: there for its stay (a raid is the raid system's: it is bound there), at its camp or where it stands. */
function there(ctx: SimContext, b: Group, mid: Vec2): void {
  const { state, content } = ctx;
  arrive(ctx, b, false);
  if (b.target !== undefined) dealAt(ctx, b, members(ctx, b), b.target, mid);
  delveHere(ctx, b, mid);
  b.from = mid;
  if (content.journeys[b.journey]?.camps) b.home = { ...mid };
  b.to = content.journeys[b.journey]?.to === 'home' ? { ...b.home } : mid;
  // Come home on foot in sight of someone: camp is made there and then.
  if (atCamp(ctx, b)) (b.live ??= []).push(...pitch(ctx, b));
  for (const id of b.live ?? []) {
    const e = state.entities.get(id);
    if (e?.ai?.band === b.id) delete e.ai.trek;
  }
}

/** Off from camp: its things are taken down, the stash with them (if it was opened or broken, it is marked taken). */
function leaveCamp(ctx: SimContext, b: Group): void {
  const { state } = ctx;
  const keep: number[] = [];
  for (const id of b.live ?? []) {
    const e = state.entities.get(id);
    if (e?.ai?.band === b.id || theirs(ctx, b, id)) keep.push(id);
    else if (e && !e.actor) state.entities.delete(id);
  }
  packStash(ctx, b);
  b.live = keep;
}

/** The stash set out at camp: opened, broken or gone, it was taken; either way it leaves the world with the camp. */
function packStash(ctx: SimContext, b: Group): void {
  if (b.stash === undefined) return;
  const e = ctx.state.entities.get(b.stash);
  if (!e || e.dead || e.container?.opened) b.looted = true;
  else if (e.stored?.length) for (const s of e.stored) addItem((b.loot ??= []), s.id, s.count);
  if (e) ctx.state.entities.delete(e.id);
  delete b.stash;
}

/** Nobody near: the group is a record again, where its members stand, as many as are left; its leg goes on by the clock. */
function fold(ctx: SimContext, b: Group, mid: Vec2): void {
  const { state } = ctx;
  const lone = !!ctx.content.groups[b.kind]?.lone;
  gather(ctx, b, members(ctx, b));
  // Any of a band who has a score with a traveller goes their own way from here; the band is only the fewer for it.
  for (const e of members(ctx, b)) {
    if (lone) {
      stow(e, b.id);
      b.person = e;
    } else if (getAway(ctx, e) && b.size !== undefined) b.size--;
  }
  // A beast somebody else has won over since stays with them.
  const strays = new Set((b.live ?? []).filter((id) => !!state.entities.get(id)?.ai && state.entities.get(id)?.ai?.band === undefined && !theirs(ctx, b, id)));
  for (const id of b.live ?? []) {
    const e = state.entities.get(id);
    if (e && id !== b.stash && !strays.has(id)) state.entities.delete(id);
  }
  packStash(ctx, b);
  delete b.live;
  if (b.stage === 'out') {
    b.from = mid;
    b.start = state.tick;
    b.end = state.tick + legTicks(ctx, b, mid, b.to);
  } else if (!atCamp(ctx, b)) b.to = mid;
  if (b.size !== undefined && b.size <= 0) lose(ctx, b);
}

/**
 * People on foot and their camp, for the travelling groups of the ground. Members are ordinary people (`ai.band`;
 * `ai.trek` where their leg takes them): they fight, are robbed and die like anyone, and what is left of them is what the record keeps.
 */
export const groundWay: GroupWay = { make, keep };
