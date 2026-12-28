# Pipeline (CI does the heavy checks)
- **Pull request** -> `check` workflow runs two jobs side by side: `sim` (`scripts/check.mjs all`: tsc + every `*Smoke.ts`, one per CPU core, all failures listed) and `boot` (below). The required `check` job passes only when both do.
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
- Art and sound judge (`scripts/sense/`, in the `boot` job, about a minute, no Claude): `npm run judge` measures every body, prop, item,
  effect, event, voice, ambient sound and spell from its pixels and samples through the game's own code. It prints only failures not in `scripts/sense/known.txt`:
  blends into its ground, hardly moves, frames repeat, a piece floats free, cut off, looks/sounds like another, too small/faint/short,
  no sound, no effect, no animation, drowned by the world, clicks, bare beep, starts late, hits the limiter.
  - `npm run judge wolf` or `npm run judge strike material=metal footstep surface=snow` gives the numbers of just those (options: `scripts/sense/stage.ts`). Measure before and after a change.
  - `npm run judge view sword left sheet=/tmp/x` films first-person moves through the real input and sim (`viewFilm.ts`), measures picture and motion against `VIEW_MARKS` (`measureView.ts`) and draws a sheet of frames with the tip's and hand's paths; `tap` films a quick tap, `flesh`/`hard` a blow that lands, `craft` hands at work; `flips`/`new pictures` keep the hands stepping between pictures, never flickering or turning like a model.
  - `npm run judge cast [fire+nova] [sheet=/tmp/x]` films spells worked by hand (`castFilm.ts`, marks `CAST_MARKS`).
  - Lines in `known.txt` are the to-do list; `~` marks one looked at and right as it is. Fixed some: `npm run judge learn` rewrites it. Never `learn` a new failure away: fix it, or add its `~` line with a reason in the PR.
  - The pass marks (`MARKS`, `SOUND_MARKS`) are proved by `judgeSmoke`: good pieces pass, spoiled copies fail.
  - Not measured: the lighting, water and cells the GPU draws, music, and crumbling bodies.
