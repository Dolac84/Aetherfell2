// JOURNEYS HOLD: what you lay down at home stays, a parked ship stays put, a struck-down helmsman lets go, a friend comes back on the deck, an arrow from out of sight is noticed, water reaches a roof
import { CUBE, STONE, check, failures, flatSpot, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT, thingDef } from '../src/content';
import { claimHome } from '../src/sim/rpg/placing';
import { buildCraft } from '../src/sim/craft/craftBuild';
import { flungAt } from '../src/sim/heldReact';
import type { SimContext } from '../src/types';
import { emptyInput } from '../src/types';

const made = CONTENT.recipes['chest']?.makes.thing ?? '';
check('a chest you make holds things and no luck of its own', !!CONTENT.things[made]?.store && !CONTENT.things[made]?.container);

{
  const { sim, me } = world();
  const s = sim.state;
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const at = flatSpot(sim, me);
  const g = sim.tiles.ground(at.x, at.y);
  claimHome(ctx, me, spawner(sim).spawn('bed', at.x + 3, at.y, { z: g, prevZ: g }));
  ctx.dropItems(at.x, at.y + 2, g + 0.3, [{ id: 'ironBar', count: 5 }]);
  ctx.dropItems(at.x + 100, at.y, sim.tiles.ground(at.x + 100, at.y) + 0.3, [{ id: 'bronzeBar', count: 5 }]);
  run(sim, 5);
  const lies = (id: string): boolean => [...s.entities.values(), ...[...s.asleep.values()].flat()].some((e) => e.item?.id === id && !e.dead);
  const before = lies('ironBar') && lies('bronzeBar');
  me.pos.x += 700;
  run(sim, 100);
  check('what you lay down at home is there when you come back; what you leave in the wild is not', before && lies('ironBar') && !lies('bronzeBar'), `${before} ${lies('ironBar')} ${lies('bronzeBar')}`);
}

{
  const { sim, me } = world();
  const s = sim.state;
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const at = flatSpot(sim, me);
  const clearance = thingDef(CONTENT, 'airship').craft?.clearance ?? 0;
  const ship = buildCraft(ctx, 'airship', at.x, at.y, sim.tiles.ground(at.x, at.y) + clearance, 0);
  if (!ship) throw new Error('no airship');
  run(sim, 40);
  const deck = ship.z;
  me.pos = { x: at.x + 230, y: at.y };
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  run(sim, 400);
  check('an airship parked out of your reach does not sink into the ground', Math.abs(ship.z - deck) < 0.5, `${deck.toFixed(2)} -> ${ship.z.toFixed(2)}`);

  me.pos = { x: ship.pos.x, y: ship.pos.y };
  me.z = me.prevZ = ship.z + 1.2;
  run(sim, 40);
  check('the traveller stands on the deck', me.aboard === ship.id);
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  run(sim, 40);
  const friend = (): typeof me | undefined => s.entities.get(s.players['friend'] ?? -1);
  check('a friend who joins a party in the air stands on the deck with them', friend()?.aboard === ship.id, `z ${friend()?.z.toFixed(1)}, deck ${ship.z.toFixed(1)}`);
  sim.enqueue({ type: 'leave', playerId: 'friend' });
  run(sim, 2);
  ship.pos.x += 30;
  me.pos.x += 30;
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  run(sim, 10);
  check('a friend whose line dropped comes back aboard, wherever the ship is now', friend()?.aboard === ship.id, `z ${friend()?.z.toFixed(1)}, deck ${ship.z.toFixed(1)}`);

  const helm = [...s.entities.values()].find((e) => e.ride?.craft === ship.id && thingDef(CONTENT, e.def).station);
  if (me.player && helm) {
    me.pos = { x: helm.pos.x - 0.8, y: helm.pos.y };
    me.player.station = helm.id;
    me.player.downed = 200;
    run(sim, 2);
  }
  check('struck down at the helm, you let go of it', !!helm && (me.player?.station ?? null) === null);
}

for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';
  const { sim, me } = world();
  const s = sim.state;
  const at = flatSpot(sim, me);
  let z = sim.tiles.ground(at.x, at.y);
  if (raised) {
    const z0 = Math.floor(z) + 2;
    for (let j = -40; j <= 40; j++) for (let i = -40; i <= 40; i++) s.volume.set(Math.floor(at.x) + i, Math.floor(at.y) + j, z0, CUBE, STONE);
    z = z0 + 1;
  }
  Object.assign(me, { pos: { ...at }, z, prevZ: z });
  const deer = spawner(sim).spawn('deer', at.x + 30, at.y, { z, prevZ: z });
  deer.angle = 0;
  run(sim, 5);
  const from = deer.pos.x;
  s.queues.effects.push({ target: { kind: 'entity', id: deer.id }, effects: [{ type: 'damage', amount: 3, kind: 'pierce' }], source: me.id, from: { x: me.pos.x, y: me.pos.y } });
  run(sim, 60);
  check(`shot from out of sight, a deer bolts away from where it came (${where})`, deer.pos.x - from > 4, `${(deer.pos.x - from).toFixed(1)} m`);

  // A wall before them, four metres up: a bucket flung looking up reaches it, looking level it lands at their feet.
  if (!me.actor) continue;
  me.actor.weapon = 'waterBucket';
  me.angle = 0;
  const [wx, wy, wz] = [Math.floor(me.pos.x) + 3, Math.floor(me.pos.y), Math.floor(me.z) + 4];
  for (let k = 0; k < 3; k++) s.volume.set(wx, wy, wz + k, CUBE, STONE);
  const look = (pitch: number): number => {
    if (me.player) me.player.input = { ...emptyInput(0, 0), pitch };
    return flungAt((sim as unknown as { ctx: SimContext }).ctx, me, 1.5).z - me.z;
  };
  check(`a bucket flung looking up reaches a roof, level it does not (${where})`, look(0.9) > 3 && look(0) < 1, `${look(0.9).toFixed(1)} and ${look(0).toFixed(1)} m up`);
}

console.log(failures() === 0 ? 'journeySmoke: all passed' : `journeySmoke: ${failures()} failed`);
