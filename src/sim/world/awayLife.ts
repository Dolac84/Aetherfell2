// Life away from the party: places send people out on errands their needs call for, and those far away keep to them by the clock
/**
 * Every `rules.life.plan` ticks each place lets up to `send` of its people (awake or asleep) whose most pressing need
 * calls for an errand (content/needs.ts ERRANDS) set out on it, while fewer than `out` are out world-wide. Townsfolk
 * left at home cost nothing while away: they are caught up when they wake (placeSleep.ts). Those out are never
 * stepped: each stage has an end tick, and only then is anything worked out (one roll for how a hunt or a trip below
 * went). Near the party the live world walks them instead (the `errand` behaviour); this only moves them on to the
 * next stage, the same either way. Rolls come from the person and the tick, not the shared stream.
 */
import type { Content, Entity, ErrandDef, ItemStack, Location, SimContext } from '../../types';
import { addItem } from '../../types';
import { isYoung, errandRealm, isCreature, itemDef, pickErrand, rollLoot, ticksPerHour } from '../../content';
import { makeRng } from '../rng';
import { OUT, areaKey, catchUp, fall, fileAway } from './placeSleep';
import { errandAt, retime, walkTicks } from './errandWay';
import { meetScene } from './errandScene';
import { planWay } from './errandPlan';
import { gather, mates, provisioned, story } from './errandBand';
import { herdLeft, herdTake, isHerd } from '../herds';
import { noteHome } from '../homes';
import { lostTale } from '../tales';

const dice = (ctx: SimContext, e: Pick<Entity, 'id'>, salt: number): ReturnType<typeof makeRng> => makeRng({ rng: (ctx.state.seed ^ Math.imul(e.id, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)) | 0 });

function hoursOf(c: Content, span: [number, number], r: ReturnType<typeof makeRng>): number {
  return Math.round(r.range(span[0], span[1]) * ticksPerHour(c));
}

/** Arrived: they stay a while (in front of the party, they make camp and their quarry is about). */
function arrive(ctx: SimContext, e: Entity, def: ErrandDef, live: boolean): void {
  const er = e.errand;
  if (!er) return;
  er.stage = 'there';
  er.start = ctx.state.tick;
  // A party stays as long as its leader's dice say, so they leave together.
  er.end = ctx.state.tick + hoursOf(ctx.content, def.stay, dice(ctx, { id: er.band?.lead ?? e.id }, er.end));
  if (live) meetScene(ctx, e);
}

/** Done there: away from anyone, one roll says how it went (they may not come back); then the market, the needs met, and home. */
function finish(ctx: SimContext, e: Entity, def: ErrandDef, live: boolean): void {
  const er = e.errand;
  if (!er || !e.actor) return;
  const { content } = ctx;
  const bag = e.actor.inventory;
  if (!live) {
    const r = dice(ctx, e, er.end);
    const prey = er.prey ? content.things[er.prey] : undefined;
    const danger = prey ? Math.max(0.3, (prey.health?.hp ?? 10) / Math.max(1, e.maxHp)) : 1 + (er.deep ?? 0);
    const skill = Math.max(...Object.values(e.actor.sheet.skills).map((s) => s.level));
    const share = 1 + ((er.band?.size ?? 1) - 1) * content.rules.life.band.share;
    if (r.chance((def.risk * danger) / share / (1 + skill * 0.1))) {
      er.stage = 'lost';
      if (e.npc) {
        const at = errandAt(e, ctx.state.tick, content.rules.life.band.gap)?.at ?? e.pos;
        lostTale(ctx, e, at, errandRealm(content, e));
        noteHome(ctx, e, { what: 'lost', by: e.npc.name, at: { x: at.x, y: at.y }, realm: errandRealm(content, e), ...(e.npc.seat !== undefined ? { seat: e.npc.seat } : {}) });
      }
      for (const o of mates(ctx, e)) story(ctx, o, def, 'lost', e);
      return;
    }
    const table = prey?.onDestroy?.loot ?? def.loot;
    let n = prey ? 1 + r.int(2) : 1;
    // Game taken far off comes out of the same herd the party would meet there: a hunted-out wood sends hunters home empty-handed.
    const realm = errandRealm(content, e);
    if (er.prey && isHerd(ctx, er.prey, realm)) {
      const spot = er.way[er.way.length - 1] ?? e.pos;
      n = Math.min(n, Math.floor(herdLeft(ctx, er.prey, spot.x, spot.y, realm)));
      herdTake(ctx, er.prey, spot.x, spot.y, n, realm);
    }
    if (table) for (; n > 0; n--) for (const s of rollLoot(content, table, r, er.deep ?? 0)) addItem(bag, s.id, s.count);
    if (r.chance(Math.min(0.9, def.risk * 3 * danger))) e.hp = Math.max(1, e.hp * r.range(0.35, 0.9));
  }
  // What they went to sell goes for its worth in coin.
  for (const st of [...bag]) {
    const it = itemDef(content, st.id);
    if (!it || !def.sell?.includes(it.category)) continue;
    bag.splice(bag.indexOf(st), 1);
    addItem(bag, content.rules.currency, Math.max(1, Math.round(it.value * st.count * 0.6)));
  }
  const needs = e.actor.sheet.needs;
  if (needs) for (const [k, v] of Object.entries(def.eases)) needs[k] = Math.max(0, (needs[k] ?? 0) - v);
  story(ctx, e, def);
  er.stage = 'back';
  er.start = ctx.state.tick;
  er.end = ctx.state.tick + walkTicks(er.way, content.rules.life.pace);
  er.next = 0;
}

