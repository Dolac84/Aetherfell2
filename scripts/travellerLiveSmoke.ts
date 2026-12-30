// TRAVELLERS YOU MEET: a troupe plays the tavern (folk come in and watch, listeners take heart, a song of your deed goes ahead of you), your own lute draws ears too, and patrols keep raids off the places they ward and hunt bands near home.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT } from '../src/content';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import { arrive } from '../src/sim/groupClock';
import { floorAt, spotsRound } from '../src/sim/stage';
import { addItem, bagOf, countItem } from '../src/types';
import { choose } from '../src/sim/groupChoice';
import { warded } from '../src/sim/groupMarks';
import { bookHere } from '../src/sim/homes';
import { creaturesProbe } from '../src/audio/music/signalProbes';
import { clearSpot } from '../src/sim/craft/skyLive';
import { feelingOf, isYoung, thingDef } from '../src/content';
import type { CraftDef, Entity, Group, SimContext } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'village');
if (v) visit(sim, me, v);
const l = v ? sim.state.locations.find((x) => x.name === v.name) : undefined;
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);
check('a village', !!l?.populated);
lookAtGroups(ctx, GROUP_WAYS);
const list = sim.state.groups?.list ?? [];
const look = (): void => run(sim, CONTENT.rules.groups.every + 1);
const things = (b: Group): Entity[] => (b.live ?? []).map((id) => sim.state.entities.get(id)).filter((e): e is Entity => !!e && !e.dead);
const troupe = list.find((b) => b.kind === 'troupe');
const patrol = list.find((b) => b.kind === 'patrol');
const raiders = list.find((b) => b.kind === 'raiders');
if (l) for (const b of list) b.home = b.from = b.to = { x: l.pos.x + 9000, y: l.pos.y };
const book = l ? bookHere(sim.state, CONTENT, l) : undefined;

