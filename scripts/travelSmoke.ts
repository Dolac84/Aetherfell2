// SPLIT TRAVEL: a way takes whoever is near it and the others play on; each realm has one game running it, and realms change hands as the party moves
import { Simulation } from '../src/sim';
import type { CoopPlay } from '../src/mainCoop';
import { serialize } from '../src/sim/persistence';
import { CONTENT, dayPart } from '../src/content';
import type { Entity } from '../src/types';
import { type Player, average, bodyOf, check, drift, exit, keys, open, tick } from './coopKit';
import { inTime, msBudget, slowness } from './machineKit';

/**
 * What travel may cost. Everyday play: the save host's and a runner's ms a tick. A handover (a realm changing hands,
 * the save host taking one back) is one long tick at most on the games it touches, and no friend waits long for it.
 */
/*
 * Traffic: a friend walking flat out through the underworld's crowded caves downloads about 50 KB/s (the surface's
 * open country about 30), and a runner feeding one guest sends about 65 KB/s (that guest's updates and its copies to
 * the save host). A crossing loads a whole new place round the travellers, so its download is a burst.
 */
const BUDGET = { hostAvgMs: msBudget(12), runnerAvgMs: msBudget(12), handoverMs: msBudget(250), settleTicks: 120, guestDownKBs: 64, guestUpKBs: 8, runnerUpKBs: 100, crossingDownKBs: 200 };

const ids = ['friendaaa1', 'friendbbb2', 'friendccc3'];
const s = await open(3, 9002, () => {}, ids);
const [fa, fb, fc] = s.friends;
if (!fa || !fb || !fc) throw new Error('friends did not join');
check('three friends play with the save host', s.friends.every((f) => f.joined) && s.host.play.net.status.peers === 3);
const everyone: Player[] = [s.host, ...s.friends];
const idOf = (p: Player): string => (p === s.host ? 'local' : p.play.localPlayerId);
/** Bytes a game has had in and sent out so far, over every road of every station it holds (its guest link and its realm's). */
function bytes(p: Player): { down: number; up: number } {
  const ids = new Set([p.play.net.localPeerId, p.play.run?.session.localPeerId].filter((x): x is string => !!x));
  let down = 0;
  let up = 0;
  for (const id of ids) {
    const t = s.net.traffic(id);
    down += t.down;
    up += t.up;
  }
  return { down, up };
}
const worstCrossingKBs: number[] = [];

/** The games running a realm now: the save host's (always) and each runner's. */
function authorities(): { play: CoopPlay; who: Player }[] {
  return everyone.filter((p) => p === s.host || p.play.run).map((p) => ({ play: p.play, who: p }));
}
const runnerOf = (realm: string): Player | undefined => s.friends.find((f) => f.play.run?.realm === realm && !f.play.run.done);
/** Who runs the realm `p` plays in (they themselves, or the game they are a guest of). */
function hostOf(p: Player): Player | undefined {
  const id = idOf(p);
  return authorities().find((a) => a.play.sim.state.players[id] !== undefined)?.who;
}
/** Every character, counted where it is (playing or set aside) across all the games running realms: each once. */
function census(): { ok: boolean; detail: string } {
  const seen = new Map<string, number>();
  for (const a of authorities()) for (const id of [...Object.keys(a.play.sim.state.players), ...Object.keys(a.play.sim.state.absent)]) seen.set(id, (seen.get(id) ?? 0) + 1);
  const all = everyone.map(idOf);
  const ok = all.every((id) => seen.get(id) === 1) && [...seen.keys()].every((id) => all.includes(id));
  return { ok, detail: [...seen].map(([k, n]) => `${k.slice(-4)}×${n}`).join(' ') };
}
const settled = (): boolean => everyone.every((p) => p === s.host || (p.joined && !p.play.net.status.message.includes('…'))) && everyone.every((p) => hostOf(p) !== undefined);

/** Ticks until `done` (at most `max`); how many it took. */
async function until(done: () => boolean, max = 300): Promise<number> {
  let n = 0;
  for (; n < max && !done(); n++) await tick(s);
  return n;
}

