# Content (src/content): definitions as data, one table per TYPE

**Purpose:** every kind of creature, item, tile, place, rune... is a plain entry read by generic systems.
**Never:** a theme pack file; an id inside a system (`if (thing === 'wolf')`); numbers in systems that belong in
`rules.ts`. Tables are data: grep an id, don't read a whole table. Tables may exceed 300 lines.

`index.ts` collects all tables into `CONTENT`; `validate.ts` checks every reference (run at start-up and in `check:sim`);
`helpers.ts` has `thingDef`, `weaponStats`, `rollLoot`, `fillText`... Shapes of definitions: `src/types/defs/*.ts`.

| Table (file) | One entry says |
| --- | --- |
| `materials` | how matter reacts: flammable, fuel, resistances, floats, sound class |
| `tiles` (+`tileCodes` ledger, `surfaces`, `palettes`) | ground/wall kinds, also the material of 3D cells; textures; colours |
| `biomes`, `world` | landscape kinds (first fit wins); land shape, roads, water numbers |
| `countries` (+`folkways`, `tilesFar`, `creaturesFar`, `barksFar`) | far lands: climate, how their folk live, what they have, lack and pay for |
| `things`, `living`, `people` | entity archetypes by traits (body, health, actor, brain, light, portal...); brains, factions, habitats; kinds of person (one body, own `mind`) |
| `items`, `gear`, `loot` | goods; weapons + armour (`gear:<form>:<material>:<quality>[:<enchant>][~<make>]`, worn ids end `@wear`); drops (`deep`: only found that far from a way out; gear `wear`: share of durability left. Finds are stuff and broken things: masterwork is `made`, never found; battered gear is scrap, recipes `scrap:<material>`; check `treasureSmoke`) |
| `runes`, `spellcraft`, `statuses`, `effects` | spell syllables, ongoing conditions, mote bursts |
| `sites`, `nameStyles`, `roles`, `structures`, `shapes` | places (each with name patterns, one picked per place; `folk` picks its villagers' name style), name styles (parts + patterns, `composeName`) for place and villager names, villager jobs, building recipes, 3D shapes (append-only ledger) |
| `art` (from `looks`, `forms`, `smallForms`, `props`, `itemGearArt`, `itemWeaponArt`, `itemWornArt`, `itemGoodsArt`) | every picture built from parts (`ArtDef`, types/art.ts): creatures, trees/rocks/plants, made objects, item pieces (`item.<name>`); one assembler draws all |
| `realms`, `sky`, `day` | spaces; cloud layers (rain comes from the wind, `skyWeather.ts`); the day clock |
| `particles` | particle kinds: weight, wind, drag, bounce, fade, size |
| `talk`, `barks`, `barkRules`, `villagerNames` | conversation topics; townsfolk bark lines and how often; names |
| `rules`, `hud`, `cheats`, `viewmodel`, `moves` | world-wide numbers/choices; screen colours; debug entries; held-item poses; body moves per swing way |

Thing traits (systems act on these): `body` `health` `material` `actor` `brain` `carry` `container` `light`
`onImpact` `onDestroy` `contact` `projectile` `talk` `portal` `use` `mount` `sprite` `sounds`.

## Recipes (content only unless noted)
The rule: a new kind goes in the table of its *type*. These lines show where common types live; they are not a full list.
- Creature: `things` + `habitats` entry. New behaviour *kind* needs code (see RPG.md).
- Country: a `countries` row, its weight in `world` `countries`, biomes with `when.country`, a style of names, and one thing only it gives that is wanted elsewhere (countrySmoke).
- Each meat has its own roast (item + recipe row, `heat: true`): a new beast's meat needs both, so the fire keeps what went in.
- Potion/food: `items.use: Effect[]`. Throwable: `thrown {speed}`. Break reaction: `onBreak {radius, effects, into}`. Light: `items.light`.
  Any item can be held, swung, thrown and broken by default (`rules.items`); `durability`/`weapon` only to override.
- Weapon or armour: one entry in `gear.ts` (form with `slot` + `parts` naming art pieces `item.<part>`, material, quality, body part). Enchantment: one
  `gear.enchants` entry (`hit` effects, `resist`, multipliers). Resolve with `itemDef()`, never `items[id]`.
- How a piece was made (any tier or wear): `gear.makes` dials (`content/gearMakes.ts`), a `scale` (-1..1: stat multipliers, art pieces
  stretched by `grow`, short/long words) or a `pick` (option swaps art piece `item.<piece>.<option>`, switches on features, multiplies stats).
  Rolled gear gets a make number; plain ids have none. Worn look of a feature: a part in `worn.<piece>` (shell units).
- What stuff yields when broken: `yield` on a material or tile (loot table + tool kind + skill); raw goods/tools: `itemsGathered.ts` (`tool`, `tags`).
  Recipe: a `recipes.ts` row (inputs by item or tag, makes an item or a thing, tool, heat, seconds). Made things: `thingsMade.ts` (`hitch` carts, `store` crates). The making window groups it by `craftGroups.ts` (traits only; add a heading = one row).
- Rune: `runes` entry (+ stone item `rune:<id>`, loot). Condition: `statuses`. Material behaviour: `materials`.
- Tile/building material: `tiles` entry (+ `surfaces`; town building looks live in `surfacesBuild.ts`); code uses `tileCode('id')`. A district's look: its `materials`/`tiles` in `sitesWards.ts`; its folk, dress, prices, private ground and thieves: its row in `districts.ts` (RPG.md, City districts); what is said there: `barksWards.ts`. Landscape: `biomes` (order matters).
- Tree/rock/plant: an `art` entry (`forms`/`smallForms`) + a `tiles` entry whose sprite names it. Prop or creature: an `art` entry (`props`/`looks`) named by the thing's `sprite`; give it a `gait` if it walks.
- Travelling group (traders, raiders, troupes...): a `groups.ts` row (way, member, homes, needs, journeys) and any new `journeys.ts` rows; ships and camps come from its way.
- Job/quest: a `quests.ts` row (goal, givers, `on` events or a standing need, words); no code. Guild: a `guilds.ts` row.
- Place: `sites` entry (a new layout *shape* needs code, see WORLD.md). Building: `structures` recipe in a site's list.
- Look of a state on stuff (soot, wet, oil, frost, fire): `matterStates.ts` row. A brand-new state also needs its name in
  `SHOWN_STATES` (types/matter.ts) and storage in the chunk and brick (code). `freezes`, `dries`, `stain` give it behaviour.
- Realm: `realms` entry + portals/habitats naming it. Tuning: `rules.ts`.
- Underworld region or room: an `underBiomes.ts` entry / a `rooms` row (tiles, pillars, lining, gallery, sink, pool, scatter).
  Its stuff: `tilesUnder.ts`, `surfacesUnder.ts`, things `thingsUnder.ts`, pictures `propsUnder.ts`. Locked door: tile `lock {key, into}`.
- New reference field: add a line to `validate.ts`. Text that varies: `fillText()` templates.

## Pictures
Nothing is hand-drawn. Parts carry a colour **region**; individuals fill regions from palettes (`'@name'`) at draw time.
