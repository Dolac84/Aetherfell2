// Co-op checks, part three: forgotten land is not refilled, a guest forgets far untouched land, a laggy
// line still feels immediate, and each friend is sent only what is near them.
import { Simulation, createState } from '../src/sim';
import { REGION_SIZE, siteInRegion } from '../src/sim/world/sites';
import { cleanFriendId, snapshotFor } from '../src/net/messages';
import { GuestView } from '../src/net/prediction';
import type { EntitySnapshot } from '../src/types';
import { type Entity, type InputSnapshot, CHUNK_SIZE, Tile, emptyInput, packKey } from '../src/types';
import { check, party, player, tick } from './coopKit';

// A region forgotten after a long journey is not filled again on return.
{
  const sim = new Simulation(createState(4242));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Walker' });
  for (let i = 0; i < 20; i++) sim.step();
  const me = player(sim, 'local');
  let village: { x: number; y: number } | null = null;
  for (let r = 0; r < 12 && !village; r++) {
    for (let rx = -r; rx <= r && !village; rx++) {
      for (let ry = -r; ry <= r; ry++) {
        const s = siteInRegion(4242, rx, ry, (x, y) => sim.terrain.rawGround(x, y, 3));
        if (s?.kind === 'village') {
          village = { x: s.cx + 0.5, y: s.cy + 0.5 };
          break;
        }
      }
    }
  }
  check('a village exists to test with', village !== null);
  if (village) {
    const visit = (): void => {
      me.pos.x = me.prev.x = village.x + 5;
      me.pos.y = me.prev.y = village.y + 5;
      me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
      for (let i = 0; i < 10; i++) {
        sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(i + 1) });
        sim.step();
      }
    };
    visit();
    const places = sim.state.locations.length;
    const villagers = [...sim.state.entities.values()].filter((e) => e.npc).length;
    // Forget every region, as happens after travelling about 100 km.
    sim.state.regions.clear();
    visit();
    check('a forgotten region is not registered again', sim.state.locations.length === places, `${places} → ${sim.state.locations.length}`);
    check('a village is not filled twice', [...sim.state.entities.values()].filter((e) => e.npc).length === villagers, `${villagers} villagers`);
    void REGION_SIZE;
  }
}

// A friend's copy of the world forgets far-away untouched land, but keeps changed land.
{
  const sim = new Simulation(createState(55));
  for (let i = 0; i < 40; i++) sim.tiles.kind(i * CHUNK_SIZE * 3, 0);
  sim.tiles.setKind(30 * CHUNK_SIZE * 3, 5, sim.tiles.kind(30 * CHUNK_SIZE * 3, 5) === Tile.Flagstone ? Tile.Grass : Tile.Flagstone);
  const before = sim.state.chunks.size;
  sim.trimAround(0, 0);
  const changed = sim.state.chunks.has(packKey(Math.floor((30 * CHUNK_SIZE * 3) / CHUNK_SIZE), 0));
  check('a friend\'s far untouched land is forgotten', sim.state.chunks.size < before, `${before} → ${sim.state.chunks.size}`);
  check('changed land is kept', changed);
}


// A guest on a laggy line (150 ms each way): their own walking shows at once, and settles exactly where the host has them.
{
  const host = party(9090);
  for (let i = 0; i < 20; i++) tick(host);
  const guest = Simulation.fromSave(host.save());
  if (!guest) throw new Error('no guest copy');
  const view = new GuestView();
  const LAG = 3;
  const toHost: { at: number; input: InputSnapshot }[] = [];
  const toGuest: { at: number; snap: EntitySnapshot }[] = [];
  const f = player(host, 'friend');
  const gid = guest.state.players['friend'] ?? -1;
  const startHost = { x: f.pos.x, y: f.pos.y };
  let firstMove = -1;
  let biggestFix = 0;
  let seq = 0;
  for (let t = 0; t < 140; t++) {
    const walking = t >= 5 && t < 45;
    const input: InputSnapshot = { ...emptyInput(++seq, 0.7), forward: walking ? 1 : 0 };
    const before = guest.state.entities.get(gid);
    const bx = before?.pos.x ?? 0;
    view.tick(guest, 'friend', input);
    const after = guest.state.entities.get(gid);
    if (firstMove < 0 && walking && after && Math.hypot(after.pos.x - bx, after.pos.y - (before?.pos.y ?? 0)) > 0.01) firstMove = t;
    toHost.push({ at: t + LAG, input });
    while (toHost[0] && toHost[0].at <= t) {
      const m = toHost.shift();
      if (m) host.enqueue({ type: 'input', playerId: 'friend', input: m.input });
    }
    tick(host);
    if (t % 2 === 0) toGuest.push({ at: t + LAG, snap: JSON.parse(JSON.stringify(snapshotFor(host.state, 'friend', 220))) as EntitySnapshot });
    while (toGuest[0] && toGuest[0].at <= t) {
      const m = toGuest.shift();
      const shown = guest.state.entities.get(gid);
      const sx = shown?.pos.x ?? 0;
      const sy = shown?.pos.y ?? 0;
      if (m) view.adopt(guest, 'friend', m.snap);
      const now = guest.state.entities.get(gid);
      if (now && t > 8) biggestFix = Math.max(biggestFix, Math.hypot(now.pos.x - sx, now.pos.y - sy));
    }
  }
  const g = guest.state.entities.get(gid);
  const hf = player(host, 'friend');
  const walked = Math.hypot(hf.pos.x - startHost.x, hf.pos.y - startHost.y);
  check('a guest\'s own movement shows on the very tick they press', firstMove === 5, `first moved on tick ${firstMove}`);
  check('the host moved the guest the same way', walked > 5, `${walked.toFixed(1)} m`);
  check('corrections while walking on a laggy line are small nudges', biggestFix < 0.35, `largest ${biggestFix.toFixed(2)} m`);
  check('after stopping, the guest is exactly where the host has them', !!g && Math.hypot(g.pos.x - hf.pos.x, g.pos.y - hf.pos.y) < 0.05, g ? `${Math.hypot(g.pos.x - hf.pos.x, g.pos.y - hf.pos.y).toFixed(3)} m apart` : 'missing');
  check('an older update arriving late is ignored', !view.adopt(guest, 'friend', { tick: 1, entities: [], weather: guest.state.weather, players: guest.state.players }));
}

// Each friend is sent only what is near them (plus every traveller); friends keep a lasting id.
{
  const sim = party(4545);
  const me = player(sim, 'friend');
  const far = spawnFar(sim, me.pos.x + 900, me.pos.y);
  const near = spawnFar(sim, me.pos.x + 20, me.pos.y);
  const snap = snapshotFor(sim.state, 'friend', 220);
  check('far things are left out of a friend\'s update', !snap.entities.some((e) => e.id === far) && snap.entities.some((e) => e.id === near));
  check('every traveller is in every update', snap.entities.filter((e) => e.player).length === 2);
  check('a lasting friend id is accepted, odd ones are not', cleanFriendId('abc123def456gh78') === 'f-abc123def456gh78' && cleanFriendId('local') === null && cleanFriendId('../x') === null && cleanFriendId(5) === null);
}
function spawnFar(sim: Simulation, x: number, y: number): number {
  const ctx = (sim as unknown as { ctx: { spawn: (t: string, x: number, y: number, i?: object) => Entity } }).ctx;
  return ctx.spawn('crate', x, y, { z: sim.tiles.ground(x, y) }).id;
}
