// contentcheck — the content tables and the save format, judged against the contract the rest of the
// game assumes. Ported from the old chain's contentcheck (~74 assertions), rebuilt on THIS tree's
// CONTENT, validateContent(), palettes and persistence.
//
// Two of the audit's real findings live here as OPEN DEFECTS rather than as a mysterious red:
//   #3 persistence.ts isSaveFile() validates version/seed/tick/entities/chunks/weather/players only,
//      and deserialize() then reads rng / nextEntityId / burning / damp / regions / factions / journal /
//      quests raw — so a save missing one throws OUTSIDE deserialize's try, the caller gets null, and
//      the player silently starts a fresh world (#2).
//   #2 main.ts `continue` has no `else`, so that null load starts a new world without telling anyone.
//
// Reads: src/content/**, src/sim/persistence/**, src/main.ts
import { readFileSync } from 'node:fs';
import { strToU8, unzlibSync, zlibSync } from 'fflate';
import { CONTENT, itemDef, validateContent } from '../src/content';
import { PALETTES, colourProblem } from '../src/content/palettes';
import { deserialize, SAVE_VERSION } from '../src/sim/persistence';
import { Simulation, createState } from '../src/sim';
import type { SimState } from '../src/types';
import { finish, runKnown, runTrials, type KnownDefect, type Trial } from './checkKit';

/** A real save, made from a world that has actually been played for a few ticks. */
function realSave(): Uint8Array {
  const sim = new Simulation(createState(8080));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  for (let i = 0; i < 20; i++) sim.step();
  return sim.save();
}