/** Moves an errand on once its stage is over: by arriving (live) or by the clock (away); home again, it is over. */
function advance(ctx: SimContext, e: Entity, live: boolean): void {
  const er = e.errand;
  const def = er ? ctx.content.errands[er.kind] : undefined;
  if (!er || !def || er.stage === 'lost') return;
  const t = ctx.state.tick;
  const end = er.way[er.stage === 'back' ? 0 : er.way.length - 1];
  // A walker held up on the way (twice its walking time) gives it up and goes home, whatever they went for still undone.
  if (live && er.stage === 'out' && er.door === undefined && end && t >= er.end * 2 - er.start && Math.hypot(end.x - e.pos.x, end.y - e.pos.y) > ctx.content.rules.life.scene) {
    er.way = [er.way[0] ?? e.pos, { x: e.pos.x, y: e.pos.y }];
    [er.stage, er.start, er.end, er.next] = ['back', t, t + walkTicks(er.way, ctx.content.rules.life.pace), 0];
    return;
  }
  const reached = live ? (!!end && Math.hypot(end.x - e.pos.x, end.y - e.pos.y) < 4) || t >= er.end * 2 - er.start : t >= er.end;
  if (er.stage === 'out' && reached) arrive(ctx, e, def, live);
  else if (er.stage === 'there' && t >= er.end) finish(ctx, e, def, live);
  else if (er.stage === 'back' && reached) {
    home(ctx, e, def);
    delete e.errand;
  }
}

/** Home again: what the errand was for (game, pelts, ore) goes into their place's store. */
function home(ctx: SimContext, e: Entity, def: ErrandDef): void {
  if (!def.store || !e.npc || !e.actor) return;
  const goods: ItemStack[] = [];
  const bag = e.actor.inventory;
  for (const st of [...bag]) {
    const cat = itemDef(ctx.content, st.id)?.category;
    if (!cat || !def.store.includes(cat)) continue;
    bag.splice(bag.indexOf(st), 1);
    goods.push(st);
  }
  if (goods.length) noteHome(ctx, e, { what: 'stocked', by: e.npc.name, goods });
}

/** Who of a place may set out now, and on what: the errand their needs, job and likes draw them to most, if it has a way. */
function sendOut(ctx: SimContext, loc: Location, folk: Entity[], room: number): number {
  const { content, state } = ctx;
  // Every errand's way starts out on the land (roads, the wild, a barrow down), so folk who live below stay below.
  if (content.realms[state.realm]?.ground !== 'surface') return 0;
  const r = makeRng({ rng: (state.seed ^ Math.imul(loc.id + 1, 0x27d4eb2d) ^ state.tick) | 0 });
  let sent = 0;
  for (let tries = 0; tries < content.rules.life.send * 3 && sent < Math.min(room, content.rules.life.send) && folk.length; tries++) {
    const e = folk.splice(r.int(folk.length), 1)[0] as Entity;
    if (!e.npc || !isCreature(e) || e.ai.tend) continue;
    if (e.sleptAt !== undefined) catchUp(ctx, e);
    const pick = pickErrand(content, e);
    if (!pick || !provisioned(ctx, e)) continue;
    const [kind, def] = pick;
    const w = planWay(content, state.seed, def, loc, e.npc.home, state.locations, r);
    if (!w) continue;
    e.errand = { kind, stage: 'out', way: w.way, start: state.tick, end: state.tick + walkTicks(w.way, content.rules.life.pace), next: 0, ...(w.prey ? { prey: w.prey } : {}), ...(w.deep !== undefined ? { deep: w.deep } : {}), ...(w.door !== undefined ? { door: w.door } : {}) };
    sent += 1 + gather(ctx, e, def, folk, r).length;
  }
  return sent;
}

