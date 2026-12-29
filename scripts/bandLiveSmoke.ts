// BANDS UP CLOSE: a ground group's camp (fire, strongbox, its members) set out as a traveller comes near and folded back as they go; a caravan walks its journey for real; seeing one safe is a quest.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT } from '../src/content';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import { putQuests } from '../src/sim/places/placeQuests';
import { handOut } from '../src/sim/groupGoods';
import { bagOf, countItem } from '../src/types';
import { CUBE, STONE, openSpot } from './matterKit';
import type { Entity, Group, SimContext } from '../src/types';

const { sim, me } = world(4242);
// A watcher, not a fighter: the bands' fights and the road's wants must not lay them low mid-check.
me.hp = me.maxHp = 1e5;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'village');
if (v) visit(sim, me, v);
const l = v ? sim.state.locations.find((x) => x.name === v.name) : undefined;
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);
check('a village', !!l?.populated);
lookAtGroups(ctx, GROUP_WAYS);
const list = sim.state.groups?.list ?? [];
const look = (): void => run(sim, CONTENT.rules.groups.every + 1);
const things = (b: Group): Entity[] => (b.live ?? []).map((id) => sim.state.entities.get(id)).filter((e): e is Entity => !!e);
const raiders = list.find((b) => b.kind === 'raiders');
const caravan = list.find((b) => b.kind === 'caravan');
// Every other group far off, so only the one looked at comes near.
for (const b of list) if (b !== raiders && b !== caravan && l) b.home = b.from = b.to = { x: l.pos.x + 9000, y: l.pos.y };

