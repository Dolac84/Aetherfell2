// SPLIT PARTY: a friend runs the underworld for the party while the save host plays on the surface; others find it through the save host
import { Simulation } from '../src/sim';
import { packRealm, realmPackOf, stateFromPack } from '../src/sim/persistence/realmPack';
import { recordOf } from '../src/sim/shared';
import { openFloorNear, swapRealm } from '../src/sim/world/realms';
import { PREFIX } from '../src/net/peerSetup';
import { type Player, type Session, average, bodyOf, check, codeOf, drift, exit, gap, open, realNow, tick } from './coopKit';
import { inTime, msBudget, slowness } from './machineKit';

/** What running a realm may cost: the runner's ms a tick (its world and the party's business), the save host's desk, and the party road. */
const BUDGET = { runnerAvgMs: msBudget(12), runnerWorstMs: msBudget(120), deskMs: msBudget(1), deskWorstMs: msBudget(20), partyKBs: 24 };

/**
 * The party's world with the underworld active and only `runner` playing in it, the others' characters waiting there
 * (as if they had gone down before): what the save host hands a friend to run. Split travel (step 4) makes this in play.
 */
function underworldFor(host: Simulation, runner: string, away: string[]): Uint8Array {
  const s = Simulation.fromSave(host.save());
  if (!s) throw new Error('no save');
  s.parkPlayers();
  swapRealm(s.state, 'underworld');
  s.tiles.resetCache();
  const keep = new Set([runner, ...away]);
  for (const id of Object.keys(s.state.absent)) if (!keep.has(id)) delete s.state.absent[id];
  s.enqueue({ type: 'join', playerId: runner, name: 'Runner' });
  for (let i = 0; i < 6; i++) s.step();
  const eid = s.state.players[runner];
  const me = eid !== undefined ? s.state.entities.get(eid) : undefined;
  if (!me) throw new Error('no runner body');
  const at = openFloorNear(s.tiles, me.pos.x, me.pos.y, 40, s.state.volume);
  me.pos.x = me.prev.x = at.x;
  me.pos.y = me.prev.y = at.y;
  me.z = me.prevZ = s.state.volume.standAt(at.x, at.y, s.tiles.ground(at.x, at.y), 1.8);
  for (const id of away) {
    const e = s.state.absent[id];
    if (!e) continue;
    e.pos.x = e.prev.x = me.pos.x + 1;
    e.pos.y = e.prev.y = me.pos.y;
    e.z = e.prevZ = me.z;
  }
  return packRealm(s.state);
}

const runnerOf = (s: Session): Player => {
  const f = s.friends.find((p) => p.play.run);
  if (!f) throw new Error('no runner');
  return f;
};

// 1. The save host hands the underworld to a friend: they run it from the package, linked back to the save host.
const s = await open(2, 9001, () => {}, ['friendaaa1', 'friendbbb2']);
const [fa, fb] = s.friends;
if (!fa || !fb) throw new Error('friends did not join');
check('two friends play with the save host', fa.joined && fb.joined && s.host.play.net.status.peers === 2);
const desk = s.host.play.desk;
if (!desk) throw new Error('no desk');
const station = desk.assign('underworld', fa.play.localPlayerId, underworldFor(s.host.play.sim, fa.play.localPlayerId, [fb.play.localPlayerId]));
await tick(s, 10);
const run = fa.play.run;
check('the friend runs the underworld now', !!run && !fa.play.guest && fa.play.sim.state.realm === 'underworld' && station !== null, station ?? '');
check('linked back to the save host by a party road', desk.runnerOf('underworld')?.linked === true);
check('and no longer plays at the save host', s.host.play.net.status.peers === 1);

// 2. A friend whose character waits down there and comes back is sent on by the save host's door.
fb.play.net.leave();
fb.joined = false;
await tick(s, 4);
fb.play.join(codeOf(s), fb.name);
await tick(s, 30);
const runner = runnerOf(s);
check('the save host sends a friend on to the realm their character is in', fb.joined && fb.play.guest && fb.play.sim.state.realm === 'underworld' && runner.play.sim.state.players[fb.play.localPlayerId] !== undefined);

// They play there together.
fa.forward = 1;
fa.yaw = 0.5;
fb.forward = 1;
fb.yaw = 2;
s.host.forward = 1;
const fbAt = bodyOf(runner.play, fb.play.localPlayerId);
const hostAt = bodyOf(s.host.play, 'local');
fa.ms.length = 0;
s.host.ms.length = 0;
const partyFrom = runner.play.net.localPeerId ?? '';
const flow0 = s.net.flow(partyFrom, PREFIX + codeOf(s));
await tick(s, 120);
for (const p of [s.host, fa, fb]) p.forward = 0;
await tick(s, 20);
const d = drift(runner.play, [fb]);
const moved = gap(fbAt, bodyOf(runner.play, fb.play.localPlayerId));
check('the runner plays a friend\'s keys', moved > 1, `${moved.toFixed(1)} tiles`);
check('that friend\'s world agrees with the runner\'s', d.own < 0.3 && d.others < 0.3, `own ${d.own.toFixed(3)}, others ${d.others.toFixed(3)} tiles`);
check('the save host plays on above', gap(hostAt, bodyOf(s.host.play, 'local')) > 1 && s.host.play.sim.state.realm === 'overworld');

const runAvg = average(fa.ms);
const runWorst = Math.max(...fa.ms);
check('running the realm stays in budget', inTime(runAvg, BUDGET.runnerAvgMs) && inTime(runWorst, BUDGET.runnerWorstMs), `avg ${runAvg.toFixed(1)} ms, worst ${runWorst.toFixed(1)} ms (this machine ${slowness().toFixed(2)}x the budgets' one)`);
const flow1 = s.net.flow(partyFrom, PREFIX + codeOf(s));
const partyKBs = (flow1.sure + flow1.fast - flow0.sure - flow0.fast) / 1024 / (140 * 0.05);
check('the party road to the save host stays in budget', partyKBs < BUDGET.partyKBs, `${partyKBs.toFixed(1)} KB/s`);

