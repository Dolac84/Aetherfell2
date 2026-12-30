// READING: a raider's orders and a caravan's waybill are written from the world's record; reading one names the real camp or towns and puts them on the map, on the ground and on a 3D cell.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT } from '../src/content';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import { homeTown } from '../src/sim/groupMarks';
import { bagOf, removeItem } from '../src/types';
import { CUBE, STONE } from './matterKit';
import type { Entity, Group, SimContext } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'village');
if (v) visit(sim, me, v);
const l = v ? sim.state.locations.find((x) => x.name === v.name) : undefined;
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);
lookAtGroups(ctx, GROUP_WAYS);
const list = sim.state.groups?.list ?? [];
const raiders = list.find((b) => b.kind === 'raiders');
const caravan = list.find((b) => b.kind === 'caravan');
const look = (): void => run(sim, CONTENT.rules.groups.every + 1);
const members = (b: Group): Entity[] => (b.live ?? []).map((id) => sim.state.entities.get(id)).filter((e): e is Entity => !!e && e.ai?.band === b.id);
for (const b of list) if (b !== raiders && l) b.home = b.from = b.to = { x: l.pos.x + 9000, y: l.pos.y };

/** Uses the written thing from the bag, standing where it is now; the notices said. */
function read(id: string): string[] {
  const said: string[] = [];
  const before = sim.state.journal.length;
  run(sim, 1, (i) => (i === 0 ? { useItem: id } : {}));
  for (const j of sim.state.journal.slice(before)) said.push(j.text);
  return said;
}

if (raiders && caravan && l && v) {
  const camp = { x: v.cx + 0.5, y: v.cy + v.radius + 70 };
  Object.assign(raiders, { home: camp, from: camp, to: camp, stage: 'there', journey: 'lurk', start: sim.state.tick, end: sim.state.tick + 20 * 3600 });
  me.pos = { x: camp.x, y: camp.y - 30 };
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  run(sim, 3);
  look();
  const orders = `orders#${raiders.id}`;
  const carrier = members(raiders).find((e) => bagOf(e).some((s) => s.id === orders));
  check('one of the band carries its orders', !!carrier, members(raiders).map((e) => bagOf(e).map((s) => s.id).join('+')).join(' | '));
  // Fallen, their bag is yours to take: the orders go into the traveller's bag as a looter's would.
  if (carrier) {
    removeItem(bagOf(carrier), orders, 1);
    bagOf(me).push({ id: orders, count: 1 });
  }
  const home = homeTown(ctx, raiders);
  if (home) { home.discovered = false; delete home.heard; }
  const said = read(orders);
  check('reading names the band and the real town its camp lies out from', said.some((t) => t.includes(raiders.name) && !!home && t.includes(home.name)), said.join(' / '));
  check('their camp goes on the map where it really is', !!home?.discovered && !!home.heard?.some((h) => Math.hypot(h.x - camp.x, h.y - camp.y) < 1 && h.name.includes(raiders.name)), JSON.stringify(home?.heard));
  check('read again, nothing new is written', read(orders).length === 0);

  // A caravan's waybill, read standing on a stone floor up off the ground (a 3D cell).
  const floorZ = Math.floor(sim.tiles.ground(me.pos.x, me.pos.y)) + 3;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) sim.state.volume.set(Math.floor(me.pos.x) + dx, Math.floor(me.pos.y) + dy, floorZ, CUBE, STONE);
  me.z = me.prevZ = floorZ + 1;
  run(sim, 5);
  const bill = `waybill#${caravan.id}`;
  bagOf(me).push({ id: bill, count: 1 });
  const from = homeTown(ctx, caravan);
  if (from) from.discovered = false;
  const onCell = me.z > sim.tiles.ground(me.pos.x, me.pos.y) + 2;
  const words = read(bill);
  check('on a 3D cell, the waybill names its caravan and home town and finds it', onCell && words.some((t) => t.includes(caravan.name) && !!from && t.includes(from.name)) && !!from?.discovered, `${onCell} ${words.join(' / ')}`);

  // The record changes the words: a band that is no more.
  if (sim.state.groups) sim.state.groups.list = sim.state.groups.list.filter((b) => b !== raiders);
  const gone = read(orders);
  check('orders of a broken band say it is no more', gone.some((t) => t.includes('no more')), gone.join(' / '));
} else check('a village with a raider band and a caravan', false);

if (failures() > 0) throw new Error(`${failures()} reading check(s) failed`);
