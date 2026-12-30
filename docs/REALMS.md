# Realms, the 3D layer and crafts (sim/world/volume, realms, underworld; sim/structures; sim/craft)

**Purpose:** buildings with floors, roofs and overhangs, and whole other spaces (the underworld) using the same systems.
**Never:** write `if (state.realm === 'underworld')` in a system. A realm is only *which* tiles/cells/things are loaded.

## 3D layer (`types/volume.ts`, `types/structures.ts`, `sim/world/volume.ts`)
- Sparse 1 m cells in 16^3 bricks: shape byte (shape + quarter turn) + material byte (a tile kind). Each brick's `rev`
  goes up on any cell or state change (wet, frost, fire…); the GPU re-copies a brick by its own `rev`.
- Fine cells (`sim/world/volumeFine.ts`): any cell can be split into 2x2x2 half-metre cells (`setFine`, fine coords =
  2x cell coords), each any shape and material; the split cell keeps one material and one set of states, so fire/frost/
  blows and the ground tiles beside it work per whole 1 m cell (tiles need no finer grid). Physics reads them
  (`volumeColumns.ts`), the GPU walks them (a 4096² fine atlas, 512 split bricks in view), saves/net pack them. Splitting a shaped cell
  keeps its look (`splitShape` best fit); eight blocks of one stuff merge back.
- Shapes are data (`content/shapeTable.ts`, 44 shapes, ledger `SHAPE_LEDGER`, add at the end, max 63; compiled in
  `shapes.ts`); every shape fits a whole or a fine cell. Faces come from the material tile's
  `wall`/`floor` surfaces. Ground tile and 3D cell are one "spot" (`GROUND_Z` = ground) in `ctx.matter`.
- Builder (`sim/structures/builder.ts` + `builder/placer|house|roofs|furnish|arch.ts`) snaps shapes from recipes
  (`content/structures.ts`): 3 m storeys, walls with framed windows, floors, gable/hip roofs with a 1 m eave/verge of
  sloping planks (`putSoft`: only written where nothing stands), battlements (merlon + low wall), round arches, `round`
  towers (corner columns become quarter rounds), `columns` (nave colonnade with round arches), decay for ruins. Stairs
  are fine-cell flights entered from the side at the foot, under an open stairwell (`Placer.putFine`). Underworld roofs
  vault down into the rock walls (`archCurve`); bridge/pier decks have rails and round posts.
- Kept doors: a door tile with `watch: <role>` (the city gate's `portcullis`, raised by an arch's `leaf`) is barred at night: only that role opens it; keepers near it shut it at night and open it by day (`sim/ai/watch.ts`), and asked ("Open the gate for me.") one draws it up for `talk.watch.seconds`. Keepers never undo one another: one acts on a gate per tick, and while any keeper within 10 m holds it (agreed to let someone through, or opened it at night to pass: `talk.watch.pass`) the rest leave it up. Paths treat it as a wall while barred, except for its keepers (who shut it once at their post). A gate's `post: 'front'` sends the watch to stand outside it, either side of the way, at night (guard routine), so you can ask them. Drawn up, the leaf's cells are empty (`portcullisUp`) and its top rows (`leafTop`: `portcullisHigh`/`HighUp`) hang in the arch. A door leaf is every touching door cell of one stuff (a wide gate swings as one). `gateSmoke.ts`.
- Doors: a door is a cell of a door tile kind (`materials.door`, default `door`) in a shape with `swing` (shut
  `panelMid` <-> `doorOpen`). `matter.doorOpen/setDoor/leaf` serve ground door tiles and cell doors alike; using one
  swings the whole stacked leaf, villagers open theirs on the way through, blows break the whole leaf, fire/frost as any
  cell (`doorSmoke.ts`). Ruins (decay) have no door.