export function awayLife(ctx: SimContext): void {
  const { state, content } = ctx;
  const L = content.rules.life;
  if (state.tick % L.every !== 0) return;
  let busy = crossRealms(ctx);
  // Those out of sight: on to their next stage by the clock. Back home (or lost) they are filed where they now are.
  const out = state.asleep.get(OUT) ?? [];
  const still: Entity[] = [];
  for (const e of out) {
    advance(ctx, e, false);
    if (e.errand && e.errand.stage !== 'lost') {
      still.push(e);
      continue;
    }
    const er = e.errand;
    // Lost in a realm not kept yet: found by the way in.
    const at = er ? (er.door !== undefined && errandRealm(content, e) !== state.realm ? er.way[er.door] : errandAt(e, state.tick, content.rules.life.band.gap)?.at) : e.npc?.home;
    if (at) e.pos = { x: at.x, y: at.y };
    fileAway(state, e, L.area);
  }
  if (still.length) state.asleep.set(OUT, still);
  else state.asleep.delete(OUT);
  busy += still.length;
  for (const e of state.entities.values()) {
    if (!e.errand || e.dead) continue;
    // Taken while away and brought into this realm with it (the party came back): they fall where they are.
    if (e.errand.stage === 'lost') {
      fall(ctx, e);
      continue;
    }
    advance(ctx, e, true);
    if (e.errand) busy++;
  }
  if (state.tick % L.plan !== 0 || busy >= L.out) return;
  // Each place's people, awake or asleep, who are free to go.
  const folk = new Map<number, Entity[]>();
  const add = (e: Entity): void => {
    if (e.site === undefined || !e.npc || isYoung(e) || content.roles[e.npc.role]?.old || e.errand || e.dead || e.faction !== content.rules.factions.folk) return;
    let l = folk.get(e.site);
    if (!l) folk.set(e.site, (l = []));
    l.push(e);
  };
  for (const e of state.entities.values()) add(e);
  for (const [key, list] of state.asleep) if (key !== OUT) for (const e of list) add(e);
  for (const loc of state.locations) {
    const l = folk.get(loc.id);
    if (!l || busy >= L.out) continue;
    const sent = l.filter((e) => e.sleptAt !== undefined);
    const n = sendOut(ctx, loc, l, L.out - busy);
    busy += n;
    // Asleep ones who set out leave their square for the list of those out.
    if (n) for (const e of sent) if (e.errand) moveOut(state, e, L.area);
  }
}

function moveOut(state: SimContext['state'], e: Entity, side: number): void {
  const key = areaKey(e.pos.x, e.pos.y, side);
  const list = state.asleep.get(key);
  const i = list ? list.indexOf(e) : -1;
  if (!list || i < 0) return;
  list.splice(i, 1);
  if (!list.length) state.asleep.delete(key);
  fileAway(state, e, side);
}

/**
 * Errands that pass into another realm (a way down): whoever is set aside with a realm the party left keeps to their
 * errand by the clock there, and each goes over to the realm their way has them in now: into a kept one as it is, into
 * the party's own with those out (to be met there). Returns how many of them are out.
 */
function crossRealms(ctx: SimContext): number {
  const { state, content } = ctx;
  const side = content.rules.life.area;
  let busy = 0;
  const into = (e: Entity, to: string, from: Entity[]): void => {
    if (to === state.realm) fileAway(state, e, side);
    else (state.stash[to]?.entities ?? from).push(e);
  };
  for (const [id, w] of Object.entries(state.stash)) {
    if (!w) continue;
    const keep: Entity[] = [];
    for (const e of w.entities) {
      if (!e.errand || e.dead) {
        keep.push(e);
        continue;
      }
      advance(ctx, e, false);
      const at = e.errand ? errandAt(e, state.tick, content.rules.life.band.gap) : null;
      if (at && e.errand) {
        e.errand.next = at.next;
        e.pos = { x: at.at.x, y: at.at.y };
      } else if (!e.errand && e.npc) e.pos = { ...e.npc.home };
      if (e.errand && e.errand.stage !== 'lost') busy++;
      const to = errandRealm(content, e);
      if (to === id) keep.push(e);
      else {
        e.sleptAt ??= state.tick;
        into(e, to, keep);
      }
    }
    w.entities = keep;
  }
  // Out of the party's realm, into one kept: those out of sight, and walkers in front of the party passing the door.
  const out = state.asleep.get(OUT);
  if (out) {
    const stay = out.filter((e) => {
      const w = e.errand ? errandAt(e, state.tick, content.rules.life.band.gap) : null;
      if (w && e.errand) e.errand.next = w.next;
      const to = errandRealm(content, e);
      const kept = to !== state.realm ? state.stash[to] : undefined;
      if (!kept) return true;
      if (w) e.pos = { x: w.at.x, y: w.at.y };
      kept.entities.push(e);
      return false;
    });
    if (stay.length) state.asleep.set(OUT, stay);
    else state.asleep.delete(OUT);
  }
  for (const e of [...state.entities.values()]) {
    if (!e.errand || e.dead || e.player) continue;
    const to = errandRealm(content, e);
    const kept = to !== state.realm ? state.stash[to] : undefined;
    if (!kept) continue;
    state.entities.delete(e.id);
    retime(e, state.tick);
    e.sleptAt ??= state.tick;
    kept.entities.push(e);
    for (const o of [...state.entities.values()]) {
      if (o.heldBy !== e.id) continue;
      state.entities.delete(o.id);
      kept.entities.push(o);
    }
  }
  return busy;
}
