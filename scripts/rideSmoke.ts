// RIDING: get on a horse, ride it at a trot or a gallop (it tires; a heavy load slows it), a hard shove or a jump takes you off, a wild one bucks until broken to the saddle, then follows; hired hands ride along (ground and 3D floor)
import { CUBE, STONE, check, failures, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT, feelingOf, towSpeed } from '../src/content';
import { serviceAnswer, serviceOptions } from '../src/sim/social/services';
import type { Entity, SimContext } from '../src/types';
import { Tile, addItem, bagOf } from '../src/types';

const party = CONTENT.rules.factions.player;
const seat = CONTENT.things.horse?.saddle?.seat ?? 1;

for (const raised of [false, true]) {
  const where = raised ? ' (3D floor)' : '';
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  me.hp = me.maxHp = 1e5;
  const x0 = Math.floor(me.pos.x);
  const y0 = Math.floor(me.pos.y);
  for (let j = -60; j <= 60; j++) for (let i = -60; i <= 120; i++) sim.tiles.setKind(x0 + i, y0 + j, Tile.Flagstone as 0);
  for (const o of [...s.entities.values()]) if (!o.player) s.entities.delete(o.id);
  let floor = sim.tiles.ground(me.pos.x, me.pos.y);
  if (raised) {
    const z0 = Math.ceil(floor) + 2;
    for (let j = -40; j <= 40; j++) for (let i = -40; i <= 110; i++) s.volume.set(x0 + i, y0 + j, z0, CUBE, STONE);
    floor = z0 + 1;
  }
  me.z = me.prevZ = floor;
  const at = { z: floor, prevZ: floor };
  // Only the bodies of this check: wild things that wander in are taken away.
  const mine = new Set<number>([me.id]);
  const step = (ticks: number, input?: (i: number) => object): void => {
    for (let t = 0; t < ticks; t++) {
      run(sim, 1, input);
      for (const o of [...s.entities.values()]) if (o.actor && !mine.has(o.id)) s.entities.delete(o.id);
    }
  };
  const horse = (x: number, y: number, faction = party): Entity => {
    const h = spawn('horse', x, y, { ...at, faction });
    mine.add(h.id);
    return h;
  };
  const getOn = (h: Entity): void => {
    me.pos.x = h.pos.x - 1.6;
    me.pos.y = h.pos.y;
    me.z = h.z;
    me.vel.x = me.vel.y = 0;
    step(1, () => ({ interact: true, yaw: 0 }));
  };

  const h = horse(me.pos.x + 1.6, me.pos.y);
  getOn(h);
  check(`using a horse puts you on its back${where}`, me.seat === h.id && h.rider === me.id);
  step(2);
  check(`you sit astride it, above its back${where}`, Math.abs(me.z - (h.z + seat)) < 0.05 && Math.hypot(me.pos.x - h.pos.x, me.pos.y - h.pos.y) < 0.01, `${(me.z - h.z).toFixed(2)} m over its feet`);
  const sx = h.pos.x;
  step(60, () => ({ forward: 1, yaw: 0 }));
  const trot = h.pos.x - sx;
  check(`the walking keys trot it along, faster than a walk, carrying you with it${where}`, trot > 10 && Math.abs(me.pos.x - h.pos.x) < 0.01 && Math.abs(h.z - (raised ? floor : sim.tiles.ground(h.pos.x, h.pos.y))) < 0.3, `${trot.toFixed(1)} m in 3 s`);
  const wind = h.actor?.sheet.stamina ?? 0;
  const gx = h.pos.x;
  step(60, () => ({ forward: 1, sprint: true, yaw: 0 }));
  const gallop = h.pos.x - gx;
  check(`sprint gallops it, and a gallop winds it${where}`, gallop > trot * 1.3 && (h.actor?.sheet.stamina ?? 0) < wind, `${gallop.toFixed(1)} m, stamina ${wind.toFixed(0)} -> ${(h.actor?.sheet.stamina ?? 0).toFixed(0)}`);
  step(1, () => ({ jump: true }));
  check(`jump gets you down beside it${where}`, me.seat === undefined && h.rider === undefined);
  step(40);
  const under = raised ? floor : sim.tiles.ground(me.pos.x, me.pos.y);
  check(`you stand on your own feet again${where}`, !!me.actor?.onGround && Math.abs(me.z - under) < 0.3, `z ${me.z.toFixed(2)} over ${under.toFixed(2)}`);

  // A heavy pack weighs on the horse: it plods.
  const plain = horse(me.pos.x + 1.6, me.pos.y + 30);
  getOn(plain);
  addItem(bagOf(me), 'plank', 400);
  const lx = plain.pos.x;
  step(60, () => ({ forward: 1, yaw: 0 }));
  const loaded = plain.pos.x - lx;
  check(`with more than it can bear on its back it goes far slower${where}`, me.seat === plain.id && loaded < trot * 0.75, `${loaded.toFixed(1)} m against ${trot.toFixed(1)} m`);
  bagOf(me).splice(0, bagOf(me).length);
  // A hard shove (a blow, a blast) knocks you out of the saddle: it is an effect like any other.
  s.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'push', force: 40, angle: Math.PI / 2 }], source: null, from: { x: me.pos.x, y: me.pos.y - 1 } });
  step(2);
  check(`a hard shove knocks you out of the saddle${where}`, me.seat === undefined && plain.rider === undefined);
  step(40);

  // Tame horses keep by you: send them off, so only the wild one is in reach.
  s.entities.delete(h.id);
  s.entities.delete(plain.id);
  // A wild horse: it bucks and throws an unskilled rider; ridden out, it is broken to the saddle and keeps by you.
  const wild = horse(me.pos.x + 1.6, me.pos.y - 30, 'wild');
  const start = { ...wild.pos };
  const sheet = me.actor?.sheet;
  if (!sheet) throw new Error('no sheet');
  sheet.skills.athletics.level = 1;
  let throws = 0;
  let wasOn = false;
  let hops = 0;
  for (let t = 0; t < 20 * 240 && wild.faction !== party; t++) {
    if (t === 20 * 20) sheet.skills.athletics.level = 12;
    if (me.seat === undefined) {
      if (wasOn) throws++;
      getOn(wild);
      wasOn = me.seat === wild.id;
      continue;
    }
    if (wild.vz > 1) hops++;
    step(1);
  }
  check(`a wild horse bucks under you and throws a rider with no skill${where}`, throws > 0 && hops > 0, `${throws} throws, ${hops} bucking ticks`);
  check(`ridden out long enough it is broken to the saddle and takes your side${where}`, wild.faction === party && wild.broken === undefined);
  step(1, () => ({ jump: true }));
  // Back where it began: the wild ride can end anywhere, off the raised floor too.
  Object.assign(wild.pos, start);
  Object.assign(me.pos, { x: start.x - 22, y: start.y });
  me.z = wild.z = raised ? floor : sim.tiles.ground(start.x, start.y) + 0.1;
  const far = Math.hypot(me.pos.x - wild.pos.x, me.pos.y - wild.pos.y);
  step(20 * 8);
  const near = Math.hypot(me.pos.x - wild.pos.x, me.pos.y - wild.pos.y);
  check(`your broken horse keeps by you on foot${where}`, near < far - 6, `${far.toFixed(0)} m -> ${near.toFixed(0)} m`);

  // A hired hand rides a spare horse of the party when you ride, and gets down when you do.
  for (const o of [...s.entities.values()]) if (o.def === 'horse') s.entities.delete(o.id);
  me.pos.x = me.prev.x = x0 + 0.5;
  me.pos.y = me.prev.y = y0 + 0.5;
  me.z = me.prevZ = floor;
  step(1);
  const hand = spawn('villager', me.pos.x - 3, me.pos.y + 2, { ...at, faction: party, npc: { name: 'Tess', role: 'farmer', home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: 999, questId: null, stock: [] } });
  mine.add(hand.id);
  const spare = horse(me.pos.x - 6, me.pos.y + 4);
  const mount = horse(me.pos.x + 1.6, me.pos.y);
  getOn(mount);
  step(20 * 8);
  check(`a hired hand gets up on a spare horse of yours when you ride${where}`, hand.seat === spare.id && spare.rider === hand.id, `seat ${hand.seat}`);
  step(20 * 6, () => ({ forward: 1, yaw: 0 }));
  const gap = Math.hypot(hand.pos.x - me.pos.x, hand.pos.y - me.pos.y);
  check(`and rides along with you, steering it by the same reins${where}`, hand.seat === spare.id && gap < 20 && spare.pos.x > me.pos.x - 40, `${gap.toFixed(1)} m behind`);
  step(1, () => ({ jump: true }));
  step(20 * 3);
  check(`once you are down, so are they${where}`, hand.seat === undefined && spare.rider === undefined);

  // A cart goes behind the horse you ride, and drags at it less than at you; a healer sees to a hurt one.
  for (const o of [...s.entities.values()]) if (o.def === 'horse' || o === hand) s.entities.delete(o.id);
  me.pos.x = me.prev.x = x0 + 0.5;
  me.pos.y = me.prev.y = y0 + 0.5;
  me.z = me.prevZ = floor;
  const cart = spawn('handcart', me.pos.x + 1.8, me.pos.y, { ...at, stored: [{ id: 'plank', count: 60 }] });
  const nag = horse(me.pos.x + 2.4, me.pos.y + 2);
  step(1);
  let ev = run(sim, 1, () => ({ grab: true, yaw: 0 }));
  run(sim, 2);
  check(`with your horse by it, the cart is hitched to the horse${where}`, nag.actor?.towing === cart.id && cart.towedBy === nag.id && me.actor?.towing == null, `horse ${nag.actor?.towing}, you ${me.actor?.towing}`);
  step(5);
  me.angle = 0;
  me.pos.x = nag.pos.x - 1.6;
  me.pos.y = nag.pos.y;
  step(1, () => ({ interact: true, yaw: 0 }));
  const c0 = cart.pos.x;
  step(100, () => ({ forward: 1, yaw: 0 }));
  check(`it pulls the cart along under you${where}`, me.seat === nag.id && cart.pos.x > c0 + 12 && Math.hypot(cart.pos.x - nag.pos.x, cart.pos.y - nag.pos.y) < 5, `cart moved ${(cart.pos.x - c0).toFixed(1)} m, seat ${me.seat}`);
  check(`the same load drags less at a horse than at you${where}`, towSpeed(CONTENT, cart, 'stone', 320) > towSpeed(CONTENT, cart, 'stone', 75) + 0.1);
  run(sim, 6);
  run(sim, 1, () => ({ grab: true, yaw: 0 }));
  run(sim, 2);
  check(`and is let go from the saddle${where}`, nag.actor?.towing == null && cart.towedBy === undefined);
  step(1, () => ({ jump: true }));
  step(20);
  nag.hp = 30;
  if (me.actor) me.actor.weapon = 'bread';
  me.pos.x = nag.pos.x - 1.6;
  me.pos.y = nag.pos.y;
  me.z = nag.z;
  ev = run(sim, 1, () => ({ interact: true, yaw: 0 }));
  ev.push(...run(sim, 1));
  check(`bread held out to a hurt horse is eaten from your hand and does it good${where}`, nag.hp > 40 && me.actor?.weapon === null && me.seat === undefined && ev.some((e) => e.type === 'consumed' && e.entity === nag.id), `hp ${nag.hp}`);
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const healer = spawn('villager', me.pos.x, me.pos.y + 2, { ...at, npc: { name: 'Ann', role: 'healer', home: { ...me.pos }, haunts: {}, locationId: 999, questId: null, stock: [] } });
  mine.add(healer.id);
  addItem(bagOf(me), CONTENT.rules.currency, 500);
  const ask = serviceOptions(ctx, healer, me).find((o) => o.action === 'tendOther');
  if (ask) serviceAnswer(ctx, healer, me, ask);
  step(2);
  check(`a healer tends your horse for silver${where}`, !!ask?.label.includes('horse') && nag.hp > 90, `${ask?.label} hp ${nag.hp}`);
  // A wild one fed from the hand trusts you, and needs less breaking.
  for (const o of [nag, healer, cart]) s.entities.delete(o.id);
  step(1);
  const shy = horse(me.pos.x + 1.6, me.pos.y, 'wild');
  if (me.actor) me.actor.weapon = 'grain';
  addItem(bagOf(me), 'grain', 8);
  for (let i = 0; i < 4; i++) {
    me.pos.x = shy.pos.x - 1.6;
    me.pos.y = shy.pos.y;
    me.z = shy.z;
    step(1, () => ({ interact: true, yaw: 0 }));
    step(6);
  }
  check(`a wild horse fed from the hand comes to trust you and is half broken already${where}`, (shy.broken ?? 0) >= 18 && feelingOf(s.factions, shy, me) > 0.3, `${shy.broken} s, trust ${feelingOf(s.factions, shy, me).toFixed(2)}`);
}

console.log(failures() === 0 ? 'ALL PASS' : `${failures()} FAILED`);
if (failures() > 0) throw new Error('rideSmoke failed');
