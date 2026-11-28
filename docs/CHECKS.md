# The check chain (harnesses that prove they can fail)

Two sets of checks run in CI. The `*Smoke.ts` suites carry the project's existing headless checks
(`npm run check:sim`, `node scripts/check.mjs all`). This document covers the second set — the
assertion-backed chain — which is held to one rule the smoke suites are not:

> **A check that cannot be made to fail is not evidence.**

## The rule, and why it exists

Every assertion here carries an injection: a deliberately broken input that must make the same
assertion fail on exactly its own defect. An assertion that passes on good input *and* on the injected
defect is reported **VACUOUS** and fails the suite.

This is not decoration. A frame-scanning assertion in the older chain counted violet pixels, read zero,
and went green — while the bug it was written for sat in the tree, because "no violet anywhere" is also
what a correct frame with no violet object looks like. The working version counted the **cause** (was the
thing drawn where the projection maths says it must be?) instead of a colour.

Two consequences run through every file:

- **Count causes, not colours.** Assert on a rect the projection produced, a count the code itself
  computed, a field the code itself read — never on "the pixels that happen to be purple".
- **Masks come from geometry.** Where a check needs "the pixels this thing occupies", the mask is cut
  from `project()`/`toScreen()` output, never from a colour predicate that can coincide with the
  content's own palette.

## The suites

| Suite | What it judges |
|---|---|
| `simcheck` | Fixed-step replay from a seed, tick isolation, guest foresight touching only our traveller, the spatial hash, dead-body sweeping |
| `contentcheck` | Content validation, palettes, save round-trip, version gate, and the save-validation defects recorded below |
| `rendercheck` | Projection maths, geometric masks, the sprite assembler, palette drift, billboard gathering |
| `threecheck` | Whether three.js is in the tree at all, and the renderer-lifetime contract that applies to the one it has |
| `nettest` | The co-op wire: every guard that inspects a peer's message, proved by running the assertion against a weakened mutant of the guard |
| `edgecheck` | Two-sided boundary claims — "the hash tells a dead body from a living one", "deserialize tells a truncated save from a whole one" |
| `integration` | The joins: save→load, sim→world, host→guest snapshot, realm swap, event publication |
| `anycheck` | No `any`, no `@ts-ignore`, no `eval`, no wall clock or `Math.random` in `sim/`, the strict tsconfig flags |
| `importcheck` | Every relative import resolves, the page's entry point exists, the module graph is connected, and `docs/CODE-MAP.md` is true |
| `accept.mjs` | The real bundle in a real browser at a **pinned page viewport**, judged on a real screenshot |

Run them all with `node scripts/check.mjs chain`, or one with `node scripts/check.mjs simcheck`.

### The viewport, in `accept.mjs`

`--window-size` sets the OS window, not the page. With a browser chrome, a "1280×760" window hands the
page about 1256×628, and every frame diff taken against it is measured at the wrong size without saying
so. `accept.mjs` pins the page viewport and then **reads `innerWidth`/`innerHeight` back**, failing if
they are not exactly what was asked for. The frame itself is judged by counting distinct colours in a
real screenshot, because a blank screen is the one failure a colour scan cannot see.

## Open defects the chain reports

These are real product defects. The chain reports them by name and location, and **fails if they stop
reproducing** — a stale entry means the bug was fixed and the ledger needs trimming.

| Finding | Reported by | Where |
|---|---|---|
| A save missing `rng` or `factions` is accepted instead of refused | `contentcheck` | `src/sim/persistence/persistence.ts` — `isSaveFile()` checks seven fields, `deserialize()` reads nine more raw |
| Continue with no loadable save starts a fresh world silently | `contentcheck` | `src/main.ts` — the `'continue'` branch has no `else` |
| `docs/CODE-MAP.md` is missing entries for 27 source files | `importcheck` | `docs/CODE-MAP.md` — `node scripts/codemap.mjs --check` exits 1, which is why CI was red |
| A negative query radius behaves as its magnitude | `edgecheck` | `src/sim/physics/spatialHash.ts` — `near()` has no guard for `r < 0` |

## mergecheck

`node scripts/mergecheck.mjs <mode>`:

- `--baseline` writes `scripts/chain.lock.json`: for each harness, the source files it declares it reads
  (`Trial.reads`) and a hash of each one.
- `--check` fails when a harness reads source that moved since the lock was cut, unless the harness
  itself changed (which means it was re-run against the new source).
- `--merge <ref>` performs a **real three-way merge in a scratch worktree** and fails when a harness ends
  up below the larger parent's assertion count, or when an assertion sheet vanishes with no deletion.
- `--self-test` and `--stale-test` prove both halves by planting the defect: a dropped assertion, and a
  source file moved under an unrefreshed harness. Both must be caught.

The freshness half exists because of a specific historical failure: an assertion branch was written
against a pre-sprite tree, the sprite branch merged first, and the assertion then measured the wrong
pixels while still passing. Hashing what a harness reads is how that is caught now.

## Adding a check

1. Build the good input **and** the broken one, and make sure the assertion fails on the broken one.
   If it cannot be made to fail, the check is not measuring anything — say so instead of shipping it.
2. Declare `reads:` with the source files the assertion depends on, so `mergecheck` can watch them.
3. If it documents a real defect, add a `KnownDefect` with its `where` rather than leaving a red suite.
4. Run `node scripts/mergecheck.mjs --baseline` and commit the refreshed lock.
