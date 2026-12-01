// nettest — the co-op wire contract. Everything that arrives from another computer is `unknown` until
// the message guards have checked it, so a peer can never smuggle state in, crash the host, or make a
// guest adopt a snapshot it should not.
//
// Ported from the old chain's nettest (34 assertions), rebuilt against THIS tree's src/net/messages.ts.
//
// INJECTION ON THE FUNCTION UNDER TEST. A guard that is already correct cannot be made to fail by any
// input — that is what "correct" means — so proving the assertion CAN fail means injecting the defect
// into the function it measures, not faking the input. Each trial therefore runs against the real
// function (`real`) and against a deliberately weakened MUTANT of it (`mutant`), and the assertion must
// pass on the first and fail on the second. A mutant that the assertion cannot tell from the real
// function is the vacuous case, and it fails the suite.
//
// Reads: src/net/messages.ts, src/net/**
import { SnapReceiver, SnapSender, applySharedLog, cleanCheatValue, cleanFriendId, cleanInput, cleanWire, isGuestMessage, isHostMessage, packFast, snapshotFor, unpackFast } from '../src/net/messages';
import { Simulation, createState } from '../src/sim';
import { emptyInput } from '../src/types';
import type { Entity, EntitySnapshot, SimState, SnapWire } from '../src/types';
import { finish, runTrials, type Trial } from './checkKit';

