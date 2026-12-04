// Co-op checks, part two: the shared record reaching friends, saving and loading with a friend present,
// and a place keeping its creatures until you arrive.
import { Simulation, createState } from '../src/sim';
import { CONTENT, thingDef } from '../src/content';
import { siteInRegion } from '../src/sim/world/sites';
import { SharedLogTracker, applySharedLog } from '../src/net/messages';
import { emptyInput } from '../src/types';
import { check, count, party, player, tick } from './coopKit';

// The shared record reaches friends: journal lines, quests, discovered places, faction feelings.
{
  const host = party(31337);
  for (let i = 0; i < 40; i++) tick(host);
  const guest = Simulation.fromSave(host.save());
  if (!guest) throw new Error('no guest copy');
  const tracker = new SharedLogTracker();
  const first = tracker.next(host.state);
  if (first) applySharedLog(guest.state, first);
  check('nothing new to send when nothing changed', tracker.next(host.state) === null);
  host.state.journal.push({ tick: host.state.tick, day: 1, text: 'Something happened.' });
  const loc = host.state.locations[0];
  if (loc) loc.discovered = true;
  host.state.quests.push({ id: 99, title: 'Test', giver: 0, giverName: 'Nell', kind: 'cull', targetKind: 'wolf', targetLocation: null, needed: 3, progress: 1, state: 'active', reward: 5 });
  const fk = Object.keys(host.state.factions)[0] ?? '';
  const fo = Object.keys(host.state.factions)[1] ?? '';
  const feels = host.state.factions[fk];
  if (feels) feels[fo] = -0.5;
  const log = tracker.next(host.state);
  check('a change produces a shared message', log !== null);
  if (log) applySharedLog(guest.state, log);
  check('the friend sees the new journal line', guest.state.journal.length === host.state.journal.length && guest.state.journal.at(-1)?.text === 'Something happened.');
  check('the friend sees quests and their progress', JSON.stringify(guest.state.quests) === JSON.stringify(host.state.quests));
  check('the friend sees discovered places', !loc || (guest.state.locations[0]?.discovered ?? false));
  check('the friend sees faction feelings', guest.state.factions[fk]?.[fo] === -0.5);
  check('only the new journal lines are sent', !log || log.journal.length === 1, `${log?.journal.length ?? 0} lines`);
}

// Saving with a friend present, then loading: nobody is left standing unplayed, and both get their character back.
{
  const sim = party(2024);
  const f = player(sim, 'friend');
  const fid = f.id;
  f.actor?.inventory.push({ id: 'manaTonic', count: 7 });
  const hid = player(sim, 'local').id;
  const bytes = sim.save();
  const loaded = Simulation.fromSave(bytes);
  if (!loaded) throw new Error('no load');
  loaded.parkPlayers();
  check('after loading, no character stands in the world unplayed', Object.keys(loaded.state.players).length === 0 && ![...loaded.state.entities.values()].some((e) => e.player));
  loaded.enqueue({ type: 'join', playerId: 'local', name: 'Host' });
  loaded.step();
  check('the host gets their own character back', loaded.state.players['local'] === hid);
  for (let i = 0; i < 100; i++) {
    loaded.enqueue({ type: 'input', playerId: 'local', input: emptyInput(i + 1) });
    loaded.step();
  }
  check('an absent friend is not counted as a player', Object.keys(loaded.state.players).length === 1);
  loaded.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  loaded.step();
  const back = loaded.state.players['friend'] !== undefined ? loaded.state.entities.get(loaded.state.players['friend'] ?? -1) : undefined;
  check('a friend rejoining gets their character back', back?.id === fid && (back ? count(back, 'manaTonic') : 0) === 7);

  // Leaving and coming back in the same session.
  const left = loaded.state.players['friend'];
  loaded.enqueue({ type: 'leave', playerId: 'friend' });
  loaded.step();
  check('a friend who leaves is set aside, not deleted', loaded.state.absent['friend']?.id === left && !loaded.state.entities.has(left ?? -1));
  loaded.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  loaded.step();
  check('and comes back as they were', loaded.state.players['friend'] === left);
  const again = Simulation.fromSave(loaded.save());
  check('absent friends survive saving', again !== null && Object.keys(again.state.absent).length === 0 && Object.keys(again.state.players).length === 2);
}

// A ruin approached from 300 m still has its keepers when you arrive (they used to wander off first).
{
  let found: { seed: number; x: number; y: number } | null = null;
  for (let seed = 1; seed < 40 && !found; seed++) {
    const t = new Simulation(createState(seed));
    for (let r = 2; r < 14 && !found; r++) {
      for (let rx = -r; rx <= r && !found; rx++) {
        for (const ry of [-r, r]) {
          const s = siteInRegion(seed, rx, ry, (x, y) => t.terrain.rawGround(x, y, 3));
          if (s?.kind === 'ruin') {
            found = { seed, x: s.cx + 0.5, y: s.cy + 0.5 };
            break;
          }
        }
      }
    }
  }
  check('a ruin exists to test with', found !== null);
  if (found) {
    let seen = 0;
    let kept = 0;
    let tries = 0;
    let gone = -1;
    for (let attempt = 0; attempt < 8 && seen === 0; attempt++) {
      tries++;
      const sim = new Simulation(createState(found.seed));
      sim.state.rng = (sim.state.rng + attempt * 7919) | 0;
      sim.enqueue({ type: 'join', playerId: 'local', name: 'Walker' });
      sim.step();
      sim.state.weather.nextShift = 1e9;
      const me = player(sim, 'local');
      const start = { x: found.x + 300, y: found.y };
      const walk = (to: { x: number; y: number }, steps: number, from: { x: number; y: number }): void => {
        for (let i = 0; i <= steps; i++) {
          const k = i / steps;
          me.pos.x = me.prev.x = from.x + (to.x - from.x) * k;
          me.pos.y = me.prev.y = from.y + (to.y - from.y) * k;
          me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
          me.vel.x = me.vel.y = me.vz = 0;
          sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(i + 1) });
          sim.step();
        }
      };
      // Walk in at a steady 6 m/s, from 300 m out to 20 m from the middle.
      walk({ x: found.x + 20, y: found.y }, Math.round(280 / 0.3), start);
      const loc = sim.state.locations.find((l) => l.kind === 'ruin' && Math.hypot(l.pos.x - found.x, l.pos.y - found.y) < 40);
      const keepers = [...sim.state.entities.values()].filter((e) => e.site === loc?.id && thingDef(CONTENT, e.def).despawn !== undefined && e.ai);
      // How many creatures the ruin rolled: count them by their site tag even if (before the fix) they vanished.
      seen = keepers.length;
      kept = keepers.filter((e) => !e.dead).length;
      if (seen > 0 && loc) {
        // Walk far away again: they wander off once everyone is beyond the keep distance.
        walk({ x: found.x + CONTENT.rules.sites.keep + 120, y: found.y }, 400, { x: found.x + 20, y: found.y });
        gone = [...sim.state.entities.values()].filter((e) => e.site === loc.id && e.ai && thingDef(CONTENT, e.def).despawn !== undefined).length;
      }
    }
    check('the ruin rolled some keepers (hexer, raiders)', seen > 0, `after ${tries} tries`);
    check('approached from 300 m, the ruin\'s keepers are still there', seen > 0 && kept === seen, `${kept} of ${seen}`);
    check('far away again, they wander off (memory stays flat)', gone === 0, `${gone} left`);
  }
}