if (troupe && l && v && book) {
  const R = CONTENT.rules.groups.show;
  const T = CONTENT.rules.tunes;
  const coin = CONTENT.rules.currency;
  const crowd = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.ai?.tend?.job === 'watch');
  /** Late afternoon, held there: evening is short. */
  const wait = (n: number): void => {
    for (let i = 0; i < n; i++) {
      sim.state.weather.time = 0.6;
      look();
    }
  };
  book.safety = 1;
  const inn = [...sim.state.entities.values()].find((e) => e.npc?.locationId === l.id && e.npc.haunts['tavern']);
  check('the village has a tavern its folk go to', !!inn);
  const sq = { x: v.cx + 0.5, y: v.cy + 2.5 };
  Object.assign(troupe, { from: sq, to: sq, stage: 'there', journey: 'perform', target: l.id, start: sim.state.tick, end: sim.state.tick + 20 * 3000 });
  troupe.needs['coin'] = 1;
  me.pos = { x: sq.x + 6, y: sq.y };
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  if (me.player) me.player.cheats = { god: true };
  wait(45);
  const players = things(troupe).filter((e) => e.actor);
  const at = players[0]?.ai?.tend;
  const stage = { x: at?.gx ?? 0, y: at?.gy ?? 0, z: at?.z ?? 0 };
  check('they play indoors, under the tavern roof', !!at && !sim.state.volume.openSky(stage.x, stage.y, stage.z + 1.5), JSON.stringify(stage));
  check('each takes up a lute there and plays', players.length > 0 && players.every((e) => e.actor?.playing && CONTENT.items[e.actor.weapon ?? '']?.plays), players.map((e) => `${e.ai?.tend?.job} ${e.actor?.weapon} ${Math.hypot(e.pos.x - stage.x, e.pos.y - stage.y).toFixed(1)}`).join(', '));
  const ring = crowd().filter((e) => Math.hypot(e.pos.x - stage.x, e.pos.y - stage.y) < R.ring[1] + 1.5);
  check('townsfolk come in and watch, each from their own spot', ring.length >= 2 && new Set(crowd().map((e) => `${e.ai?.tend?.x},${e.ai?.tend?.y}`)).size === crowd().length, `${ring.length} of ${crowd().length} in the room`);
  check('they face the players', ring.filter((e) => Math.cos(e.angle - Math.atan2(stage.y - e.pos.y, stage.x - e.pos.x)) > 0.7).length >= ring.length * 0.6);
  // Among them.
  const seat = spotsRound(ctx, stage, R.ring, 1, [...crowd().map((e) => e.pos)])[0] ?? stage;
  me.pos = { x: seat.x, y: seat.y };
  me.prev = { ...me.pos };
  me.z = me.prevZ = floorAt(ctx, seat.x, seat.y);
  wait(3);
  const some = me.status[T.gives] ?? 0;
  wait(6);
  check('sat listening, you take heart, the more the longer you stay', some > 0 && (me.status[T.gives] ?? 0) > some, `${some} then ${me.status[T.gives] ?? 0}`);
  const o = { revelry: 0, danger: 0, threat: 0, company: 0, settlement: 0 } as Parameters<typeof creaturesProbe>[1];
  creaturesProbe({ state: sim.state, me } as Parameters<typeof creaturesProbe>[0], o);
  check('the music hears the show', o.revelry > 0.5, `${o.revelry}`);

  // A word with the players: a round for the room, and a song only for a deed this town has on record.
  const lead = players[0];
  if (lead) {
    const labels = (): string[] => me.player?.dialogue?.options.map((x) => x.action) ?? [];
    const talk = (): void => {
      me.pos = { x: lead.pos.x + 1, y: lead.pos.y };
      sim.state.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: lead.id });
      run(sim, 1);
    };
    const say = (a: string): void => run(sim, 1, () => ({ choice: labels().indexOf(a) }));
    addItem(bagOf(me), coin, 100);
    const purse = countItem(bagOf(me), coin);
    talk();
    check('no deed here, no song to ask for', labels().includes('round') && !labels().includes('song'), labels().join());
    const fan = ring.find((e) => e.npc && !e.dead);
    const before = fan ? feelingOf(sim.state.factions, fan, me) : 0;
    const theirs = countItem(bagOf(lead), coin);
    say('round');
    check('a round for the room: they take your silver and the room warms to you', countItem(bagOf(me), coin) === purse - T.round && countItem(bagOf(lead), coin) >= theirs + T.round && !!fan && feelingOf(sim.state.factions, fan, me) > before);
    const name = me.player?.name ?? '';
    book.log.unshift({ tick: sim.state.tick, day: sim.state.weather.day, what: 'defended', by: name } as (typeof book.log)[number]);
    const stood = book.standing[name] ?? 0;
    talk();
    say('song');
    run(sim, 2);
    check('they sing of what you did, and the town thinks the more of you', (book.standing[name] ?? 0) > stood && book.log.some((e) => e.what === T.sung && e.by === name));
    const next = sim.state.locations.find((x) => x.id !== l.id && CONTENT.sites[x.kind]?.villagers?.length);
    if (next) {
      arrive(ctx, { ...troupe, journey: 'perform', target: next.id, to: { ...next.pos } }, true);
      run(sim, 2);
      check('the song goes ahead of you: the next town knows your name', (sim.state.ledger?.books[next.id]?.standing[name] ?? 0) > 0, next.name);
    } else check('another town to sing in', false);
  }
  if (me.player) me.player.dialogue = null;
  troupe.end = sim.state.tick;
  look();
  run(sim, R.every * 3 + 20);
  check('the show goes on the town record (folk talk of it)', book.log.some((e) => e.what === 'show'));
  check('a good crowd eases their want of coin', (troupe.needs['coin'] ?? 1) < 0.9, `${troupe.needs['coin']}`);
  check('off again, the lutes are put by', things(troupe).every((e) => !e.actor?.playing));
  for (const e of crowd()) delete e.ai?.tend;

  // Your own tune: folk stop to hear it, it is heard, and it ends when you stop.
  for (const id of troupe.live ?? []) sim.state.entities.delete(id);
  delete troupe.live;
  Object.assign(troupe, { stage: 'there', journey: 'halt', home: { x: l.pos.x + 9000, y: l.pos.y }, from: { x: l.pos.x + 9000, y: l.pos.y }, to: { x: l.pos.x + 9000, y: l.pos.y }, end: sim.state.tick + 99999 });
  me.pos = { x: seat.x, y: seat.y };
  me.z = me.prevZ = floorAt(ctx, seat.x, seat.y);
  me.status = {};
  addItem(bagOf(me), 'lute', 1);
  run(sim, 1, () => ({ useItem: 'lute' }));
  for (const e of [...sim.state.entities.values()].filter((x) => x.npc?.locationId === l.id && x.ai && !isYoung(x)).slice(0, 4)) {
    e.pos = { x: seat.x + 1.5, y: seat.y };
    e.z = me.z;
    delete e.ai?.asleep;
    addItem(bagOf(e), coin, 40);
  }
  const xp = me.actor?.sheet.skills.charisma.xp ?? 0;
  const mine = countItem(bagOf(me), coin);
  let heard = 0;
  run(sim, 1, () => ({ attack: true }));
  let paid = 0;
  for (let t = 0; t < 20 * 60; t++) {
    sim.state.weather.time = 0.6;
    run(sim, 1);
    if (me.actor?.playing) heard++;
    paid = Math.max(paid, countItem(bagOf(me), coin) - mine);
  }
  check('a lute in your hands plays, no swing in it', !!me.actor?.playing && heard > 20 * 59 && !me.actor?.swing && !me.actor?.charge, `${heard} ticks`);
  check('folk stop to listen, toss a coin, and you learn to hold a room', crowd().length > 0 && (me.actor?.sheet.skills.charisma.xp ?? 0) > xp && paid > 0, `${crowd().length} listening, ${paid} silver`);
  run(sim, 1, () => ({ attack: true }));
  check('another click ends it', !me.actor?.playing);
  for (const e of crowd()) delete e.ai?.tend;
  // An afraid town (raided lately) stays indoors, and so do the players.
  book.safety = 0.1;
  Object.assign(troupe, { from: sq, to: sq, stage: 'there', journey: 'perform', target: l.id, start: sim.state.tick, end: sim.state.tick + 20 * 600, crowd: 0 });
  wait(6);
  check('nobody plays to an afraid town', !crowd().length && things(troupe).every((e) => e.ai?.tend?.job !== 'perform'));
  book.safety = 1;
  troupe.home = troupe.from = troupe.to = { x: l.pos.x + 9000, y: l.pos.y };
  me.pos = { x: l.pos.x, y: l.pos.y - 900 };
  look();
}

