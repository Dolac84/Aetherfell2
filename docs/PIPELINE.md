# Pipeline (CI does the heavy checks)
- **Pull request** -> `check` workflow. `plan` (`scripts/plan.mjs`) bundles every `*Smoke.ts` and leaves out each whose bundled code already
  passed; the rest are shared over up to 8 machines (`sim 1..8`, evened out by how long each took last time). `types` = tsc + the
  `play.html` build; `boot` and `judge` (below) run when what they look at changed. The required `check` job passes only when all that were planned do.
  - Passes live on the `checks` branch (`passed.txt`: fingerprint, check, day, seconds; kept 14 days), read by `npm run check` too.
  - Content tables a check cannot reach are cut from its bundle (`scripts/prune.mjs`), so tuning a picture's numbers does not run the village checks.
    A table is only cut when its name is written nowhere else in the bundle: never read `CONTENT` by a made-up key.
  - A check must depend only on the code it bundles: one that reads a file as it runs would be skipped wrongly.
- **Every night** -> the same workflow runs everything on main, uncut, whatever passed before; a failure opens an issue.
  Its browser start opens a new world each night (pull requests always the same one); a failure names it: `SEED=<n> npm run check:boot`.
  By hand: Actions -> check -> Run workflow, or `npm run check all -- --fresh --whole`.
- The tools (`CLAUDE.md` says when to use each): `read` (`codeLines.mjs`), `try` (`tryKit.ts` is what a script finds ready; `before` = a second copy of
  the code from before your branch, `mainTree.mjs`), `look` (a browser if there is one, else `scripts/soft/`: the game's own renderer noted down and drawn
  on Mesa; it names the packages it lacks), `proof`, `ship`, `why <PR or run number> [wait]` (what failed; `wait` stays until it is in the playable build).
  Green tick = safe to merge. `docs/CODE-MAP.md` is git-ignored (made at session start / by `npm run check`), so it never conflicts.
- **Merge to main** -> `build` workflow makes `play.html` and publishes it two ways:
  - branch `build` (one commit, only `play.html`): download it from
    github.com/SogMuncher/Aetherfell2/raw/build/play.html
  - Actions run page -> Artifacts -> `play.html` (kept 30 days).
- `play.html` is not in `main` (git-ignored). Never commit it from a PR.
- Local one-liners: `npm run check <area|script|all>` (tsc + checks, failures only, refreshes CODE-MAP),
  `npm run check:sim` (every check, no tsc), `npm run build` (typecheck + play.html). New `*Smoke.ts` files join `all`
  by themselves; add them to an area in `scripts/check.mjs`. Cloud sessions run `npm ci` at start (`.claude/settings.json`).
- Threads: work on a branch, run tsc + the check for your area only, open a PR, let CI run the full check. CI also runs the `play.html` build script (so a broken page build can't merge) and boots the built game in a browser (`npm run check:boot`): a shader that will not build fails the PR. It uses the full Chromium, not the headless shell (whose memory climbs by GBs on a busy page and killed runners).
  Don't rebuild play.html yourself.
- Merging: on a green PR press "Enable auto-merge" (squash); it merges itself when `check` passes.
- One-time repo settings (Sock): Settings -> Actions -> allow actions; Settings -> General -> allow auto-merge;
  Settings -> Rules -> require status check `check` on main.
- Art and sound judge (`scripts/sense/`, its own job, about a minute, no Claude): `npm run judge` measures every body, prop, item,
  effect, event, voice, ambient sound and spell from its pixels and samples through the game's own code. It prints only failures not in `scripts/sense/known.txt`:
  blends into its ground, hardly moves, frames repeat, a piece floats free, cut off, looks/sounds like another, too small/faint/short,
  no sound, no effect, no animation, drowned by the world, clicks, bare beep, starts late, hits the limiter.
  - `npm run judge wolf` or `npm run judge strike material=metal footstep surface=snow` gives the numbers of just those (options: `scripts/sense/stage.ts`). Measure before and after a change.
  - `npm run judge view sword left sheet=/tmp/x` films first-person moves through the real input and sim (`viewFilm.ts`), measures picture and motion against `VIEW_MARKS` (`measureView.ts`) and draws a sheet of frames with the tip's and hand's paths; `tap` films a quick tap, `flesh`/`hard` a blow that lands, `craft` hands at work; `flips`/`new pictures` keep the hands stepping between pictures, never flickering or turning like a model.
  - `npm run judge cast [fire+nova] [sheet=/tmp/x]` films spells worked by hand (`castFilm.ts`, marks `CAST_MARKS`).
  - `npm run judge deed [door] [weapon=item] [sheet=/tmp/x]` films a hand put to the world, meals and crafts (`deedFilm.ts`, marks `DEED_MARKS`).
  - Lines in `known.txt` are the to-do list; `~` marks one looked at and right as it is. Fixed some: `npm run judge learn` rewrites it. Never `learn` a new failure away: fix it, or add its `~` line with a reason in the PR.
  - The pass marks (`MARKS`, `SOUND_MARKS`) are proved by `judgeSmoke`: good pieces pass, spoiled copies fail.
  - Not measured: the lighting, water and cells the GPU draws, music, and crumbling bodies.
