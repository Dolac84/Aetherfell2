# GPU rendering (WebGL2, the only renderer)

**What:** ALL drawing on the GPU, one pass list, one shared depth buffer, retro look. Render stays read-only on sim state;
sim never sees GPU types. The old CPU (Classic) renderer is gone. F3 shows `gpu` ms. Uniform places are looked up once per program (`loc` caches them). CPU-side bulk work belongs here: profile first (headless CDP), then move it onto the card.

## Look is kept
- Render target = the low-res size (`Viewport`, `AdaptiveRes` pick the line count). Shown with nearest scaling.
- Last pass = screen effects + palette quantise + ordered dither as a fullscreen shader (`gpuPost.ts`); colour levels, hurt/underwater tints stay uniforms.
- **Screen effects** (Video settings, preset *Screen effects* Off/Subtle/Pretty sets them all): bloom (`gpuBloom.ts`: brightest pixels gathered at quarter size with a soft knee, blurred, added back filtered; 0 skips the passes), sun lens flare (glow, streak, ring, ghosts; scaled by how much of the sun's disc is open sky in the depth and cloud cover), colour mood (`GRADES` table: saturation, contrast, lift, tint), vignette, film grain (shifts the dither), colour fringe. All in the one finishing pass except bloom.
- Surfaces use procedural textures from material data: `materials/textures.ts` paints each tile surface once into a **texture atlas** (CPU, cached), shaders only sample.
- No external art, no polygon models: held item stays a perspective-warped sprite quad.

## Data uploaded (render reads sim, copies into textures; sim untouched)
| Data | GPU form | Update |
| --- | --- | --- |
| Live chunk ground + water level + tile kind | R32F height tile + RG8 material/wet tile per 32x32 chunk, in one array texture | on `tileChanged` / chunk load only |
| Far land (LOD pyramid, `terrainLod.ts`) | coarser height/colour mips, same mesh path | when cache block built |
| 3D bricks (`state.volume`, 16^3) | 3D texture pages (shape byte + material byte), page table texture | on `volumeChanged` per brick |
| Sprites (creatures, props, items, tile billboards) | one RGBA atlas (+ palette-region mask for `@palette` fill) | when a sprite is first built |
| Lights (`LightMap.lights`: thing/spell/held light, realm lamp, `fire` state light) | RGBA32F list per 4 m square, nearest 16 | per frame |
| What blocks light (tile walls, closed doors, 3D cells, ground heights) | 96x96x48 m R8 solid field + height grid (`gpuSolid.ts`) | on a step / 3D change / every 12 frames |
| Moving frames (airships) blocking light | 32 m grid of 0.5 m cells per frame (2 nearest), each keeping its true shape; every light ray turned into it (`gpuFrameShade.ts`) | pose every frame; cells on a 3D change, every 10 frames |
| Live air (smoke, fog) | two R16F 3D textures stepped by a shader (`gpuLiveAir.ts`); sources sent as points | each air step |
| Particles | one instanced quad buffer | per frame |

## Pass order (one depth buffer)
1. Sky dome: gradient, sun/moon/stars, ray-marched cloud slabs (depth 1.0, far plane).
2. Terrain + water: near live chunks as a displaced grid (vertex shader fetches height); far LOD rings as coarser grids. Water = flat quad per level with depth fade, refraction-style dither.
3. Structures: brick pages ray-marched in a fragment shader over the bounding boxes of loaded bricks, writing `gl_FragDepth`. Off-screen bricks are dropped on the CPU; the rest are drawn nearest first in batches (`GPU_STRUCT.occlude`) with the depth copied between them (`gpuOccluder.ts`), so a pixel whose box starts behind a nearer wall skips its march (writing `gl_FragDepth` turns off the card's own early depth test).
4. Sprites: instanced billboards, discard on alpha (dithered), depth-tested, tinted by light + hit flash. Then crumble pixels (`gpuCrumbs.ts`) as solid points, also lit by the light pass.
5. Particles, rain streaks: instanced additive/alpha quads, depth-tested no write.
6. Held item: sprite quad drawn with depth cleared (always on top), same lighting.
7. Fog + ambient air: depth-based fog in each shader (`1-exp(-d/fogDist)`, colour from `Env`); **air motes** (dust, pollen, ash) as particles in a camera-local box, count/colour/drift from data per biome and realm (`RealmDef`, biome tables), cheap depth cue. **Speed lines** (`gpuSpeedLines.ts`): world-fixed streaks in the same kind of box, stretched by the eye's own measured speed (glider, airship, falling).
8. Post: bloom (quarter size), then fringe, bloom, flare, grade, vignette, tints, grain, quantise/dither, present. HTML HUD (`ui/`) stays DOM on top.

## Fallback
If WebGL2 is missing, nothing is drawn and the console says the game needs WebGL2.

## Also drawn (details)
- Tile walls, posts, windows, doors as boxes from tile data (village/ruin buildings, `gpuTileBlocks.ts`)
- Tile billboards (trees, bushes, rocks) near the eye; canopy and far buildings raised from LOD (`lift`, `canopy`; treetops rise in with distance)
- Far woods (`gpuCanopy.ts`): past the tree pictures each 2/4/8 m terrain cell may hold one small tree (lumpy crown + trunk, lit by the light pass), kept by its canopy cover with a seeded hash and placed by the vertex shader from that level's own height/canopy texture (no CPU lists). They dither in where the pictures dither out and out at `GPU_CANOPY.fadeOut`; the land under woods darkens toward leaves (`canopyShade`).
- No pop-in at the edge of the real structures: buildings dissolve (dither) over the last 36 m of `GPU_STRUCT.range` while their far shapes (`gpuFarBuildings.ts`: one instanced box + gable/hip/flat roof per planned building, from `farForm` data, painted from the shared surface atlas) dither in over the same band, out to `world.places.reach`. Terrain `lift` is only for other far blocks (ruin rings).
- Water look (sky-tinted, glints, flat light) and distant fire glow; depth fade and river/lake heights come from the LOD block
- Water motion (`gpuWater.ts`, shared by terrain vertex + fragment shaders): flow = slope of the water surface from neighbouring water vertices (rivers run downhill, lakes still, banks slow); waves lift vertices and bend normals (so reflections wobble but keep their shapes); rain rings; ripple rings from `splash` and wading `footstep` events (`Ripples` ring buffer, uniform `uRip`); the water picture drifts with the flow.
- Structures show correctly from inside (changed bricks re-uploaded, new ones first; a brick whose box holds the eye is drawn as a full-screen cover with rays built from the pixel, because box walls next to the eye got clipped and walls vanished)
- Structure cell state: wet, fire glow, oil sheen, soot (a state atlas beside the brick atlas); doors are shape cells so they re-upload like any change
- Point lights: the CPU light grid is a texture used by land, tile walls, structures and sprites (torches, fire, spells, lamps)
- **One per-pixel ray-traced light** (`gpuLight.ts`) lights EVERY pixel (land, walls, buildings, sprites): solid passes write only albedo/normal (`SURFACE_OUT`) plus glow and fog. Per pixel: a sky ray up (roof = indoor ambient) + 4 short ambient-occlusion rays; the sun/moon ray through the near solid field incl. every sprite as a card of its own shape (`gpuCasters.ts`), then over two terrain height levels with canopy and far buildings (`gpuFarShade.ts`, also cloud shade); the nearest N point lights (setting *Lights per pixel*) with a shadow ray each. Same cost per pixel near or far (every ray has a step cap and walks a fixed distance, never a cell count, which ran out a cell early along seams; each step is one solid fetch, one filtered ground fetch, and a caster column fetch that rejects by height band). A sprite pixel carries its billboard number (`spriteOut`) so it never shades itself, while its shadow still reaches its feet. No bounce light yet. Near-field shadows (sun, lamps, corner shading) fade out by distance from the eye (`GPU_LIGHT.nearFade`, never at the field's stepped edge) into the far land walk, which lifts its ray by however much a smoothed level lies above the point, so open ground never shades itself and near/far land light the same.
- **Lighting settings** (Video tab, `settings/videoSettings.ts`): a *Lighting quality* preset sets lighting resolution (every pixel, or half/quarter smoothed by `gpuLightSpread.ts`, which only borrows light from samples of the same depth, facing and sprite), sun shadows (off / near / near+far), sky light (roof test or simple), corner-shading rays (0-8), lights per pixel, lamp shadows and reflections. Each mix is one compiled variant of the light shader (`#define`s). A choice setting with `sets` is a preset; changing an owned setting by hand flips it to Custom.
- **Reflections** (`gpuReflect.ts`): shine comes from data (`SurfaceDef.shine`: water, ice, slate; `StateLookDef.shine`: wet, oil, frost) and is written in the normal target's alpha (`surfShine`). After the light pass a copy of the lit scene is mirrored: *screen space* marches the depth buffer; *ray traced* uses `rayHit` (the shadow rays' walk through the solid field) and takes the on-screen colour of what it hits, dim for hidden hits, sky for none. The traced ray also meets sprites (the shadow-caster cards): their on-screen pixel, or when hidden their own picture (palette colours via `SPRITE_COLOUR`) lit by sky and sun. Extras from the same ray: a sun/moon glint where the mirrored ray reaches open sky near the sun (both modes ask the lit scene whether the pixel is sunlit, so hills, far land and cloud that hide the sun hide its glint), and hits fade into the sky near the ray's end. Strength is Fresnel (`base` straight down, full at grazing); less shine = rougher (ray bent by a smooth wobble, never per-texel noise; weaker grazing rise). A film's shine (wet, oil, frost) is scaled by the surface's gloss = 1 - `SurfaceDef.soak` (second drift texel set in the atlas, `surfGloss`), so wet dirt darkens while wet flagstones mirror. Far terrain levels get rain wetness (`rainStates`) at `GPU_TERRAIN.farSoak` gloss (near detail fades to it) and far water the liquid surface's shine. Sprite pictures themselves carry no shine yet.
- Motes: the CPU moves them and picks the colour of the moment; fade, sky light and fog are done in the particle shader.
- Structures march in each brick's own small numbers (`uEyeCell` + `uEyeFrac` relative to the brick origin, depth from `uVP0` with the eye at 0). The ship's cells sit at the dock 60 km out, where float steps are 4 mm: marching there gave noise and rings on all ship lighting that crawled as the view moved.
