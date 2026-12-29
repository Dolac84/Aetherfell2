// CO-OP SESSION: a host and two friends play whole sessions over roads made in memory, through the game's own co-op code (mainCoop.ts)
import { PREFIX } from '../src/net/peerSetup';
import { Simulation, createState } from '../src/sim';
import { MemoryNet } from './netKit';
import { type Session, average, bodyOf, check, drift as driftFrom, exit, gap, open, player, tick as tickAll } from './coopKit';
import { inTime, msBudget, slowness } from './machineKit';

/** What one session may cost: host ms per tick (2 friends, the world loading round them) and bytes per second to and from each friend. */
const BUDGET = { hostAvgMs: msBudget(12), hostWorstMs: msBudget(120), downKBs: 40, upKBs: 8 };

const drift = (s: Session): { own: number; others: number } => driftFrom(s.host.play, s.friends);
const tick = (s: Session): Promise<void> => tickAll(s);

// 1. Two friends join, walk off in different ways, and every world agrees.
{
  const s = await open(2, 4242);
  const ids = s.friends.map((f) => f.play.localPlayerId);
  check('both friends got the host\'s world', s.friends.every((f) => f.joined && f.play.guest), ids.join(', '));
  check('each friend has a player of its own', new Set(ids).size === 2 && ids.every((id) => s.host.play.sim.state.players[id] !== undefined));
  const start = s.friends.map((f) => bodyOf(s.host.play, f.play.localPlayerId));
  s.friends.forEach((f, i) => {
    f.forward = 1;
    f.yaw = 1 + i * 2.5;
  });
  s.host.forward = 1;
  s.host.yaw = 4;
  s.host.ms.length = 0;
  const down0 = s.friends.map((f) => s.net.flow(PREFIX + s.host.play.net.status.code, f.play.net.localPeerId ?? ''));
  for (let i = 0; i < 200; i++) await tick(s);
  const moved = s.friends.map((f, i) => gap(bodyOf(s.host.play, f.play.localPlayerId), start[i] ?? null));
  // Everyone stops, so what each friend foresaw has been answered.
  for (const p of [s.host, ...s.friends]) p.forward = 0;
  for (let i = 0; i < 20; i++) await tick(s);
  const played = s.friends.map((f) => {
    const id = s.host.play.sim.state.players[f.play.localPlayerId];
    return f.seq - (s.host.play.sim.state.entities.get(id ?? -1)?.player?.input.seq ?? 0);
  });
  check('the host plays each friend\'s keys', moved.every((m) => m > 1) && played.every((n) => n <= 3), `moved ${moved.map((m) => m.toFixed(1)).join(', ')} tiles; latest keys ${played.join(', ')} ticks behind`);
  const d = drift(s);
  check('each friend stands where the host has them', d.own < 0.3, `${d.own.toFixed(3)} tiles`);
  check('each friend sees the others where the host has them', d.others < 0.3, `${d.others.toFixed(3)} tiles`);

  const hostId = PREFIX + (s.host.play.net.status.code ?? '');
  const seconds = 220 * 0.05;
  const down = s.friends.map((f, i) => (s.net.flow(hostId, f.play.net.localPeerId ?? '').sure + s.net.flow(hostId, f.play.net.localPeerId ?? '').fast - ((down0[i]?.sure ?? 0) + (down0[i]?.fast ?? 0))) / 1024 / seconds);
  const up = s.friends.map((f) => {
    const fl = s.net.flow(f.play.net.localPeerId ?? '', hostId);
    return (fl.sure + fl.fast) / 1024 / seconds;
  });
  const avg = average(s.host.ms);
  const worst = Math.max(...s.host.ms);
  check('host step stays in budget with two friends walking', inTime(avg, BUDGET.hostAvgMs) && inTime(worst, BUDGET.hostWorstMs), `avg ${avg.toFixed(1)} ms, worst ${worst.toFixed(1)} ms (this machine ${slowness().toFixed(2)}x the budgets' one)`);
  check('each friend\'s updates stay in budget', down.every((k) => k < BUDGET.downKBs), down.map((k) => `${k.toFixed(1)} KB/s`).join(', '));
  check('each friend\'s keys stay in budget', up.every((k) => k < BUDGET.upKBs), up.map((k) => `${k.toFixed(2)} KB/s`).join(', '));

  // 2. A change the host makes reaches every friend.
  const near = bodyOf(s.host.play, s.friends[0]?.play.localPlayerId ?? '') ?? { x: 0, y: 0 };
  const x = Math.floor(near.x) + 2;
  const y = Math.floor(near.y);
  const tiles = s.host.play.sim.tiles;
  const was = tiles.kind(x, y);
  const other = tiles.kind(x + 7, y + 7) !== was ? tiles.kind(x + 7, y + 7) : (((was + 1) % 4) as typeof was);
  tiles.setKind(x, y, other);
  for (let i = 0; i < 8; i++) await tick(s);
  check('a tile the host changes changes for every friend', s.friends.every((f) => f.play.sim.tiles.cell(x, y).kind === other), `kind ${was} -> ${other}`);

  // 3. A friend whose game closes is let go, and the other plays on.
  const leaver = s.friends[0];
  const stayer = s.friends[1];
  if (leaver && stayer) {
    leaver.play.net.leave();
    leaver.joined = false;
    s.friends = [stayer];
    for (let i = 0; i < 10; i++) await tick(s);
    check('the host lets go of a friend who left', s.host.play.net.status.peers === 1, `${s.host.play.net.status.peers} friend(s) linked`);
    stayer.forward = 1;
    const at = bodyOf(s.host.play, stayer.play.localPlayerId);
    for (let i = 0; i < 40; i++) await tick(s);
    stayer.forward = 0;
    for (let i = 0; i < 20; i++) await tick(s);
    check('the other friend plays on', gap(at, bodyOf(s.host.play, stayer.play.localPlayerId)) > 2 && drift(s).own < 0.3);
  }
}