if (patrol && raiders && l) {
  // A patrol bound for the village wards it: raiders looking to plunder pass it over, and none falls on it.
  Object.assign(patrol, { from: l.pos, to: { ...l.pos }, stage: 'there', journey: 'patrol', target: l.id, start: sim.state.tick, end: sim.state.tick + 20 * 3600 });
  check('a patrol there wards the village', warded(sim.state, CONTENT, l.pos));
  raiders.needs['coin'] = raiders.needs['food'] = 1;
  // A free band choosing, and no other band already bound here (a place one band is bound for is left to it).
  for (const o of sim.state.groups?.list ?? []) if (o.target === l.id && o.journey === 'plunder') delete o.target;
  const near = { x: l.pos.x + 400, y: l.pos.y };
  let picked = 0;
  for (let i = 0; i < 20; i++) if (choose(ctx, { ...raiders, id: raiders.id + i * 97 }, near).target === l.id) picked++;
  check('raiders pass a warded village over', picked === 0);
  patrol.journey = 'halt';
  let free = 0;
  for (let i = 0; i < 20; i++) if (choose(ctx, { ...raiders, id: raiders.id + i * 97 }, near).target === l.id) free++;
  check('without the patrol it is a mark again', free > 0, `${free}/20`);
  // A band camped near the patrol's home: it goes after it.
  const home = { x: l.pos.x - 500, y: l.pos.y };
  Object.assign(raiders, { home: { x: home.x + 300, y: home.y }, from: { x: home.x + 300, y: home.y }, to: { x: home.x + 300, y: home.y }, stage: 'there', journey: 'lurk', lost: false });
  Object.assign(patrol, { home, from: home, to: home });
  patrol.needs['duty'] = 1;
  const leg = choose(ctx, patrol, home);
  check('a band near home: the patrol hunts it', leg.id === 'hunt' && leg.target === raiders.id, leg.id);
  for (const o of list) if (o.kind === 'raiders') o.to = o.from = o.home = { x: home.x + 5000, y: home.y };
  check('no band near: it walks its rounds instead', choose(ctx, patrol, home).id !== 'hunt');
}

const sky = list.find((b) => b.kind === 'skyRaiders');
if (sky && l && v) {
  // Sky raiders set down beside the village: their hands ashore fall on it, not just stand about.
  const open = { x: v.cx + v.radius + 30, y: v.cy };
  const spot = clearSpot(ctx, thingDef(CONTENT, CONTENT.groups.skyRaiders?.ship?.thing ?? '').craft as CraftDef, open, 0);
  me.pos = { x: spot.x, y: spot.y - 40 };
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  Object.assign(sky, { stage: 'there', journey: 'skyRaid', target: l.id, from: { ...spot }, to: { ...spot }, start: sim.state.tick, end: sim.state.tick + 20 * 600 });
  run(sim, 40);
  const ship = sky.live?.[0] !== undefined ? sim.state.entities.get(sky.live[0]) : undefined;
  const crew = [...sim.state.entities.values()].filter((o) => o.crew?.craft === ship?.id && CONTENT.journeys.skyRaid?.ashore?.includes(o.crew?.post ?? ''));
  check('sky raiders set down: their hands ashore go to raid the village', crew.length > 0 && crew.every((o) => !!o.ai?.raid && o.ai.raid.until === sky.end), `${crew.filter((o) => o.ai?.raid).length}/${crew.length}`);
  // Walking on into the village is the raid's own march (raiding.ts); how far they get varies with the ground.
  run(sim, 20 * 25);
  check('and they come down off the ship to do it', crew.some((o) => o.aboard !== ship?.id && !o.dead), `${crew.filter((o) => o.aboard !== ship?.id).length}/${crew.length} off`);
}
if (failures() > 0) throw new Error(`${failures()} traveller check(s) failed`);
