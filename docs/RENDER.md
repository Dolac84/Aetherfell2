# Rendering (src/render, excluding ui/)

**Purpose:** retro first-person view of sim state, drawn only on the GPU (`gpu/`, docs/GPU-RENDER.md). Read-only on the sim.
**Never:** polygon models or external art; hand-drawn pictures or fixed colour lists in render code; write sim state;
allocate in hot loops. Look is **sprites + procedural textures**; perspective on held items is a sprite transform.

- `adaptiveRes.ts` lowers/raises the line count to hold the wished fps (setting 'Keep it smooth'; numbers in `ADAPTIVE`).
- Far lights (`gpu/gpuFarLights.ts`): past `FAR_LIGHT.near` (30-44 m, lighting.ts) a light's traced light fades out as a cheap additive glow point fades in (`LightMap.far`, out to the 3D cells' fade); past that each far building glows by the lights its recipe holds (`litOf` in farPlaces.ts, 3 extra `FORM` floats read straight from gpuFarBuildings' buffer). Glows sit half their size nearer the eye so house lights spill over walls; dimmed by day.
- Far towns: every place within `world.places.reach` (8 km at the usual view distance, scaled by the setting) is printed in the background nearest ring first (`GpuFarBuildings.warm`, 1.5 ms a frame); shapes are drawn out to `GPU_FAR_BUILDINGS.boxes` (3 km), glows to the full reach. Prints stand on `Terrain.levelled(..., 'raw')` (plateaus, raw-plan mounds, no water: far fewer stalls).
- Smoke under a roof leaves from the top of what stands over it (`thingEmitters.ts`); a `ThingDef.chimney` (hearth) raises that stack through the roof when furnished (`builder/furnish.ts`).
- `viewport.ts` low-res frame size scaled cleanly. `lighting.ts` gathers the lights (and a 1 m grid for the held item). A thing's light sits `LightDef.at` m above it, its height
  interpolated like its sprite; `flame: false` = no flame motes. `vfx/`: `particles.ts` + `thingEmitters.ts` (motes things give off) + `spellEmitters.ts`.
- `raycaster/` (CPU helpers the GPU reads): far cached LOD blocks (`terrainLod.ts`, `lodLooks.ts`, 8-32 km), `tileBillboards.ts`,
  `camera.ts`. Clouds and ground mist follow the world's moisture (`airMoisture`, `airWater` in `content/airWet.ts`, set by `Simulation`; layer `wet`). Stepping sideways leans the view gently into the step (`LEAN` in renderer.ts, setting "Strafe tilt"): `Camera.roll` turns the GPU camera basis (`camBasis` roll) and `toScreen`; billboards stay upright.
- LOD blocks of every level (incl. the 1 m one the GPU textured levels fade into) get changed tiles painted over them (`terrainLodPaint.paintChunk`); the GPU refills its fine levels when `lod.painted` moves.
- Blocks are never built inside a draw: a missing one is wanted and built a row at a time (`terrainLodBuild.blockRows`) in `beginFrame`'s budget, finest first; the top level around the eye is wanted ahead. A level drawn on coarse stand-ins refills only once `lod.built` moves (was a timed retry that built a whole block in one frame: the 2-3 s hitch).
- Far levels go to 512 m cells. Cells up to `roads.farthest` (64 m) read routed ways and plans; up to `roads.sight` (256 m) they read the same routed ways per region (`sim/world/farWays.ts`) and `water.farthest` rivers/lakes; the 512 m horizon reads neither, so it is always finished at once and every finer level falls back to it. Far samples are worked a quarter row a step.
- View distance (Video setting `viewDistance`, 128/256/512): `lod.reach` is the coarsest level drawn and wanted; the clear air (`computeEnv` `sight`) widens with it. `FAR` plane 60 km.
- Shaders build side by side: `GpuRenderer` calls `compileAhead`, then `ready()` (`compilesDone`, KHR_parallel_shader_compile) is false and nothing is drawn until all are built and checked; the menu stays live meanwhile. Passes still compile with `compile`.
- `materials/` paints surfaces into textures.
- Sky, air cells, clouds, mist, smoke, fog: **docs/RENDER-SKY.md**. Sprites, gear on bodies, held item: **docs/RENDER-SPRITES.md**.
- Shadows: the solid field (`gpuSolid.ts`) keeps each 3D cell's shape byte, and shadow rays test shaped cells against their real pieces (`SHAPE_SHADER`, shared with the structure pass), so roofs and slopes shade by their true shape. Sprite shadow cards mirror when the eye is on the light's side, so the shadow matches the drawn picture from both sides.
- Neighbour ground tiles and 3D cell faces (any kinds, same kind too) blend `SURFACE_MIX.blend` texels (5; 3D cells `cellBlend` 2) to either side of their edge by one shared GLSL rule `edgeLean` (gpuSurfaces.ts), each cell's colour drift fading into the next; centres stay pure. `surfPatches` adds soft world-space light/dark and warm/cool patches (`SURFACE_MIX.patch*`) on both.
- Surfaces are TEX = 16 texels a side, 16 to the metre on ground, tile walls and 3D cells. A surface (`content/surfaces.ts`) is a base colour plus layers, the reusable components; a layer that covers only some texels (speckle, lines, mortar, seams, patches) is its own region (atlas alpha), and the shader's `surf(..., key)` drifts each region's hue/richness/lightness per placed cell by the surface's `drift` (default `SURFACE_DRIFT`; packed in a row under the atlas). Randoms come from an integer hash of the cell (`surfRand`), never `sin`, so nothing bands far from the origin. A surface with `spin` turns/mirrors per cell; a layer's `turn` paints it crosswise; wave frequencies snap to whole waves per tile so every surface tiles. Far away the atlas mips (`SURFACE_MIX.lods`, picked per pixel by `surfLodFrom`) replace texels that would shimmer; near each switch the next mip fades in (`surfLodT`), so levels never meet in a line. Noise octaves and `noise`/`patches` cells stay 4 texels or finer (a tile-sized blob repeats per tile and reads as a grid or stripes; `validateContent` enforces it). The atlas height is padded to whole slots so every mip halves exactly (an odd height bled slots into each other on Windows GPUs: a line along every tile edge far off).
- Matter states (soot, wet, oil, frost, fire) are never drawn by swapping materials: `content/matterStates.ts` says how each blends (shade, cover colour or surface, glint, glow, rain), `gpu/gpuStates.ts` `blendStates` draws them on ground, tile walls and 3D cells; far land gets `stateLooks.tintFar`.
- `vfx/particles.ts` + `particleKinds.ts`: spell/effect looks come from rune `look` data.
- `vfx/crumble.ts`: THE break look. A thing's last drawn picture (`SpriteRenderer.takeDrawn`, any entity) falls apart 1:1
  into its pixels: flat typed arrays in the motes' vertex layout, drawn by `gpu/gpuCrumbs.ts` as solid squares in the
  surface pass, so the one light pass lights them like sprites (torches, spells, shadow). Gravity, light wind drag; they
  bounce off ground, 3D floors, walls and ceilings (checked per 0.5 m grid line, skittering sideways), slide to rest, dither
  out. A thrown thing breaking on impact (`shatter`, thrown `itemBroke`) bursts: some flung back off what it hit, a spray round, never faster than `shatter.energy` x its speed. A death never bursts. Crumbs carry the thing's
  velocity; a weapon hit (`hit.knock`, `dir`, `power`) knocks the pixels in its path (sweep: middle band, overhead: vertical
  band, thrust: centre hole; size by charge) at the shove speed. artSmoke checks cut shape and energy. Numbers in `CRUMBLE`.
- `vfx/breaks.ts`: routes every break event (death, shatter, itemBroke, tileBroken) to the crumble, no per-thing code:
  items broken in hands use their bag picture, tiles their billboard or a panel of their wall surface. No dust bursts.

## Add / change
- New creature/plant/prop look: one `ArtDef` entry (`content/looks.ts`, `forms.ts`, `smallForms.ts`, `props.ts` all feed `CONTENT.art`; colours in `palettes.ts`), no render code.
- New draw pass: read state + content only; keep per-frame work budgeted.

## Checks
`npm run check:boot` boots the bundle in a browser (not in CI; run it before reporting renderer or startup changes).
A new `Renderer` is made on every world swap (join, load): always `dispose()` the old one first.
`scripts/artSmoke.ts`, `skySmoke.ts`; `npx tsc --noEmit`.
