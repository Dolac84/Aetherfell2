# Boats, the sea and what lives in it

## Boats (`content/boats.ts`, `sim/craft`)
- A boat is a craft (docs/REALMS.md, airship) whose `CraftDef.float` says how it rides: `draught`, `rim` (floor to where the sea comes in), `bears` (kg), `keel`, oars, sail. `floating.ts` lifts it by weight and swell, drives it, grounds it, lets water in by holes and over the rim; `craft.flood` 0..1, 1 = lost. A load, a hole and a big wave all make her lower.
- Going down (`craft/sinking.ts`, numbers `rules.sea.sinking`): she leans (`craft.tilt`, on the volume frame, so decks, riders, fittings and the drawing all lean) toward where her holes are, water puts out the fires it reaches, full she plunges by that end ever faster, planks come up, and `undertow.ts` draws swimmers in. `hullWakes.ts` boils the water over her, `gpuHullWater.ts` draws the water inside her, `audio/hullSounds.ts` groans.
- Hulls come from `boatPlan.ts` measures (or a drawn plan for the cog); her cells are matter like any other: they burn, break and are mended from aboard (`craftMend.ts`, planks and cloth). `sail.ts`: square canvas in cloth cells, drawn by the angle of the wind, ripped by too much of it.
- Fittings (`FittingDef`) are things with traits: `oars`, `helm`, `sheets`, `bail`, `moors`, `grapnel`, net, lamp with `turns` (shutter). A new boat = a plan, a `CRAFTS` row, a ship thing, a recipe.
- `mooring.ts` ties up at posts; `bumping.ts` hull on hull; `tether.ts` lines, tow and grapnel; `shoved.ts` any `push` effect moves a hull by weight and fills her canvas (air rune, blasts); `hullRoom.ts` is the one place that knows where a hull is and what it touches.
- The swell is one function of place, wind, rain and tick (`types/water.ts` `swellWaves`); sim, swimmers, floats and the water shader all read it. Rules: `rules.sea.swell`.

## Surf (`types/surf.ts`, `rules.sea.surf`)
- One rule, from the tick and the swell's height: waves stand up off an open shore, break, run up the land to a height and slide back, every eighth the biggest. A shore is open by the share of sea about it, so ponds, creeks and harbours lie quiet; so does a frozen one. `sim/surf.ts` answers for a spot (`breakers`, `washOver`, `washed`, `surfDrag`, `broach`, `overSurf`).
- What it does: lifts and drives swimmers, boats and loose goods (they strand at the top of the wash), slaps whoever stands in it, wets bodies and sand, puts out fires laid too low, takes blood and prints, drowns noise (`startle.ts`), and swamps a boat lying side on to it (`floating.ts` `fill`).
- Drawn by the terrain shader (`gpuSurf.ts`), which reads the shore's distance and openness from the height map's third channel (`gpuShore.ts`, codes from 64 up); spray and rinsed prints by `SeaSurface`; heard by `audio/surfSounds.ts`.

## Harbours, islands, lanes (`sim/world`)
- Site kinds with `shore` stand on the coast (`siteShore.ts`); a site with `harbour` gets piers with berths, posts, ladders and lights, a dug basin and its own boats (`crossings.ts`, `moorings.ts`). `ports.ts` finds where a ship comes in (a berth, else the nearest beach), one place a look (`survey`), kept in `Location.falls`: never ask for it whole in a step. `seaLanes.ts` finds ways round every coast, pure from the seed.

## Ships' companies (`content/groups.ts`, `journeys.ts`)
- A group kind with `way: 'sea'` sails its journeys: fishers, traders, sea wolves. Far away it is a cheap record (`groupClock.ts`); near a traveller `craft/seaLive.ts` builds ship and crew and sails them for real (`seaHelm.ts` picks a heading; `ai/boatCrew.ts` rows, bails, boards, swims back).
- Terms (`craft/seaChase.ts`): sea wolves hail a craft with a traveller aboard (`Group.terms`, `ai.terms`): strike none of them and they take half the hold's worth and half your silver, then go; strike and it is a fight. Goods afloat turn them aside; they keep off lived-in places. Check: `termsSmoke.ts`.
- Robbers (`seaChase.ts`): how far they see a ship shrinks with no light aboard after dark and with rain round her (`lightAt.ts` `hullLight`, `adrift.ts` `foul`). A caught ship is grappled, boarded, emptied; the place she was bound for hears of it and asks for help (`content/quests.ts` `convoy`, `overdue`, food fetches).
- Ships lost far away drift half full for some days with part of their goods (`adrift.ts`, `craft/derelict.ts`). Storms keep crews in; a serpent's stretch makes losses likelier (`HabitatDef.wrecks`) till it is dead.

## Fish and beasts (`content/fish.ts`, `content/sealife.ts`)
- Fish are rows (`FishDef`: water, `realms`, depth, bait, fight, stock), counted per stretch like herds, so a ground can be fished out. `shoals.ts` runs them; `ecology/angling.ts` is the rod, for folk and travellers alike; `netting.ts` the net.
- Swimmers are creatures with `actor.swim` (`ai/swimming.ts`: ways `dive`, `feed`, `haul`, `prowl`, `ram`). `ram` finds hulls by sight, way and glow. Habitats with `water` spawn by depth (`shoal`, `fresh`).
- Dark rivers: the underworld lattice's `water.boats` leaves old boats along the banks; candlejaws there rise to a light, so row dark or buy time with meat.

## Drawing and sound
- `render/vfx/seaSurface.ts` holds the sea of this frame (swell and near hulls); `gpuSwell.ts` moves the water, makes whitecaps and keeps water out of open hulls; `hullWakes.ts` presses the water field and throws spray. A boat must sit on the drawn sea: `seaViewSmoke` holds the shader's waves to the sim's. Farther than she is built she is one picture (`farFleets.ts`), laid at the same depth in the water.
- `audio/hullSounds.ts`: water along the hull, oars, creaks, bow slaps.

## Checks
`boatSmoke`, `harbourSmoke`, `fishSmoke`, `seaSmoke`, `surfSmoke`, `adriftSmoke`, `beastSmoke`, `darkRiverSmoke` (area `realms`), `seaViewSmoke` (area `render`). `scripts/seaKit.ts` finds open sea and a haven.