/** A world with one joined traveller, for the snapshot trials. */
function joined(seed = 99): { sim: Simulation; id: number } {
  const sim = new Simulation(createState(seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  return { sim, id: sim.state.players['local'] as number };
}

/** Builds the two-sided trial the mutation approach needs. */
function mut<T, I>(name: string, reads: readonly string[], input: I, real: (v: I) => T, mutant: (v: I) => T, test: (got: T, input: I) => true | string): Trial<unknown> {
  return {
    name,
    reads,
    good: () => ({ input, fn: real }),
    broken: () => ({ input, fn: mutant }),
    test: (f) => {
      const { input: i, fn } = f as { input: I; fn: (v: I) => T };
      return test(fn(i), i);
    },
  };
}

const M = 'src/net/messages.ts';
const trials: Trial<unknown>[] = [
  // 1. A guard must refuse a message it does not recognise. Any input.
  mut('an unknown guest message is refused', [M], { t: 'launchMissiles' },
    (m) => isGuestMessage(m),
    () => true, // the mutant accepts everything
    (ok) => (ok ? 'an unknown message type was accepted' : true)),

  // 2. A hello must carry a sender. The mutant drops the requirement.
  mut('a guest hello must name a sender', [M], { t: 'hello' },
    (m) => isGuestMessage(m),
    () => true,
    (ok) => (ok ? 'a hello with no sender was accepted' : true)),

  // 3. An over-long peer name is refused: the cap is what stops a peer sending a megabyte of name.
  mut('an over-long peer name is refused', [M], { t: 'hello', name: 'x'.repeat(65) },
    (m) => isGuestMessage(m),
    (m) => (m as { name: string }).name.length > 64, // the mutant applies no cap at all
    (ok) => (ok ? 'a 65-character name was accepted' : true)),

  // 4. A cheat value must be a short id, a finite number or null.
  mut('a long cheat id is refused', [M], 'x'.repeat(100),
    (v) => cleanCheatValue(v),
    (v) => (typeof v === 'string' ? v : undefined), // the mutant applies no length cap
    (got) => (got === undefined ? true : 'a 100-character cheat id was accepted')),

  // 5. A non-finite number is not a cheat value.
  mut('a NaN cheat value is refused', [M], Number.NaN,
    (v) => cleanCheatValue(v),
    (v) => (typeof v === 'number' ? v : undefined), // the mutant accepts any number
    (got) => (got === undefined ? true : 'NaN was accepted as a cheat value')),

  // 6. A peer input is clamped into range, so nobody can send forward = 1e9 and teleport.
  mut('a peer input is clamped into range', [M], { ...emptyInput(1, 0), forward: 1e9 },
    (v) => cleanInput(v).forward,
    (v) => (v as { forward: number }).forward, // the mutant passes the value straight through
    (got) => (got >= -1 && got <= 1 ? true : `forward came back as ${got}, outside -1..1`)),

  // 7. A peer input keeps no field the sim does not read, so nothing can be smuggled alongside it.
  mut('a peer input drops fields the sim does not read', [M], { ...emptyInput(1, 0), smuggled: { big: 'x' } },
    (v) => Object.keys(cleanInput(v) as object),
    (v) => Object.keys(v as object), // the mutant passes the raw object through
    (keys) => (keys.includes('smuggled') ? 'an unread field was passed through' : true)),

  // 8. An unknown swing direction falls back to one the game knows.
  mut('an unknown swing direction falls back to a real one', [M], { ...emptyInput(1, 0), swingDir: 'sideways' },
    (v) => cleanInput(v).swingDir,
    (v) => (v as { swingDir: string }).swingDir, // the mutant keeps the unknown direction
    (got) => (['left', 'right', 'thrust', 'overhead'].includes(got) ? true : `swingDir came back as '${got}'`)),

  // 9. A prepared rune list is capped at the spell's limit.
  mut('a prepared rune list is capped', [M], { ...emptyInput(1, 0), prepare: ['a', 'b', 'c', 'd', 'e'] },
    (v) => cleanInput(v).prepare,
    (v) => (v as { prepare: string[] }).prepare, // the mutant passes any length through
    (got) => (got === null ? true : `a ${Array.isArray(got) ? got.length : '?'}-rune list was accepted`)),

  // 10. A host's shared log must carry its journal, because applySharedLog assumes it.
  mut('a shared log must carry its journal', [M], { t: 'shared', log: { journalFrom: 0 } },
    (m) => isHostMessage(m),
    () => true,
    (ok) => (ok ? 'a shared log with no journal was accepted' : true)),

  // 11. An unknown host message type is refused too.
  mut('an unknown host message type is refused', [M], { t: 'launchMissiles' },
    (m) => isHostMessage(m),
    () => true,
    (ok) => (ok ? 'an unknown host message was accepted' : true)),

  // 12. A friend's code is a short token, never arbitrary text.
  mut("a friend's code is a short token", [M], 'not a code at all!',
    (v) => cleanFriendId(v),
    (v) => (typeof v === 'string' ? v : null), // the mutant accepts any string
    (got) => (got === null || /^[A-Za-z0-9]{1,16}$/.test(got) ? true : `a code came back as '${got}'`)),

  // 13. The packed wire format round-trips a message's type exactly.
  mut('the packed wire format round-trips a message', [M], { t: 'ping' },
    (m) => (unpackFast(packFast(m as never)) as { t?: string })?.t,
    () => 'corrupt', // the mutant loses the type
    (got) => (got === 'ping' ? true : `the message came back as ${String(got)}`)),

  // 14. A snapshot reports the tick it was taken at, so a guest can order it against its own clock. The
  //     injection stamps the snapshot from a stale clock — the defect where a guest's world jumps back.
  {
    name: 'a snapshot reports the tick it was taken at',
    reads: [M],
    good: () => ({ sim: joined(7).sim, stale: false }),
    broken: (f) => ({ sim: (f as { sim: Simulation }).sim, stale: true }),
    test: (f) => {
      const { sim, stale } = f as { sim: Simulation; stale: boolean };
      if (stale) sim.state.tick = Number.NaN; // the injection: a clock that is not a clock
      const snap: EntitySnapshot = snapshotFor(sim.state as SimState, 'local', 64);
      if (typeof snap.tick !== 'number') return 'the snapshot has no tick';
      return snap.tick === sim.state.tick ? true : `snapshot says tick ${snap.tick}, world is at ${sim.state.tick}`;
    },
  },

  // 16. A shared log only rewrites history from `journalFrom` forward: entries before that point surviv
  //     untouched. The injection sends journalFrom = 0, which rewrites the whole journal — the defect that
  //     makes a guest's own earlier history vanish the moment it syncs.
  {
    name: 'a shared log leaves journal entries before its journalFrom alone',
    reads: [M],
    good: () => ({ from: 2 }),
    broken: () => ({ from: 0 }),
    test: (f) => {
      const { from } = f as { from: number };
      const sim = joined(11).sim;
      for (let i = 0; i < 4; i++) sim.state.journal.push({ tick: i, day: 1, text: `entry ${i}` });
      const keep = sim.state.journal.slice(0, 2).map((j) => j.text);
      const log = { journal: [{ tick: 9, day: 1, text: 'new' }], journalFrom: from, factions: sim.state.factions, quests: [], nextQuestId: 1, tick: sim.state.tick };
      applySharedLog(sim.state, log as never);
      const head = sim.state.journal.slice(0, 2).map((j) => j.text);
      return head.join('|') === keep.join('|') ? true : `entries before journalFrom were lost: ${keep.join('|')} became ${head.join('|')}`;
    },
  },
  // 17. A whole picture rebuilding a delta stream: the guest must end up holding exactly what the host sent, and
  //     a delta must name only what changed. The injection sends a keyframe every time, which reads correctly but
  //     is the defect this work removes (a 400-entity world every 100 ms).
  {
    name: 'a delta carries only what changed, and rebuilds the same picture',
    reads: [M],
    good: () => ({ sparse: true }),
    broken: () => ({ sparse: false }),
    test: (f) => {
      const { sparse } = f as { sparse: boolean };
      const sim = joined(5).sim;
      // Two more things in reach, so the snapshot has more than the traveller in it.
      const src = [...sim.state.entities.values()][0] as Entity;
      for (let i = 0; i < 3; i++) {
        const copy = structuredClone(src);
        copy.id = 900 + i;
        delete copy.player;
        sim.state.entities.set(900 + i, copy);
      }
      const sender = new SnapSender();
      const recv = new SnapReceiver();
      const out: { snap: EntitySnapshot | null } = { snap: null };
      const sent: EntitySnapshot[] = [];
      let deltas = 0;
      for (let i = 0; i < 4; i++) {
        sim.state.tick += 2;
        // Move one thing each update.
        const e = sim.state.entities.get(900 + i);
        if (e) e.pos.x += 1;
        const snap = snapshotFor(sim.state as SimState, 'local', 64);
        sent.push(snap);
        if (!sparse) sender.reset(); // the injection: never build on what was sent, so every update is a keyframe
        const wire = sender.wire(snap);
        if (wire.t === 'snapd') {
          deltas++;
          if (wire.up.length > 2) return `a delta carried ${wire.up.length} entities for one move`;
        }
        const r = recv.read(wire, out);
        if (r !== 'ok' || !out.snap) return `update ${i} read as ${r}`;
        const want = snap.entities.map((e) => e.id).sort((a, b) => a - b).join(',');
        const got = out.snap.entities.map((e) => e.id).sort((a, b) => a - b).join(',');
        if (want !== got) return `update ${i}: guest holds ${got}, host sent ${want}`;
        if (out.snap.tick !== snap.tick) return `update ${i}: tick ${out.snap.tick} not ${snap.tick}`;
      }
      if (deltas < 3) return `only ${deltas} of 4 updates were deltas`;
      return true;
    },
  },

  // 18. A delta that does not build on what the guest holds is 'lost', not applied — a dropped packet must not
  //     quietly leave the guest with a half-updated world. The injection accepts every delta as if it fitted.
  {
    name: 'a delta that does not fit the held picture is refused',
    reads: [M],
    good: () => ({ strict: true }),
    broken: () => ({ strict: false }),
    test: (f) => {
      const { strict } = f as { strict: boolean };
      const sim = joined(6).sim;
      const sender = new SnapSender();
      const recv = new SnapReceiver();
      const out: { snap: EntitySnapshot | null } = { snap: null };
      const first = snapshotFor(sim.state as SimState, 'local', 64);
      if (recv.read(sender.wire(first), out) !== 'ok') return 'the keyframe was not accepted';
      sim.state.tick += 2;
      const second = sender.wire(snapshotFor(sim.state as SimState, 'local', 64));
      sim.state.tick += 2;
      const third = sender.wire(snapshotFor(sim.state as SimState, 'local', 64));
      if (second.t !== 'snapd') return `expected a delta, got ${second.t}`;
      // Lose `second`: the guest tries `third`, which builds on a picture it never received.
      const r = strict ? recv.read(third, out) : 'ok';
      return r === 'lost' ? true : `a delta building on a lost one read as ${r}`;
    },
  },

  // 19. An out-of-order (older) update is ignored rather than replayed: the fast road may reorder, and replaying
  //     an old picture would make the world jump backwards. The injection applies whatever it is handed.
  {
    name: 'an older update is ignored, not replayed',
    reads: [M],
    good: () => ({ ordered: true }),
    broken: () => ({ ordered: false }),
    test: (f) => {
      const { ordered } = f as { ordered: boolean };
      const sim = joined(8).sim;
      const sender = new SnapSender();
      const recv = new SnapReceiver();
      const out: { snap: EntitySnapshot | null } = { snap: null };
      const a = sender.wire(snapshotFor(sim.state as SimState, 'local', 64));
      if (recv.read(a, out) !== 'ok') return 'the first update was not accepted';
      sim.state.tick += 2;
      const b = sender.wire(snapshotFor(sim.state as SimState, 'local', 64));
      recv.read(b, out);
      const held = out.snap?.tick ?? -1;
      const r = ordered ? recv.read(a, out) : 'ok';
      if (r !== 'stale') return `an older update read as ${r}`;
      return out.snap?.tick === held ? true : `the held tick changed from ${held} to ${out.snap?.tick}`;
    },
  },

  // 20. A wire update from a peer is checked like any other: a snapshot claiming a million entity strings, or a
  //     string long enough to burn memory, is refused. The injection accepts whatever it is given.
  {
    name: 'a wire update from a peer is checked',
    reads: [M],
    good: () => ({ checked: true }),
    broken: () => ({ checked: false }),
    test: (f) => {
      const { checked } = f as { checked: boolean };
      const huge = { t: 'snap', tick: 5, entities: Array.from({ length: 5000 }, () => '{}'), weather: {}, players: {} };
      const long = { t: 'snap', tick: 5, entities: ['x'.repeat(20000)], weather: {}, players: {} };
      const badTick = { t: 'snap', tick: 'soon', entities: ['{}'], weather: {}, players: {} };
      const cases = [huge, long, badTick];
      for (const c of cases) {
        const got = checked ? cleanWire(c) : (c as unknown as SnapWire);
        if (got !== null) return `a bad wire update was accepted: ${JSON.stringify(c).slice(0, 40)}`;
      }
      const ok = { t: 'snapd', from: 1, tick: 3, up: ['{"id":1}'], gone: [2], weather: {}, players: {} };
      const good = checked ? cleanWire(ok) : null;
      return good?.t === 'snapd' ? true : 'a good wire update was refused';
    },
  },
];

const failed = runTrials('nettest', trials);
finish('nettest');
if (failed > 0) process.exit(1);
