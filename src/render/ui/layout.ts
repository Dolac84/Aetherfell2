// Layout of the HUD and windows: positions and sizes only. Looks come from the pieces (pieces.ts).
/** Where each window and HUD part sits and how big it is. What they are made of: pieces.ts. */
export const LAYOUT_CSS = `
#ui { container-type: size; --serif: 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif; font: 15px/1.4 var(--serif); color: var(--text); text-shadow: 1px 1px 0 #000; user-select: none; }
#ui .hud-left { position: absolute; left: 10px; bottom: 6px; pointer-events: auto; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
#ui .hud-left .vessels { display: inline-flex; gap: 10px; align-items: flex-end; padding: 0 16px 22px; }
#ui .vessel { width: 52px; height: 104px; image-rendering: pixelated; }
#ui .vessels .body { width: 52px; height: 104px; image-rendering: pixelated; }
#ui .vessels .body.fresh { animation: ng-mark 0.35s ease-out 2; }
#ui .hud-left .marks { display: flex; flex-wrap: wrap; gap: 4px 10px; max-width: 300px; padding: 0 26px 0 34px; font-size: 13px; }
#ui .marks .mark.fresh { animation: ng-mark 0.5s ease-out 3; }
@keyframes ng-mark { 0% { filter: brightness(2.2); transform: scale(1.2); } 100% { filter: none; transform: none; } }
#ui .hud-left .belt { display: flex; gap: 6px; padding: 2px 26px 2px 34px; }
#ui .belt .pocket { position: relative; width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; background: linear-gradient(90deg, #0000 22%, #0006 22% 27%, #ffffff14 27% 30%, #0000 30% 70%, #0006 70% 75%, #ffffff14 75% 78%, #0000 78%); }
#ui .belt .pocket img { width: 32px; height: 32px; image-rendering: pixelated; filter: drop-shadow(1px 1px 0 #000a); }
#ui .belt .pocket.empty img { display: none; }
#ui .belt .pocket.used img { animation: ng-used .45s ease-out; }
#ui .belt .pocket.nope { animation: ng-want .2s ease-in-out 2; }
#ui .belt .pocket.nope kbd { color: var(--warn); }
@keyframes ng-used { 0% { transform: scale(1.35); filter: drop-shadow(0 0 6px var(--gold)) brightness(1.6); } 100% { transform: none; } }
#ui .belt .pocket kbd { position: absolute; left: -3px; top: -3px; font-size: 10px; padding: 0 3px; }
#ui .belt .pocket .n { position: absolute; right: 1px; bottom: -1px; font-size: 11px; color: var(--bright); }
#ui .spellbar { position: absolute; right: 14px; bottom: 14px; min-width: 170px; text-align: right; }
#ui .spellbar.low .glyphs { color: var(--warn); text-shadow: 0 0 6px var(--warn), 1px 1px 0 #000; }
#ui .spellbar .glyphs { font-size: 22px; color: var(--rune); letter-spacing: 4px; text-shadow: 0 0 6px var(--rune), 1px 1px 0 #000; }
#ui .spellbar .name { color: var(--bright); }
#ui .dim { color: var(--dim); }
#ui .runebook { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(920px, calc(100cqw - 24px)); max-height: calc(100cqh - 40px); overflow: auto; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 72px; }
#ui .runebook h3 { margin: 10px 0 4px; font-size: 12px; color: var(--brass); text-transform: uppercase; letter-spacing: .08em; }
#ui .runebook .slots { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin: 10px 0; }
#ui .runebook .slot { width: 64px; height: 64px; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: 28px; color: var(--rune); margin: 0; padding: 0; }
#ui .runebook .slot.full { font-size: 28px; }
#ui .runebook .slot small, #ui .runebook .rune small { display: block; font-size: 10px; color: var(--text); }
#ui .runebook .preview { min-height: 80px; overflow-wrap: anywhere; padding: 4px 8px; border-left: 3px double var(--edge); }
#ui .runebook .preview:empty { border: 0; }
#ui .runebook .spellname { font: 19px var(--serif); color: var(--gold); }
#ui .runebook .words { font-style: italic; color: var(--rune); margin-bottom: 4px; }
#ui .runebook .problem { color: var(--warn); }
#ui .runebook .row { margin: 8px 0; text-align: center; }
#ui .runebook .grid { display: flex; flex-wrap: wrap; gap: 6px; }
#ui .runebook .rune { width: 66px; padding: 2px 0; margin: 0; text-align: center; }
#ui .runebook .rune b { display: block; font-size: 22px; color: var(--rune); font-weight: normal; }
#ui .runebook .rune.unknown { opacity: .45; }
#ui .runebook .rune.unknown b { color: var(--dim); }
#ui .craftbook .rune { opacity: .6; }
#ui .craftbook .rune.ready, #ui .craftbook .rune.on { opacity: 1; }
#ui .craftbook .rune.ready small { color: var(--gold); }
#ui .craftbook .rune.half { opacity: .35; font-style: italic; }
#ui .craftbook .up { color: var(--gold); }
#ui .craftbook .down { color: var(--warn); }
#ui .craftbook .short, #ui .craftbook .doing.away { color: var(--warn); }
#ui .craftbook details.group { margin: 2px 0; }
#ui .craftbook summary { list-style: none; display: flex; justify-content: space-between; padding: 3px 4px; font-size: 12px; color: var(--brass); text-transform: uppercase; letter-spacing: .08em; border-bottom: 1px solid var(--edge); }
#ui .craftbook summary::-webkit-details-marker { display: none; }
#ui .craftbook summary::before { content: '▸'; margin-right: 6px; color: var(--dim); }
#ui .craftbook details[open] > summary::before { content: '▾'; }
#ui .craftbook summary small { margin-left: auto; color: var(--dim); letter-spacing: 0; }
#ui .craftbook summary small.ready { color: var(--gold); }
#ui .craftbook details > .grid { padding: 6px 0 4px; }
#ui .craftbook .dial { display: flex; align-items: center; gap: 8px; margin: 3px 0; }
#ui .craftbook .dial small { min-width: 96px; }
#ui .bag { right: 16px; top: 44px; max-width: calc(100cqw - 32px); box-sizing: border-box; }
#ui .bag .bag-title { display: flex; justify-content: space-between; align-items: center; cursor: move; touch-action: none; }
#ui .sack .bag-title { position: absolute; right: 18px; top: 4px; z-index: 2; }
#ui .sack .bag-title h2 { display: none; }
#ui .sack .bag-area { margin-top: 2px; }
#ui .sack .bag-foot { margin-top: 22px; text-align: center; font-size: 13px; }
#ui .bag .bag-title h2 { margin: 0 0 6px; }
#ui .bag .bag-title button { padding: 0 8px; font-size: 16px; line-height: 20px; }
#ui .bag .bag-area { position: relative; }
#ui .bag-item { position: absolute; width: var(--icon, 40px); height: var(--icon, 40px); cursor: grab; touch-action: none; }
#ui .bag-item img { width: var(--icon, 40px); height: var(--icon, 40px); image-rendering: pixelated; display: block; pointer-events: none; filter: drop-shadow(2px 2px 0 #0008); }
#ui .bag-item:hover img { filter: drop-shadow(2px 2px 0 #0008) brightness(1.25); }
#ui .bag-item .n { position: absolute; right: -4px; bottom: -4px; font-size: 11px; color: var(--bright); text-shadow: 1px 1px 0 #000, -1px -1px 0 #000; }
#ui .bag-item.lifted { opacity: .25; }
#ui .bag-ghost { position: fixed; z-index: 50; pointer-events: none; cursor: grabbing; }
#ui .bag-ghost .tag { position: absolute; left: 50%; top: calc(var(--icon, 40px) + 4px); transform: translateX(-50%); font-size: 11px; color: var(--gold); white-space: nowrap; }
#ui .bag-label { position: absolute; z-index: 5; transform: translate(-50%, -100%); width: 180px; font-size: 11px; pointer-events: none; }
#ui .bag-label.under { transform: translate(-50%, 0); }
#ui .bag-label b { display: block; color: var(--gold); font-weight: normal; font-size: 12px; }
#ui .bag .bag-foot { margin-top: 6px; font-size: 11px; }
#ui .bag .bag-foot .heavy { color: var(--warn); }
#ui .doll { left: 16px; top: 44px; width: min(720px, calc(100cqw - 32px)); box-sizing: border-box; max-height: calc(100cqh - 60px); overflow: auto; }
#ui .doll .doll-title { display: flex; justify-content: space-between; align-items: center; }
#ui .doll .doll-title h2 { margin: 0 0 6px; }
#ui .doll .doll-title button { padding: 0 8px; font-size: 16px; line-height: 20px; }
#ui .doll .doll-body { display: flex; gap: 14px; align-items: stretch; }
#ui .doll .doll-stage { flex: none; display: flex; flex-direction: column; align-items: center; background: radial-gradient(ellipse at 50% 88%, var(--stage-glow), #0000 55%), radial-gradient(ellipse at 50% 40%, #0000 40%, #0006); }
#ui .doll .doll-stage canvas { display: block; image-rendering: pixelated; touch-action: none; cursor: ew-resize; }
#ui .doll .doll-parts small { font-size: 10px; }
#ui .doll .doll-side { flex: 1; min-width: 0; font-size: 13px; }
#ui .doll .doll-side h3 { margin: 8px 0 3px; font-size: 11px; color: var(--brass); text-transform: uppercase; letter-spacing: .08em; }
#ui .doll .doll-name { font: 16px var(--serif); color: var(--gold); margin-bottom: 4px; }
#ui .doll .doll-bar { position: relative; height: 13px; margin: 2px 0; background: var(--ink); border: 1px solid var(--edge); }
#ui .doll .doll-bar i { position: absolute; left: 0; top: 0; bottom: 0; }
#ui .doll .doll-bar.hp i { background: linear-gradient(var(--hp-top), var(--hp-bottom)); }
#ui .doll .doll-bar.st i { background: linear-gradient(var(--st-top), var(--st-bottom)); }
#ui .doll .doll-bar.mp i { background: linear-gradient(var(--mp-top), var(--mp-bottom)); }
#ui .doll .doll-bar span { position: absolute; left: 4px; top: -1px; font-size: 10px; line-height: 14px; color: var(--bright); text-shadow: 1px 1px 0 #000; }
#ui .doll .doll-skill { display: flex; align-items: center; gap: 6px; }
#ui .doll .doll-skill span { width: 90px; flex: none; }
#ui .doll .doll-skill i { flex: 1; height: 5px; background: var(--ink); border: 1px solid var(--edge); }
#ui .doll .doll-skill b { display: block; height: 100%; background: var(--brass); }
#ui .doll .doll-status { display: inline-block; margin: 0 4px 2px 0; padding: 0 5px; background: var(--ink); border: 1px solid var(--brass-faint); }
#ui .doll .doll-status small { color: var(--dim); }
#ui .doll .heavy { color: var(--warn); }
#ui .compass { position: absolute; left: 50%; top: 6px; transform: translateX(-50%); width: clamp(200px, calc(100cqw - 580px), 440px); height: 26px; overflow: hidden; box-sizing: border-box; }
#ui .compass .strip { position: absolute; inset: 0; mask-image: linear-gradient(90deg, #0000 6px, #000 60px calc(100% - 60px), #0000 calc(100% - 6px)); }
#ui .compass span { position: absolute; top: 5px; transform: translateX(-50%); font-size: 12px; white-space: nowrap; }
#ui .compass .cardinal { color: var(--gold); font-weight: bold; }
#ui .compass .loc { color: var(--place); font-size: 10px; top: 4px; }
#ui .compass .quest { color: var(--gold); font-size: 10px; top: 4px; }
#ui .compass .friend { color: var(--friend); }
#ui .compass .needle { left: 50%; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: linear-gradient(var(--gold), var(--brass)); position: absolute; }
#ui .compass .tick { color: var(--dim); }
#ui .info { position: absolute; left: 14px; top: 8px; font-size: 12px; white-space: pre; }
#ui .net { position: absolute; right: 14px; top: 8px; font-size: 12px; text-align: right; white-space: pre; }
#ui .prompt { position: absolute; left: 0; right: 0; bottom: 92px; text-align: center; font-size: 14px; color: var(--bright); text-shadow: 1px 1px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 0 0 5px #000; }
#ui .work { position: absolute; left: 50%; bottom: 122px; transform: translateX(-50%); padding: 3px 12px; font-size: 13px; white-space: nowrap; }
#ui .work .fill { display: inline-block; width: 120px; height: 7px; margin: 0 6px; vertical-align: middle; border: 1px solid var(--edge); background: var(--ink-soft); }
#ui .work .fill i { display: block; height: 100%; background: linear-gradient(var(--brass-lit), var(--brass)); transition: width .2s linear; }
#ui .work.away { color: var(--warn); }
#ui .helm { position: absolute; right: 14px; bottom: 150px; padding: 5px 10px; font-size: 12px; white-space: pre; min-width: 220px; }
#ui .helm .dial b { color: var(--gold); }
#ui .helm .dial b.low { color: var(--warn); }
#ui .helm .lever { display: flex; align-items: center; gap: 6px; margin-top: 3px; }
#ui .helm .lever span:first-child { width: 96px; color: var(--dim); }
#ui .helm .fill { position: relative; flex: 1; height: 7px; border: 1px solid var(--edge); background: var(--ink-soft); }
#ui .helm .fill i { position: absolute; top: 0; bottom: 0; background: linear-gradient(var(--brass-lit), var(--brass)); }
#ui .helm .fill.mid::after { content: ''; position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: var(--dim); }
#ui .cross { position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px 0 0 -2px; background: #fff8; box-shadow: 0 0 2px #000; }
#ui .toast { position: absolute; left: 0; right: 0; top: 20%; text-align: center; font-size: clamp(26px, 5cqw, 48px); color: var(--gold); letter-spacing: .04em; opacity: 0; transition: opacity 1s; padding: 0 16px; font-family: var(--serif); text-shadow: 2px 2px 0 #000, 0 0 18px #000; }
#ui .toast small { display: block; font-size: 13px; letter-spacing: .2em; color: var(--text); text-transform: uppercase; }
#ui .scene { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
#ui .scene i { position: absolute; left: 0; right: 0; height: 11%; background: #000; transition: transform .45s cubic-bezier(.2, .8, .3, 1); }
#ui .scene i:first-child { top: 0; transform: translateY(-101%); }
#ui .scene i:last-child { bottom: 0; transform: translateY(101%); }
#ui .scene.on i { transform: none; }
#ui .scene div { position: absolute; left: 4%; max-width: 32%; top: 15%; text-align: left; transform-origin: 0 0; font-family: var(--serif); text-shadow: 2px 2px 0 #000, 0 0 18px #000; opacity: 0; transform: scale(1.12); transition: opacity .35s, transform .5s cubic-bezier(.2, .8, .3, 1); }
#ui .scene.on div { opacity: 1; transform: none; transition-delay: .15s; }
#ui .scene b { display: block; font-size: clamp(26px, 5cqw, 48px); font-weight: normal; line-height: 1.1; color: var(--gold); letter-spacing: .04em; }
#ui .scene small { font-size: 13px; letter-spacing: .2em; color: var(--text); text-transform: uppercase; }
#ui .scene em { font-size: 15px; color: var(--text); }
#ui .scene.on ~ .says { display: none; }
#ui .scene.on ~ .dialogue { bottom: 14px; }
#ui .scene.on ~ .dialogue h2 { display: none; }
#ui .scene.on ~ .dialogue .talk { height: auto; min-height: 0; }
#ui .scene.on ~ .dialogue .talk .line:not(.now), #ui .scene.on ~ .dialogue .talk .line i { display: none; }
#ui .log { position: absolute; left: 14px; bottom: 132px; width: min(440px, 60cqw); font-size: 13px; pointer-events: auto; }
#ui .log:empty { display: none; }
#ui .log div { opacity: .95; transition: opacity .6s; }
#ui .panel { position: absolute; pointer-events: auto; }
#ui .title-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; column-span: all; }
#ui .title-row h2 { margin: 0 0 6px; }
#ui .title-row button { padding: 0 8px; font-size: 16px; line-height: 20px; }
#ui .dialogue { left: 50%; bottom: 110px; transform: translateX(-50%); width: min(720px, calc(100cqw - 32px)); box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; max-height: calc(100cqh - 124px); }
#ui .trade { left: 50%; top: 40px; transform: translateX(-50%); width: min(640px, calc(100cqw - 32px)); box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; }
#ui .trade .cols { display: flex; gap: 10px; } #ui .trade .col { flex: 1; min-width: 0; } #ui .trade h3 { margin: 0 0 4px; }
#ui .trade .goods { display: flex; flex-wrap: wrap; gap: 3px; max-height: 150px; overflow-y: auto; padding: 4px; background: #0003; border: 1px solid var(--edge); }
#ui .trade .ware { position: relative; width: 44px; height: 44px; padding: 0; } #ui .trade .ware img { width: 40px; height: 40px; image-rendering: pixelated; }
#ui .trade .ware .n { position: absolute; left: 2px; top: 0; font-size: 0.7em; } #ui .trade .ware .p { position: absolute; right: 2px; bottom: 0; font-size: 0.7em; color: var(--gold); }
#ui .trade .box .col { min-height: 3.5em; padding: 4px; border: 1px dashed var(--edge); } #ui .trade .row { cursor: pointer; font-size: 0.85em; display: flex; align-items: center; gap: 4px; }
#ui .trade .row img, #ui .trade .c { width: 20px; height: 20px; image-rendering: pixelated; } #ui .trade .row b { margin-left: auto; color: var(--gold); } #ui .trade .sum { text-align: right; color: var(--gold); }
#ui .dialogue h2 { display: flex; align-items: baseline; gap: 10px; margin: 0; padding-bottom: 6px; border-bottom: 1px solid var(--edge); }
#ui .dialogue h2 small { font-size: 0.6em; color: var(--dim); font-weight: normal; font-style: italic; flex: 1; }
#ui .dialogue .mood { font-size: 0.55em; padding: 2px 8px; border: 1px solid currentColor; border-radius: 9px; }
#ui .dialogue .mood.hostile { color: var(--mood-hostile); } #ui .dialogue .mood.guarded { color: var(--mood-guarded); } #ui .dialogue .mood.civil { color: var(--dim); }
#ui .dialogue .mood.friendly { color: var(--mood-friendly); } #ui .dialogue .mood.warm { color: var(--mood-warm); }
#ui .dialogue.many .talk { height: 7em; }
#ui .dialogue.dealing h2 { display: none; } #ui .dialogue.dealing .talk { height: 4.5em; } #ui .dialogue.dealing .opts { max-height: 7em; }
#ui .dialogue .talk { flex: 1 0 auto; box-sizing: border-box; height: 11em; overflow-y: auto; display: flex; flex-direction: column; gap: 5px; padding: 6px 8px; background: #0003; border: 1px solid var(--edge); }
#ui .dialogue .talk .line { max-width: 82%; align-self: flex-start; color: var(--dim); font-size: 0.9em; }
#ui .dialogue .talk .line i { display: block; font-size: 0.75em; font-style: normal; color: var(--gold); opacity: .7; }
#ui .dialogue .talk .line.you { align-self: flex-end; text-align: right; font-style: italic; }
#ui .dialogue .talk .line.now { color: var(--text); font-size: 1.05em; }
#ui .dialogue .talk .line.now i { opacity: 1; }
#ui .dialogue .opts { flex: 0 1 auto; min-height: 4em; overflow-y: auto; }
#ui .dialogue .group { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 4px; }
#ui .dialogue .row { display: flex; gap: 8px; padding: 4px 0; border-top: 1px solid var(--edge); }
#ui .dialogue .row:first-child { border-top: 0; padding-top: 0; }
#ui .dialogue .row .group { flex: 1; min-width: 0; }
#ui .dialogue .head { flex: 0 0 84px; padding-top: 9px; font-size: 0.85em; line-height: 1.2; color: var(--gold); }
#ui .dialogue .opts { --up: 0px; --dn: 0px; mask-image: linear-gradient(#0000, #000 var(--up), #000 calc(100% - var(--dn)), #0000); }
#ui .dialogue .opts.above { --up: 28px; } #ui .dialogue .opts.below { --dn: 28px; }
#ui .dialogue .opts:empty { display: none; }
#ui .dialogue .opts button, #ui .dialogue .outs button { text-align: left; display: flex; gap: 8px; align-items: baseline; }
#ui .dialogue kbd { font-size: 10px; padding: 0 4px; flex: none; min-width: 1em; text-align: center; }
#ui .dialogue button.lit { color: var(--gold); filter: brightness(1.3) saturate(1.1); outline: 2px solid var(--gold); outline-offset: -2px; opacity: 1; }
#ui .dialogue .outs { display: flex; justify-content: flex-end; gap: 6px; }
#ui .dialogue .outs:empty { display: none; }
#ui .dialogue .outs button { opacity: 0.8; }
#ui .side { right: 16px; top: 44px; width: min(820px, calc(100cqw - 32px)); max-height: calc(100cqh - 120px); overflow: auto; box-sizing: border-box; columns: 2; column-gap: 72px; }
#ui .side h2 { column-span: all; }
#ui .side .q { margin: 2px 0; break-inside: avoid; }
#ui .side .q.done { color: var(--dim); }
#ui .side .places { display: flex; flex-wrap: wrap; gap: 2px 14px; }
#ui .side .day { margin: 8px 0 2px; font-size: 12px; color: var(--brass); letter-spacing: .06em; break-after: avoid; }
#ui .side .entry { margin: 0 0 4px; break-inside: avoid; }
#ui .map-names { position: absolute; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
#ui .map-name { position: absolute; left: 0; top: 0; font-size: 13px; white-space: nowrap; will-change: transform; text-shadow: 0 0 4px #000, 1px 1px 0 #000; }
#ui .menu { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(520px, calc(100cqw - 32px)); max-height: calc(100cqh - 32px); overflow: auto; box-sizing: border-box; text-align: center; }
#ui .menu h1 { font: min(36px, 6.4cqw) var(--serif); text-wrap: balance; margin: 4px 0 0; color: var(--gold); letter-spacing: .05em; }
#ui .menu .sub { color: var(--dim); margin-bottom: 14px; }
#ui .menu input { width: 160px; }
#ui .menu .row { margin: 8px 0; }
#ui .menu.making { width: min(780px, calc(100cqw - 32px)); max-height: calc(100cqh - 32px); overflow: auto; }
#ui .menu.making h1 { font-size: 34px; }
#ui .make-body { display: flex; gap: 14px; align-items: stretch; text-align: left; }
#ui .make-body .doll-stage { flex: none; display: flex; align-items: flex-end; background: radial-gradient(ellipse at 50% 88%, var(--stage-glow), #0000 55%), radial-gradient(ellipse at 50% 40%, #0000 40%, #0006); }
#ui .make-body canvas { display: block; max-height: calc(100cqh - 170px); image-rendering: pixelated; touch-action: none; cursor: ew-resize; }
#ui .make-side { flex: 1; padding: 8px 14px; }
#ui .make-side h3 { margin: 8px 0 4px; }
#ui .make-picks { display: flex; flex-wrap: wrap; gap: 4px; }
#ui .make-row { display: grid; grid-template-columns: 70px 26px 1fr 26px; align-items: center; gap: 4px; margin: 2px 0; }
#ui .make-row b { text-align: center; font-weight: normal; }
#ui .make-row button { padding: 0; }
#ui .make-swatch { display: inline-block; width: 40px; height: 12px; vertical-align: middle; border: 1px solid #0008; }
#ui .menu .keys { text-align: left; font-size: 12px; color: var(--text-soft); columns: 2; margin-top: 12px; }
#ui .hidden { display: none !important; }
#ui.prestart > :not(.menu):not(style):not(.cover):not(.cover-note) { display: none !important; }
#ui .cover { position: absolute; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; background: #07060b; opacity: 0; visibility: hidden; transition: opacity 1.1s ease-out, visibility 0s 1.1s; }
#ui.covered .cover { opacity: 1; visibility: visible; pointer-events: auto; transition: opacity .15s; }
#ui .cover-box { width: min(420px, calc(100cqw - 32px)); text-align: center; }
#ui .cover h1 { font: min(36px, 6.4cqw) var(--serif); text-wrap: balance; margin: 0 0 18px; color: var(--gold); letter-spacing: .05em; }
#ui .cover-line { color: var(--text-soft); line-height: 1.5; }
#ui .cover-bar { height: 3px; margin: 14px auto 0; width: 220px; background: var(--edge); }
#ui .cover-bar i { display: block; height: 100%; width: 0; background: var(--brass); transition: width .3s; }
#ui .cover-note { position: absolute; right: 16px; bottom: 12px; font-size: 12px; color: var(--dim); max-width: min(460px, calc(100cqw - 32px)); text-align: right; }
#ui .cover-note.bad { font-size: 14px; color: var(--warn); }
#ui.covered > .net.busy, #ui.covered > .log:not(:empty) { z-index: 91; }
#ui.prestart > .net.busy, #ui.prestart > .log:not(:empty) { display: block !important; position: absolute; left: 50% !important; right: auto !important; top: auto !important; transform: translateX(-50%) !important; width: max-content; max-width: min(520px, calc(100cqw - 32px)); text-align: center; white-space: pre-wrap; font-size: 14px; }
#ui.prestart > .net.busy { bottom: 22px !important; }
#ui.prestart > .log { bottom: 72px !important; }
#ui .menu input.want { outline: 2px solid var(--warn); outline-offset: 1px; animation: ng-want .32s ease-in-out 2; }
@keyframes ng-want { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
#ui .debug { position: absolute; left: 14px; top: 60px; font-size: 11px; white-space: pre; background: #0008; padding: 4px 6px; }
#ui .resting { position: absolute; left: 0; right: 0; top: 30%; text-align: center; font: 20px var(--serif); color: var(--bright); text-shadow: 0 1px 2px #000; }
#ui .downed { position: absolute; left: 0; right: 0; top: 40%; text-align: center; font: 28px var(--serif); color: var(--warn); }
#ui .says { position: absolute; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
#ui .say { position: absolute; left: 0; top: 0; transform: translate(-50%, -100%); font-size: 12px; white-space: nowrap; will-change: transform; }
#ui .say .pane { overflow: hidden; }
#ui .say .strip { display: inline-block; white-space: pre; }
#ui .say.rolled .pane { -webkit-mask-image: linear-gradient(90deg, transparent, #000 28px); mask-image: linear-gradient(90deg, transparent, #000 28px); }
#ui .say .unsaid { visibility: hidden; }
`;
