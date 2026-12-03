# World (sim/world): terrain, water, ways, places

**Purpose:** the ground you walk on, made from the seed alone, plus what stands on it.
**Never:** write a rule "for tiles" (ask `ctx.matter`), branch on a realm id, or hand-place anything.

- Terrain: unbounded height field, 1 tile = 1 m, 32x32 chunks (`terrain.ts`, `chunkgen.ts`, `worldTiles.ts`).
  Beyond loaded chunks the same seed is sampled (`WorldSampler`), so far land always shows. Only changed chunks save.
- No hitches: the world loads ground ahead (`worldSystem` loadAhead, `rules.chunks`): nearest first, `rows` tile rows a
  step (`chunkRows` generator, `WorldTiles.grow`), after the costly cached land pieces under it, one a step (`landWarm.ts`:
  ways, city plans; far terrain calls `WorldSampler.prepare` per LOD row inside its frame budget). The ring round a
  traveller and a place someone stands in are built at once (a jump is a load). Render reads only loaded chunks
  (`peekChunk`); a rising place holds its chunks from unloading. Loading code is `worldLoad.ts`; it also loads round
  where each player will be `chunks.lead` s on (from their last step's move: walking, gliding, aboard a ship).
- Only the loader makes ground: during a step (`WorldTiles.peek`) reading a chunk not made yet gives a walled stand-in
  at its rough height (writes still make it); things on unloaded ground sleep (`ctx.awake`), path searches treat it as
  closed and share `rules.lod.paths` cells a step (the rest think next step). Halls below a way down are made while a
  player stands within 24 m of it (`warmWaysDown`), and furnished one chunk a step. Bench: `scripts/hitchBench.ts`.
- Biomes/materials/colours are data: `content/biomes.ts`, `tiles.ts`, `surfaces.ts`, `world.ts`.
- Matter: `matter.ts` is `ctx.matter`, the one answer to "what is at (x,y,z)" for tiles and 3D cells alike.
- Places: `sites.ts` (villages roll a layout style by weight: ring/scatter/street/cross, own house count and building mix, `styles` rows in `content/sites.ts`), `city.ts` (cities, grown like real ones: `cityLines.ts` winding wall line from a few slow waves, `cityWall.ts` towers along it and runs stepped to follow it (at most 2 m a step, 3 where a stretch must turn to meet its tower; each end run overlaps its tower by 3 across, so no corner-only joins, checked in gateSmoke; one run per stretch carries a stair, `walls.stair`), gates where main streets leave; towers are `wall` form with `rise`, the walkway passing through them at walk level, so gate deck, towers and runs make one walk (gateSmoke); main streets bow from the plaza to the gates, ring streets every `rings` m follow the wall's line, side streets run between rings every `every` m (`jitter`, `bend`); the heart's centrepiece is picked by weight from `centre.heart` (keep, cathedral, palace, market hall: `content/structuresGrand.ts`; a new one is a recipe + a weight); `layout.terrace` raises rings of level ground toward the middle (`terraceLift` in siteShape.ts, read by terrain's plateau, so near and far ground agree; kept inside `reach` so the wall stays level); `cityLots.ts` lines every street with buildings, fronts to it, yards behind; `cityQuarters.ts` districts by distance/side, and a megacity's `quarters`: kinds from `WARD_KINDS` on noise-bent borders, each with its own plaza (a lane through it), landmarks, look, paving and street pattern; no inner walls; signs on plazas and where main streets enter districts). Districts (`content/sitesWards.ts`) carry their own `materials` and `tiles`. Village paths to doors bow by `bend`, 'street'/'cross' styles bow their lane by `curve`. `worldSystem.ts` runs them; `worldPopulate.ts` raises buildings through `ctx.build` a few per
  tick (`Location.built` lets saves resume), then spawns furnishings and people. Layout data: `content/sites.ts`.
- Ways (roads/paths): `roads.ts` (queries `waysTouching`, `wayHit`), `wayParts.ts` (types, site neighbours),
  `wayRoute.ts` (cost, bridging, routing). Pure functions of the seed; grades in `content/world.ts`.
  Ways are routed from place shapes (`siteShape.ts`: middle, radius, gate mouths, wall; a few numbers kept for thousands of
  places), and the far view (`farWays.ts`) reads the very same cached routes, made one route a step, so a road on the
  horizon is the road underfoot. Routing is cheap: bends are tried easiest land first and stop once none can win, and
  bridging probes water every 16 m, looking every 2 m only near water (`Land.waterNear`). Water keeps round place shapes
  at every distance, so far rivers and lakes match near ones too.
- Towns and cities from afar (`farPlaces.ts`): each village/city plan (the same seeded plan its buildings rise from) is
  baked once into `world.places.cell` m squares (built area + main far tile), one place a step (`warmPrints`, in
  `prepare`; the far drawers ask them as background jobs, `src/jobs`), and far cells over 16 m up to `places.sight` add them up: colour blended and lifted by the share built
  (`WorldSample.cover`). Near cells (<= 16 m) still read the full plan. Checked in citySmoke.
- Water: `water.ts` (rivers = one contour of a noise field, lakes = blobs; every water tile has its own height,
  `Chunk.level`, never saved). `decks.ts` + `crossings.ts` build bridges/piers/harbours as 3D cells; each way grade (and towns) lists bridge kinds (`DeckLook`: edge/newel/pier shapes, pier spacing, stone arches, lift, width), one picked per crossing by position; piers always meet a solid cross beam. A span follows the way's heading: a slanted crossing is a skewed deck (`Span.turn`: sides slant up to 45 degrees, ends and ramps stay whole rows of cells so a body walks on smoothly; square when nearly straight). `spanCells` finds its cells; rails go on every side that looks off the deck (`<edge>L` corner pieces where a slanted side steps).
  Tunables are in `content/world.ts` `water`.
- Realms and the 3D layer: see `REALMS.md`.

- Things sleep (physics, AI, touch, heat; `ctx.awake`, `sim/awake.ts`) beyond `rules.awake` metres from every player, so far chunks are never dragged back in.
- Sim level of detail (`rules.lod`): a still thing on its floor (not a creature) is looked at once every `rest` ticks and never pushes other still things; brains far from players think every `ctx.every(x, y)` times less often (`pace` rows); far resting things are looked at `rest x pace` ticks apart, far walkers move every `pace` ticks that many at once (capped so a move stays under `WALK_STEP` 0.5 m), and `touch` rows run `pace` times rarer with `scale` x pace. Systems for doers/movers walk `ctx.query.lively()` (actors or moving things, listed at the hash rebuild), never all things. Measure with `scripts/cityBench.ts` (megacity tick by system) and `scripts/hitchBench.ts` (walk in + 30 s round the heart).
- Towns lay their own ground through `SiteLayout.paint` (cities: streets, plazas, yards; villages: plots, square, paths in `siteVillage.ts`): chunkgen stamps it and far prints read it (`places.paint` samples per square side, baked a row a step), so far streets and squares show in their paving colour (`WorldSample.floor`/`paved`). A new layout shape only needs its own `paint`.
- Far buildings: prints also keep each building's far shape (`sim/buildRolls.ts` `farForm`: the builder's own seeded rolls for materials, storeys and height, so far = near; citySmoke checks it), read by the renderer through `WorldSampler.farForms`; the renderer prints the towns round the eye itself (`warmForms`, nearest rings first, `GPU_FAR_BUILDINGS.warm` ms a frame), since the far ground's blocks go finest first and could starve them. A building not yet raised in the 3D layer is drawn whole as its far shape however near, so a town stands from the moment it is seen. Far cells up to `places.sight` keep the places' plateaus (`levelled`), and `warmPrints` makes the shapes first, so far buildings never sink into raw hills.
- Things with `smoke` (hearth, campfire) puff smoke from `rise` m above them (particles.ts, near only).

## Add / change
- New biome, tile, place, road grade: a data entry (see CONTENT.md). Only a new *layout shape* needs code
  (`chunkgen.ts` stamping, `sites.ts`/`city.ts`).
- Each site kind rolls for its region by its own id, so adding one never reshuffles old places (except overlaps, `priority`).
- Anything that must be the same on host and guest uses `ctx.rng` or seed hashes, never `Math.random()`.

## Checks
`scripts/worldSmoke.ts` (terrain, far view), `settlementSmoke.ts` (villages), `citySmoke.ts` (cities; both use `siteKit.ts`), `waysSmoke.ts`, `waterSmoke.ts`, `matterSmoke.ts`, `matterFireSmoke.ts`.

- Gates and roads agree: ways are routed from the all-gates layout (`rawSiteInRegion`); `siteInRegion` then returns a walled city with gates only where a way leaves (`setGateRule` in roads.ts; a shut gate is walled across), so no gate leads nowhere. A city's `footprint` is 8 m strips covering its wall. A route that would run through a city wall is dropped (`crossesWall` in wayRoute.ts). Checked in waysSmoke.
- Town features (`siteFeatures.ts`, from recipe data): a recipe's `mound` raises it on a flat-topped hill (`SiteLayout.mounds`,
  added in `groundWith`); workplaces (`staff`) hang their trade's sign by the door; villages get a signpost on the square,
  city wards one on the plaza naming the districts down each main street and one where a main street enters a district
  (`DistrictDef.sign`). Signs are things whose `Entity.label` is read on use. Main streets wander by `mainBend`, straight
  across the plaza and through the gates. Villages are laid out in `siteVillage.ts`.
