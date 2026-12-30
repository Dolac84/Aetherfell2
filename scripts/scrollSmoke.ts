// Travel scroll: names only discovered places, takes you there one way, takes friends who stand close and leaves the rest, and leads up out of the underworld (ground and 3D floor)
import { check, failures, find, run, visit, world } from './siteKit';
import { spawner } from './smokeKit';
import { CUBE, STONE } from './matterKit';
import { CONTENT, itemDef } from '../src/content';
import { addItem, bagOf, countItem } from '../src/types';
import type { Entity } from '../src/types';

const { sim, me } = world(4242);
const s = sim.state;
const { spawn } = spawner(sim);
const ID = 'travelScroll';
const long = (itemDef(CONTENT, ID)?.channel ?? 0) + 4;
const options = (): string[] => me.player?.dialogue?.options.map((o) => o.label) ?? [];
const pick = (label: string): void => run(sim, 1, () => ({ choice: options().findIndex((o) => o.startsWith(label)) }));
const off = (e: Entity, p: { x: number; y: number }): number => Math.hypot(e.pos.x - p.x, e.pos.y - p.y);

const v = find(sim, 'village');
const r = find(sim, 'ruin');
if (!v || !r) throw new Error('no village or ruin to test with');
visit(sim, me, v);
const town = s.locations.find((l) => l.name === v.name);
if (!town) throw new Error('the village is not known');
for (let t = 0; t < 20 * 60 && !town.landmarks; t++) run(sim, 1);
const square = town.landmarks?.['square'] ?? town.pos;
if (me.player) me.player.cheats = { god: true };
sim.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
run(sim, 2);
const friend = s.entities.get(s.players['friend'] ?? -1);
if (!friend) throw new Error('the friend did not join');
if (friend.player) friend.player.cheats = { god: true };
for (const l of s.locations) l.discovered = l === town;

const stand = (e: Entity, x: number, y: number, z = sim.tiles.ground(x, y)): void => {
  e.pos = { x, y };
  e.prev = { x, y };
  e.z = e.prevZ = z;
  e.vel = { x: 0, y: 0 };
};
for (const raised of [false, true]) {
  const where = raised ? ' (from a 3D floor)' : '';
  const x = square.x + 700;
  const y = square.y;
  stand(me, x, y);
  run(sim, 40);
  let z = sim.tiles.ground(x, y);
  if (raised) {
    const z0 = Math.floor(z) + 4;
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) s.volume.set(Math.floor(x) + i, Math.floor(y) + j, z0, CUBE, STONE);
    z = z0 + 1;
  }
  stand(me, x, y, z);
  stand(friend, x + 2, y, z);
  const hand = spawn('villager', x - 2, y, { z, prevZ: z });
  addItem(bagOf(me), ID, 1);
  run(sim, 1, () => ({ useItem: ID }));
  check(`the scroll asks where, naming only what you have discovered${where}`, options().length === 2 && !!options()[0]?.startsWith(town.name), options().join(' | '));
  run(sim, 5);
  check(`the page stays open till you pick${where}`, options().length === 2 && !me.actor?.using);
  pick(town.name);
  check(`picking begins the reading${where}`, !me.player?.dialogue && !!me.actor?.using);
  me.hp -= 1;
  run(sim, 2);
  check(`getting hurt breaks it off and keeps the scroll${where}`, !me.actor?.using && countItem(bagOf(me), ID) === 1);
  run(sim, 1, () => ({ useItem: ID }));
  pick(town.name);
  run(sim, long);
  check(`read through, you stand in the square, and the scroll is spent${where}`, off(me, square) < 25 && countItem(bagOf(me), ID) === 0, `${off(me, square).toFixed(1)} m off`);
  check(`a friend who stood close came along${where}`, off(friend, me.pos) < 6, `${off(friend, me.pos).toFixed(1)} m`);
  check(`a stranger did not${where}`, off(hand, square) > 600);
  stand(friend, x, y + 60);
  stand(me, x, y, z);
  addItem(bagOf(me), ID, 1);
  run(sim, 1, () => ({ useItem: ID }));
  pick(town.name);
  run(sim, long);
  check(`a friend far off stays where they are${where}`, off(me, square) < 25 && off(friend, square) > 600, `me ${off(me, square).toFixed(0)}, friend ${off(friend, square).toFixed(0)}`);
}

