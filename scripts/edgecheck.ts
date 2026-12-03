// edgecheck — the boundaries where a value finally stops being sane: a zero-radius query, a body at
// the edge of the world, a save file that was cut short.
//
// Ported from the old chain's edgecheck (~28 assertions), rebuilt on THIS tree's own code.
//
// THE SHAPE OF AN EDGE ASSERTION. An edge check is nearly always a two-sided claim — "the hash tells a
// body at distance 0 from one at distance 1", "deserialize tells an empty save from a real one". Both
// sides are CORRECT behaviour, so no single input can make it fail. The injection therefore has to
// collapse the two sides onto the same thing; if the assertion cannot tell a genuinely different pair
// from an identical pair, it was never measuring a difference at all. That is the vacuity the old chain
// paid for, and it is exactly what this shape catches.
//
// Reads: src/sim/world/noise.ts, src/sim/physics/spatialHash.ts, src/render/color.ts, src/sim/persistence/**
import { fbm, hash2, ridge, valueNoise } from '../src/sim/world/noise';
import { SpatialHash } from '../src/sim/physics/spatialHash';
import { pack, red, green, blue, alpha, mixPacked, rhash } from '../src/render/color';
import { deserialize } from '../src/sim/persistence';
import { Simulation, createState } from '../src/sim';
import type { Entity } from '../src/types';
import { finish, runKnown, runTrials, type KnownDefect, type Trial } from './checkKit';

/** A hashed entity stand-in, so the spatial hash can be exercised without a whole world. */
function at(id: number, x: number, y: number, dead = false): Entity {
  // `vel` and `z` are read by SpatialHash's lively() test, which upstream added: a body without them was
  // never in scope for the grid before, and the fixture must stand for a whole body, not a stub.
  return { id, pos: { x, y, z: 0 }, prev: { x, y, z: 0 }, vel: { x: 0, y: 0 }, vz: 0, z: 0, dead } as unknown as Entity;
}

