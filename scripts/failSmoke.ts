// PARTY FAILOVER: a runner's game goes without a word, the save host reloads; no realm is run twice, nobody is lost
import { Simulation } from '../src/sim';
import type { CoopPlay } from '../src/mainCoop';
import { serialize } from '../src/sim/persistence';
import { LOST_MS } from '../src/party/partyDesk';
import { type Player, type Session, bodyOf, check, codeOf, exit, gap, open, player, tick as tickAll } from './coopKit';
import { inTime, msBudget, slowness } from './machineKit';

/**
 * What failing may cost. A lost runner's realm goes on within its grace (LOST_MS) and a rejoin; a reloaded save host
 * has its party back within the friends' rejoining; no game is held up long while it happens, and no friend loads more
 * than a crossing would (the world round them comes again), and no runner sends more than one friend's crossing (a
 * friend rejoining it is sent the world round them, the save host a whole copy).
 */
const BUDGET = { recoverTicks: LOST_MS / 50 + 140, reloadTicks: 500, worstMs: msBudget(250), downKBs: 200, upKBs: 200 };

/** One tick for every game, counted (for KB/s). */
async function tick(session: Session, n = 1): Promise<void> {
  ticks += n;
  await tickAll(session, n);
}

const ids = ['friendaaa1', 'friendbbb2', 'friendccc3'];
const s = await open(3, 9003, () => {}, ids);
const [fa, fb, fc] = s.friends;
if (!fa || !fb || !fc) throw new Error('friends did not join');
check('three friends play with the save host', s.friends.every((f) => f.joined));
const all = ['local', ...ids.map((i) => `f-${i}`)];
/** Games that are gone (crashed): they tick no more and run nothing. */
const gone = new Set<Player>();
const alive = (): Player[] => [s.host, ...s.friends].filter((p) => !gone.has(p) && p !== nobody);
const idOf = (p: Player): string => (p === s.host ? 'local' : p.play.localPlayerId);

function authorities(): { play: CoopPlay; who: Player }[] {
  return alive().filter((p) => p === s.host || p.play.run).map((p) => ({ play: p.play, who: p }));
}
const runnerOf = (realm: string): Player | undefined => s.friends.find((f) => !gone.has(f) && f.play.run?.realm === realm && !f.play.run.done);
function hostOf(p: Player): Player | undefined {
  const id = idOf(p);
  return authorities().find((a) => a.play.sim.state.players[id] !== undefined)?.who;
}
/** Every character of the party, counted where it is (playing, or set aside) across the games running realms. */
function census(): { ok: boolean; detail: string } {
  const seen = new Map<string, number>();
  for (const a of authorities()) for (const id of [...Object.keys(a.play.sim.state.players), ...Object.keys(a.play.sim.state.absent)]) seen.set(id, (seen.get(id) ?? 0) + 1);
  const ok = all.every((id) => seen.get(id) === 1) && [...seen.keys()].every((id) => all.includes(id));
  return { ok, detail: [...seen].map(([k, n]) => `${k.slice(-4)}×${n}`).join(' ') };
}
const settled = (who: Player[]): boolean => who.every((p) => p === s.host || (p.joined && !p.play.net.status.message.includes('…'))) && who.every((p) => hostOf(p) !== undefined);
async function until(done: () => boolean, max: number): Promise<number> {
  let n = 0;
  for (; n < max && !done(); n++) await tick(s);
  return n;
}
const worst: number[] = [];
const phases: string[] = [];
const loads: string[] = [];
let worstDown = 0;
let worstUp = 0;
/** Bytes a game has had in and sent out so far, over every road of every station it holds. */
function trafficOf(p: Player): { down: number; up: number } {
  let down = 0;
  let up = 0;
  for (const id of new Set([p.play.net.localPeerId, p.play.run?.session.localPeerId].filter((x): x is string => !!x))) {
    const t = s.net.traffic(id);
    down += t.down;
    up += t.up;
  }
  return { down, up };
}
let mark = { tick: 0, friends: new Map<Player, { down: number; up: number }>() };
let ticks = 0;
const from = (): void => {
  mark = { tick: ticks, friends: new Map(s.friends.map((f) => [f, trafficOf(f)])) };
};
const measure = (what: string): void => {
  const w = Math.max(0, ...alive().flatMap((p) => p.ms));
  worst.push(w);
  phases.push(`${what} ${w.toFixed(0)}`);
  // Each friend's KB/s over the phase (a friend new in it counts from nothing).
  const seconds = Math.max(1, ticks - mark.tick) * 0.05;
  let down = 0;
  let up = 0;
  for (const f of s.friends) {
    if (gone.has(f)) continue;
    const b = trafficOf(f);
    const a = mark.friends.get(f) ?? { down: 0, up: 0 };
    down = Math.max(down, Math.max(0, b.down - a.down) / 1024 / seconds);
    up = Math.max(up, Math.max(0, b.up - a.up) / 1024 / seconds);
  }
  worstDown = Math.max(worstDown, down);
  worstUp = Math.max(worstUp, up);
  loads.push(`${what} ${down.toFixed(0)}/${up.toFixed(0)}`);
  from();
  for (const p of alive()) p.ms.length = 0;
};