/** Stand `who` together at a spot of their realm, everyone else of it far off; returns their host's sim. */
function gather(who: Player[], others: Player[]): Simulation {
  const host = hostOf(who[0] as Player);
  if (!host) throw new Error('nobody runs their realm');
  const sim = host.play.sim;
  const lead = sim.state.entities.get(sim.state.players[idOf(who[0] as Player)] ?? -1);
  if (!lead) throw new Error('no body');
  const at = { x: lead.pos.x, y: lead.pos.y };
  who.forEach((p, k) => {
    const e = sim.state.entities.get(sim.state.players[idOf(p)] ?? -1);
    if (e) place(e, at.x + k * 0.8, at.y, lead.z);
  });
  others.forEach((p, k) => {
    const e = sim.state.entities.get(sim.state.players[idOf(p)] ?? -1);
    if (e) place(e, at.x + 30 + k, at.y + 30, e.z);
  });
  return sim;
}
function place(e: { pos: { x: number; y: number }; prev: { x: number; y: number }; z: number; prevZ: number }, x: number, y: number, z: number): void {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
}

/** `who` take a way into `to` where they stand (the first of them uses it: a stair mouth set beside them). */
function take(sim: Simulation, who: Player, to: string): void {
  const id = sim.state.players[idOf(who)] ?? -1;
  const me = sim.state.entities.get(id);
  if (!me) throw new Error('no body to take the way');
  sim.state.queues.travel.push({ to, x: me.pos.x, y: me.pos.y, by: me.id });
}

const handovers: number[] = [];
/** The worst tick each game had while travel settled. */
async function travelled(max = BUDGET.settleTicks): Promise<number> {
  for (const p of everyone) p.ms.length = 0;
  const start = s.friends.map(bytes);
  await tick(s, 5);
  const n = 5 + (await until(() => settled() && census().ok, max - 5));
  await tick(s, 10);
  handovers.push(Math.max(0, ...everyone.flatMap((p) => p.ms)));
  // A friend's download while the realm changed hands (its stations may be new, so count from what they had).
  const seconds = (n + 10) * 0.05;
  worstCrossingKBs.push(Math.max(0, ...s.friends.map((f, k) => Math.max(0, bytes(f).down - (start[k]?.down ?? 0)) / 1024 / seconds)));
  return n;
}

// 1. Two friends go down a way together; the save host and the third play on above.
let sim = gather([fa, fb], [s.host, fc]);
take(sim, fa, 'underworld');
let took = await travelled();
const down = runnerOf('underworld');
check('a way takes whoever is near it: two friends go down, the others stay', !!down && hostOf(fa) === down && hostOf(fb) === down && hostOf(fc) === s.host && hostOf(s.host) === s.host, `${took} ticks`);
check('one of them runs the underworld, the save host still runs the surface', down?.play.sim.state.realm === 'underworld' && s.host.play.sim.state.realm === 'overworld');
check('every character is in exactly one place', census().ok, census().detail);

// They play below and above at once, once the ground below has finished building round them (a piece a step), so the
// measure is of playing, not of a place still waking.
for (let quiet = 0, last = -1, n = 0; quiet < 3 && n < 40; n++) {
  await tick(s, 20);
  const now = down?.play.sim.state.chunks.size ?? 0;
  quiet = now === last ? quiet + 1 : 0;
  last = now;
}
for (const p of everyone) p.forward = 1;
fa.yaw = 0.4;
fb.yaw = 2.2;
fc.yaw = 1;
const before = everyone.map((p) => bodyOf(hostOf(p)?.play ?? s.host.play, idOf(p)));
for (const p of everyone) p.ms.length = 0;
const split0 = s.friends.map(bytes);
await tick(s, 100);
const splitKBs = s.friends.map((f, k) => {
  const b = bytes(f);
  return { down: (b.down - (split0[k]?.down ?? 0)) / 1024 / 5, up: (b.up - (split0[k]?.up ?? 0)) / 1024 / 5, runs: !!f.play.run };
});
for (const p of everyone) p.forward = 0;
await tick(s, 20);
const after = everyone.map((p) => bodyOf(hostOf(p)?.play ?? s.host.play, idOf(p)));
const moved = before.map((b, k) => (b && after[k] ? Math.hypot(b.x - (after[k]?.x ?? 0), b.y - (after[k]?.y ?? 0)) : 0));
check('everyone plays on in their own realm', moved.every((m) => m > 1), moved.map((m) => m.toFixed(1)).join(', '));
const guestBelow = down === fa ? fb : fa;
const below = drift(down?.play ?? s.host.play, [guestBelow]);
const above = drift(s.host.play, [fc]);
check('a guest below sees what the runner runs, a guest above what the save host runs', below.own < 0.3 && below.others < 0.3 && above.own < 0.3 && above.others < 0.3, `below ${below.own.toFixed(2)}/${below.others.toFixed(2)}, above ${above.own.toFixed(2)}/${above.others.toFixed(2)} tiles`);
const hostAvg = average(s.host.ms);
const runAvg = average(down?.ms ?? []);
check('playing split stays in budget', inTime(hostAvg, BUDGET.hostAvgMs) && inTime(runAvg, BUDGET.runnerAvgMs), `save host ${hostAvg.toFixed(1)} ms, runner ${runAvg.toFixed(1)} ms a tick (this machine ${slowness().toFixed(2)}x the budgets' one)`);
check(
  'each friend\'s traffic stays in budget while split',
  splitKBs.every((k) => (k.runs ? k.up < BUDGET.runnerUpKBs : k.down < BUDGET.guestDownKBs && k.up < BUDGET.guestUpKBs)),
  splitKBs.map((k) => `${k.runs ? 'runner' : 'guest'} ${k.down.toFixed(1)} down / ${k.up.toFixed(1)} up KB/s`).join(', '),
);