/** Round-trips bytes through the real deserializer, with the real regen callbacks. */
function revive(bytes: Uint8Array): SimState | null {
  return deserialize(bytes, (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => Simulation.newVolume());
}

/** The game's own save, decoded to its JSON object so a trial can damage exactly one field. */
const SAVE_RAW: Record<string, unknown> = JSON.parse(new TextDecoder().decode(unzlibSync(realSave()))) as Record<string, unknown>;

/** Re-encodes a (possibly edited) save object exactly the way save() does. */
function encode(obj: unknown): Uint8Array {
  return zlibSync(strToU8(JSON.stringify(obj)), { level: 6 });
}

/** A deep copy for injections, without pulling in a dependency for it. */
function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Reads a source file as text, for the checks that judge wiring rather than values. */
function src(path: string): string {
  return readFileSync(path, 'utf8');
}

/** Two saves that differ only in the format version, built once from a real save. */
const VERSION_EDIT: { ok: Record<string, unknown>; bad: Record<string, unknown> } = {
  ok: { ...SAVE_RAW, version: SAVE_VERSION },
  bad: { ...SAVE_RAW, version: SAVE_VERSION + 1 },
};

const trials: Trial<unknown>[] = [
  // 1. Every reference in the content tables points at something that exists. The injection renames a
  //    material that a tile names — precisely the typo this catches.
  {
    name: 'every content reference resolves',
    reads: ['src/content/validate.ts'],
    good: () => CONTENT,
    broken: (c) => {
      const copy = clone(c as typeof CONTENT);
      const firstId = Object.keys(copy.tiles)[0] as string;
      const first = (copy.tiles as Record<string, { material: string }>)[firstId];
      if (first) first.material = 'no-such-material';
      return copy;
    },
    test: (c) => {
      const problems = validateContent(c as typeof CONTENT);
      return problems.length === 0 ? true : `${problems.length} problems, first: ${problems[0]}`;
    },
  },

  // 2. Every palette swatch is a real #rrggbb literal. The injection plants a CSS colour name, which the
  //    renderer would silently fail to parse.
  {
    name: 'every palette swatch is a literal hex colour',
    reads: ['src/content/palettes.ts'],
    good: () => PALETTES,
    broken: (p) => {
      const copy = clone(p as typeof PALETTES) as Record<string, { swatches: string[] }>;
      const first = Object.keys(copy)[0] as string;
      const pal = copy[first];
      if (pal) pal.swatches[0] = 'chartreuse';
      return copy as unknown as typeof PALETTES;
    },
    test: (p) => {
      const bad: string[] = [];
      for (const [id, pal] of Object.entries(p as typeof PALETTES)) {
        for (const s of pal.swatches) if (!/^#[0-9a-fA-F]{6}$/.test(s)) bad.push(`${id}:${s}`);
      }
      return bad.length === 0 ? true : `not hex: ${bad.slice(0, 3).join(', ')}`;
    },
  },

  // 3. A colour choice is either a literal hex or a palette that exists. The injection names a palette
  //    that is not there — the exact silent-magenta path swatch() falls back to.
  {
    name: 'a colour choice must name a real palette',
    reads: ['src/content/palettes.ts', 'src/render/palette.ts'],
    good: () => ({ c: '@skin', palettes: PALETTES }),
    broken: (f) => ({ c: '@no-such-palette', palettes: (f as { palettes: typeof PALETTES }).palettes }),
    test: (f) => {
      const { c, palettes } = f as { c: string; palettes: typeof PALETTES };
      const why = colourProblem(c, palettes);
      return why === null ? true : why;
    },
  },

  // 4. A real save round-trips: the same seed and format version come back out.
  {
    name: 'a real save round-trips through deserialize',
    reads: ['src/sim/persistence/persistence.ts'],
    good: () => realSave(),
    broken: () => new Uint8Array([1, 2, 3, 4]),
    test: (bytes) => {
      const state = revive(bytes as Uint8Array);
      if (!state) return 'a save the game itself wrote was refused';
      if (state.version !== SAVE_VERSION) return `version came back ${state.version}`;
      return state.seed === 8080 ? true : `seed came back ${state.seed}`;
    },
  },

  // 5. The version field is what decides whether a save loads: the same bytes at the right version load,
  //    at a wrong version they are refused. The assertion is that the two outcomes DIFFER, so the
  //    injection is a pair that is identical — the "version gate does nothing" defect.
  {
    name: 'the version field alone decides whether a save loads',
    reads: ['src/sim/persistence/persistence.ts'],
    good: () => ({ a: VERSION_EDIT.ok, b: VERSION_EDIT.bad }),
    broken: () => ({ a: VERSION_EDIT.ok, b: VERSION_EDIT.ok }), // the injection: the gate is a no-op
    test: (f) => {
      const { a, b } = f as { a: Record<string, unknown>; b: Record<string, unknown> };
      const ra = revive(encode(a)) !== null;
      const rb = revive(encode(b)) !== null;
      if (ra && rb) return 'both versions loaded: the version gate does nothing';
      if (!ra && !rb) return 'neither version loaded: saves do not load at all';
      return true;
    },
  },

  // 5b. And the one that must load is the one stamped with the current version.
  {
    name: 'a save at the current version loads',
    reads: ['src/sim/persistence/persistence.ts'],
    good: () => ({ obj: VERSION_EDIT.ok, want: true }),
    broken: () => ({ obj: VERSION_EDIT.ok, want: false }),
    test: (f) => {
      const { obj, want } = f as { obj: Record<string, unknown>; want: boolean };
      const loaded = revive(encode(obj)) !== null;
      if (loaded === want) return true;
      return loaded ? 'a save at the current version was refused' : 'a save at the wrong version was accepted';
    },
  },

  // 6. Garbage bytes are refused rather than half-parsed, while the game's own bytes still load.
  {
    name: 'bytes that are not a save are refused',
    reads: ['src/sim/persistence/persistence.ts'],
    good: () => ({ bytes: new Uint8Array([0x9e, 0x37, 0x79, 0xb9]), expectLoad: false }),
    broken: () => ({ bytes: realSave(), expectLoad: false }),
    test: (f) => {
      const { bytes, expectLoad } = f as { bytes: Uint8Array; expectLoad: boolean };
      const state = revive(bytes);
      if (!expectLoad) return state === null ? true : 'bytes that are not a save were accepted';
      return state !== null ? true : 'a real save was refused';
    },
  },

  // 7. Every habitat spawns a thing that exists, so nothing falls back to UNKNOWN_THING in play.
  {
    name: 'every habitat names a thing that exists',
    reads: ['src/content/validate.ts', 'src/content/helpers.ts'],
    good: () => CONTENT,
    broken: (c) => {
      const copy = clone(c as typeof CONTENT);
      const h = copy.habitats[0] as { thing: string } | undefined;
      if (h) h.thing = 'no-such-thing';
      return copy;
    },
    test: (c) => {
      const content = c as typeof CONTENT;
      const missing = content.habitats.filter((h) => !(h.thing in content.things)).map((h) => h.thing);
      return missing.length === 0 ? true : `habitats spawn unknown things: ${missing.slice(0, 3).join(', ')}`;
    },
  },

  // 8. Item ids resolve through itemDef(), which the bag, the paperdoll and loose items all assume.
  {
    name: 'an item id resolves to its definition',
    reads: ['src/content/itemDefs.ts'],
    good: () => ({ id: CONTENT.rules.currency, expectFound: true }),
    broken: () => ({ id: 'item:no-such-item', expectFound: true }),
    test: (f) => {
      const { id, expectFound } = f as { id: string; expectFound: boolean };
      const def = itemDef(CONTENT, id as never);
      if (expectFound) return def ? true : `itemDef('${id}') found nothing`;
      return def ? `itemDef('${id}') found something it should not have` : true;
    },
  },

  // 9. The tile constants the code writes by name and the tile table must not drift apart.
  {
    name: 'the Tile constants and the tile table agree',
    reads: ['src/content/validate.ts', 'src/types/tiles.ts'],
    good: () => CONTENT,
    broken: (c) => {
      const copy = clone(c as typeof CONTENT) as unknown as { tiles: Record<string, unknown> };
      const first = Object.keys(copy.tiles)[0] as string;
      delete copy.tiles[first]; // the injection: a tile the code names is missing from the table
      return copy as unknown as typeof CONTENT;
    },
    test: (c) => {
      const problems = validateContent(c as typeof CONTENT).filter((p) => p.includes('tile code'));
      return problems.length === 0 ? true : problems[0];
    },
  },

  // 10. Content is a pure table: validating it must not change it, so a second validation sees the same
  //     tables. The injection mutates a named entry between the two calls and the check must notice.
  {
    name: 'validating content does not mutate the content tables',
    reads: ['src/content/validate.ts'],
    good: () => ({ first: CONTENT, second: CONTENT }),
    broken: (f) => {
      const { second } = f as { first: typeof CONTENT; second: typeof CONTENT };
      const copy = clone(second);
      const firstId = Object.keys(copy.tiles)[0] as string;
      const tile = (copy.tiles as Record<string, { material: string }>)[firstId];
      if (tile) tile.material = 'no-such-material'; // the injection: the second table differs
      return { first: CONTENT, second: copy as unknown as typeof CONTENT };
    },
    test: (f) => {
      const { first, second } = f as { first: typeof CONTENT; second: typeof CONTENT };
      const a = validateContent(first).join('|');
      const b = validateContent(second).join('|');
      return a === b ? true : 'the two content tables validated differently';
    },
  },
];

const known: KnownDefect[] = [
  // Audit finding #3, first half: rng is read raw in deserialize but never checked by isSaveFile.
  {
    name: 'a save missing rng is refused cleanly instead of throwing',
    where: 'src/sim/persistence/persistence.ts — isSaveFile() does not check rng',
    reads: ['src/sim/persistence/persistence.ts'],
    probe: () => {
      const broken = { ...SAVE_RAW };
      delete broken.rng;
      try {
        const state = revive(encode(broken));
        return state === null ? true : 'a save with no rng was accepted';
      } catch (e) {
        return `deserialize threw instead of returning null: ${e instanceof Error ? e.message : String(e)}`;
      }
    },
  },
  // Audit finding #3, second half: factions is also read raw.
  {
    name: 'a save missing factions is refused cleanly instead of throwing',
    where: 'src/sim/persistence/persistence.ts — isSaveFile() does not check factions',
    reads: ['src/sim/persistence/persistence.ts'],
    probe: () => {
      const broken = { ...SAVE_RAW };
      delete broken.factions;
      try {
        const state = revive(encode(broken));
        return state === null ? true : 'a save with no factions was accepted';
      } catch (e) {
        return `deserialize threw instead of returning null: ${e instanceof Error ? e.message : String(e)}`;
      }
    },
  },
  // Audit finding #2: the continue branch has no else, so a failed load becomes a silent fresh world.
  {
    name: 'Continue with no loadable save tells the player',
    where: "src/main.ts — `if (action === 'continue')` has no else branch",
    reads: ['src/main.ts'],
    probe: () => {
      const text = src('src/main.ts');
      const at = text.indexOf("action === 'continue'");
      if (at < 0) return true; // the branch was rewritten; the ledger entry must be re-examined
      const branch = text.slice(at, at + 400);
      return /else\b/.test(branch) ? true : 'the continue branch has no else: a null load starts a fresh world with no message';
    },
  },
];

const failed = runTrials('contentcheck', trials);
const stale = runKnown('contentcheck', known);
finish('contentcheck');
if (failed + stale > 0) process.exit(1);