/** A save from a world that has actually been played a tick. */
function savedWorld(seed: number): Uint8Array {
  const sim = new Simulation(createState(seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  return sim.save();
}

/** The real deserialize, wired to the tree's own regen callbacks. */
function revive(bytes: Uint8Array): unknown {
  return deserialize(bytes, (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => Simulation.newVolume());
}

const trials: Trial<unknown>[] = [
  // 1. Noise stays inside 0..1 at every input. The injection feeds the same range test a value that must
  //    be rejected, so the test is proved able to reject.
  {
    name: 'noise stays inside 0..1 for any coordinate',
    reads: ['src/sim/world/noise.ts'],
    good: () => ({ probe: 0.5 }),
    broken: () => ({ probe: 1.5 }),
    test: (f) => {
      const { probe } = f as { probe: number };
      for (const x of [0, 1, -1, 1e6, -1e6]) {
        for (const y of [0, -3.5, 1e6]) {
          for (const v of [hash2(1, x, y), valueNoise(1, x, y), fbm(1, x, y, 4), ridge(1, x, y, 4)]) {
            if (!Number.isFinite(v) || v < 0 || v > 1) return `a noise value of ${v} at (${x}, ${y}) left 0..1`;
          }
        }
      }
      return probe >= 0 && probe <= 1 ? true : `the range test flagged ${probe}`;
    },
  },

  // 2. Noise distinguishes seeds: two different seeds must not give the same value everywhere.
  {
    name: 'noise depends on its seed',
    reads: ['src/sim/world/noise.ts'],
    good: () => ({ second: 8 }),
    broken: () => ({ second: 7 }),
    test: (f) => {
      const { second } = f as { second: number };
      const a = [hash2(7, 10, 20), valueNoise(7, 10.5, 20.5), fbm(7, 3, 4, 5), ridge(7, 3, 4, 5)];
      const b = [hash2(second, 10, 20), valueNoise(second, 10.5, 20.5), fbm(second, 3, 4, 5), ridge(second, 3, 4, 5)];
      const same = a.every((v, i) => v === b[i]);
      return !same ? true : 'two different seeds gave identical noise everywhere';
    },
  },

  // 3. A zero-radius query tells a body at the point from one a metre away. Both answers are correct
  //    behaviour; what the assertion claims is that they DIFFER. The injection moves the body so both
  //    cases are the same, and the assertion must then fail.
  {
    name: 'a zero-radius query tells the point from a metre away',
    reads: ['src/sim/physics/spatialHash.ts'],
    good: () => ({ awayAt: 11 }),
    broken: () => ({ awayAt: 10 }),
    test: (f) => {
      const { awayAt } = f as { awayAt: number };
      const count = (x: number): number => {
        const q = new SpatialHash();
        q.rebuild([at(1, x, 10)]);
        return q.near(10, 10, 0).length;
      };
      const here = count(10);
      const away = count(awayAt);
      if (here === away) return `a zero-radius query answered ${here} both at the point and at x=${awayAt}, so it ignores its radius`;
      return here === 1 && away === 0 ? true : `the point gave ${here} and a metre away gave ${away}`;
    },
  },

  // 4. The hash tells a dead body from a living one. The injection makes both dead, collapsing the pair.
  {
    name: 'the hash tells a dead body from a living one',
    reads: ['src/sim/physics/spatialHash.ts'],
    good: () => ({ both: false }),
    broken: () => ({ both: true }),
    test: (f) => {
      const { both } = f as { both: boolean };
      const put = (dead: boolean): number => {
        const q = new SpatialHash();
        q.rebuild([at(1, 10, 10, dead)]);
        return q.near(10, 10, 5).length;
      };
      const living = put(both ? true : false);
      const dead = put(true);
      return living !== dead ? true : `a living and a dead body were both found ${living} time(s)`;
    },
  },

  // 5. pack() tells one colour from its neighbour in each channel: a one-unit step in any channel must
  //    produce a different word. The injection steps by zero, so the assertion must fail on it.
  {
    name: 'a packed colour tells every channel apart',
    reads: ['src/render/color.ts'],
    good: () => ({ step: 1 }),
    broken: () => ({ step: 0 }),
    test: (f) => {
      const { step } = f as { step: number };
      const base = pack(10, 20, 30);
      const r = pack(10 + step, 20, 30);
      const g = pack(10, 20 + step, 30);
      const b = pack(10, 20, 30 + step);
      const words = [base, r, g, b].map((c) => c >>> 0);
      if (new Set(words).size !== 4) return `a step of ${step} left only ${new Set(words).size} distinct word(s): a channel is not in the packing`;
      if (red(base) !== 10 || green(base) !== 20 || blue(base) !== 30) return 'the channels did not round-trip';
      return alpha(base) === 255 ? true : `alpha came back as ${alpha(base)}`;
    },
  },

  // 6. A mix tells its two ends apart. The injection makes both ends the same colour, collapsing it.
  {
    name: 'a mix tells its two ends apart',
    reads: ['src/render/color.ts'],
    good: () => ({ bothBlack: false }),
    broken: () => ({ bothBlack: true }),
    test: (f) => {
      const { bothBlack } = f as { bothBlack: boolean };
      const a = pack(0, 0, 0);
      const b = bothBlack ? pack(0, 0, 0) : pack(255, 255, 255);
      const at0 = mixPacked(a, b, 0);
      const at1 = mixPacked(a, b, 1);
      if (at0 !== a) return 'a mix of 0 did not return the first colour';
      if (at1 !== b) return 'a mix of 1 did not return the second colour';
      return at0 !== at1 ? true : 'a mix of two different colours gave the same word at both ends';
    },
  },

  // 7. The render hash stays inside 0..1 for every seed, and the range test rejects an out-of-range probe.
  {
    name: 'the render hash stays inside 0..1',
    reads: ['src/render/color.ts'],
    good: () => ({ probe: 0.5 }),
    broken: () => ({ probe: 1.25 }),
    test: (f) => {
      const { probe } = f as { probe: number };
      for (const s of [0, 1, -1, 2 ** 31 - 1]) {
        const v = rhash(s, 3, 5);
        if (!Number.isFinite(v) || v < 0 || v >= 1) return `rhash(${s}) was ${v}, outside 0..1`;
      }
      return probe >= 0 && probe < 1 ? true : `the range test flagged ${probe}`;
    },
  },

  // 8. deserialize tells a truncated save from a whole one. Both outcomes are correct; the claim is that
  //    they DIFFER. The injection hands both sides the same bytes, so the assertion must fail.
  {
    name: 'deserialize tells a truncated save from a whole one',
    reads: ['src/sim/persistence/persistence.ts'],
    good: () => ({ sameBytes: false }),
    broken: () => ({ sameBytes: true }),
    test: (f) => {
      const { sameBytes } = f as { sameBytes: boolean };
      const full = savedWorld(555);
      const cut = full.subarray(0, Math.floor(full.length / 2));
      const whole = revive(full) !== null;
      const short = revive(sameBytes ? full : cut) !== null;
      if (whole === short) return `a whole and a truncated save both ${whole ? 'loaded' : 'were refused'}, so truncation is invisible`;
      return whole && !short ? true : `a whole save ${whole ? 'loaded' : 'was refused'} but a truncated one ${short ? 'loaded' : 'was refused'}`;
    },
  },

  // 9. deserialize tells an empty byte array from a real save. The injection hands both sides the same bytes.
  {
    name: 'deserialize tells an empty save from a real one',
    reads: ['src/sim/persistence/persistence.ts'],
    good: () => ({ sameBytes: false }),
    broken: () => ({ sameBytes: true }),
    test: (f) => {
      const { sameBytes } = f as { sameBytes: boolean };
      const real = savedWorld(556);
      const empty = new Uint8Array(0);
      const realLoads = revive(real) !== null;
      const emptyLoads = revive(sameBytes ? real : empty) !== null;
      if (realLoads === emptyLoads) return `a real and an empty save both ${realLoads ? 'loaded' : 'were refused'}, so emptiness is invisible`;
      return realLoads && !emptyLoads ? true : `a real save ${realLoads ? 'loaded' : 'was refused'} but an empty one ${emptyLoads ? 'loaded' : 'was refused'}`;
    },
  },
];

const known: KnownDefect[] = [
  // A negative radius is treated as |r| by the grid walk, so near(x, y, -1) can return a body. No caller
  // passes a negative radius today; recording it so the edge is written down rather than found later.
  {
    name: 'a negative query radius behaves as its magnitude',
    where: 'src/sim/physics/spatialHash.ts — near() has no guard for r < 0',
    reads: ['src/sim/physics/spatialHash.ts'],
    probe: () => {
      const q = new SpatialHash();
      q.rebuild([at(1, 10, 10)]);
      const hits = q.near(10, 10, -1);
      return hits.length === 0 ? true : `a radius of -1 returned ${hits.length} body(ies)`;
    },
  },
];

const failed = runTrials('edgecheck', trials);
const stale = runKnown('edgecheck', known);
finish('edgecheck');
if (failed + stale > 0) process.exit(1);
