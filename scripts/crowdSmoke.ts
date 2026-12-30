// CO-OP IN A CROWD: friends in a megacity and far apart get small updates of only what changed, cheap for the host, exact for them
import { find, run, visit, world } from './siteKit';
import { isHostMessage, snapshotFor, unpackFast } from '../src/net/messages';
import { FEED, FriendFeed, ThingBook } from '../src/net/feed';
import { GuestFeed } from '../src/net/guestFeed';
import { packJson, recordThing, thingJson } from '../src/net/wire';
import type { Entity, EntitySnapshot, Vec2 } from '../src/types';
import { emptyInput } from '../src/types';

/** Caps on one update to one friend in the busiest place there is: squeezed bytes, and the host's time as a share of the old way's (both timed warm, between the same updates: the old way's first, cold run took half as long again). */
const MAX_BYTES = FEED.fastMax;
const MAX_SHARE = 0.4;

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const kb = (n: number): string => `${(n / 1024).toFixed(1)} KB`;
/** What it takes left alone: a busy machine only ever adds time, so the quicker runs tell more than the middle one. */
const quick = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 4)] ?? 0;

/** One friend's end of the line: the host's feed for them and their own rebuilding of it. */
interface Friend {
  id: string;
  feed: FriendFeed;
  guest: GuestFeed;
  last: EntitySnapshot | null;
  bytes: number[];
}

const { sim, me } = world(1234);
const host = sim.state;
const book = new ThingBook();
const friend = (id: string): Friend => ({ id, feed: new FriendFeed(), guest: new GuestFeed(), last: null, bytes: [] });

function body(id: string): Entity | undefined {
  const eid = host.players[id];
  return eid !== undefined ? host.entities.get(eid) : undefined;
}

/** One update to every friend, as the host sends it (every other tick); `lose` drops it on the fast road. Returns host ms. */
function update(friends: Friend[], lose: (f: Friend) => boolean = () => false): number {
  run(sim, 2, () => ({ forward: 0.2 }));
  const t0 = performance.now();
  const centers: Vec2[] = [];
  for (const f of friends) {
    const e = body(f.id);
    if (e) centers.push(e.pos);
  }
  book.refresh(host, centers);
  const ups = friends.map((f) => f.feed.next(book, host, f.id, { fast: true, sure: true }));
  const ms = performance.now() - t0;
  friends.forEach((f, i) => {
    const up = ups[i];
    if (!up) return;
    f.bytes.push(up.bytes.length);
    if (!up.sure && lose(f)) return;
    const msg = unpackFast(up.bytes);
    if (!isHostMessage(msg) || msg.t !== 'snap') return;
    const snap = f.guest.take(msg.snap, f.id);
    if (snap) f.last = snap;
    f.feed.ack(f.guest.newest);
  });
  return ms;
}

/** JSON with every object's keys in order, so two copies built in different orders compare equal. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (typeof v !== 'object' || v === null) return JSON.stringify(v);
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(',')}}`;
}

interface Diff {
  wrong: number;
  missing: number;
  extra: number;
}
/** How many of the friend's things differ from the host's record (they must match exactly), are missing within `within` m, or no longer exist. */
function compare(f: Friend, within: number): Diff {
  const mine = new Map((f.last?.entities ?? []).map((e) => [e.id, e]));
  const fb = body(f.id);
  let wrong = 0;
  let missing = 0;
  for (const [id, slot] of book.slots) {
    const d = fb ? Math.hypot(slot.e.pos.x - fb.pos.x, slot.e.pos.y - fb.pos.y) : 0;
    const g = mine.get(id);
    if (!g) {
      if (d <= within) missing++;
      continue;
    }
    if (canon(JSON.parse(recordThing(g, host.tick, mine).json)) !== canon(JSON.parse(slot.rec.json))) wrong++;
  }
  const extra = [...mine.keys()].filter((id) => !host.entities.has(id)).length;
  return { wrong, missing, extra };
}
const exact = (c: Diff): boolean => c.wrong === 0 && c.missing === 0 && c.extra === 0;
const say = (c: Diff): string => `${c.wrong} differ, ${c.missing} missing, ${c.extra} left over`;