// 4. A fast road that loses one message in five: no step is lost, nobody drifts.
{
  const s = await open(2, 4242, (net) => {
    net.fastLoss = 0.2;
  });
  for (const f of s.friends) f.forward = 1;
  s.friends.forEach((f, i) => {
    f.yaw = 1 + i;
  });
  for (let i = 0; i < 120; i++) await tick(s);
  for (const f of s.friends) f.forward = 0;
  for (let i = 0; i < 20; i++) await tick(s);
  const d = drift(s);
  check('a lossy fast road loses no steps', s.friends.every((f) => f.joined) && d.own < 0.3 && d.others < 0.3, `own ${d.own.toFixed(3)}, others ${d.others.toFixed(3)} tiles`);
}

// 5. No fast road at all (it never came up): everything goes by the sure road and still agrees.
{
  const s = await open(1, 4242, (net) => {
    net.fastRoads = false;
  });
  const f = s.friends[0];
  if (f) {
    f.forward = 1;
    for (let i = 0; i < 80; i++) await tick(s);
    f.forward = 0;
    for (let i = 0; i < 20; i++) await tick(s);
  }
  check('with no fast road, the sure road carries it all', !!f?.joined && drift(s).own < 0.3, `${drift(s).own.toFixed(3)} tiles`);
}

// 6. A friend who cannot reach the host is told why, and nothing changes for the host.
{
  const net = new MemoryNet();
  const host = player(net, 'Host');
  host.play.sim = new Simulation(createState(77));
  host.play.play('Host', undefined, true);
  const s: Session = { net, host, friends: [] };
  for (let i = 0; i < 4; i++) await tick(s);
  const f = player(net, 'Lost');
  f.play.join('NOSUCH', f.name);
  for (let i = 0; i < 10; i++) await tick(s);
  check('a wrong code is answered in plain words', !f.joined && f.play.net.status.role === 'solo' && f.play.net.status.message.length > 10, f.play.net.status.message);
  // A greeting the host cannot read is answered at once, never left waiting.
  let answer: unknown = null;
  const odd = net.meeting(null);
  odd.on('open', () => {
    const road = odd.connect(PREFIX + (host.play.net.status.code ?? ''));
    road.on('data', (d) => (answer = d));
    road.on('open', () => road.send({ t: 'hello', name: 7 }));
  });
  for (let i = 0; i < 10; i++) await tick(s);
  check('a greeting that makes no sense is turned away in words', (answer as { t?: string } | null)?.t === 'refuse', JSON.stringify(answer));
  check('the host is untouched', host.play.net.status.peers === 0 && host.play.net.status.role === 'host');
}

exit(0);
