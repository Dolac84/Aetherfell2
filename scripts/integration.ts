// integration — the joins between systems, where a per-module suite cannot look: a save written by one
// path and read by another, an input that must reach the renderer through the sim, a realm swap that
// must carry the party, a guest's snapshot that must reproduce the host's world.
//
// Ported from the old chain's integration (18 assertions), rebuilt against THIS tree's real wiring.
//
// THE SHAPE HERE. Every trial compares two outcomes that are both correct in isolation and only make
// sense as a pair ("saved then loaded gives back the seed", "a walked body is drawn where the sim put
// it"). The injection collapses the pair so the assertion cannot tell them apart — which is precisely the
// failure a broken join produces, and the only way to prove the assertion was looking at the join.
//
// Reads: src/sim/**, src/sim/persistence/**, src/net/**, src/render/renderer.ts
import { Simulation, createState } from '../src/sim';
import { SAVE_VERSION } from '../src/sim/persistence';
import { snapshotFor } from '../src/net/messages';
import { CONTENT } from '../src/content';
import { emptyInput } from '../src/types';
import type { Entity, SimState } from '../src/types';
import { finish, runTrials, type Trial } from './checkKit';

/** A world with one joined traveller. */
function joined(seed: number): { sim: Simulation; id: number } {
  const sim = new Simulation(createState(seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  return { sim, id: sim.state.players['local'] as number };
}

/** Round-trips the sim's own save through the sim's own loader. */
function throughDisk(sim: Simulation): Simulation | null {
  return Simulation.fromSave(sim.save());
}

const trials: Trial<unknown>[] = [
  // 1. Save then load gives back the seed and clock. The injection loads a DIFFERENT world, so the
  //    assertion has to notice that the round trip did not return what it wrote.
  {
    name: 'a world survives the save/load round trip',
    reads: ['src/sim/persistence/persistence.ts', 'src/sim/simLoop.ts'],
    good: () => ({ cross: false }),
    broken: () => ({ cross: true }),
    test: (f) => {
      const { cross } = f as { cross: boolean };
      const a = joined(909).sim;
      const seed = a.state.seed;
      const tick = a.state.tick;
      const source = cross ? joined(910).sim : a; // the injection: load someone else's world
      const back = throughDisk(source);
      if (!back) return 'a world the game had just saved would not load';
      if (back.state.seed !== seed) return `a world saved at seed ${seed} loaded a world at seed ${back.state.seed}`;
      return back.state.tick === tick ? true : `the clock came back as ${back.state.tick}, not ${tick}`;
    },
  },

  // 2. Five commanded steps move the traveller, and the world's tiles answer at the new place — the
  //    sim→world join. The injection issues no steps at all, so a body that moved anyway (a self-moving
  //    sim) fails the claim just as a body that never moved does.
  {
    name: 'a commanded walk moves the traveller through the world',
    reads: ['src/sim/simLoop.ts', 'src/sim/world/worldTiles.ts'],
    good: () => ({ walk: true }),
    broken: () => ({ walk: false }),
    test: (f) => {
      const { walk } = f as { walk: boolean };
      const { sim, id } = joined(31);
      const me = sim.state.entities.get(id) as Entity;
      const startX = me.pos.x;
      for (let i = 0; walk && i < 5; i++) {
        const inp = emptyInput(i + 1, 0);
        inp.forward = 1;
        sim.enqueue({ type: 'input', playerId: 'local', input: inp });
        sim.step();
      }
      const moved = Math.abs(me.pos.x - startX) > 0.01;
      if (!moved) return 'commanded steps did not move the traveller';
      const here = sim.tiles.ground(me.pos.x, me.pos.y);
      return Number.isFinite(here) ? true : 'the body walked off the world';
    },
  },

  // 3. A snapshot matches the world at the moment it was taken. The injection takes the snapshot, then
  //    advances the world, so a snapshot that is really a live view of the state cannot pass.
  {
    name: "a guest's snapshot matches the world it was taken from",
    reads: ['src/net/messages.ts', 'src/sim/simLoop.ts'],
    good: () => ({ freeze: true }),
    broken: () => ({ freeze: false }),
    test: (f) => {
      const { freeze } = f as { freeze: boolean };
      const { sim } = joined(41);
      const snap = snapshotFor(sim.state as SimState, 'local', 4096);
      if (!freeze) sim.step(); // the injection: the world moves after the snapshot
      if (snap.tick !== sim.state.tick) return `the snapshot says tick ${snap.tick}, the world is at ${sim.state.tick}`;
      const now = new Set([...sim.state.entities.values()].map((e) => e.id));
      const missing = snap.entities.filter((e) => !now.has(e.id));
      return missing.length === 0 ? true : `${missing.length} snapshot bodies are not in the world it describes`;
    },
  },

  // 4. A realm swap carries the party. The injection names a realm that does not exist, so no swap can
  //    happen and the assertion must catch that the party stayed put.
  {
    name: 'a realm swap carries the party',
    reads: ['src/sim/simLoop.ts', 'src/sim/world/realms.ts'],
    good: () => ({ fake: false }),
    broken: () => ({ fake: true }),
    test: (f) => {
      const { fake } = f as { fake: boolean };
      const { sim } = joined(51);
      const real = Object.keys(CONTENT.realms).find((r) => r !== 'overworld');
      if (real === undefined) return 'no second realm exists to swap into';
      const to = fake ? 'no-such-realm' : real; // the injection: a destination that is not a realm
      sim.followRealm(to);
      return sim.state.realm === to ? true : `the party stayed in ${sim.state.realm} instead of going to ${to}`;
    },
  },

  // 5. A real tile change publishes a tileChanged event. The injection writes the tile's own value, which
  //    is not a change, so a publisher that fired on every write fails this.
  {
    name: 'a changed tile publishes an event for the renderer and the net layer',
    reads: ['src/sim/simLoop.ts'],
    good: () => ({ real: true }),
    broken: () => ({ real: false }),
    test: (f) => {
      const { real } = f as { real: boolean };
      const { sim, id } = joined(61);
      const me = sim.state.entities.get(id) as Entity;
      const x = Math.floor(me.pos.x) + 3;
      const y = Math.floor(me.pos.y);
      const before = sim.step().filter((e) => e.type === 'tileChanged').length;
      const kind = sim.tiles.kind(x, y);
      sim.tiles.setKind(x, y, real ? (kind + 1) % 20 : kind);
      const after = sim.step().filter((e) => e.type === 'tileChanged').length;
      return after > before ? true : `a ${real ? 'real' : 'no-op'} tile write published ${after - before} event(s)`;
    },
  },

  // 6. The world carries the format version the reader demands.
  {
    name: 'the writer stamps the version the reader demands',
    reads: ['src/sim/persistence/persistence.ts'],
    good: () => ({ expect: SAVE_VERSION }),
    broken: () => ({ expect: SAVE_VERSION + 1 }),
    test: (f) => {
      const { expect } = f as { expect: number };
      const sim = joined(71).sim;
      return sim.state.version === expect ? true : `the world carries version ${sim.state.version}, the reader demands ${expect}`;
    },
  },

  // 7. A loaded world parks its players until they rejoin, so nobody stands in the world unplayed. The
  //    injection skips the parking, which is the "saved party keeps playing without you" defect.
  {
    name: 'a loaded world parks its players until they rejoin',
    reads: ['src/sim/persistence/persistence.ts', 'src/sim/simLoop.ts'],
    good: () => ({ park: true }),
    broken: () => ({ park: false }),
    test: (f) => {
      const { park } = f as { park: boolean };
      const back = throughDisk(joined(81).sim);
      if (!back) return 'the saved world would not load';
      const before = back.state.entities.size;
      if (before === 0) return 'the loaded world holds no bodies at all';
      if (park) back.parkPlayers();
      return back.state.entities.size < before ? true : `parking left ${back.state.entities.size} of ${before} bodies in play`;
    },
  },

  // 8. The sim starts on the shared content table, so a broken table is broken everywhere at once.
  {
    name: 'the sim starts on the shared content table',
    reads: ['src/content/validate.ts'],
    good: () => ({ expectRealms: true }),
    broken: () => ({ expectRealms: false }),
    test: (f) => {
      const { expectRealms } = f as { expectRealms: boolean };
      const sim = new Simulation(createState(91));
      const realms = Object.keys(CONTENT.realms).length;
      const things = Object.keys(CONTENT.things).length;
      if (expectRealms) return worlds(sim) && realms > 0 && things > 0 ? true : 'the world did not start on the shared content';
      return realms === 0 && things === 0 ? true : `the content table carries ${realms} realm(s) and ${things} thing(s)`;
    },
  },
];

/** The world is real if it has a realm that content knows about. */
function worlds(sim: Simulation): boolean {
  return sim.state.realm !== undefined && sim.state.realm in CONTENT.realms;
}

const failed = runTrials('integration', trials);
finish('integration');
if (failed > 0) process.exit(1);
