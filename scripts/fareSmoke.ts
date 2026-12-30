// PAID PASSAGE: a caravan's people sell a fare to where it goes next, the silver goes into their own bag, it waits at its stop for a fare not yet with it (and in the end leaves without them), sets off for that place and tells them when they are there; a ship's fare is kept aboard
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, ticksPerHour } from '../src/content';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import { withGroup } from '../src/sim/groupClock';
import { addItem, bagOf, countItem } from '../src/types';
import type { Entity, Group, SimContext, SimEvent } from '../src/types';

const { sim, me } = world(4242);
me.hp = me.maxHp = 1e5;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const s = sim.state;
const coin = CONTENT.rules.currency;
const v = find(sim, 'village');
// A second village known first: somewhere for a caravan to haul to.
const w = v ? find(sim, 'village', Math.hypot(v.cx, v.cy) + 1) : null;
if (w) {
  visit(sim, me, w);
  run(sim, 20);
}
if (v) visit(sim, me, v);
const l = v ? s.locations.find((x) => x.name === v.name) : undefined;
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);
check('a village', !!l?.populated);
lookAtGroups(ctx, GROUP_WAYS);
const list = s.groups?.list ?? [];
const caravan = list.find((b) => b.kind === 'caravan');
for (const b of list) if (b !== caravan && l) b.home = b.from = b.to = { x: l.pos.x + 9000, y: l.pos.y };
const things = (b: Group): Entity[] => (b.live ?? []).map((id) => s.entities.get(id)).filter((e): e is Entity => !!e);
const heard: SimEvent[] = [];
const step = (n: number): void => {
  for (let i = 0; i < n; i++) heard.push(...sim.step());
};
const look = (): void => step(CONTENT.rules.groups.every + 1);
const notice = (text: string): boolean => heard.some((e) => e.type === 'notice' && e.player === me.id && e.text.includes(text));

if (caravan && l && v) {
  const camp = { x: v.cx + 0.5, y: v.cy + v.radius * 0.5 };
  Object.assign(caravan, { from: camp, to: camp, stage: 'there', journey: 'haul', target: l.id, start: s.tick, end: s.tick + 20 * 600, needs: { trade: 1, rest: 0 } });
  delete caravan.via;
  me.pos = { x: camp.x + 3, y: camp.y };
  look();
  const folk = things(caravan).filter((e) => !!e.actor);
  const seller = folk[0];
  check('a caravan is stopped at the village for real, its people about', !!caravan.live && !!seller);
  if (seller) {
    bagOf(me).splice(0, bagOf(me).length);
    addItem(bagOf(me), coin, 500);
    const purse = countItem(bagOf(seller), coin);
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: seller.id });
    run(sim, 1);
    const opts = me.player?.dialogue?.options ?? [];
    const i = opts.findIndex((o) => o.action === 'passage');
    const to = caravan.ahead?.target;
    const place = to !== undefined ? s.locations[to] : undefined;
    check('one of them offers passage to the place it goes next, by name, with a price by the distance', i >= 0 && !!place && to !== l.id && !!opts[i]?.label.includes(place.name), opts[i]?.label ?? opts.map((o) => o.action).join(' '));
    run(sim, 1, () => ({ choice: i }));
    const paid = 500 - countItem(bagOf(me), coin);
    check('paying it: the silver goes into their own bag and you are on their list', paid > 0 && countItem(bagOf(seller), coin) === purse + paid && !!caravan.fares?.some((f) => f.by === 'local' && f.to === to), `${paid} silver`);

    // Time to go with the fare still off round the village: it waits for them.
    me.pos = { x: camp.x + 120, y: camp.y };
    caravan.end = s.tick;
    look();
    check('time to go, it waits at its stop for a fare who is not with it yet', caravan.stage === 'there' && caravan.end > s.tick && (caravan.held ?? 0) > 0, `held ${caravan.held}`);
    me.pos = { x: camp.x + 2, y: camp.y + 1 };
    for (let t = 0; t < 20 * 120 && caravan.stage === 'there'; t++) step(1);
    check('with them it sets off at last, for the place they paid for', caravan.stage === 'out' && caravan.target === to && caravan.ahead === undefined);

    // Far off by the clock, it comes there with the traveller along: they are told, and the fare is done.
    me.pos = { x: caravan.to.x + 2, y: caravan.to.y + 1 };
    caravan.end = s.tick;
    delete caravan.live;
    look();
    check('come to that place they are told they are there, and the fare is done', notice(place?.name ?? '?') && !caravan.fares?.length, heard.filter((e) => e.type === 'notice').map((e) => (e.type === 'notice' ? e.text : '')).join(' | '));

    // Another fare kept waiting too long: it leaves without them and the silver is gone.
    caravan.stage = 'there';
    caravan.end = s.tick;
    caravan.fares = [{ by: 'local', to: l.id }];
    me.pos = { x: caravan.to.x + 150, y: caravan.to.y };
    delete caravan.held;
    for (let t = 0; t < 20 * 60 * 60 && caravan.stage === 'there'; t++) {
      if (caravan.end > s.tick + 2) caravan.end = s.tick;
      step(1);
    }
    check('kept waiting past its patience it goes without them, and tells them so', (caravan.stage as string) === 'out' && !caravan.fares?.length && notice('without you') && (caravan.held ?? 0) === 0, `held ${caravan.held}`);
  }
  // A ship's fare is with it only aboard (rules.groups.ways.sky.board 0); a caravan's anywhere close by.
  const ship: Group = { ...caravan, kind: 'traders', live: [987654] };
  const at = { x: me.pos.x + 5, y: me.pos.y };
  const ashore = withGroup(ctx, ship, me, at);
  me.aboard = 987654;
  const aboard = withGroup(ctx, ship, me, at);
  delete me.aboard;
  check("a ship's passenger is with it only once aboard", !ashore && aboard);
  check('a group waits for a fare at most its hold of hours', CONTENT.rules.groups.fares.hold * ticksPerHour(CONTENT) > 0);
}

console.log(failures() === 0 ? 'ALL PASS' : `${failures()} FAILED`);
if (failures() > 0) throw new Error('fareSmoke failed');