if (raiders && caravan && l && v) {
  if (caravan) caravan.home = caravan.from = caravan.to = { x: l.pos.x + 9000, y: l.pos.y };
  // A raider camp just outside the village, where the traveller stands.
  const camp = { x: v.cx + 0.5, y: v.cy + v.radius + 70 };
  Object.assign(raiders, { home: camp, from: camp, to: camp, stage: 'there', journey: 'lurk', start: sim.state.tick, end: sim.state.tick + 20 * 3600 });
  me.pos = { x: camp.x, y: camp.y - 30 };
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  run(sim, 3);
  look();
  const at = things(raiders);
  const defs = at.map((e) => e.def);
  check('near its camp the band is there for real', defs.includes('campfire') && defs.includes('stash') && at.filter((e) => e.ai?.band === raiders.id).length === raiders.size, defs.join(' '));
  check('its members keep to camp', at.filter((e) => e.ai?.band === raiders.id).every((e) => Math.hypot(e.ai!.home.x - camp.x, e.ai!.home.y - camp.y) < 1));
  const box = sim.state.entities.get(raiders.stash ?? -1);
  if (box?.container) box.container.opened = true;
  const ids = raiders.live ?? [];
  me.pos = { x: camp.x, y: camp.y - 600 };
  run(sim, 3);
  look();
  check('nobody near: the camp is a record again', !raiders.live && ids.every((id) => !sim.state.entities.has(id)));
  check('a strongbox opened is marked taken', !!raiders.looted);
  me.pos = { x: camp.x, y: camp.y - 30 };
  run(sim, 3);
  look();
  check('come back: the camp again, without the strongbox', things(raiders).some((e) => e.def === 'campfire') && !things(raiders).some((e) => e.def === 'stash'));
  for (const e of things(raiders)) if (e.ai?.band === raiders.id) [e.hp, e.dead] = [0, true];
  look();
  check('cut down to the last, the band is gone', !!raiders.lost);

  // A caravan on the road comes to the village for real, with the traveller by.
  const edge = { x: v.cx + 0.5, y: v.cy + v.radius * 0.5 };
  const start = { x: edge.x, y: edge.y + 40 };
  Object.assign(caravan, { from: start, to: edge, stage: 'out', journey: 'haul', target: l.id, start: sim.state.tick, end: sim.state.tick + 20 * 60 });
  me.pos = { x: start.x + 3, y: start.y };
  run(sim, 3);
  look();
  check('a caravan near the traveller walks for real', things(caravan).length === caravan.size && things(caravan).every((e) => e.ai?.trek?.x === edge.x));
  // It carries real goods in its people's bags.
  // Nothing else to sell: which of its goods it offers first is the dice's.
  for (const e of things(caravan)) { const bag = bagOf(e); bag.splice(0, bag.length, ...bag.filter((i) => i.id === CONTENT.rules.currency)); }
  caravan.cargo = [{ id: 'plank', count: 6 }];
  handOut(caravan, things(caravan));
  const coinOf = (): number => things(caravan).reduce((n, e) => n + countItem(bagOf(e), CONTENT.rules.currency), 0);
  const racks = (): number => [...sim.state.entities.values()].reduce((n, e) => n + (e.npc?.locationId === l.id ? countItem(e.npc.stock ?? [], 'plank') + countItem(bagOf(e), 'plank') : 0), 0);
  const coin0 = coinOf();
  const planks0 = racks();
  const came = caravan.came ?? 0;
  for (let t = 0; t < 20 * 90 && caravan.stage === 'out'; t++) run(sim, 1);
  check('it comes to the village (seen)', caravan.stage === 'there' && !!caravan.seen && (caravan.came ?? 0) === came + 1);
  run(sim, 2);
  const book = sim.state.ledger?.books[l.id];
  check('its trade is on the village\'s record', !!book?.log.some((e) => e.what === 'caravanTrade' && e.band === caravan.id));
  // There, its people walk up to the village's sellers, offer their goods aloud and barter them for real coin.
  const said: string[] = [];
  for (let t = 0; t < 20 * 120 && racks() <= planks0; t++) for (const ev of sim.step()) if (ev.type === 'say' && things(caravan).some((e) => e.id === ev.speaker)) said.push(ev.text);
  const sold = things(caravan).reduce((n, e) => n + countItem(bagOf(e), 'plank'), 0);
  check('come to trade, its people sell their goods to the village\'s sellers for coin, saying so', racks() > planks0 && sold < 6 && coinOf() > coin0 && said.length > 0, `racks ${planks0}->${racks()}, left ${sold}, coin ${coin0}->${coinOf()}, "${said[0] ?? ''}"`);
  // Asked to see it safe on the road; the next stop reached with the traveller by is the quest done.
  const folk = [...sim.state.entities.values()].filter((e) => e.npc?.locationId === l.id && !e.dead);
  if (book) {
    for (const e of book.log) delete e.asked;
    delete book.quests;
    book.log = book.log.filter((e) => e.what === 'caravanTrade');
    putQuests(ctx, l.id, book, folk);
  }
  const q = sim.state.quests.find((x) => x.kind === 'escort');
  check('the place puts an escort quest', !!q && q.band === caravan.id && q.targetKind === caravan.name, q?.title ?? '');
  if (q) {
    q.state = 'active';
    // Off again, a short way, the traveller with them.
    const next = { x: edge.x + 20, y: edge.y };
    caravan.end = sim.state.tick;
    look();
    caravan.to = next;
    for (const e of things(caravan)) if (e.ai) e.ai.trek = { ...next };
    for (let t = 0; t < 20 * 90 && caravan.stage === 'out'; t++) {
      run(sim, 1);
      me.pos = { x: next.x, y: next.y + 6 };
    }
    run(sim, 21);
    check('seen safe to its stop: the escort is done', q.progress >= q.needed && q.state === 'active', `${q.progress}/${q.needed} ${q.state}`);
    // Another escort, but the caravan goes on alone (folded, arriving by the clock): lost.
    const q2 = { ...q, id: sim.state.nextQuestId++, progress: 0, came: caravan.came ?? 0 };
    sim.state.quests.push(q2);
    me.pos = { x: next.x, y: next.y - 800 };
    run(sim, 3);
    look();
    Object.assign(caravan, { stage: 'out', end: sim.state.tick, start: sim.state.tick - 100 });
    lookAtGroups(ctx, GROUP_WAYS);
    run(sim, 21);
    check('not seen there: the escort is lost', q2.state === 'lost' && !caravan.live);
  }
}
// Bound for a spot walled all round: no way in. It never gets there by the clock: it tries another way, then turns back for home, walking.
const walled = list.find((b) => b !== raiders && b !== caravan && b.kind !== 'patrol' && CONTENT.groups[b.kind]?.way === 'ground' && !b.lost);
if (walled && l) {
  const o = openSpot(sim, l.pos.x + l.radius + 160, l.pos.y);
  const goal = { x: o.x + 40, y: o.y };
  const gz = Math.floor(sim.tiles.ground(goal.x, goal.y));
  for (let a = 0; a < 360; a += 1) for (let h = -1; h < 5; h++) sim.state.volume.set(Math.floor(goal.x + Math.cos((a * Math.PI) / 180) * 16), Math.floor(goal.y + Math.sin((a * Math.PI) / 180) * 16), gz + h, CUBE, STONE);
  for (const b of list) if (b.live && b !== walled) delete b.live;
  Object.assign(walled, { stage: 'out', journey: 'trade', home: { x: o.x - 60, y: o.y }, from: { ...o }, to: goal, start: sim.state.tick, end: sim.state.tick + 200, size: 3 });
  delete walled.via;
  delete walled.live;
  me.pos = { x: o.x, y: o.y + 25 };
  look();
  const S = CONTENT.rules.groups.stuck;
  const span = S.looks * S.back * (CONTENT.rules.groups.every + 1) + 200;
  let inside = false;
  let back = false;
  let turnedAt = Infinity;
  for (let t = 0; t < span + 500; t++) {
    run(sim, 1);
    const at = things(walled).filter((e) => e.ai?.band === walled.id);
    if (at.some((e) => Math.hypot(e.pos.x - goal.x, e.pos.y - goal.y) < 15)) inside = true;
    if (!back && CONTENT.journeys[walled.journey]?.to === 'home') [back, turnedAt] = [true, t];
    if (at[0]) me.pos = { x: at[0].pos.x, y: at[0].pos.y + 25 };
  }
  const mid = things(walled).filter((e) => e.ai?.band === walled.id);
  const d = mid.length ? Math.hypot(mid[0]!.pos.x - goal.x, mid[0]!.pos.y - goal.y) : 0;
  check('a band whose way is shut tries another, then turns back for home on foot (never arrives by the clock)', !inside && back && walled.stage === 'out' && (walled.stall?.tries ?? 0) <= 1 && d > 17 && mid.every((e) => Math.hypot(e.ai!.trek!.x - walled.home.x, e.ai!.trek!.y - walled.home.y) < 1 || (walled.via?.length ?? 0) > 0), `in ${inside}, turned back ${back} after ${(turnedAt / 20).toFixed(0)} s, ${walled.stage}/${walled.journey}, ${d.toFixed(0)} m off the shut spot`);
}
const far = (b: Group): void => {
  for (const id of b.live ?? []) sim.state.entities.delete(id);
  delete b.live;
  if (l) Object.assign(b, { stage: 'there', journey: 'halt', home: { x: l.pos.x + 9000, y: l.pos.y }, from: { x: l.pos.x + 9000, y: l.pos.y }, to: { x: l.pos.x + 9000, y: l.pos.y }, start: sim.state.tick, end: sim.state.tick + 99999 });
};
// A raid falls on a village a patrol wards: it is not called off; the patrol marches to the square and they fight it out.
const patrol = list.find((b) => b.kind === 'patrol' && !b.lost);
const raidDef = CONTENT.raids.find((d) => d.mark === 'place' && l && d.sites?.includes(l.kind));
const band = list.find((b) => b.kind === 'raiders' && !b.lost);
check('a patrol, a raider band and a village raid to test with', !!patrol && !!band && !!raidDef, `${patrol?.kind} ${band?.kind} ${raidDef?.name}`);
if (patrol && band && l && raidDef) {
  for (const b of list) if (b !== patrol && b !== band) far(b);
  far(band);
  Object.assign(band, { home: { x: l.pos.x + 500, y: l.pos.y }, from: { x: l.pos.x + 500, y: l.pos.y }, to: { x: l.pos.x + 500, y: l.pos.y }, size: 4 });
  const post = { x: l.pos.x - l.radius - 20, y: l.pos.y };
  Object.assign(patrol, { stage: 'there', journey: 'patrol', target: l.id, home: { ...post }, from: { ...post }, to: { ...post }, start: sim.state.tick, end: sim.state.tick + 99999, size: 4 });
  delete patrol.live;
  const sq = l.landmarks?.['square'] ?? l.pos;
  me.pos = { x: sq.x + 6, y: sq.y + 6 };
  const was = { ...raidDef.perDay };
  raidDef.perDay.day = raidDef.perDay.night = 1e6;
  let raidersAbout = 0;
  for (let t = 0; t < 20 * 6 && !raidersAbout; t++) {
    run(sim, 1);
    raidersAbout = [...sim.state.entities.values()].filter((e) => e.ai?.raid && !e.dead).length;
  }
  Object.assign(raidDef.perDay, was);
  // (Hardy raiders: with the village's own folk fighting back, a beaten band would break and run before the patrol is there.)
  for (const e of sim.state.entities.values()) if (e.ai?.raid) e.hp = e.maxHp = 5000;
  const bound = Math.hypot(patrol.to.x - sq.x, patrol.to.y - sq.y);
  let blows = 0;
  let spread = 0;
  let ran = false;
  for (let t = 0; t < 20 * 160 && blows === 0; t++) {
    run(sim, 1);
    const after = things(patrol).filter((e) => e.ai?.haste);
    if (after.length) ran = true;
    spread = Math.max(spread, new Set(after.map((e) => `${Math.round((e.ai?.trek?.x ?? 0) / 2)},${Math.round((e.ai?.trek?.y ?? 0) / 2)}`)).size);
    for (const e of things(patrol)) {
      const foe = e.actor?.lastAttacker != null ? sim.state.entities.get(e.actor.lastAttacker) : undefined;
      // (Striking a raider, or running one down: beaten raiders break and flee sooner than they turn on the patrol.)
      if (foe?.ai?.raid || (e.ai?.target != null && sim.state.entities.get(e.ai.target)?.ai?.raid && ['attack', 'chase'].includes(e.ai.mode))) blows++;
    }
  }
  check('its hands run for the raiders, each after one of their own, never all behind the nearest', ran && spread > 1, `${ran} ${spread} ways`);
  check('a raid on a village a patrol wards still falls; the patrol marches to the square and fights the raiders', raidersAbout > 0 && bound < 5 && !!patrol.live && blows > 0, `${raidersAbout} raiders, patrol bound ${bound.toFixed(0)} m from the square, about ${!!patrol.live}, ${blows} blows`);
}
if (failures() > 0) throw new Error(`${failures()} band up-close check(s) failed`);