function place(e: Entity | undefined, x: number, y: number): void {
  if (!e) return;
  e.pos.x = x;
  e.pos.y = y;
  e.vel.x = e.vel.y = 0;
  e.z = e.prevZ = sim.tiles.ground(x, y) + 2;
}

const city = find(sim, 'megacity');
check('a megacity exists to stand in', !!city);
if (city) {
  visit(sim, me, city);
  const loc = () => host.locations.find((l) => l.name === city.name);
  for (let quiet = 0, t = 0; quiet < 5 && t < 20 * 240; t++) {
    run(sim, 1);
    quiet = loc()?.populated && loc()?.patch === undefined ? quiet + 1 : 0;
  }
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  sim.step();

  // Before: every update sent everything near the friend, whole. Timed between the new updates (the quicker of several),
  // so a machine busy for a moment slows both alike and the share between them holds.
  const sendAll = (): { old: ReturnType<typeof snapshotFor>; bytes: number; ms: number } => {
    const t0 = performance.now();
    const old = snapshotFor(host, 'friend', FEED.radius);
    const bytes = packJson(JSON.stringify({ t: 'snap', snap: old })).length;
    return { old, bytes, ms: performance.now() - t0 };
  };
  const whole = sendAll();
  const { old } = whole;
  const oldBytes = whole.bytes;
  const oldTimes = [whole.ms];

  const a = friend('friend');
  const times: number[] = [];
  for (let u = 0; u < 40; u++) {
    times.push(update([a]));
    if (u % 5 === 4) oldTimes.push(sendAll().ms);
  }
  const oldMs = quick(oldTimes);
  const first = a.bytes[0] ?? 0;
  const steady = a.bytes.slice(1);
  const worst = Math.max(...steady);
  const ms = quick(times.slice(1));
  console.log(`${city.name}: ${old.entities.length} things near the friend. Before: ${kb(oldBytes)} and ${oldMs.toFixed(1)} ms every update. After: ${kb(first)} once on joining (sure road), then ${kb(quick(steady))} typical, ${kb(worst)} at worst, ${ms.toFixed(1)} ms`);
  check('after the first, every update to a friend in a megacity is small enough for the fast road', worst <= MAX_BYTES, `${kb(worst)} (cap ${kb(MAX_BYTES)})`);
  check('making it takes the host a small share of what sending everything took', ms <= oldMs * MAX_SHARE, `${ms.toFixed(1)} ms against ${oldMs.toFixed(1)} ms (cap ${MAX_SHARE * 100}%)`);
  check('the friend has every thing near them exactly as the host recorded it', exact(compare(a, FEED.radius)), say(compare(a, FEED.radius)));
  const before = new Set(a.last?.entities ?? []);
  update([a]);
  const kept = (a.last?.entities ?? []).filter((e) => before.has(e)).length;
  check('the friend keeps its own copy of still things between updates', kept > (a.last?.entities.length ?? 0) * 0.8, `${kept} of ${a.last?.entities.length ?? 0} kept`);

  // Things near a friend are never stale: they are looked over every update.
  const fp = body('friend')?.pos ?? { x: 0, y: 0 };
  const near = [...book.slots.values()].filter((s) => !s.e.player && Math.hypot(s.e.pos.x - fp.x, s.e.pos.y - fp.y) < FEED.near);
  const stale = near.filter((s) => recordThing(s.e, host.tick, host.entities).json !== s.rec.json).length;
  check('things near a friend are sent as they are this very update', near.length > 0 && stale === 0, `${stale} of ${near.length} behind`);

  // Everything a busy city does passes the friend's checks on host messages.
  const seen: unknown[] = [];
  for (let t = 0; t < 100; t++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(90_000 + t) });
    seen.push(...(JSON.parse(JSON.stringify(sim.step())) as unknown[]));
  }
  const refused = seen.filter((ev) => !isHostMessage({ t: 'events', events: [ev] })).map((ev) => (ev as { type?: string }).type);
  check('every event a busy city makes passes the friend\'s checks', seen.length > 0 && refused.length === 0, `${seen.length} events, refused: ${[...new Set(refused)].join(', ') || 'none'}`);

  // A lossy line: every third update lost. Later ones build on what the friend said it has, so nothing is missed.
  let n = 0;
  for (let u = 0; u < 30; u++) update([a], () => ++n % 3 === 0);
  update([a]);
  check('with every third update lost, the friend still ends up exact', exact(compare(a, FEED.radius)), say(compare(a, FEED.radius)));
  check('lost updates do not make the next ones too big', Math.max(...a.bytes.slice(-30)) <= MAX_BYTES, kb(Math.max(...a.bytes.slice(-30))));

  // Walking in from far away: the city fills in nearest first, every update fitting the fast road.
  const b = friend('walker');
  sim.enqueue({ type: 'join', playerId: 'walker', name: 'Walker' });
  sim.step();
  place(body('walker'), city.cx + 1500, city.cy);
  for (let u = 0; u < 20; u++) update([a, b]);
  place(body('walker'), city.cx + 0.5, city.cy + 3.5);
  const start = b.bytes.length;
  let filled = -1;
  for (let u = 0; u < 80 && filled < 0; u++) {
    update([a, b]);
    if (compare(b, 160).missing === 0) filled = u + 1;
  }
  const worstIn = Math.max(...b.bytes.slice(start));
  check('walking into a megacity, everything in sight arrives within a few seconds', filled > 0 && filled <= 40, `${filled} updates (${(filled / 10).toFixed(1)} s)`);
  check('and every update on the way in fits the fast road', worstIn <= MAX_BYTES, kb(worstIn));

  // Far apart: one friend in the city, one far off; each is sent only their own surroundings, exactly.
  place(body('walker'), city.cx + 3000, city.cy + 3000);
  for (let u = 0; u < 40; u++) update([a, b]);
  // (When everyone's needs grow at once, the furthest wait an update or two for room.)
  for (let u = 0; u < 3 && !exact(compare(a, FEED.radius)); u++) update([a, b]);
  const cityThings = new Set(snapshotFor(host, 'friend', FEED.radius).entities.filter((e) => !e.player && e.heldBy === null).map((e) => e.id));
  const leaked = (b.last?.entities ?? []).filter((e) => cityThings.has(e.id)).length;
  check('a friend far from the city is sent none of it', leaked === 0, `${leaked} city things`);
  check('both friends far apart have their own surroundings exactly', exact(compare(a, FEED.radius)) && exact(compare(b, FEED.radius)), `${say(compare(a, FEED.radius))}; far: ${say(compare(b, FEED.radius))}`);
  check('both stay on the fast road', Math.max(...a.bytes.slice(-20), ...b.bytes.slice(-20)) <= MAX_BYTES);
}
// A creature's working notes (when it next thinks, how long it pressed on a wall) stay with its host: they change
// most ticks and only the host's brain reads them, so a creature counting down to its next thought sends nothing.
{
  const brains = [...host.entities.values()].filter((e) => e.ai);
  const notes = ['think', 'stuck', 'held', 'path', 'aim', 'flock'];
  const sent = brains.filter((e) => notes.some((k) => k in ((JSON.parse(recordThing(e, host.tick).json) as { ai?: object }).ai ?? {}))).length;
  const same = brains.filter((e) => recordThing(e, host.tick).json === thingJson(e, host.tick)).length;
  const e = brains[0];
  let quiet = false;
  if (e?.ai) {
    const was = recordThing(e, host.tick);
    e.ai.think += 7;
    e.ai.stuck = (e.ai.stuck ?? 0) + 3;
    quiet = thingJson(e, host.tick) === was.json;
    e.ai.think -= 7;
    e.ai.stuck -= 3;
  }
  check('a creature\'s working notes are never sent to a friend', brains.length > 0 && sent === 0, `${sent} of ${brains.length} creatures`);
  check('the quick "has it changed" test still matches the record', same === brains.length, `${same} of ${brains.length}`);
  check('a creature changing only its notes counts as unchanged', quiet);
}
if (failed) throw new Error(`${failed} crowd check(s) failed`);
