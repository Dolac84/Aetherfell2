# No Grave but the Road: read this first (keep it short; every thread loads it)

**Game:** first-person co-op sandbox RPG to play with friends. Ultima Underworld + Daggerfall feel: a vast procedural
living world, dark ruins and an underworld, improvised plans, emergent chaos. Retro look: **sprites and procedural
textures. Never polygon models** (a held item gets perspective by transforming its sprite). Technically ambitious
and robust beats flashy; no one-off solutions.

**The first law:** few global systems over shared types, so anything can affect anything.
Tiles, 3D cells and creatures are all "matter" (`ctx.matter`); every harm/heat/wet/shove is an **effect** on one
queue; spaces are **realms** (data); content is **data in a table per type**, read by generic systems that check
traits, never ids. No theme packs, no per-feature special cases. Free to change old things to fit; old saves/seeds may break.

**The player test:** every addition must be something a player **meets** (sees, hears or reads in the world), can **act**
on, and that **ripples** as widely as it can, for the sake of interesting emergent gameplay: players mixing systems to
make plans, problems and stories nobody scripted. Before building, go through every system in the game and tie it into
each one where that gives the player a real choice or an unexpected moment, both ways. A link that changes nothing about
how anyone plays doesn't count. Two is the bare minimum, not the goal. Tune it against what's already there in the same
change, so the game stays one cohesive whole. It needs a smoke check showing that a player standing there would see it
happen. A rumour or label that promises what the world never shows is a bug. Don't build anything that fails this; make it
real or remove it.

**Depth over breadth, always (Sock):** depth means tying into what is already there and making the loop better, never
adding features. A few things done extremely well beat many half-done ones; what can't justify itself in play gets cut.

**Values over examples (Sock):**
- An example in any doc, brief or note only illustrates a principle. Never treat it as the task, a list or a spec;
  work from the principle and the existing systems.
- Immersion comes from simulation, not graphics (they are low-fi retro pixels): things must really act and react,
  visibly, through the shared systems.
- No fake features: no stand-ins, abstract notes or pretend interactions. A background system the player can't see,
  join or change is unfinished. If something can only be faked cheaply, say so and ask first.

## Strict rules (for me)
1. Do exactly what was asked, at the detail asked. Light way over heavy way. No bonus features, no new subsystems.
   Unsure -> one short question first.
2. Before adding code, find the existing system/type. Extend data, not code. Needs a new system -> say so, get approval.
3. Read only: this file + the ONE area doc below. Find files with `grep -i <word> docs/CODE-MAP.md` (don't read it whole;
   it is generated and git-ignored: missing -> `npm run codemap`; never edit or commit it), then grep code and read only the lines you need.
   Never read whole big files or whole data tables.
4. One purpose per file, first line a `//` comment saying its purpose (CODE-MAP copies it). ~300 lines is a
   reading-efficiency guideline, not a hard limit: split a big file only when that cuts what future work has to read.
5. Keep this file and `docs/ARCHITECTURE.md` short. Changed an area -> update its doc in a few lines.
6. Check with `npm run check <area>` (tsc + that area's checks, failures only; also refreshes CODE-MAP). It skips checks whose code
   already passed here or on GitHub, so run it as often as it helps. Full run is CI's.
7. Several threads share this folder: stay in your area. Two threads at most; one task per thread.
8. Open a PR; CI runs the full check, boots the built game in a browser (a shader that won't build fails it) and builds `play.html` on merge (`docs/PIPELINE.md`). Never rebuild or commit `play.html`.
9. Finish with a short plain-language report (what you can now do in the game), not jargon.
10. A new feature that exposes a design flaw: fix the shared system properly, don't patch around it.

## Cheap habits (measured: half the cost is history loaded again after an hour's pause, a third re-reading it every call)
- Never wait inside a thread or come back to an old one for a small thing: a fresh thread costs less than waking a long one.
- Look at the game with `npm run look <sheet.png> <steps>` (cheats, keys, turns, pictures on one sheet; steps at the top of
  `scripts/look.mjs`), never a browser script of your own. If it lacks a step, add the step there.
- Fewest turns: put independent calls in one message, chain shell steps with `&&`, plan all edits then make them together.
- Short output: `grep -n`, `sed -n 'a,bp'`, `| tail -20`. Never print whole files, logs or diffs. Don't re-read to verify.
- One ask per thread; an unrelated ask is a new thread (a long thread re-reads all its history every turn).
- After the PR: no `subscribe_pr_activity`, no polling checks. Auto-merge does the rest; post the report and end the thread.

## Hard code rules
GPU renderer only (Classic is gone: never add, fix or keep parity for it). Comments: only for a non-obvious why/gotcha,
one short line; no banner or narrating comments; never strip existing ones in bulk; in shaders never put code on a comment line.
Strict TS, no `any`. Flow `input -> sim (20 Hz fixed, Commands) -> render (read-only)`; audio/net react to events.
`sim/*` folders never import each other (only `simLoop.ts` wires them). One entry `src/main.ts`. Determinism: `ctx.rng`,
never `Math.random()`/clock in sim. `SimState` is plain data. All art/audio generated at runtime. New mechanic = a check in
`scripts/*Smoke.ts` on ground *and* on a 3D cell. Content variety touches only `src/content/`.

## Area docs (read the one you need) and its check
| Working on | Doc | `npm run check ...` |
| --- | --- | --- |
| shared systems, layers, tick order, anti-drift checklist | `docs/ARCHITECTURE.md` | `all` |
| definition tables, thing traits, recipes for adding content | `docs/CONTENT.md` | `content` |
| terrain, water, roads, places, cities | `docs/WORLD.md` | `world` |
| 3D layer, buildings, realms, underworld, airship | `docs/REALMS.md` | `realms` |
| effects, melee, magic, armour | `docs/COMBAT.md` | `combat` |
| player, skills, creatures, social, saves, cheats | `docs/RPG.md` | `rpg` |
| drawing (sky/clouds: `RENDER-SKY.md`, sprites/held item: `RENDER-SPRITES.md`, GPU passes: `GPU-RENDER.md`) | `docs/RENDER.md` | `render` |
| boats, the sea, harbours, fish, sea beasts | `docs/SEA.md` | `realms` |
| HUD, windows, input, settings | `docs/UI.md` | `ui` (tsc only) |
| sound and music | `docs/AUDIO.md` | `audio` |
| co-op networking | `docs/MULTIPLAYER.md` | `multiplayer` |
| realms run on different machines (one runner per realm) | `docs/AUTHORITY.md` | `multiplayer` |
One script also works: `npm run check gearSmoke`. Changed art, animation, an effect or a sound: `npm run judge <name>` (`docs/PIPELINE.md`) measures it; never judge it by eye. Packages install themselves on the first check.

## Ship it (same every thread, no exploring)
1. `npm run check <area>` green -> write the PR text to a file (the two attribution lines + 2-4 plain lines) ->
   `TRAILER="<commit closing lines>" npm run ship "<what changed>" <file>`: takes in main, commits, pushes, opens or updates the PR, assigns, auto-merges.
2. Post the final report and end. A PR that did not merge: `npm run why <number>` says why in a few lines. Never watch CI; if creating the PR auto-subscribed you, call `unsubscribe_pr_activity` at once; the coordinator reports the merge.

Sock: plain experience-first language, no jargon. Sock has no Node.js and plays the single-file `play.html`.
