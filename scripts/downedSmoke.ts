// Going down and getting up: a friend's revive leaves you able to stand.
import { check, failures, run, world } from './smokeKit';

{
  const { sim, me } = world();
  const s = sim.state;
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Ada' });
  sim.step();
  const friend = s.entities.get(s.players['friend'] ?? -1);
  if (friend) {
    friend.pos.x = friend.prev.x = me.pos.x + 1;
    friend.pos.y = friend.prev.y = me.pos.y;
    friend.z = friend.prevZ = me.z;
  }
  // Downed while on fire and bleeding.
  me.hp = 5;
  s.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'status', id: 'burning', ticks: 600 }, { type: 'status', id: 'bleeding', ticks: 600 }], source: null, from: null });
  run(sim, 60);
  const wasDown = (me.player?.downed ?? 0) > 0;
  if (friend) s.queues.use.push({ player: friend.id, tileX: 0, tileY: 0, z: 0, entity: me.id });
  run(sim, 1);
  const hp = me.hp;
  run(sim, 100);
  check('a friend revives a traveller downed by fire and bleeding', wasDown && (me.player?.downed ?? 1) === 0);
  check('the revive puts out the fire and stops the bleeding', !me.status.burning && !me.status.bleeding, JSON.stringify(me.status));
  check('so they do not burn or bleed straight back down', me.hp >= hp && (me.player?.downed ?? 1) === 0, `${hp} -> ${me.hp}`);
}

if (failures()) throw new Error(`${failures()} downed check(s) failed`);
console.log('all downed checks passed');