// 2. The third friend goes down too, by a way of their own: they come into the realm the runner runs.
sim = gather([fc], [s.host]);
take(sim, fc, 'underworld');
took = await travelled();
check('a friend going down later plays with the runner below', hostOf(fc) === down && hostOf(s.host) === s.host, `${took} ticks`);
check('the save host plays alone above', Object.keys(s.host.play.sim.state.players).join() === 'local');

// 3. The friend who is a guest below comes back up: they play with the save host again.
sim = gather([guestBelow], [down as Player, fc]);
take(sim, guestBelow, 'overworld');
took = await travelled();
check('a guest coming up plays with the save host again', hostOf(guestBelow) === s.host && guestBelow.play.sim.state.realm === 'overworld', `${took} ticks`);
check('every character is still in exactly one place', census().ok, census().detail);

// 4. The runner comes up while the third friend stays below: the underworld goes on with them.
sim = gather([down as Player], [fc]);
take(sim, down as Player, 'overworld');
took = await travelled();
const down2 = runnerOf('underworld');
check('a runner coming up hands its realm to the friend still there', down2 === fc && hostOf(fc) === fc && hostOf(down as Player) === s.host, `${took} ticks`);
check('the realm below is the same realm, not a new one', !!down2 && down2.play.sim.state.entities.size > 20 && census().ok, `${down2?.play.sim.state.entities.size ?? 0} things, ${census().detail}`);

// 5. The save host goes down alone: it takes the underworld back to run it, the surface goes on with the friends there.
sim = gather([s.host], [fa, fb]);
take(sim, s.host, 'underworld');
took = await travelled(200);
const up = runnerOf('overworld');
check('the save host going down runs the realm it goes into', s.host.play.sim.state.realm === 'underworld' && hostOf(s.host) === s.host && hostOf(fc) === s.host, `${took} ticks`);
check('the surface goes on with a friend running it, the other its guest', !!up && hostOf(fa) === up && hostOf(fb) === up && up.play.sim.state.realm === 'overworld');
check('nobody was lost or doubled on the way', census().ok, census().detail);

// What is done to the land while a friend runs it is the party's: towns' records, groups, herds and what was built.
const land = up?.play.sim.state;
if (land) {
  land.ledger = { ...(land.ledger ?? { books: {} }), books: { ...land.ledger?.books, 9999: { safety: 1, standing: { Friend1: -0.4 }, empty: [], log: [], kept: land.tick, wanted: { Friend1: 99 } } } } as NonNullable<typeof land.ledger>;
  (land.herds ??= {})['test'] = [3, land.tick];
  (land.laid ??= {})['12345'] = 1;
  if (land.groups) land.groups.next += 1000;
}
const groupsNext = land?.groups?.next;
const kept = (st: typeof land): string => JSON.stringify([st?.ledger?.books[9999]?.wanted, st?.herds?.['test']?.[0], st?.laid?.['12345'], (st?.groups?.next ?? 0) >= (groupsNext ?? 0)]);
const LAND_DONE = JSON.stringify([{ Friend1: 99 }, 3, 1, true]);