/** A game that goes without a word: its stations vanish, it ticks no more. */
function crash(p: Player): void {
  for (const id of [p.play.net.localPeerId, p.play.run?.session.localPeerId]) if (id) s.net.station(id)?.destroy();
  gone.add(p);
}
/** A game that does nothing while it is gone (the save host's tab, between closing and opening again). */
const nobody = { name: 'gone', play: { tick: () => {}, frame: () => {}, guest: null, net: { status: { message: '' } } }, joined: true, ms: [], seen: [], seq: 0, yaw: 0, forward: 0 } as unknown as Player;

function place(e: { pos: { x: number; y: number }; prev: { x: number; y: number }; z: number; prevZ: number }, x: number, y: number, z: number): void {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
}

// Two friends go down together; one of them runs the underworld, the other is its guest.
{
  const sim = s.host.play.sim;
  const lead = sim.state.entities.get(sim.state.players[idOf(fa)] ?? -1);
  if (!lead) throw new Error('no body');
  for (const [k, p] of [fa, fb].entries()) {
    const e = sim.state.entities.get(sim.state.players[idOf(p)] ?? -1);
    if (e) place(e, lead.pos.x + k * 0.8, lead.pos.y, lead.z);
  }
  for (const [k, p] of [s.host, fc].entries()) {
    const e = sim.state.entities.get(sim.state.players[idOf(p)] ?? -1);
    if (e) place(e, lead.pos.x + 30 + k, lead.pos.y + 30, e.z);
  }
  sim.state.queues.travel.push({ to: 'underworld', x: lead.pos.x, y: lead.pos.y, by: lead.id });
}
await tick(s, 5);
await until(() => settled([s.host, fa, fb, fc]) && census().ok && !!runnerOf('underworld'), 200);
const down = runnerOf('underworld');
const guest = down === fa ? fb : fa;
check('two friends below, one runs it', !!down && hostOf(guest) === down && hostOf(fc) === s.host, census().detail);
// Play a while, so the save host has copies of the realm below.
for (const p of [fa, fb, fc]) p.forward = 1;
await tick(s, 120);
for (const p of [fa, fb, fc]) p.forward = 0;
await tick(s, 20);
check('the save host keeps a copy of the realm below', s.host.play.desk?.copyOf('underworld')?.ready === true);

for (const p of alive()) p.ms.length = 0;
from();
// 1. The runner's game goes without a word: the realm below goes on from the save host's copy, with the friend still
// there running it, and the runner's character waits in it.
crash(down as Player);
const lostAt = await until(() => runnerOf('underworld') === guest && hostOf(guest) === guest && census().ok, BUDGET.recoverTicks);
check('a lost runner\'s realm goes on with the friend still in it', runnerOf('underworld') === guest && hostOf(guest) === guest, `${lostAt} ticks (${(lostAt * 0.05).toFixed(1)} s)`);
check('the lost runner\'s character waits below, nobody doubled', census().ok, census().detail);
check('the save host and its guest played on meanwhile', hostOf(fc) === s.host);
measure('runner lost');

