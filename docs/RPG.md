# Player, progress, creatures, social (sim/player, rpg, ai, ecology, social, interaction, persistence)

**Purpose:** what a character can do and become, how creatures think, how people talk, and how it is saved.
**Never:** name a creature/item/skill in a system (use traits and `content/rules.ts`); use `Math.random()`.

- `player/playerSystem.ts`: first-person movement, swim, glide, carry/throw, runebook preparing, "poke" -> use request.
  Gliders are items with `glide: GlideDef` (`player/gliding.ts`): `soar` 0 drifts (burlap), 1 flies where you look and trades
  dive speed for height (wyvern hide). They are worn on the 'back' body region (paperdoll slot, `armour` with no protection);
  only a worn one opens (`wornGlider`). `glide.trail` = motes left behind each wingtip. Check: `glideSmoke`.
- `rpg/rpgSystem.ts`: skills grow by doing, pick up/use/drop/wear items, shared party quest log. Bag layout is UI-only.
  The bag is `actor.inventory` (players and creatures alike, `bagOf(e)`); a thing's `carries` loot fills it at spawn and
  all of it drops on death (plus `onDestroy.loot`). Creatures ask for the player's pick-up/throw via `actor.wantPick/wantThrow`.
  Big things (crates, pots, barrels) are lifted and heaved by everyone through `actor.holding` + `wantLift/wantHeave` (`rpg/carrying.ts`); the player's F key asks the same way.
- `ai/` : one thinking loop for every creature. `senses.ts` gathers what it notices; `handling.ts` = `grab`/`throw` behaviours; `carrying.ts` = `lift`/`heave`/`smash` (senses gather `props` for them). `behaviours.ts` is the library (`BehaviourDef` in `types/defs/brains.ts`);
  a creature's brain is an ordered data list in `content/living.ts`. Villagers are creatures with a brain + role.
  Fighting: `hunt`, `defend` and `follow` take a `style` (FightStyle, `STYLES` in living.ts) run by `tactics.ts`: mode
  'spar' circles just out of reach facing the foe, steps in to strike and back out, guards (`wantGuard`) or backs off from
  a wound-up blow, fans out round a foe with its side (`flank`), and when hurt or maimed (`wary`) keeps off towards friends.
  `wiles.ts`: `mend` drinks a healing item from the bag (`actor.wantUse`, the player's own use) or rests out of sight;
  `cover` hides out of a foe's line of sight (walls, rises, 3D cells, big solid props) when hurt or (`recharge`) between spells;
  `lure` goes round an armed trap (`contact` thing) and waits beyond it so the foe walks over it. Check: `wilesSmoke`.
  `paths.ts`: A* over 1 m cells (tiles, 3D walls, floors within a step, doors count as open), straightened; `goVia` walks it
  (`ai.path`/`ai.aim`), opening shut doors ahead. Long ways come back partial and are searched again from nearer.
  Townsfolk routines: `RoleDef.routine` (else `rules.routine`) lists place words per day part + `rain`; `hauntNow`
  (content/routine.ts) picks one per person per day; `npc.haunts` holds each person's spot per word (set in worldPopulate;
  any building in the site plan counts, not only dwellings; every building kind a village lists is raised at least once).
  Folk start the day at home. A walker held fast on a found way for 1.5 s finds the way again (`ai.stuck`).
  Sensing counts height and needs a clear line eye to eye (`matter.clearLine`: ground, walls, doors, 3D cells); an attacker
  is noticed anyway. Night eyesight and wildlife both ask `isDark` (content/day.ts): the underworld is always dark.
- `ecology/`: wildlife comes and goes by habitat and time of day; factions remember what the party did.
- `social/`: dialogue, trade, quests from `content/roles.ts` templates. `topics.ts`: Daggerfall-style menus "Where is..."
  (places = `Location.landmarks`, people = where `hauntNow` says they are) and "Tell me about..." (rumours, `RoleDef.about`);
  all words in `content/talk.ts`. Folk who dislike the party (`talk.refuseBelow`) refuse directions.
  `party.ts`: hire townsfolk for `rules.hireFee` (they take the party's faction, `isFollower`), "Let me see your gear" opens
  their bag in the hold window and their paperdoll (wear/remove `on` their id), dismiss returns them to `factions.folk`.
  The `follow` behaviour (villager brain) keeps them with the nearest traveller and fights what threatens the party.
  Not yet: they stay behind when the party changes realm.
- Barks (`social/barks.ts`, one system, last in the tick, reads `ctx.heard` = this tick's events): a thing with `speech.barks`
  says a line (a 'say': bubble + its voice) for moments: events (hurt, kill, allyDied, fire, rain, thunder, magic, statuses as
  `status.<id>`), its brain turning to a behaviour (`do.<kind>`), its routine sending it somewhere (`go.<place word>`, else
  `go.work`), hired/dismissed, loot near, greeting a traveller, idle chatter. Lines: `content/barks.ts` + `barksFoes.ts` by set;
  odds and quiet time: `content/speech.ts` `BARK_RULES`. Only talkers within earshot of a traveller bark. Check: `barkSmoke`.
- `interaction/`: the world's own rules (fire spread, drying, rain, traps, doors, containers) over `ctx.matter`.
- `persistence/`: fflate save; also how the world is sent to joining friends. Version bump refuses old saves (fine in dev).
- `cheats/`: debug menu entries from `content/cheats.ts`, each names an action the sim knows. "Held item" rows (generated from
  lists there) set one handling number of what you hold (`tuneHeld` in `content/handling.ts`), live until reload.
  Menu (`render/ui/cheatMenu.ts`) has a search box (Enter runs the first match). Your switches live in `PlayerCheats`
  (god, fly, noclip, one-hit, unseen, no load, speed); world ones in `SimState.cheats` (stop every mind, day speed).
  "Look at it" cheats march along your view (`sim/cheats/cheatAim.ts`): inspect (health, limbs, mind) or zap with plain
  effects from `content/cheats.ts` ZAPS, so creatures, tiles and 3D cells all react.

## Add / change
- Creature: `things` + `habitats` entries; new behaviour kind = type + one function in `BEHAVIOURS`.
- Skill growth, currency, start kit, hours, factions: `content/rules.ts`.
- Villager job: `roles` entry listed in a site's `villagers`; its day = `routine` place words (building recipe ids work).
- Town trades (`content/rolesTown.ts`): a recipe's `staff` puts its roles to work there (living over the shop, at most
  the site's `staffed` buildings); `RoleDef.body` picks the creature (guards: `guard`, armed, brain `guard`), `sign` the shop sign.

## Checks
`scripts/mechanicsSmoke.ts`, `simSmoke.ts`, `cheatsSmoke.ts`, `dataSmoke.ts`, `gearSmoke.ts`, `senseSmoke.ts`, `handsSmoke.ts`, `townSmoke.ts` (paths, routines, topics), `partySmoke.ts` (hire, follow, fight, dress).
