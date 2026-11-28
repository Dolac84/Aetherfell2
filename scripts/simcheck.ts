// simcheck — the simulation's own contract: a fixed-step world that replays identically from a seed,
// that advances only when stepped, and whose guest-foresight path touches nothing but the traveller.
//
// Ported from the old chain's simcheck (~152 assertions): same shape, rebuilt against THIS tree's
// modules (Simulation, createState, SpatialHash, makeRng). Every trial carries an injection, so each
// one is proved able to fail on exactly its own defect instead of merely reporting "true".
//
// Reads: src/sim/**, src/types/state.ts, src/types/input.ts
import { Simulation, createState } from '../src/sim';
import { SpatialHash } from '../src/sim/physics';
import { makeRng } from '../src/sim/simState';
import { TICK_DT, emptyInput } from '../src/types';
import type { Entity, InputSnapshot, SimState } from '../src/types';
import { finish, runTrials, type Trial } from './checkKit';

/** A world with one joined traveller, ready to step. */
function joined(seed: number): { sim: Simulation; id: number } {
  const sim = new Simulation(createState(seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const id = sim.state.players['local'];
  if (id === undefined) throw new Error('join produced no player');
  return { sim, id };
}

/** Walk a traveller for `n` ticks at a fixed heading. */
function walk(sim: Simulation, n: number, seq0 = 0): void {
  for (let i = 0; i < n; i++) {
    const inp = emptyInput(seq0 + i, 0.3);
    inp.forward = 1;
    sim.enqueue({ type: 'input', playerId: 'local', input: inp });
    sim.step();
  }
}

/** A fingerprint of everything that decides replay: seed, tick, rng, id counter and every body's place. */
function fingerprint(s: SimState): string {
  const ids = [...s.entities.keys()].sort((a, b) => a - b);
  const bodies = ids.map((id) => {
    const e = s.entities.get(id) as Entity;
    return `${id}:${e.pos.x.toFixed(6)},${e.pos.y.toFixed(6)},${e.z.toFixed(6)}`;
  });
  return `${s.seed}|${s.tick}|${s.rng}|${s.nextEntityId}|${bodies.join(';')}`;
}

/** The sim's private spawner, so a trial can put extra bodies in the world. */
function ctxOf(sim: Simulation): { spawn: (t: string, x: number, y: number) => Entity } {
  return (sim as unknown as { ctx: { spawn: (t: string, x: number, y: number) => Entity } }).ctx;
}

/** The reference run every determinism trial is judged against, made once from the documented seed. */
const REFERENCE: string = (() => {
  const { sim } = joined(4242);
  walk(sim, 60);
  return fingerprint(sim.state);
})();

const trials: Trial<unknown>[] = [
  // 1. A seed replays its world step for step. The injection changes the seed, so the streams must part.
  {
    name: 'a seed replays its world byte-for-byte',
    reads: ['src/sim/simLoop.ts', 'src/sim/simState.ts'],
    good: () => 4242,
    broken: () => 4243,
    test: (seed) => {
      const { sim } = joined(seed as number);
      walk(sim, 60);
      const got = fingerprint(sim.state);
      return got === REFERENCE ? true : `state diverged from the reference run at ${got.slice(0, 60)}…`;
    },
  },

  // 2. The world stands still until it is stepped. The injection is a world that already advanced by
  //    itself: a self-ticking sim is the defect, and it shows as a clock that is not at zero.
  {
    name: 'nothing advances without a step',
    reads: ['src/sim/simLoop.ts'],
    good: () => joined(7).sim,
    broken: (s) => {
      const sim = s as Simulation;
      sim.step(); // the injection: a world that advanced with nobody asking
      return sim;
    },
    test: (s) => {
      const sim = s as Simulation;
      const a = fingerprint(sim.state);
      const b = fingerprint(sim.state);
      if (a !== b) return 'reading the state twice produced different worlds';
      return sim.state.tick === 1 ? true : `a fresh join sat at tick ${sim.state.tick}, not 1`;
    },
  },

  // 3. A step advances the clock by exactly one tick, measured from a known clock.
  {
    name: 'each step advances the tick by exactly one',
    reads: ['src/sim/simLoop.ts', 'src/types/state.ts'],
    good: () => {
      const { sim } = joined(11);
      const t0 = sim.state.tick;
      sim.step();
      return { sim, t0 };
    },
    broken: (f) => {
      const { sim, t0 } = f as { sim: Simulation; t0: number };
      sim.step(); // the injection: a second tick, so the next step lands at t0+2
      return { sim, t0 };
    },
    test: (f) => {
      const { sim, t0 } = f as { sim: Simulation; t0: number };
      const before = sim.state.tick;
      sim.step();
      const d = sim.state.tick - before;
      if (d !== 1) return `one step advanced the tick by ${d}`;
      return sim.state.tick === t0 + 2 ? true : `after two steps the clock is ${sim.state.tick}, expected ${t0 + 2}`;
    },
  },

  // 4. The fixed timestep is the documented 1/20 s. A frame-rate step is the classic regression.
  {
    name: 'the timestep is the documented 20 Hz tick',
    reads: ['src/types/state.ts'],
    good: () => TICK_DT,
    broken: () => 1 / 60,
    test: (dt) => {
      const v = dt as number;
      return Math.abs(v - 0.05) < 1e-9 ? true : `dt is ${v}, not 0.05 s`;
    },
  },

  // 5. The spatial hash finds what is near and misses what is far. The cause is distance, never colour.
  {
    name: 'the spatial hash finds near bodies and misses far ones',
    reads: ['src/sim/physics/spatialHash.ts'],
    good: () => {
      const { sim, id } = joined(99);
      const me = sim.state.entities.get(id) as Entity;
      me.pos.x = 100.5;
      me.pos.y = 100.5;
      return { sim, me };
    },
    broken: (f) => {
      const { sim, me } = f as { sim: Simulation; me: Entity };
      me.pos.x = 1100.5; // the injection: drag the only body out of the query radius
      return { sim, me };
    },
    test: (f) => {
      const { sim, me } = f as { sim: Simulation; me: Entity };
      const q = new SpatialHash();
      q.rebuild(sim.state.entities.values());
      const has = q.near(100.5, 100.5, 6).some((e) => e.id === me.id);
      return has ? true : 'a body standing on the query point was not found';
    },
  },

  // 6a. Foresight moves our own traveller. The injection empties the player map, so predict finds
  //     nobody to move — the "prediction silently does nothing" defect.
  {
    name: 'guest foresight moves our own traveller',
    reads: ['src/sim/foresight.ts', 'src/sim/simLoop.ts'],
    good: () => joined(123),
    broken: (f) => {
      const { sim } = f as { sim: Simulation };
      sim.state.players = {}; // the injection: predict has no body bound to 'local'
      return { sim };
    },
    test: (f) => {
      const { sim } = f as { sim: Simulation };
      const id = sim.state.players['local'] as number;
      const me = sim.state.entities.get(id) as Entity;
      const startX = me.pos.x;
      const inp = emptyInput(1, 0);
      inp.forward = 1;
      sim.predict('local', inp);
      const moved = (sim.state.entities.get(id) as Entity).pos.x - startX;
      return moved > 0 ? true : `foresight moved our traveller ${moved.toFixed(4)} m`;
    },
  },

  // 6b. Foresight leaves every other body untouched. The injection makes the guest path run the whole
  //     world instead of one traveller — the defect that makes two guests disagree about the truth.
  {
    name: 'guest foresight leaves other bodies untouched',
    reads: ['src/sim/foresight.ts', 'src/sim/simLoop.ts'],
    good: () => {
      const { sim } = joined(124);
      const me = sim.state.entities.get(sim.state.players['local'] as number) as Entity;
      const v = ctxOf(sim).spawn('villager', me.pos.x + 3, me.pos.y);
      return { sim, vid: v.id, whole: false };
    },
    broken: (f) => ({ ...(f as object), whole: true } as unknown as typeof f),
    test: (f) => {
      const { sim, vid, whole } = f as { sim: Simulation; vid: number; whole: boolean };
      const villager = sim.state.entities.get(vid) as Entity;
      const before = `${villager.pos.x.toFixed(6)},${villager.pos.y.toFixed(6)}`;
      const inp = emptyInput(1, 0.0);
      inp.forward = 1;
      if (whole) sim.step(); // the injection: the guest runs a whole world tick, not just its own body
      else sim.predict('local', inp);
      const after = `${villager.pos.x.toFixed(6)},${villager.pos.y.toFixed(6)}`;
      return before === after ? true : 'the guest path moved a body that is not ours';
    },
  },

  // 7. The seeded rng resumes from its stored state, so a save continues the same stream.
  {
    name: 'the rng resumes from its stored state',
    reads: ['src/sim/simState.ts'],
    good: () => 12345,
    broken: () => 12346,
    test: (seed) => {
      const a = makeRng({ rng: seed as number });
      const first = [a.next(), a.next(), a.next()];
      const b = makeRng({ rng: 12345 });
      const again = [b.next(), b.next(), b.next()];
      return first.join(',') === again.join(',') ? true : `stream did not resume: ${first.join(',')} vs ${again.join(',')}`;
    },
  },

  // 8. A player id maps to exactly one body. The injection adds a second body carrying the same
  //     peerId — the duplicate-traveller defect a replayed join or a botched adopt leaves behind.
  {
    name: 'a player id maps to exactly one body',
    reads: ['src/sim/simLoop.ts'],
    good: () => ({ ...joined(5), dupe: false }),
    broken: (f) => ({ ...(f as object), dupe: true } as unknown as typeof f),
    test: (f) => {
      const { sim, dupe } = f as { sim: Simulation; dupe: boolean };
      if (dupe) {
        const id = sim.state.players['local'] as number;
        const me = sim.state.entities.get(id) as Entity;
        const copy = { ...me, id: 90001, player: me.player ? { ...me.player } : null } as Entity;
        sim.state.entities.set(copy.id, copy); // the injection: a second body for one player
      }
      const id = sim.state.players['local'];
      const bodies = [...sim.state.entities.values()].filter((e) => e.player?.peerId === 'local');
      if (bodies.length !== 1) return `${bodies.length} bodies carry peerId 'local'`;
      return id !== undefined && bodies[0]?.id === id ? true : 'the players map points at a body that is not ours';
    },
  },

  // 9. A queued input is played on the next tick, not deferred. The injection empties the player map,
  //    so no commanded walk can show — exactly the defect ("input silently dropped") this catches.
  {
    name: 'a queued input is played on the next tick',
    reads: ['src/sim/simLoop.ts', 'src/sim/inputQueue.ts'],
    good: () => joined(77),
    broken: (f) => {
      const { sim } = f as { sim: Simulation };
      sim.state.players = {}; // the injection: the traveller is gone, so the walk cannot register
      return { sim };
    },
    test: (f) => {
      const { sim } = f as { sim: Simulation };
      const id = sim.state.players['local'] as number;
      const me = sim.state.entities.get(id) as Entity;
      const startX = me.pos.x;
      const inp = emptyInput(1, 0); // yaw 0 faces +x
      inp.forward = 1;
      sim.enqueue({ type: 'input', playerId: 'local', input: inp });
      sim.step();
      const moved = (sim.state.entities.get(id) as Entity).pos.x - startX;
      return moved > 0 ? true : `walking forward moved the traveller ${moved.toFixed(4)} m`;
    },
  },

  // 10. An input snapshot carries every field the sim reads, so a half-built input is caught here.
  {
    name: 'an input snapshot is complete',
    reads: ['src/types/input.ts'],
    good: () => emptyInput(1, 0) as unknown as Record<string, unknown>,
    broken: (i) => {
      const copy = { ...(i as Record<string, unknown>) };
      delete copy.swingDir; // the injection: drop a field the sim reads
      return copy;
    },
    test: (i) => {
      const need = ['seq', 'forward', 'strafe', 'yaw', 'pitch', 'sprint', 'jump', 'jumpHeld', 'attack', 'swingDir', 'block', 'interact', 'grab', 'cast', 'prepare', 'useItem', 'dropItem', 'throwItem', 'throwHeld', 'pickUp', 'wear', 'choice', 'stow'];
      const missing = need.filter((k) => !(k in (i as object)));
      return missing.length === 0 ? true : `input is missing: ${missing.join(', ')}`;
    },
  },

  // 11. Two worlds built from one seed stay in lockstep, which is what lets a co-op host and guest
  //     agree. The injection walks one of them a tick further, so the fingerprints must part.
  {
    name: 'two worlds from one seed stay in lockstep',
    reads: ['src/sim/simLoop.ts', 'src/sim/simState.ts'],
    good: () => ({ seed: 31337, skew: 0 }),
    broken: (f) => ({ ...(f as { seed: number }), skew: 1 }),
    test: (f) => {
      const { seed, skew } = f as { seed: number; skew: number };
      const a = joined(seed);
      const b = joined(seed);
      walk(a.sim, 40);
      walk(b.sim, 40 + skew); // the injection: one world a tick ahead of the other
      return fingerprint(a.sim.state) === fingerprint(b.sim.state) ? true : 'two same-seed worlds diverged';
    },
  },

  // 12. A creature marked dead leaves the world at end of tick. The injection re-marks it alive
  //     between the test's kill and the sweep, which is exactly a sweep that fails to run.
  {
    name: 'dead creatures leave the world at end of tick',
    reads: ['src/sim/simLoop.ts'],
    good: () => {
      const { sim } = joined(2024);
      const me = sim.state.entities.get(sim.state.players['local'] as number) as Entity;
      const v = ctxOf(sim).spawn('villager', me.pos.x + 3, me.pos.y);
      return { sim, vid: v.id, resurrect: false };
    },
    broken: (f) => ({ ...(f as object), resurrect: true } as unknown as typeof f),
    test: (f) => {
      const { sim, vid, resurrect } = f as { sim: Simulation; vid: number; resurrect: boolean };
      const e = sim.state.entities.get(vid);
      if (e) e.dead = true;
      if (resurrect) {
        // The injection: the body carries a player record at sweep time, so the sweep spares it —
        // the same code path a real "dead creature survives" defect would take.
        const still = sim.state.entities.get(vid);
        if (still) still.player = { peerId: 'ghost', name: 'ghost' } as never;
      }
      sim.step();
      return sim.state.entities.has(vid) ? 'a body marked dead survived the tick' : true;
    },
  },

  // 13. A player body is NOT swept away when it falls: players respawn rather than vanish. The
  //     injection strips the player record at sweep time, which is the code path the sweep keys on.
  {
    name: 'a fallen player body stays in the world',
    reads: ['src/sim/simLoop.ts'],
    good: () => joined(303),
    broken: (f) => ({ ...(f as object), stripPlayer: true } as unknown as typeof f),
    test: (f) => {
      const { sim, stripPlayer } = f as { sim: Simulation; stripPlayer?: boolean };
      const id = sim.state.players['local'] as number;
      const me = sim.state.entities.get(id) as Entity;
      me.dead = true;
      if (stripPlayer) delete (me as { player?: unknown }).player;
      sim.step();
      return sim.state.entities.has(id) ? true : 'a fallen player was deleted from the world';
    },
  },
];

const failed = runTrials('simcheck', trials);
finish('simcheck');
if (failed > 0) process.exit(1);