// The runner comes back (reloads and joins by the code): it plays below again, as the new runner's guest.
const back = player(s.net, (down as Player).name, ids[s.friends.indexOf(down as Player)] ?? '');
s.friends[s.friends.indexOf(down as Player)] = back;
back.play.join(codeOf(s), back.name);
const rejoin = await until(() => back.joined && hostOf(back) === guest && census().ok, 300);
check('the runner coming back plays below again with the friend who runs it now', hostOf(back) === guest, `${rejoin} ticks`);
check('still nobody doubled', census().ok, census().detail);
measure('runner back');

// 2. The save host's tab closes and opens again from its last save: the friends below play on meanwhile; once it is
// back (same code), its guest rejoins it and the runner below is taken back as it runs, its realm newer than the save.
await tick(s, 60);
const bytes = serialize(s.host.play.wholeWorld());
const code = codeOf(s);
crash(s.host);
s.host = nobody;
const belowAt = bodyOf(guest.play, idOf(back));
// (It walked one way before and may stand at a wall: back the way it came.)
back.yaw = Math.PI;
back.forward = 1;
await tick(s, 100);
back.forward = 0;
const movedBelow = gap(belowAt, bodyOf(guest.play, idOf(back)));
check('friends below play on while the save host is gone', movedBelow > 2, `${movedBelow.toFixed(1)} tiles`);
const host = player(s.net, 'Host', 'host');
const loaded = Simulation.fromSave(bytes);
if (!loaded) throw new Error('save did not load');
host.play.sim = loaded;
host.play.play('Host', undefined, true);
host.joined = true;
s.host = host;
const reload = await until(() => codeOf(s) === code && settled([s.host, fc, back, guest]) && hostOf(fc) === s.host && s.host.play.desk?.runnerOf('underworld')?.linked === true && census().ok, BUDGET.reloadTicks);
check('the save host opens the same door again', codeOf(s) === code, `${codeOf(s)} / ${code}`);
check('its guest rejoins it, the runner below is taken back as it runs', hostOf(fc) === s.host && s.host.play.desk?.runnerOf('underworld')?.player === idOf(guest) && hostOf(back) === guest, `${reload} ticks (${(reload * 0.05).toFixed(1)} s)`);
check('every character is in one place after the reload', census().ok, census().detail);
measure('reload');

// What the friends below did while the save host was gone reaches its next save.
await tick(s, 120);
const whole = Simulation.fromSave(serialize(s.host.play.wholeWorld()));
const saved = whole?.state.absent[idOf(back)];
const real = bodyOf(guest.play, idOf(back));
const off = saved && real ? Math.hypot(saved.pos.x - real.x, saved.pos.y - real.y) : Infinity;
const old = Simulation.fromSave(bytes)?.state.absent[idOf(back)];
const since = saved && old ? Math.hypot(saved.pos.x - old.pos.x, saved.pos.y - old.pos.y) : 0;
check('the save has the realm below as the friends left it, not as the old save had it', off < 3 && since > 2, `${off.toFixed(1)} tiles from where they stand, ${since.toFixed(1)} from the old save`);
const chars = whole ? [...Object.keys(whole.state.players), ...Object.keys(whole.state.absent)].sort().join() : '';
check('the save holds every character once', chars === [...all].sort().join(), chars);

const w = Math.max(...worst);
check('no failover holds any game up long', inTime(w, BUDGET.worstMs), `worst tick ${w.toFixed(0)} ms: ${phases.join(', ')} (this machine ${slowness().toFixed(2)}x the budgets' one)`);
check('no friend loads too much through the failovers', worstDown < BUDGET.downKBs && worstUp < BUDGET.upKBs, `worst ${worstDown.toFixed(0)} KB/s down, ${worstUp.toFixed(0)} up (${loads.join(', ')})`);
exit(0);
