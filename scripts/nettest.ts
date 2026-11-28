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
import { applySharedLog, applyWorld, cleanCheatValue, cleanFriendId, cleanInput, isGuestMessage, isHostMessage, packFast, snapshotFor, unpackFast, worldFor } from '../src/net/messages';
import { Simulation, createState } from '../src/sim';
import { emptyInput } from '../src/types';
import type { EntitySnapshot, SimState } from '../src/types';
import { GuestView } from '../src/net/prediction';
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
  // 17. A guest takes the host's world state (what is alight, soaked, warm, changing by itself and
  //     worn) from the snapshot it arrives in. The injection is the defect this assertion exists for:
  //     a guest that adopts entities and leaves the world behind — its fire light, its heat and its
  //     broken doors stay as they were at join. Applying is what makes them the host's; `applyWorld`
  //     returning false for a stale snapshot is the second half, because the fast road may reorder.
  {
    name: 'a guest takes the world state out of the snapshot it adopts',
    reads: [M, 'src/net/prediction.ts', 'src/types/net.ts'],
    good: () => ({ dropWorld: false }),
    broken: () => ({ dropWorld: true }),
    test: (f) => {
      const { dropWorld } = f as { dropWorld: boolean };
      const host = joined(3131).sim;
      const guest = Simulation.fromSave(host.save());
      if (!guest) return 'the guest copy did not load';
      // The host's world, in the shape a real fire, a wet tile and a battered door leave it.
      const burning = 22011;
      const damp = 22012;
      const spot = 22013;
      const later = 22014;
      const wear = 22015;
      host.state.burning.add(burning);
      host.state.damp.add(damp);
      host.state.temp.set(spot, 420);
      host.state.later.set(later, host.state.tick + 900);
      host.state.tileWear.set(wear, 7);

      const snap = snapshotFor(host.state, 'local', 220) as EntitySnapshot;
      if (!snap.world) return 'the snapshot carries no world state at all';
      if (dropWorld) snap.world = undefined; // the injection: entities only, as the tree did before
      // A frame later, so the snapshot is newer than the guest's own clock.
      guest.state.tick = snap.tick - 1;
      new GuestView().adopt(guest, 'local', snap);

      const missing: string[] = [];
      if (!guest.state.burning.has(burning)) missing.push('burning');
      if (!guest.state.damp.has(damp)) missing.push('damp');
      if (guest.state.temp.get(spot) !== 420) missing.push('temp');
      if (guest.state.later.get(later) !== host.state.tick + 900) missing.push('later');
      if (guest.state.tileWear.get(wear) !== 7) missing.push('tileWear');
      return missing.length === 0 ? true : `the guest did not take: ${missing.join(', ')}`;
    },
  },

  // 18. A world snapshot older than the world the guest already holds is not applied. The fast road
  //     may reorder, so a late packet must not roll the guest's fire back to where it was. The
  //     injection is the guard's defect: an `applyWorld` with no tick test, which applies every packet
  //     it is handed, however old. The assertion asks whether the live fire survives that packet.
  {
    name: 'a stale world snapshot does not roll a guest back',
    reads: [M, 'src/net/prediction.ts', 'src/types/net.ts'],
    good: () => ({ guard: true }),
    broken: () => ({ guard: false }),
    test: (f) => {
      const { guard } = f as { guard: boolean };
      const host = joined(3132).sim;
      const guest = Simulation.fromSave(host.save());
      if (!guest) return 'the guest copy did not load';
      // The guest already holds one tile alight at its own tick.
      guest.state.tick = 500;
      const now = 33001;
      guest.state.burning = new Set([now]);
      // An older packet whose world has nothing alight.
      const old = worldFor(host.state);
      old.tick = guest.state.tick - 1;
      // The real function guards on tick; the mutant applies without looking.
      const apply = guard ? applyWorld : (s: typeof guest.state, w: typeof old): boolean => {
        s.burning = new Set(w.burning);
        s.damp = new Set(w.damp);
        s.temp = new Map(w.temp);
        s.later = new Map(w.later);
        s.tileWear = new Map(w.wear);
        return true;
      };
      apply(guest.state, old);
      return guest.state.burning.has(now) ? true : 'a stale world snapshot wiped the live fire';
    },
  },


  // 19. A snapshot that claims a world state must carry one that is shaped like a world state, because
  //     `applyWorld` rebuilds Sets and Maps straight out of those arrays. The injection is the guard's
  //     defect: an `isHostMessage` that waves the snapshot through without looking at `world` at all.
  {
    name: 'a snapshot carrying a malformed world state is refused',
    reads: [M, 'src/types/net.ts'],
    good: () => ({ guard: true }),
    broken: () => ({ guard: false }),
    test: (f) => {
      const { guard } = f as { guard: boolean };
      // `burning` is not an array: a guest rebuilding a Set from it would throw, or hold nothing.
      const msg = { t: 'snap', snap: { tick: 5, entities: [], weather: {}, players: {}, world: { tick: 5, burning: 'nope', damp: [], temp: [], later: [], wear: [] } } };
      const accepted = guard ? isHostMessage(msg) : true; // the mutant accepts every host message
      return accepted ? 'a snapshot with a malformed world state was accepted' : true;
    },
  },
];

const failed = runTrials('nettest', trials);
finish('nettest');
if (failed > 0) process.exit(1);