- Rivers run THROUGH places (lakes still keep out): inside, the surface settles `water.town.sink` m under the plateau
  between `town.bank` m banks; every wet run along a city street (`SiteLayout.streets`, polylines) gets a bridge (`streetBridges`), widest streets first, never one touching another (`spansMeet`). Each district says how it meets its river (`DistrictDef.river`: its bridge kinds or none, a `ford` share left unbridged, a `bank` tile such as mud, a stone `wall` quay built by `banks.ts`); checked in riverTownSmoke.
- Megacities reach ~750 m (8,000+ buildings). Any scan of the regions round a spot (sitesNear, shapesNear, farPlaces, landWarm, ways, place registration) adds `greatAround`: the few places wide enough to reach in from further out (cached per region; `mayBeGreat` is a pure roll test so far regions probe no ground). Ways link edge to edge (`roads.reach`) and a wide place looks `reachBeyond(radius)` regions further for links.
- City plans are generators (`cityPlanSteps`); ways too (`wayStep`: one bend weighed or bridged a call; bridges read ground without mounds, so routing never needs a final plan). `siteStep` works a few slices a call (raw, then that place's ways via `gateRule.warm`, then final gates) for landWarm/warmShapes/warmPrints/registration, so a megacity is planned over ~60 steps, never one stall. `siteKinds.ts` = kind rolls + names; `siteIndex.ts` = plan buckets + mound lookup.
- A place wider than `rules.sites.fill` rises in 64 m patches nearest the players (`Location.raised`/`patch`, worldSystem `risePatch`), each filled with its own people and things as it stands (`populate(..., here)`), so a megacity costs only the part you are near. A place's ground starts loading from `sites.stage` m past its edge (budget `chunks.rows`), so it rises the moment the party is within `fill`; buildings go up nearest the party first (`Location.from`), `BUILDS_PER_TICK` buildings of its usual size a tick (a big one counts as several); people and things move in `FILLS_PER_TICK` a tick (`Location.filled`), all before the party arrives (settlementSmoke). `place()` stands things on the 3D floor (`volume.standAt`), and physics lifts any walker caught inside a solid out on top.
- **Places sleep** (`placeSleep.ts`): what belongs to a place (`Entity.site`) further than `sites.keep` from every player moves, as it is (and what it holds), into `state.asleep` by place, and is back within `sites.fill`: the live world holds only what is round the party, however far they explore. `asleep` is only an index: saves and realm changes put sleepers back in `entities`. Site things never despawn (ecology skips them). Bench: `scripts/exploreBench.ts` (KM=8) prints things and step time per 500 m.
  No river or lake ever lies where the raw land is under the sea; near the shore a river sinks to meet it.
- Water vs places/rivers: water keeps out of a place and fades out over 60 m beyond its radius (`waterSpotAt`), and water cuts its bed BEFORE the plateau levels the ground (`groundWith`, plateau blend 80 m), so no cliff stands beside a levelled place. A river inside or beside a lake becomes the lake and its surface settles to the lake's level (`waterSpot`). Checked in waterSmoke / settlementSmoke.