// A wild place: never beside its fire, but at its edge on your side; and a long list turns its pages, towns first.
const camp = s.locations.find((l) => l !== town && !CONTENT.sites[l.kind]?.villagers?.length);
if (camp) {
  camp.discovered = true;
  addItem(bagOf(me), ID, 1);
  run(sim, 1, () => ({ useItem: ID }));
  check('towns are named first', !!options()[0]?.startsWith(town.name) && !!options()[1]?.startsWith(camp.name), options().join(' | '));
  pick(camp.name);
  run(sim, long);
  check('a wild place: you come to its edge, not its middle', off(me, camp.pos) > camp.radius * 0.6 && off(me, camp.pos) < camp.radius + 45, `${off(me, camp.pos).toFixed(0)} of ${camp.radius}`);
} else check('a wild place to go to', false);
const more = s.locations.filter((l) => !l.discovered).slice(0, 12);
for (const l of more) l.discovered = true;
addItem(bagOf(me), ID, 1);
run(sim, 1, () => ({ useItem: ID }));
const first = options();
run(sim, 1, () => ({ choice: 8 }));
check('a long list turns its pages', first.length === 10 && options().length > 1 && options()[0] !== first[0], `${first.length} then ${options().length}`);
run(sim, 1, () => ({ choice: options().length - 1 }));
check('rolled up again, nothing is spent', !me.player?.dialogue && countItem(bagOf(me), ID) === 1);
for (const l of more) l.discovered = false;

// Down below: the way out leads to a town; a party that can't part must stand together.
stand(friend, me.pos.x + 1, me.pos.y);
s.queues.travel.push({ to: 'underworld', x: r.cx, y: r.cy, by: me.id });
run(sim, 4);
check('below', s.realm === 'underworld');
stand(friend, me.pos.x + 40, me.pos.y, me.z);
run(sim, 1, () => ({ useItem: ID }));
check('below, the land’s places are still known', !!options()[0]?.startsWith(town.name), options().join(' | '));
pick(town.name);
check('a friend far off below: the scroll waits for them', !me.actor?.using && !!me.player?.dialogue?.text.includes('Friend'), me.player?.dialogue?.text);
stand(friend, me.pos.x + 1, me.pos.y, me.z);
pick(town.name);
for (let t = 0; t < long; t++) {
  me.hp = me.maxHp;
  run(sim, 1);
}
check('read below, it brings you both up into the town', s.realm !== 'underworld' && off(me, square) < 25 && off(friend, me.pos) < 6, `${s.realm} ${off(me, square).toFixed(0)}`);

// A party that may part (each realm on its own machine): the reader goes up, a friend far off plays on below.
s.queues.travel.push({ to: 'underworld', x: r.cx, y: r.cy, by: me.id });
run(sim, 4);
sim.crossing = () => 'out';
addItem(bagOf(me), ID, 1);
stand(friend, me.pos.x + 40, me.pos.y, me.z);
run(sim, 1, () => ({ useItem: ID }));
pick(town.name);
run(sim, long);
const [gone] = sim.takeDepartures();
check('a party that may part: only the reader leaves for the town', !!gone && Object.keys(gone.players).join() === 'local' && Math.hypot(gone.ticket.x - square.x, gone.ticket.y - square.y) < 1 && s.players['friend'] === friend.id, JSON.stringify(gone?.ticket));

console.log(failures() === 0 ? 'scrollSmoke: all passed' : `scrollSmoke: ${failures()} failed`);
if (failures() > 0) throw new Error('scroll checks failed');