// 3. The shared record: what happens below reaches the save host, and what happens above reaches the realm below.
const day = s.host.play.sim.state.weather.day;
runner.play.sim.state.journal.push({ tick: runner.play.sim.state.tick, day, text: 'Deep below, a door gave way.' });
s.host.play.sim.state.journal.push({ tick: s.host.play.sim.state.tick, day, text: 'Up top, the rain came.' });
await tick(s, 30);
const count = (sim: Simulation, text: string): number => sim.state.journal.filter((j) => j.text === text).length;
check('a journal line written below reaches the save host', count(s.host.play.sim, 'Deep below, a door gave way.') === 1);
check('a journal line written above reaches the realm below and its guests', count(runner.play.sim, 'Up top, the rain came.') === 1 && count(fb.play.sim, 'Up top, the rain came.') === 1);
check('both realms keep the same journal', JSON.stringify(runner.play.sim.state.journal) === JSON.stringify(s.host.play.sim.state.journal), `${s.host.play.sim.state.journal.length} lines`);
const below = runner.play.sim.state.nextEntityId;
const above = s.host.play.sim.state.nextEntityId;
check('the realm below makes ids from its own block', Math.abs(below - above) > 1000, `below ${below}, save host ${above}`);

// 4. The save host's running copy of the realm below is close behind it, and a realm can start again from it.
// A place waking nearby fills with its things over some seconds, after its ground is built a piece a step; copies follow
// a little behind, so wait for both to settle.
for (let quiet = 0, last = '', n = 0; quiet < 3 && n < 40; n++) {
  await tick(s, 20);
  const now = `${runner.play.sim.state.entities.size}:${runner.play.sim.state.chunks.size}`;
  quiet = now === last ? quiet + 1 : 0;
  last = now;
}
await tick(s, 60);
const copy = desk.copyOf('underworld');
const fromCopy = copy?.pack({ ...recordOf(s.host.play.sim.state), nextQuestId: s.host.play.sim.state.nextQuestId }) ?? null;
const live = realmPackOf(runner.play.sim.state);
const behind = live.tick - (fromCopy?.tick ?? -1e9);
check('the save host keeps a copy of the realm below', !!fromCopy && behind >= 0 && behind <= 80, `${behind} ticks behind, ${copy?.n ?? 0} copies`);
// A place that woke or fell asleep since the copy holds the same things among its sleepers, so count both.
const everyId = (p: typeof live): number[] => [...p.entities.map((e) => e.id), ...p.asleep.flatMap(([, list]) => list.map((e) => e.id))];
const liveIds = new Set(everyId(live));
const twins = fromCopy ? everyId(fromCopy).filter((id) => liveIds.has(id)).length / Math.max(1, liveIds.size) : 0;
check('the copy holds what the realm holds', twins > 0.9, `${(twins * 100).toFixed(0)}% of ${liveIds.size} things`);
const t0 = realNow();
const restarted = fromCopy ? new Simulation(stateFromPack(fromCopy, (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => Simulation.newVolume())) : null;
if (restarted) for (let i = 0; i < 10; i++) restarted.step();
check('a realm restarted from the copy runs', !!restarted && restarted.state.players[fa.play.localPlayerId] !== undefined, `${(realNow() - t0).toFixed(0)} ms`);

// The desk's own cost on the save host, per tick.
const deskTimes: number[] = [];
for (let i = 0; i < 40; i++) {
  const a = realNow();
  desk.tick();
  deskTimes.push(realNow() - a);
  await tick(s);
}
const deskAvg = deskTimes.reduce((a, b) => a + b, 0) / Math.max(1, deskTimes.length);
const deskWorst = Math.max(...deskTimes);
check('the save host\'s desk costs little', inTime(deskAvg, BUDGET.deskMs) && inTime(deskWorst, BUDGET.deskWorstMs), `avg ${deskAvg.toFixed(2)} ms, worst ${deskWorst.toFixed(2)} ms`);

// 5. A friend who cannot reach the runner is carried there through the save host.
fb.play.net.leave();
fb.joined = false;
await tick(s, 6);
if (station) s.net.refuse(station);
fb.play.join(codeOf(s), fb.name);
await tick(s, 40);
check('a friend who cannot reach the runner plays through the save host', fb.joined && fb.play.sim.state.realm === 'underworld' && runner.play.sim.state.players[fb.play.localPlayerId] !== undefined);
const carriedFrom = s.net.flow(PREFIX + codeOf(s), fb.play.net.localPeerId ?? '');
fb.forward = 1;
const before = bodyOf(runner.play, fb.play.localPlayerId);
await tick(s, 60);
fb.forward = 0;
await tick(s, 20);
const dc = drift(runner.play, [fb]);
const carried = s.net.flow(PREFIX + codeOf(s), fb.play.net.localPeerId ?? '');
check('their keys and world go both ways', gap(before, bodyOf(runner.play, fb.play.localPlayerId)) > 1 && dc.own < 0.3 && dc.others < 0.3, `own ${dc.own.toFixed(3)}, others ${dc.others.toFixed(3)} tiles, ${((carried.sure - carriedFrom.sure) / 1024 / 4).toFixed(1)} KB/s carried`);

// 6. The realm map names one runner and turn.
check('the realm map names one runner and turn', desk.runnerOf('underworld')?.player === fa.play.localPlayerId && desk.runnerOf('underworld')?.turn === 1);

exit(0);