- Doors in motion: the sim opens or shuts at once (`sim/doors.ts` `moveDoor`, event carries `secs`, `how`, `cells`); what is seen between is a shape's
  `move` row (`content/shapeTable.ts`: `turn` on pins, `lift`, `part`), drawn by `render/doorSwings.ts` as spare shape numbers past `SHAPE_LEDGER`
  whose pieces are rewritten each frame, so leaves cast shadow too (ground doors: a tile's `hung` shape, `gpuTileBlocks.ts`). Check: `swingSmoke`.
- Physics asks `floorBelow`, `ceilingAbove`, `solidBetween`; weather asks `openSky`. Crowded bodies are pushed apart, never
  into a cell wall (`physics/separate.ts`), so a party in a narrow hallway is never popped up onto it. Changes go out as one
  `volumeChanged` event per brick (packed only if someone reads it). Cheat "Build a building" raises any recipe.

## Realms (`content/realms.ts`, `sim/world/realms.ts`, `underworld.ts`)
- Place numbers start at 0 in each realm, and town records are the land's: ask `sim/homes.ts` (`homeOf`, `homeBook`, `noteHome`, `onLand`) about someone's home, never `books[locationId]`. Folk of another realm carry `npc.realm`, a job its `home`; places below keep their own `book`. With the party below the land's groups go on, their notes in `ledger.waiting`. Check `homesSmoke`.
- `state.realm` is active; the others sit in `state.stash`. Travel = `swapRealm`, run by `sim/travel.ts`; players,
  hired followers (`isFollower`) and anything they hold go along and are set down together, on open ground clear of the
  3D layer's walls (`openFloorNear` with the volume: no waking inside a house or up on its roof).
  In co-op a way takes only the party near it (`travel` with a `Crossing`): alone or with the whole party it swaps
  realms as above; otherwise the goers leave as a `Departure` (their bodies, followers and what they hold) for whoever
  runs the other realm (`Simulation.arrive`), and the rest play on (docs/AUTHORITY.md, split travel).
- `RealmDef.ground`: `'surface'` or `'lattice'` (the underworld, 1:1 under the land, roof = 3D cells).
  Code finds the lattice realm by its data (`latticeRealm`/`latticeRealmDef`), never by its name.
  Dispatch points: `WorldTiles.chunk()` and `Simulation.regenChunk()`.
- The underworld is the land read again (`underSpot.ts` `underAt`, data `RealmDef.lattice` + `SiteDef.under`):
  rivers/lakes run on below with shores (a way crossing them = a deck of its bridge tile); places with `under.cavern`
  get a big open cave (`under.ruin` > 0: the place's own buildings stand in it, decayed; `under.folk`: a share of its fallen houses lived in by folk of those roles, one household per `room` m² of floor (a big hall is shared, `NpcData.door.shared`), a hearth at each door, a common `store` per stretch `apart` m wide, families (RPG.md), kept on their routine by the same people systems; `under.folk.beds` lays fungus beds by each door (`caveBed` grows `caveCaps`), which they cut with a knife by chores, carry and eat (a routine word 'home' = their own door); they take no errands up, and hostile habitats with `clear` keep off; `dwellersSmoke`); every road/path/trail is an
  artery on its exact line, taller for greater ways, paved by rank with kerbs and wall lamps (`lattice.way`); the rest is
  halls + corridors on a 16 m grid (`underPlan.ts`, `underRooms.ts`), dug by **biomes** (`content/underBiomes.ts`,
  `underBiome.ts`): regions ~`lattice.zone` m across (halls, caves, crypts, mines, archives, grottoes), likelier under
  the land biomes they `favours`. A biome sets rock/vein tiles, floors, 'rooms' or 'caves' shape, hall sizes, heights,
  link chance, rubble, doors (share locked) and scatter; its weighted **rooms** add pillars, wall `lining` (shelves),
  a `gallery` (slab walkway on two walls + fine stair, `underLevels.ts`), `tiers` (stacked floors, below), `sink`
  (ramped pit), `pool` (flooded pit) and scatter. **Tiered halls** (`underTiers.ts`, written by `underLevels.ts`
  `tierLevels`): squared halls ≥ 9 m across, clear of land rivers and caves, built `levels` floors high (2–3,
  `height` m apart; the roof rises to fit): deck 1 round all four walls (2–3 tiles), deck 2 over two of them, an open
  well in the middle to drop down, a flight from the floor along the well to deck 1 and one up deck 1 to deck 2
  (`stairFine` a metre a tile, or a `rampLow`/`rampHigh` ramp half that, which narrows the decks to fit), flips rolled per
  hall (kept off the doorway line), `holes` = deck tiles fallen in (never on the way up). Old halls, mines (ramps) and
  archives (book stacks) dig them; dark rivers keep out of them; `tierSmoke.ts` climbs both flights and drops off the deck. **Skylights**
  (`skylights.ts`, `lattice.skylights`): a `share` of halls at least `minHall` half wide whose roof is `minCeil`+ m high (not
  great halls) open a ragged hole over the middle (in a tiered hall, over its well) and 1–3 cracks from it, only where the
  land above is clear of places (and their barrows and walk-in stairs), ways and water within `clear` m. Below,
  `roofLatticeChunk` leaves those roof cells out and raises a rock lining `chimney` m round them, the shaft widening `flare`
  m per m per metre up inside the hall (`shaftAt`) (`shaftAt`), so a slanting sun or moon still reaches the floor near midday and midnight; above, chunkgen lays the
  same tiles as a `sinkhole` (`solid`: walkers keep off; `drops`: it has no floor) and `fissure`s, sinks the ground `sink` m into it (terrainSample sinks
  the drawn land the same) and drops boulders (`rim`) on its lip. All from the seed, so a party sees the same holes. The light
  comes down them in render/env.ts (sun by day, `light.moon` by night); rain falls through (`volume.openSky` is true under the
  hole, so splashes, wet floors and soaked travellers follow). **Falling in** (`sim/fallThrough.ts`): whatever goes below the
  ground of a `drops` tile leaves the land: travellers by a `through` ticket (only who is in the hole; speed kept, set at `shaftTop`; hired folk
  come down beside), anything else alone (into the stashed realm, or a `Departure` with no players where the party may part). A floor laid over
  the hole holds. The roof is open `wide` m past the pit so a leap clears it, and a rain `pool` deep enough to take the fall lies beneath
  (`poolAt`; `dugAt` = the hall before it). Flying up out of a shaft comes out on the land. The hole's light counts for sight too (`lightAt.ts`).
  `skylightSmoke.ts`, `holeKit.ts`. `lattice.streams` = rivers of the dark alone (noise band; bridged where corridors/ways cross).
  Furnishing (`underFurnish.ts`): realm + biome + room scatter per hall (`robbed`: share found open and empty); `at` middle/corner/wall/any/path (path = out in
  a corridor: traps); mounted things are felt onto a real wall face (`onWall`), never doorways or air; a spot another thing's body already covers is
  nudged 1.5 m or skipped (a chest never lands in a sarcophagus; `query.near` sees things made earlier the same tick).
  Locked doors: a tile with `lock {key, into}` (`lockedDoor`); the key (used up) turns it into `into`; ground and cells alike.
  **Linked things** (one trait, `sim/effects/links.ts`): a thing with `ThingDef.linked` holds `Entity.link` (effect targets) and
  `Entity.on`; switching it puts a `signal` effect on the queue for each target. `press` (plates: on while something of
  `minMass` kg, by `weighs`: a body, a dropped or thrown stone, a heaved crate, lies within `reach`) and `pull` (levers,
  loose stones: a hand, any blow, shove or spell force flips it). A door tile with `TileDef.linked` swings to a signal
  (ground or whole cell leaf; a body in the way jams it); `stuck` = no hand moves it ('' = says nothing: hidden doors
  `hiddenRock/Tomb/Vault` wear the wall's name and face but are timber, so a blow knocks hollow and they break or burn);
  paths treat a shut stuck door as wall. Biomes place them by data: `doors.linked` rows (tile, share, deep, `by` = what
  works it, `at: 'door'` = in the corridor beyond), `underFurnish.linkDoors` links one per door. Pictures `<sprite>On`. `linkSmoke.ts`.
  **Depth and air**: scatter rows and habitats take `deep`/`shallow` (`tiles.depth`, 0 on the surface); deep rows add bigger
  bands, covens and the blind `paleHunter` (brain `listener`: senses = short all-round touch, keen ears, follows prints by nose; faction `deep`);
  lamps thin out deep; wolves only near cave mouths, rats in cellars. `UnderBiomeDef.air {heat, damp}` (else
  `lattice.air`, warmer by `deep` at full depth) is the air below: `feltCold.landChill` reads it everywhere underground.
  **Depth** (`underDepth.ts`, `lattice.depth.far`): 0 at a place's stair down, 1 far from every one; read from the seed
  (`featureRoll` decides a place's population, so stairs are known unbuilt). Scatter and loot entries with `deep` need at
  least that depth (a placed thing keeps `Entity.deep` for its loot); doors lock more deep (`doors.lockedDeep`).
  Improve the land and the underworld follows. Roof: every open tile is capped from its ceiling to its tallest
  neighbour's + `shell`, so there is no gap to climb through (realmSmoke floods it to prove it).
  `RealmDef.places.name` names the caves on the compass ("the depths beneath {name}").
- `sky:false` = no sun/stars/clouds/rain; `ambient`, `fog`, `glow` (lamp carried), `mood` (music).
- Passages (`StructureDef.passage`, form `passage`, `builder/passage.ts`; the `barrow` recipe): a population entry with
  `build` (a site's stair down) joins the plan as that structure, mouth at the entry's spot (`siteStairs.ts`): the turn
  that meets no building, else the one that meets the fewest cells of building, which leave the plan with their homes; only
  water moves the mouth (nearest dry spot within 12 m), and a place nearly all under water gets none. Never stood up bare. Chunkgen sinks the ground inside its walls (`digPassages`), so its stair goes down into the land, then a
  square S of hallway and a second stair to a sealed foot (never in water). The drawn land sinks the same (`passageDig.ts`,
  `WorldSample.sunk`). Its way (`wayDown`, `portal.walk`: taken by crossing the line through it the way it faces, `angle`; the twin's
  way faces back up, so turning back crosses it, while a friend walking on behind, or a step back after a crossing refused
  for a far friend, crosses nothing; `sim/interaction/portal.ts`) stands mid-hallway with an `Entity.passage` ref. Crossing swaps the realms and
  `passageTwin.ts` meets (or raises once) the same hallway below, open at the foot, outside in the realm's rock, with a
  tunnel dug to open floor, solid things of that realm in it removed; the party walks on with its speed and motion, only lifted to the twin's level; anyone of it outside the hallway is set down a step past the twin's way, on the side they arrive on (`travel.ts walkOn`).
  Render eases the light between realms (`env.ts realmEase`), so the swap is unseen. Check: `passageSmoke.ts`.
- Ways: `ThingDef.portal`, always `walk` (no way is taken by pressing a key; a save's things of kinds that left the game are left behind on load; `stairSmoke.ts`). Whole party must be within `RealmDef.gather` m. On return the
  surface catches up (<= 200 interaction passes, 10 a tick: `SimState.catchUp`). `RealmDef.wipe` = where a downed party wakes (no `arrival` way is raised there: they must find a real one); a player who wakes unrevived (wipe or by the road) leaves their bag where they fell.
- **Who eats whom below** (`content/deepLife.ts`, `ai/foraging.ts`, `ai/weaving.ts`, `ecology/afterDeath.ts`, `rolling.ts`): caps feed
  shellbacks and rats (`eats` things by trait, beds regrow); spinners web the narrow ways and hang what they catch in silk; pale hunters
  take meat over you and leave you be while fed; what bleeds below grows grave caps, which feed the grazers. A shellback curls and
  rolls (hurts what it meets), and one fed by hand follows you. All rows and traits, no creature named in a system. `foodWebSmoke.ts`;
  `underCensus.ts` counts who you meet and what a tick costs, `deepShot.ts` draws them.
- **Who has business below** (`content/deepFolk.ts`, `trailMarks.ts`, `delving.ts`, `ai/delvers.ts`, `social/trailTalk.ts`): groups belong to a
  realm (`GroupDef.realm`) and, below, walk hall to hall (`world/underRoute.ts`: never a locked door or a gate). Lamp crews come in by a
  way up, pile an arrow at every hall, dig, load a led beast and go home by their arrows. An arrow turned or knocked down (by you, or by
  a beast) sends them wrong: they knock on the stone, the town above asks after them (`lampLate`), you can lead them out, or put the arrow
  right, or find the cold lamp with their names. Thieves go in by the same arrows. All of it `TrailMarksDef` data. `bandsBelowSmoke.ts`.
- `RealmDef.scatter` lines what lies in every hall (`under` limits it to halls under given places); `habitats[].realm`
  says where a creature lives; below, a habitat's `tiles` are biome floors, so each biome has its own life (bats roost in
  caves, grottoes and mines, cave rats carry off food and gnaw urns open, hexers keep crypts and archives). **Seeps** (`seep`, `ThingDef.drips`, in caves, grottoes and a few halls)
  let drops fall from the roof: a `drip` event (drawn falling), then a splash where it lands (heard; rings on water), a soak
  (wet floor, puts out fire), oftener while it rains on the land above (`rainAt`/`soakAt`); `dripSmoke.ts`. Flyers under a
  roof steer by the floor beneath and the ceiling over them and turn from walls (`ai/flocking.ts`). `underLifeSmoke.ts`. There is one dungeon: every way down reaches the same network.

## Crafts: the airship (`sim/craft`, `content/crafts.ts`, `types/craft.ts`)
- Ship kinds are data: a `ShipPlan` (`content/shipPlan.ts`: length, beam, deck heights, envelope, stays, hatch, ladder,
  plank, cathead, materials) generates hull, envelope, stairs, cuts and standard fittings; `content/crafts.ts` adds
  flight numbers, stations, lamps and cargo per kind (airship, trader's cog, raider sloop, skiff; `SHIP_PLANS`). Their far
  pictures are made from the plan (`content/shipFar.ts`). Each craft takes the first free dock slot (`rules.crafts`,
  `row` to a row) and clears room for the biggest kind; a frame view draws only its own slot's bricks, and none past
  `GPU_STRUCT.range`. `craftMotion` walks all entities once a tick, then each craft looks only near itself.
- A kind's hull is laid once (`warmHulls`, a kind a step as the world starts) and copied into the slot by whole bricks (`Volume.stamp`, `clearBox`), so a ship appears in under a millisecond.
- Wrecks (`sim/craft/craftWreck.ts`, `CraftDef.lift/storm/crash`): what is left of its envelope cells is counted every 2 s;
  under `lift.keep` it cannot rise and sinks up to `fall`, under `lift.whole` of all cells its frame answers nothing. Rain
  over it shoves it with the wind (`storm.push`) and presses it down (`storm.down`). Meeting ground or a hillside past
  `crash.speed` batters hull and riders there. A company whose ship is a wreck is lost; its hands keep their goods. Check: `wreckSmoke.ts`.
  Mending (`sim/hulls.ts`, recipes with `makes.hull`): aboard or beside it, each load of cloth or planks puts back the nearest missing cells of the kind's plan (`crafting.patch`).
- Stations work more than their own channel: `StationDef.axis` (forward, strafe, rise) is the key that moves it, and
  `works` lists other channels that station reaches (the wheel: W/S throttle, Space/Shift lift, eased back when let go),
  unless another player stands at that channel's own station (`craftSystem.work`). At a station the prompt names every
  key it takes and the helm band (`render/ui/helmPanel.ts`) shows bearing, speed, climb, height, wind and aether.
- Deck dressing is data: `content/crafts.ts dress()` places pennants, a figurehead or skull, bell, galley stove, chart
  table, hammocks, rope coils, sandbags (and a cog's cargo nets) from the plan; things in `thingsShips.ts DECK_THINGS`,
  art in `content/shipDeckProps.ts`.
- Ship crews are data: `content/crews.ts` (`CREWS`: who, which ship, posts, where they sleep; `CREW_POSTS`: the fittings a
  post keeps, whether it works its station, keeps the night watch, roams between tasks, looks out). `crewShip`
  (`sim/craft/crewBuild.ts`) puts a company aboard; `sim/ai/crewing.ts` runs each member while their brain is calm:
  board by the rope ladder, keep the post (a clear spot by the fitting, found once), go below to the hammocks after dark (`ai/crewBunk.ts`: they truly lie in them; travellers may too, and passengers lie down with their leader; a bed's `off` is kept relative to it, so a moving ship carries sleepers)
  (the rest keep watch), and find the way along the plan's walkway (`content/shipWalk.ts`: points and links round the
  hatch, up the stairs, through the cabin door) when the way is not clear. A foe it cannot reach from a ship aloft is let
  be; any other fight is its brain's. Crews never despawn. A ship with a `course` is flown there by whoever keeps its
  helm (`sim/craft/crewHelm.ts`), working the wheel and levers as a player would; nobody at the helm, nobody steers.
  Standing still at its fitting a keeper shows the fitting's (or post's) `stance` (`content/posturesAboard.ts`: wheel,
  lever, winch, tank, chart, stove, lines, lookout; `bodyCues` adds `manning`). A party member whose leader is aboard a
  ship with its ladder down joins as a `follows` post (`passenger`): up the ladder, near the leader on deck, no station;
  the leader ashore, down after them (aloft, they wait aboard).
- Travelling groups (`state.groups`, `sim/groupSystem.ts`, `sim/groupClock.ts`, `content/groups.ts`, `content/journeys.ts`,
  `rules.groups`): sky companies and ground bands are one system. Each kind is a data row (`way` sky or ground, `count`,
  `homes`, `member`, `needs`, `journeys`, `renew`; `ship` for a crew's ship, `size`/`pitch` for a band). Needs (grown per
  game hour) pick the journey worth most (where to, stay, eases, risk, `note`, `told` rumour); raiders and patrols hunt prey within `reach` (`meets`, `wards`, `show`, `storms`: RPG.md). Far
  A journey with `finds` (delve, `sim/delving.ts`, `delveSmoke`): that share of the place's chests, urns and loose things goes into `Group.cargo` (`haul` names them as wares; a place not yet raised keeps `book.picked`), sold onto racks where they next trade; up close hands go from find to find (`ai.seek`). Gone badly, those ashore die there (`book.fallen`, laid out when a traveller comes) and their home puts a find quest.
  from everyone a group is a record moved by the clock (two points and two ticks, one roll on arrival); within its way's
  `show` (`rules.groups.ways`) the way builds it (`GROUP_WAYS` in simLoop: `craft/skyLive.ts` ship and crew, setting down
  on open ground with `ashore` posts down the ladder; `places/groundWay.ts` people and camp), nearest first while their people fit
  `rules.groups.bodies` (and `most` per way), folding back past `fold` (ground: `rules.awake`, past it they would freeze).
  Bands on foot keep to roads: `setOff` lays `Group.via` over the seed's links between places (`world/groupRoads.ts
  roadVia`: routed ways where known, else the bend each is first tried on), found afresh when made near a traveller;
  `groupAt`/`legTicks` follow it and members trek point by point. A band about getting no nearer (`rules.groups.stuck`,
  `Group.stall`) tries another road, then turns back home, then camps where it is: never arrives by the clock.
  Anyone holding a chain tied to a craft (`Entity.clings`: a crew climbing its ladder, a player on the anchor chain) is
  carried with it and lets go with its speed (`hangs`); a thing chained to one craft never rides another's box. A ship sets down right on its clear spot (helm
  arrives within 2.5 m on a `land` course; the spot keeps 1 m of room round the hull), moves off a roof it rests on,
  and reads the ground whenever it is loaded; hands ashore walk to the place's square (within 260 m) by a found way
  (`crew.walk`) and back to the ladder. A resting anchor pulls a ship at most 3 m/s. Far stand-ins keep their
  picture up close (no cells to take over). A share of ship legs fly up at `rules.groups.ship.clouds`. Far ships are drawn by
  `render/entities/farFleets.ts`; friends get ship legs in `SharedLog.groups` (needs left out). Folk tell of a group within
  its way's `talk` (`sim/social/groupTalk.ts`). The Call a travelling group cheat brings one past you. Host-only; saved with
  the land realm. Checks: `fleetSmoke.ts`, `bandSmoke.ts`, `bandLiveSmoke.ts`.
- A craft's hull is ordinary cells of the 3D layer kept at a quiet dock (`rules.crafts.dock`) and shown elsewhere as a
  moving **frame** (`VolumeFrame`, `sim/world/volumeFrames.ts`): `floorBelow/ceilingAbove/solidBetween/topAt` also ask
  every frame, `cellOf` maps a world point to the frame's cell, `placeOf` maps a cell back (fire light/smoke/sound). So
  standing, bumping, blows, fire, frost and rain work per cell with no craft code. GPU draws each frame by turning the
  eye into its cells (`gpuStructures.draw` views). Frames are set each tick from the craft entity (pos, z, angle).
  Far off (past `GPU_STRUCT.range - fade`) the cells dither out while the craft's own art picture (`airshipFar`, origin
  = pivot at the keel) dithers in over the same band; `ThingDef.far` keeps that picture drawn out to 1.5 km. Crafts get no random
  sprite spin, so its view angle follows the real heading.
- `CraftDef` = hull boxes (`fine: true` = half-metre grid; the airship's curved hull and envelope are swept by
  `content/hullSweep.ts`, which keeps the shell of a solid and shapes each cell by which sides face the air: bilge,
  rounded slope, rounded corner) + fittings (`fill` = a station's starting value, the tank starts with fuel) + what each
  named channel does (thrust, turn, climb, fuel), wind share, thin air, clearance, horn cruise. Stations
  (`ThingDef.station`) write a channel: E takes it, movement keys move it, it eases to the middle while manned, holds
  when left; `feed` stations take items (aether crystal = 900 s, burnt only under power). No fuel: it sinks and moors.
  `ThingDef.store` = hold (shown as a bag, drag to and from your own), `onJump` = launching plank, item `calls` = sky horn: not in the start kit; a carpenter builds the `airship` recipe to order (real goods, long bench work), the horn's first call brings its ship from `called.from` m off and marks the horn `#<deed>` (`CraftData.deed`); a marked horn calls only that ship, silent once it is gone.
  Hull sweeps keep every cell with air even diagonally beside it, so shaped skin cells always have a block behind them
  (`scripts/hullTight.ts` floods the real shapes and fails on any pinhole). A call ignores the wind until touchdown.
  `Fitting.loose` = lies aboard and rides like anyone on deck (crates, barrels and lanterns are fixed fittings);
  `Fitting.tie` + `ThingDef.chain` = a chained thing (the anchor, carried and thrown with G): `Entity.tether`,
  `sim/craft/tether.ts` keeps it within the chain, a taut chain to one lying still holds the craft and swings its bow
  round; `CraftDef.weigh` names a channel (the anchor winch lever) that, pushed hard over, hauls it back aboard (`haulIn`, as a
  horn call does: `TetherData.reel` shortens the chain at `CraftDef.reel` m/s, dragging it up, then stows it); climbing any hanging chain is `sim/player/climbing.ts` (forward climbs, looking down climbs down, jump lets go,
  forward at the top steps onto a floor). A fixed fitting with a `tie` (the rope ladder) only hangs, never holds the
  craft; `ThingDef.links` = what its line is drawn with (rungs). A horn call hauls loose chained things back aboard
  (`haulIn`). `ThingDef.vane` = a fitting that points downwind (windsock); `spin` = frames turned through with the
  craft's speed (propeller), `smoke.fx/pace` = its trail. Crates and barrels in the hold are loose. Area effects
  (blasts) reach frame cells too (`volume.framePoints`), so a fireball or frost spell burns or freezes the ship.
- `craftMotion` (host and a guest's foresight, `sim/foresight.ts`) moves the craft and carries every body inside its
  box (`Entity.aboard`): standing, on stairs, jumping, falling. Entering, a body's speed becomes relative to the craft;
  leaving (over the side, off the plank) it keeps the craft's speed. In the air bodies keep their momentum (air control
  only adds; knockback fades only on the ground). Fire on a ship's cells spreads: `matter.place` gives a spot's world
  position, so it is never "far from everyone". Ships cast shadows (`render/gpu/gpuFrameShade.ts`).
  Only a body over the craft's own cells comes aboard (`volume.floorOn`), so the box sweeping past a house takes nothing.
  `CraftDef.low` lets the box start before the keel's corner (the envelope overhangs hull on all sides). Ground is
  sampled every metre under the whole box, buildings included (`volume.worldTop`, the world's own cells): below it the craft is lifted out at once, ground rising faster than it can
  climb stops it. Within `still` m of its resting height the wind leaves it be (full share at twice that).
  Render: frames, chains (their tie follows the drawn craft) and lights use `poseBetween`; on a guest, what it
  foresees (crafts, fittings, itself) is drawn by its own tick time. A rider's view turns with the drawn craft
  (`render/rideTurn.ts` adds its turn to the mouse look each frame, host and guest alike; `craftSmoke`).

## Ruins
Ruins are settlements gone to ruin: `village` layout in `content/sites.ts` with weighted `styles` (ring, street, cross, scatter) over decayed recipes
(`ruinedKeep|Tower|Hall|Cottage`, `brokenWall`, `brokenGate`), so they share the builder, wall faces and far LOD. Their barrow sits in the courtyard.

## Add / change
- New realm: a `REALMS` entry + portals/habitats naming it; new ground kind only if needed (ground generator).
- New building: `structures` recipe. New shape: append to `shapeTable.ts` (never renumber). New door kind: a tile with `shape: 'door'` named in `materials.door`.

## Checks
`scripts/volumeSmoke.ts`, `fineSmoke.ts`, `doorSmoke.ts`, `realmSmoke.ts`, `passageSmoke.ts`, `stairSmoke.ts`, `underSmoke.ts`, `underLifeSmoke.ts`, `tierSmoke.ts`, `skylightSmoke.ts`, `matterSmoke.ts`, `matterFireSmoke.ts`, `craftSmoke.ts`, `shipSmoke.ts`, `shipKindsSmoke.ts`, `helmSmoke.ts`, `crewSmoke.ts`, `fleetSmoke.ts`.