// The party split and asleep: the night runs fast only once everyone in both realms lies down, and then for both alike.
const hosts = [s.host, up].filter((p): p is Player => !!p);
const bodies = (p: Player): Entity[] => Object.values(p.play.sim.state.players).flatMap((id) => p.play.sim.state.entities.get(id) ?? []);
const lie = (p: Player, down: boolean): void => {
  for (const e of bodies(p)) {
    if (!e.player) continue;
    if (down) e.player.rest = { bed: null, since: p.play.sim.state.tick, part: dayPart(CONTENT.rules.day, p.play.sim.state.weather), hp: 0, hour: 1e9 };
    else delete e.player.rest;
  }
};
const hourOf = (p: Player): number => (p.play.sim.state.weather.day + p.play.sim.state.weather.time) * 24;
/** Frames as main.ts runs them: a step, then fast ones while the game may (games are not equally fast). Fast steps each ran, and the furthest a clock went back (hours). */
async function night(frames: number, sleepers: Player[]): Promise<{ ran: number[]; back: number }> {
  const ran = hosts.map(() => 0);
  let back = 0;
  let was = hosts.map(hourOf);
  for (let f = 0; f < frames; f++) {
    for (const p of sleepers) lie(p, true);
    await tick(s);
    hosts.forEach((p, k) => {
      for (let n = 0; n < (k ? 12 : 30) && p.play.restFast; n++) p.play.tick(keys(p), true), (ran[k] = (ran[k] ?? 0) + 1);
    });
    const now = hosts.map(hourOf);
    now.forEach((h, k) => (back = Math.max(back, (was[k] ?? 0) - h)));
    was = now;
  }
  return { ran, back };
}
await tick(s, 10);
for (const p of everyone) p.seen.length = 0;
const one = await night(20, [s.host]);
const told = s.host.seen.flatMap((e) => (e.type === 'notice' ? [e.text] : []));
check('with the party split, one realm asleep does not run the night on', one.ran.join() === '0,0' && one.back === 0, JSON.stringify(one));
check('and its sleepers are told who the night waits for', told.some((t) => t.includes('goes slowly until') && t.includes('Friend')), told.join(' | '));
const from = hosts.map(hourOf);
const both = await night(60, hosts);
const slept = hosts.map((p, k) => hourOf(p) - (from[k] ?? 0));
check('everyone in both realms asleep: the night runs fast for both', Math.min(...both.ran) > 300, JSON.stringify(both));
check('and their clocks keep together, never going back', both.back === 0 && Math.abs((slept[0] ?? 0) - (slept[1] ?? 0)) < 0.3, `slept ${slept.map((h) => h.toFixed(2)).join(' and ')} h, back ${both.back}`);
if (up) lie(up, false);
await tick(s, 10);
const again = await night(10, [s.host]);
check('one of them up again: it is slow again for all', again.ran.join() === '0,0', JSON.stringify(again));
for (const p of hosts) lie(p, false);

// The save keeps the whole party's world: the realm the save host runs, and the one a friend runs for it.
await tick(s, 80);
const whole = Simulation.fromSave(serialize(s.host.play.wholeWorld()));
const realms = whole ? [whole.state.realm, ...Object.keys(whole.state.stash)].sort().join() : '';
const chars = whole ? [...Object.keys(whole.state.players), ...Object.keys(whole.state.absent)].sort().join() : '';
check('the save holds both realms and every character', realms === 'overworld,underworld' && chars === everyone.map(idOf).sort().join(), `${realms}; ${chars}`);
check('the save holds what befell the land meanwhile', kept(whole?.state) === LAND_DONE, kept(whole?.state));

// 6. Everyone above comes down together: the surface comes home with nobody in it, and the party is one again.
sim = gather([fa, fb], []);
take(sim, fa, 'underworld');
took = await travelled(200);
check('the whole party plays together with the save host again', everyone.every((p) => hostOf(p) === s.host) && s.friends.every((f) => !f.play.run), `${took} ticks`);
check('the realm above came home with its friend gone', !!s.host.play.sim.state.stash.overworld || s.host.play.desk?.runners.has('overworld') === true);
check('and still does once everyone is below', kept(s.host.play.wholeWorld()) === LAND_DONE, kept(s.host.play.wholeWorld()));
take(gather([s.host, fa, fb, fc], []), s.host, 'overworld');
await travelled(200);
check('and the save host plays on with it back up there', s.host.play.sim.state.realm === 'overworld' && kept(s.host.play.sim.state) === LAND_DONE, `${s.host.play.sim.state.realm} ${kept(s.host.play.sim.state)}`);
check('every character is in exactly one place at the end', census().ok, census().detail);

const worst = Math.max(...handovers);
check('no handover holds any game up long', inTime(worst, BUDGET.handoverMs), `worst tick ${worst.toFixed(0)} ms over ${handovers.length} crossings (this machine ${slowness().toFixed(2)}x the budgets' one)`);
const crossKBs = Math.max(0, ...worstCrossingKBs);
check('no friend downloads too much while a realm changes hands', crossKBs < BUDGET.crossingDownKBs, `worst ${crossKBs.toFixed(1)} KB/s over a crossing: ${worstCrossingKBs.map((k) => k.toFixed(0)).join(', ')}`);
exit(0);
