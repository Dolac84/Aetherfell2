// BACKOFF, STALENESS AND THE SNAPSHOT WIRE: a retry budget that outlasts a bad minute, one shared measure of
// silence, and keyframes/deltas that rebuild exactly the picture the host sent
import { Backoff, backoffDelay } from '../src/util/backoff';
import { Staleness } from '../src/util/staleness';
import { SnapReceiver, SnapSender, cleanWire } from '../src/net/snapWire';
import type { Entity, EntitySnapshot, SnapWire, WeatherState } from '../src/types';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

// --- backoff: doubles, caps, wobbles, and never exceeds the cap even at the wobble's top ---
{
  const exact = { jitter: 0, random: () => 0.5 };
  const waits = [0, 1, 2, 3, 4, 5, 9].map((n) => backoffDelay(n, exact));
  check('waits double from the base', waits.slice(0, 5).join(',') === '1000,2000,4000,8000,16000', waits.join(','));
  check('a wait never grows past the cap', waits.every((w) => w <= 16000), `${Math.max(...waits)} ms at most`);
  check('a huge try count still caps', backoffDelay(60, exact) === 16000);
  const low = backoffDelay(0, { baseMs: 1000, capMs: 16000, jitter: 0.25, random: () => 0 });
  const high = backoffDelay(0, { baseMs: 1000, capMs: 16000, jitter: 0.25, random: () => 0.999999 });
  check('jitter wobbles ±25% around the interval', low === 750 && high === 1250, `${low}..${high}`);
  // Two callers with different random draws do not retry in lockstep.
  const a = backoffDelay(3, { random: () => 0.1 });
  const b = backoffDelay(3, { random: () => 0.9 });
  check('two callers do not fire together', a !== b, `${a} vs ${b}`);
}

// --- backoff budget: you cannot retry past what you were given ---
{
  const budget = new Backoff(3, { jitter: 0 });
  const got = [budget.next(), budget.next(), budget.next(), budget.next()];
  check('a budget of three hands out three waits and then nothing', got.slice(0, 3).every((w) => w !== null) && got[3] === null, got.join(','));
  check('remaining counts down to zero', budget.remaining === 0);
  budget.reset(2);
  check('reset refills the budget and starts the waits from the base again', budget.remaining === 2 && budget.next() === 1000);
  check('zero attempts means no retries at all', new Backoff(0).next() === null);
}

// --- staleness: one measure of silence, shared by a host watching a friend and a guest watching its host ---
{
  const s = new Staleness(6000);
  check('never touched counts as fresh, not stale', !s.stale(1e9) && s.fresh(1e9));
  s.touch(1000);
  check('inside the limit is fresh', s.fresh(6500) && !s.stale(6500));
  check('past the limit is stale', s.stale(7001));
  check('the age is the plain gap', s.age(4000) === 3000);
  // A future touch is the load grace: a new friend is not dropped while their world builds.
  const grace = new Staleness(20000);
  grace.touch(1000 + 60_000);
  check('a touch in the future holds off staleness for that long', !grace.stale(30_000) && grace.age(30_000) < 0);
  s.reset();
  check('reset makes it never-touched again', !s.stale(1e9));
}

// --- the snapshot wire: a keyframe, then deltas, rebuilt into exactly the host's picture ---
{
  const weather = { nextShift: 1e9 } as WeatherState;
  const ent = (id: number, x: number): Entity => ({ id, pos: { x, y: 0 }, z: 0 } as unknown as Entity);
  const snap = (tick: number, entities: Entity[]): EntitySnapshot => ({ tick, entities, weather, players: { local: 1 } });

  const sender = new SnapSender();
  const receiver = new SnapReceiver();
  const out = { snap: null as EntitySnapshot | null };
  const apply = (wire: SnapWire): string => {
    const clean = cleanWire(wire);
    if (!clean) return 'refused';
    return receiver.read(clean, out);
  };

  const first = sender.wire(snap(1, [ent(1, 0), ent(2, 5)]));
  check('a friend with no picture gets a whole one first', first.t === 'snap');
  check('the keyframe applies', apply(first) === 'ok' && out.snap?.entities.length === 2);

  const second = sender.wire(snap(2, [ent(1, 1), ent(2, 5)]));
  check('a rock that did not move is not re-sent', second.t === 'snapd' && second.t === 'snapd' && second.up.length === 1, second.t === 'snapd' ? `${second.up.length} changed` : '');
  check('the delta applies', apply(second) === 'ok' && out.snap?.entities.find((e) => e.id === 1)?.pos.x === 1);

  const third = sender.wire(snap(3, [ent(1, 1)]));
  check('a thing that left is named as gone', third.t === 'snapd' && third.gone.length === 1);
  check('and is removed from the picture', apply(third) === 'ok' && out.snap?.entities.length === 1);

  // A delta that does not build on what the guest holds (a packet lost) is 'lost', not applied.
  const dropped = sender.wire(snap(4, [ent(1, 2), ent(3, 9)]));
  const afterDropped = sender.wire(snap(5, [ent(1, 3), ent(3, 9)]));
  void dropped;
  check('a delta built on a picture the guest never got is lost', apply(afterDropped) === 'lost');

  // An older update that arrives late is stale, not applied, so the world never jumps backwards.
  const late = sender.wire(snap(6, [ent(1, 4)]));
  check('a fresh whole picture repairs the guest', apply(sender.wire(snap(7, [ent(1, 4), ent(3, 9)]), true)) === 'ok');
  check('an older update arriving late is stale', apply(late) === 'stale');

  // Through the public wire: a stray object, a wrong shape, and a peer handing us a mountain of text.
  check('a non-object is refused', cleanWire(null) === null && cleanWire(5) === null);
  check('an unknown update kind is refused', cleanWire({ t: 'evil', tick: 1, weather }) === null);
  check('a tick that is not a number is refused', cleanWire({ t: 'snap', tick: 'x', entities: [], weather }) === null);
  const flood = { t: 'snap', tick: 1, entities: Array.from({ length: 5000 }, () => '{}'), weather, players: {} };
  check('too many entities are refused', cleanWire(flood) === null);
  const huge = { t: 'snap', tick: 1, entities: ['x'.repeat(9000)], weather, players: {} };
  check('one enormous entity is refused', cleanWire(huge) === null);
  const good = cleanWire({ t: 'snap', tick: 1, entities: ['{"id":1}'], weather, players: {} });
  check('a well-formed update passes', good !== null);
}

if (failed) throw new Error(`${failed} netcode check(s) failed`);
console.log('all netcode checks passed');
