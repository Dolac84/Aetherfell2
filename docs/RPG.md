# Player, progress, creatures, social (sim/player, rpg, ai, ecology, social, interaction, persistence)

**Purpose:** what a character can do and become, how creatures think, how people talk, and how it is saved.
**Never:** name a creature/item/skill in a system (use traits and `content/rules.ts`); use `Math.random()`.

- `player/playerSystem.ts`: first-person movement, swim, glide, carry/throw, runebook preparing, "poke" -> use request.
  Gliders are items with `glide: GlideDef` (`player/gliding.ts`): `soar` 0 drifts (burlap), 1 flies where you look and trades
  dive speed for height (wyvern hide). They are worn on the 'back' body region (paperdoll slot, `armour` with no protection);
  only a worn one opens (`wornGlider`). `glide.trail` = motes left behind each wingtip. Check: `glideSmoke`.
- `rpg/rpgSystem.ts`: skills grow by doing, pick up/use/drop/wear items, shared party quest log. Bag layout is UI-only.
  The bag is `actor.inventory` (players and creatures alike, `bagOf(e)`); a thing's `carries` loot fills it at spawn and
  all of it drops on death (plus `onDestroy.loot`). A player who wakes alone comes to in the square of the nearest found peopled place nearer than `player.respawn`, else at it (`wake`, playerSystem); one who wakes away (or a wiped party) leaves the bag as one
  `rules.items.fallenBag` (a `store` thing, `spent`: gone once emptied, no `despawn`) where they fell. Creatures ask for the player's pick-up/throw via `actor.wantPick/wantThrow`; one that picks up anything is marked `took` and never despawns with it.
  Big things (crates, pots, barrels) are lifted and heaved by everyone through `actor.holding` + `wantLift/wantHeave` (`rpg/carrying.ts`); the player's F key asks the same way.
- Gathering and making (`content/crafting.ts`, `sim/rpg/crafting.ts`, check `makingSmoke`): broken stuff (tile, 3D cell, or a
  killed thing) rolls its `yield` (tile's own, else its material's: a loot table, a `tool` kind, a skill) for whoever broke it:
  the held item's `tool` (gear forms and items) lands blows `gather.toolStrike` harder and drops all of it, else `without`; what breaks into more rock (a vein into hewn rock) drops it at the struck face.
  A digging tool with nothing in the way strikes the ground in front (grass, brush, paths, gravel, sedge, sand, mud, peat break into themselves, only to their tool).
  A tool striking its own stuff wears `gather.toolWear` of a plain blow (tools carry their own `durability`). Raw item pictures: `content/itemRawArt.ts`.
  Recipes (`content/recipes.ts`): every input touched (bag scan, items + `tags`, `sheet.touched`) -> `sheet.known`; input `craft`
  starts `actor.working`, ticks by real seconds (paused past `crafting.reach`, broken off if hurt), takes inputs, gives an item or
  sets a thing down. Window: `render/ui/craftWindow.ts` (K). Skills `craft`, `labour` (carry limit `rules.carry`).
  Laid by hand (`rpg/placing.ts`, check `buildSmoke`): walls, panels and doors face you; slopes and ridges (`climbs`: stairs, ramps, ridges) climb away from you, a ridge running across.
  Pieces (`content/pieces.ts`, `sim/rpg/pieces.ts`, check `pieceSmoke`): every recipe that lays a cell, paves, raises a kit or sets a thing down makes a derived item `piece:<recipe>` (`ItemDef.places`) into the pack, nothing more. Held (use it, or the paperdoll hand), `handlePiece` keeps `actor.aim` (spot from `buildSpot`, `ok`, kit cells `x1`/`y1`) each tick for the ghost (`vfx/kitGhost.ts`, red when it cannot go); input `click` places it (`build`, event `placed` for sound, dust and the hand pushing it home) and the next of its kind comes to hand; held down, the button lays again every `crafting.lay` ticks where it can go (`player.layAt`); the ghost shows a shaped cell's own surface in its turn; `turnPiece` (T) adds `player.pieceTurn`. Melee does not swing a piece. The gaze stops at solid things too. Kits check room first (`kitProblem`) and stand where you face.
  Heard and seen (`workMaterials`/`madeMaterial`): a stroke each `crafting.stroke` ticks of `actor.working` (`audio/workSounds.ts`, `vfx/workDust.ts`), `crafted` the finish, `placed` a piece landing.
  Workplaces (`content/stations.ts`, check `stationSmoke`): a recipe's `at` needs a thing whose `workplace` kind stands within
  `heatReach` on the same floor (bench, forge (also heat), anvil, tannery, loom); smithies and workshops are furnished with them.
  Gear (`content/gearRecipes.ts`): every form x material with a `worked` item gets a `make:<form>:<material>` row (`grade`: quality by
  Craft over `level`, `rules.crafting.grade`, own make roll). `mend` mends the held piece with one `worked` item at its workplace (a material's own `mends: {item, at}` comes first: yew and ash with a plank at a bench).
  Enchanting (`enchant` recipe at an `altar`: deep below, and among standing stones): `enchantPlan` binds what an enchant row `binds` (a found thing) into the held piece;
  each carried `shard` (aether crystals) adds strength (id `:embers*2`, `gear.rules.enchantStep/strongest`); `rules.crafting.misfire` bursts the enchant's `hit` in an area.
  Plants (`content/tilesPlants.ts`, `picking.ts`, check `gatherSmoke`): everything that grows has a `yield` and a cut tile that comes back in warm air; `yield.turn` = only in its season (`bearing`).
  E picks into the bag, a sickle takes more, a blast wastes it (`effects/spotEffects.ts`). Brewing: `heat` recipes at any fire (`fireIn`: `contact` heat or a thing's `hot`), strong ones at a `cauldron`; `forage` errand.
  Learning: `discover: false` recipes come only from people (`trade.teach`), `notes:<recipe>` or watching; `lore` = one lesson for a family of them. Guild rank pays (`GuildDef.perks`, `perkOf`).
  Crafters go over to their bench, pot or fire (`ai/chores.ts` job `make`); with nobody left growing food a hungry place sends someone to its fields (`families.ts` turnToLand).
  Grades (`content/craftGrade.ts`): `grade` recipes (gear, bars, leather, cloth, planks, tools) roll crude..masterwork (`GearQualityDef.rank`) from Craft over `level`, mean quality of inputs taken (best first; ungraded work takes the poorest), other workplaces at hand, a battered workplace, the tool's quality/wear and `make.pace` (`rules.crafting.grade`, `paces`); plain goods carry it as a mark `id^fine` (types/items.ts `splitGrade`/`ungraded`; recipes, counts and touch read the plain id), stuff has its own `ItemDef.grade`, yields with `grade` (veins) come out graded. The window shows odds and causes (`render/ui/craftForecast.ts`), recipes half known (`halfKnown`: an input touched, `sheet.hinted` by a crafter's `teach.ask` in talk, or watched), and for binding the shards chosen (`make.shards`) and slip odds; a slip loses the rune and one shard.
  Building (`sim/rpg/placing.ts`, check `buildSmoke`): `makes.tile` lays a cell where you look (settles down its column until held; `shape`, `tall`),
  `ground` paves, `structure` raises a kit (`sim/raise.ts`, shared with the build cheat). A thing with `claims` you set down adds `state.homes`
  (owners = players, `guarded` inside a city); you wake there. P (input) works the last recipe again (asked mid-work, it keeps going).
  World ties: `notes:<recipe>` items (`content/gearRecipes.ts`, item `recipe`) teach on pickup (lectern loot); errand `mine` (smiths) and errand `cart`
  (journey traders pull a loaded handcart when met on the road, `roadCart`; it sleeps away with them); taking from a guarded home not yours emits `stole` (news deed).
  Ore by depth: under-biome `vein.deeper` bands (underSpot) pick richVein/deepVein; stumps regrow via tile `later`.
  Crafters: a role's `trade.teach` sells its first unknown recipe in talk, and watching them at the workplace for `crafting.watch` s teaches it (`sheet.watched`).
  `trade.make` (sim/social/services.ts, which also holds mend/teach/tend): standing at their workplace they keep `keep` of each recipe on the rack
  (`crafterWork`, inputs off the rack; sold goods restock it), and take orders (fee + goods, `working.for` gets the piece). `trade.rent`: their
  workplace is theirs while they stand by it (`keeperIn`) until rented (`sheet.rent`). Anyone `working` shows the `work` body state (stay put AI).
  Forging as chosen: input `make:<form>:<mat>?dial=option&...` sets `sheet.make`; `makeFor` (gearMakes.ts) finds a make number that fits.
  Kits raise at their middle size (`content/kitPlan.ts` `kitSite`); while one is worked, `vfx/kitGhost.ts` outlines it in motes.
  Placed, a kit's frame rises by hand (`sim/rpg/raising.ts`, `actor.raising` + `working`, not sent to friends): its lowest course at once, then `crafting.raise.cells` a stroke for each player standing by (`raise.reach`), hurt or not, waiting while you are away or someone stands in a cell; furniture is set in once its floor is laid; K stop leaves it half raised.
  Hauling (`rpg/carrying.ts`): F on a `hitch` thing hitches it (`actor.towing`/`towedBy`), `tow` rolls it `gap` behind, it comes
  loose past `loose` or in deep water; `towSpeed` slows the puller by load x ground `roll`. A destroyed `store` spills `stored`.
  Making and building count what is stored in the cart you pull (`pulled`; `craftProblem`/`haveFor` take its goods, `takeInputs` takes from the bag first, then the cart, theft rules as any store).
- Making a traveller (`content/making.ts`, `Making` in types/player.ts): a new journey, a host or a joining friend first picks
  `picks` skills (each starts `boost` levels ahead via `raiseSkill`, the same growth as levelling), a weapon, an armour class
  (all crude pieces, plus `wornToo`, the burlap glider), and a look (`player.look`: art variant, height/build stretch, exact colours,
  features), and where they come from (`making.origins`: stat leanings and a kit from home). `startKit(content, e, making)` checks every choice against the lists (a friend's may be anything). Check: `peopleSmoke`.
- Falls: landing faster than the body row's `MotionDef.fall.safe` costs `share` of full health per m/s past it. Item `hangs` (rope, `rpg/ropes.ts`): used facing a drop it is tied at the lip as a craft-less tether (`TetherData` with no `craft`), climbed like any chain, picked up at its foot. You wake at a home you own in this realm before any town. Check: `climbSmoke`.
- `ai/` : one thinking loop for every creature. `senses.ts` gathers what it notices; `handling.ts` = `grab`/`throw` behaviours; `carrying.ts` = `lift`/`heave`/`smash` (senses gather `props` for them). `behaviours.ts` is the library (`BehaviourDef` in `types/defs/brains.ts`);
  a creature's brain is an ordered data list in `content/living.ts`.
  People (`content/people.ts`): one body (the traveller's) and the shared `person` brain; a kind of person (villager,
  guard, hexer, raider) only sets side, starting gear and `mind`: likes per behaviour (rolled ±`rules.people.spread`
  into `ai.likes`, tried most liked first, 0 = never), fighting style, runes and `spells`. A job = `routine` like + role.
  Every actor has the same sheet (`actor.sheet`, types/player.ts): stats, skills, stamina, aether, runes, prepared spell,
  channel; magic, skill growth, stamina and rune stones work for all. Own feelings `ai.feels` (entity id -> -1..1) sit over
  the side's: hurt lowers them, killing a foe nearby raises them (`ecology`, `rules.people`); senses read them first.
  Fighting: `hunt`, `defend` and `follow` take a `style` (FightStyle, `STYLES` in living.ts) run by `tactics.ts`: mode
  'spar' circles just out of reach facing the foe (keeping full pace while the foe runs off, so a quicker hunter runs it down), steps in to strike and back out, guards (`wantGuard`) or backs off from
  a wound-up blow, fans out round a foe with its side (`flank`), and when hurt or maimed (`wary`) keeps off towards friends.
  `wiles.ts`: `mend` drinks a healing item from the bag (`actor.wantUse`, the player's own use) or rests out of sight;
  `cover` hides out of a foe's line of sight (walls, rises, 3D cells, big solid props) when hurt or (`recharge`) between spells;
  `lure` goes round an armed trap (`contact` thing) and waits beyond it so the foe walks over it. Check: `wilesSmoke`.
  `paths.ts`: A* over 1 m cells (tiles, 3D walls, floors within a step, doors count as open), straightened; `goVia` walks it
  (`ai.path`/`ai.aim`), opening shut doors ahead. Long ways come back partial and are searched again from nearer.
  Fine treads in a cell (doorsteps) are climbed one by one. Brains with `doors` open doors in any walk and shut them
  behind (`ai.shut`); kept (watch) doors are left to the watch.
  Townsfolk routines: `RoleDef.routine` (else `rules.routine`) lists place words per day part + `rain`; `hauntNow`
  (content/routine.ts) picks one per person per day; `npc.haunts` holds each person's spot per word (set in worldPopulate;
  any building in the site plan counts, not only dwellings; every building kind a village lists is raised at least once).
  Folk start the day at home. A walker held fast for 1.5 s (judged by how far it really got, `ai.stuck`/`ai.held`) plans again, and one held short of a spot a few steps off (walled in, past a shut door) waits beside it for 30 s instead of pressing at it (`ai.balk`); a goal past one search box is searched in stages; the way needs head room for a 1.75 m body; steering feels ahead with the body's whole footprint, so a line that grazes a trunk or pillar turns aside instead of catching a shoulder. A walker never goes for prey on the wing. Bodies move by their body type (`content/motion.ts`, `actor.motion`, default biped; `sim/ai/gait.ts`, check `motionSmoke`): brains say where to go and face, `drive` gathers and sheds speed at `accel`/`brake` and only reaches full speed going the way the body faces (`side`, `back` shares: people sidestep and back off, beasts turn to go), and `turnSystem` (run right after the brains and again last, one tick's turning shared) turns the body at most `turn` (standing) to `turnRun` (at full speed) degrees a second, scaled by size, faster winding up a blow; a blow starts only once the body has come round to its foe (`facesFor`) and stays on it through the wind-up. `ai.yaw` is a working note (not sent). `scripts/lifeBench.ts <kinds> <minutes>` counts held walkers, odd spots, repeated barks and wild deaths (with what dealt the last blow) in a village, a city or the wild. `scripts/fightBench.ts [rounds]` pits AI sides against each other on a flat meadow (fight length, swings landed, wins).
  Sensing counts height and needs a clear line eye to eye (`matter.clearLine`: ground, walls, doors, 3D cells); an attacker
  is noticed anyway. Night eyesight and wildlife both ask `isDark` (content/day.ts): the underworld is always dark. In the dark
  how far someone is seen hangs on the light where they stand (`sim/lightAt.ts`, the same LightDefs the picture uses: held
  torches, lamps, spells, burning bodies/ground/cells, the underworld lamp): `sight` × `dark` in the black, up to full in full light.
  Every kind's senses are one row, `BrainDef.senses` (`SenseDef`: sight, dark, arc, behind, ears, trail, trailByEye, alarm),
  read by `sim/sight.ts` (`sightTo`, `facingShare`): outside its arc it sees `behind` of the way (fading over `senses.edge`),
  except someone it saw within `senses.keep` s (`ai.aware`), its target or attacker; law witnesses use the same facing.
  `alarmOf` (rules.senses.alarm): a weapon out speaks a bark (`sawDrawn`), bleeding/burning also adds fear that `avoid` reads.
  Check `senseSmoke`, `stealthSmoke`.
- Hearing (`ecology/startle.ts`): each event type carries `rules.senses.loud` m (footsteps by speed, worn kg and ground sound,
  `senses.step`). `startle` brains bolt within their own `startle` m; brains with `heed` get `ai.heard` for a noise someone of
  another side made that they cannot see (steps only from those they dislike) and walk over (`heed`, not while on a job/errand/band/crew).
  Reach is × the kind's `ears`, cut by each wall/shut door/ground tile on the line (`matter.muffle`, `senses.through` by material sound).
- Trails (`sim/trails.ts`, `state.trails`, not saved): every walking body on ground that takes prints (`SurfaceDef.print`, the
  drawing's rules in content/tracks.ts) leaves one per tile, fading over `TRACKS.life`. Behaviour `track` (`ai/tracking.ts`,
  `ai.trail`) follows the freshest print of someone disliked within `senses.trail` m (by eye: only as far as light allows).
- Pace (`content/pace.ts bodyPace`): one rule for player and AI (Athletics, swim, guard, wind-up, load past `carryLimit`, tow; `rules.pace`). Check `paceSmoke`.
- `ecology/`: wildlife comes out of herds (`sim/herds.ts`, `state.herds`, saved): each `rules.herds.size` m stretch keeps a count per wild kind
  (`per` × the habitat's most at once, grows back in `regrow` days); spawns take from it (only where no traveller sees the spot,
  Wild spawns roll their own dice (hash of tick, habitat row, traveller), so a new beast row never shifts the world's shared dice.
  else out at `herds.far`; a row with `water` where it is that deep, `fresh` for rivers and lakes), wanderers going away give back, kills and far hunts (awayLife, errandScene quarry) thin it. Check `herdSmoke`.
  Factions remember what the party did; `clear`: stays that far outside places with villagers.
  Flyers (`actor.fly`: speed, climb, cruise height, spacing, flock radius; `ai/flocking.ts`): behaviour `flock` steers boids
  each tick in mode 'fly' (keep apart, match, close in, one heading picked by the oldest bird up, height over ground,
  treetops and roofs), lands (mode 'land') beside flockmates, by `lure` food or high up, and lifts off together;
  `actor.aloft` = no gravity (stunned flyers drop). `spook` bolts (flyers take off, walkers run) from fire, harm, another
  kind within `within`, or `ai.startled`, which `ecology/startle.ts` sets for brains with `startle` m from loud events;
  its own kind within `spread` catch it. `hunt` takes `upTo` (prey mass ratio), `within` and `sated` (seconds after a kill it lets beasts and folk go by, never players); nobody chases a flyer overhead.
  Wild cast: wolves, deer, finches, crows, foxes (den), hares, boars (sounder). Check: `wildSmoke`.
- Needs (`content/needs.ts`: NEEDS, ERRANDS; `sheet.needs` 0..1, people only): grow by the hour, raise the behaviours they
  `drive` (`wantOf` in `waysOf`), ease at routine place words (`at`, 'work' = first morning place; may pay/earn coin,
  `ecology/needs.ts`) and by `sate` effects on food. Behaviours `sate`, `seek`, `errand` (`ai/needsWays.ts`).
- Resting (`sim/rest.ts`, `rules.rest`, check `restSmoke`): Z lies down anywhere, E on a thing with `sleep` (a bed) lies down in it (a family's bed is still trespass, `used`). Each game hour lands the bed's `sleep.hourly` (else `rest.rough`) on the sleeper; you rise by your own keys, a blow, a foe within `near` coming for you (it also forbids lying down), a new day part once rest need is at most `rested`, or `most` hours. While every traveller in a world lies down, `main.ts` runs extra real sim steps each frame (`speed`, `budget` ms; host only, guests just watch); the view lies low and dims.
- Folk asleep (`sim/ai/sleeping.ts`, behaviour `sleep`, `ai.asleep`, check `sleepSmoke`): home at night they go to the nearest bed of their house with room (`sleep.holds`), upstairs too (`findPath`'s `toZ` searches two floors), else the floor; hired hands lie down with their lead. Asleep they witness nothing and only snore; `rouse` (a noise at `rest.ears` of hearing, a blow, a fire, being spoken to) wakes them for `rest.roused` s. A sleeper lies at the bed's `sleep.lie` and turned as it is (`physicsSystem.ts` `abed`), drawn on the bed's own picture (`spriteRenderer.ts`). A posture's negative `rise` lowers a body onto the ground, never through it (`hangs`: a rider).
- Needs felt (`rules.travel`, `sim/world/travelNeeds.ts`; cold from `sim/world/feltCold.ts`, shared with the frost and breath pictures; check `needsSmoke`): on for everyone unless the world cheat Pause needs (`cheats.noNeeds`) is set. Travellers' hunger and rest grow by NEEDS perDay each second and ease by the same `sate` (food, the bed); `chill.need` follows the land's chill. Folk (any lively body with `sheet.needs`) are staged the same way. Past a stage its `lasting` status goes on: `rest`/`mend` give `sheet.rested`/`mends`; the worst (starving, exhausted, freezing) also slow the feet and starving/freezing hurt with kind `want`, timed by the clock (lasting statuses' `every` run on `tick + id`). Eating/drinking channel by category (`rules.items.channel`/`doing`, an item's own `channel` wins); a blow breaks it off, a status's own ache (`EffectRequest.ache`: bleeding, starving) doesn't; food whose sated needs are all below `travel.full` is refused.
- Rescue (`sim/rescue.ts`, `rules.after.rescue`, check `rescueSmoke`): folk who bear you no ill run to a fallen traveller and raise them (tend job `rescue`), or have brought you in when you wake in a town. They expect thanks
  (talk, silver or a gift) within `days`, else think less of you. The blow that felled you leaves a scar (`player.scars`) that shows and that folk remark on.
- Life away (`world/awayLife.ts`, `rules.life`): each place sends needy folk on errands (journey along the road to a
  neighbour, hunt/trap in the wild for prey whose drops fit, delve down the nearest way down); far away they are never
  stepped, each stage ends by the clock (`errandWay.ts`), one roll settles a hunt or delve (loot, wounds, or `lost`: they
  wake dead where they fell, bag spilled). Sleepers are filed by area (`placeSleep.ts`, OUT list for errands) and caught
  up on waking (needs, healing, fading feelings, routine spot). Which errand: `pickErrand` weighs need, job (`jobs`: the
  need may be less pressing) and likes (`drawn`). Met at the spot (arriving live or woken there, `errandScene.ts`) they
  lay their `camp` and their `quarry` is about. A `dig` errand (mine) is only for those carrying that tool (smiths' `tools`: a pick);
  at the spot they pick up what lies loose of their `store` kinds, else strike the nearest face yielding to it, ore veins before plain rock
  (`ai/digging.ts`, tiles or cells), so live miners bring home what they really dug (`mineSmoke.ts`). A `realm` errand (delve) passes its way's `door` (the stair) into that
  realm (`errandRealm`); at a barrow the way runs in at its mouth, down its stair to the hallway's way and out of the twin below
  (`passageWalk.ts`), so delvers are seen walking down and up; kept realms run their errand folk by the clock and hand them over (`crossRealms`), so delvers
  are met in the deep and climb back out. Saves keep only folk with something lasting
  (`persistence/keepFolk.ts`, `rules.life.keep` a place); the rest are `Location.dropped` seats, remade near (`refill`).
  Parties (`errandBand.ts`, `ErrandDef.band`, `rules.life.band`): housemates or folk drawn to the same errand go along
  (`Errand.band`: lead, slot, size), walk in file behind the leader, share the danger and stay as long. Each brings home a
  story (`ErrandDef.story`, a News on themselves; `lost` for a companion who did not come back), told first-person
  (`talk.gossip.mine`) and retold by others.
- `social/`: dialogue, trade, quests (`questTalk.ts`, rows of `content/quests.ts`), joining guilds (`guildTalk.ts`). `topics.ts`: Daggerfall-style menus "Where is..."
  (places = `Location.landmarks`, people = where `hauntNow` says they are) and "Tell me about..." (rumours, `RoleDef.about`);
  all words in `content/talk.ts`. "Tell me about..." also asks about themselves (their keenest like, a pressing need),
  what they need, what they make of you or of someone in town (their feeling + news they know of them). `answers.ts` `reply` gives every answer, to a traveller
  or another person alike. How kindly = `regard`: their feeling + asker's **charisma** skill (`talk.charm.perLevel`)
  - their own reserve (`mind.reserve`, fixed per person); cold answers are curt and turn personal questions away
  (`talk.tone`), warm ones glad. The window shows their trade, a mood word (`talk.moods`) and the last lines said.
  People talk to each other (`chat.ts`, run by newsSystem; words `content/barksChat.ts`): hello, exchanges, goodbye, aloud near a
  traveller. Only topics with something true to say are asked (`chatTopics.ts` `askable`: news, need, work, family, likes, someone known,
  larder, a sale, the sky); the asker replies to the very answer (`react.<topic>><kind>`, `Said.kinds`; a deed: `heard><cue>`).
  A line may end in `|cue`: what it calls for, answered by `<moment>><cue>` lines (a reply that asks: `then>cue`; `source` = who
  told them, `News.from`, or that they saw it). A plain line must fit after anything. The next line waits until the last is said
  (`lineSeconds`, `content/speechPace.ts`: one timing for voice, bubbles and turns) + `gap`. Speakers use the `talk` posture.
  Someone hungry (any pressing need) may be offered what eases it (`folkDeal`/`folkBuy`). News only spreads this way; a traveller close by gets overheard news in the journal.
  Trade (`trade.ts`, words and numbers `talk.trade`): every person has "Let us trade.", a trade box (`DialogueView.trade`)
  of their goods (rack `npc.stock` + bag, coin too) and your bag; input `barter` {give, take}. They ask value x (1 + ask
  - regard - their want of coin), pay value x (pay + regard + `RoleDef.trade.favours` + need it eases, via `sate` effects).
  Short within `tolerance` they deal but like you less; overpay or gift warms them. Need-easing goods go to their
  bag, the rest on the rack. A seller's silver is the till (coin on the rack, `rules.places.till`): made up from and paid back into the town store by hand (`sim/ai/shopHands.ts`, unseen: placeGoods), never the store's last
  `keep`; option `fund` sends them for more when you bring something dear. Bought-in wares (`boughtIn`) go on to the store past `shelf` stacks, onto the watch (role `arms`) and out with caravans (`rules.groups.arms`); a healer takes `tend.gives` off the shelf to the badly hurt. Check: `shopSmoke`. `trade.mend` (smith) and `trade.tend` (healer: effects on you) are priced the same way.
  `channel` items are read for that long (hurt = broken off, rpgSystem). Check: `tradeSmoke`.
- Travel scroll (`ItemDef.picks`, sim/wayfaring.ts, check `scrollSmoke`): using it opens a page (a `DialogueView` whose speaker is the reader)
  of the land's discovered places, towns first, then nearest; picking starts the reading (`actor.using.to`). It sets you in a town's square,
  or at the edge of a wild place, one way. Whoever stands within the realm's `gather` goes (ticket `near`), the rest stay; a party that can't
  part must leave a realm together. Below, places are as remembered on going down (`PlayerData.places`).
  `party.ts`: hire townsfolk (they take the party's faction, `isFollower`; `npc.hired`) for `rules.hire.days` of a wage made from
  their own skill levels, less as they warm to you; paid at each dawn from the hirer's purse (`payHands`), unpaid they grumble, sour
  and after `unpaid` dawns go home; a traveller leads `most` + charisma; hiring and not paying are news (`witness`, deeds `hired`/`unpaid`).
  Parting, they want back what you took of their own gear (`hired.own`/`took`, `takeBack`): out of your bag, else it is theft.
  Friends: E on a friend opens the trade box with them (`friendTrade.ts`): a gift moves at once, asking back leaves `player.offer` to take or turn down.
  "Let me see your gear" opens
  their bag in the hold window and their paperdoll (wear/remove `on` their id), dismiss returns them to `factions.folk`.
  The `follow` behaviour (villager brain) keeps them with whoever hired them (`leaderOf`) and fights what threatens the party.
  Told to wait (`postOptions`) a follower holds `ai.post` (where and, told while you crouch, `low`: hidden) and `player.waiting` marks
  it for you, near or far. Quiet (you crouch, or `low`) they crouch, keep still tongues and leave a foe be until it is after the party.
  They change realm with the party (`sim/travel.ts` `partyOf`, checked in `partySmoke`).
- How anyone stands with a traveller (`sim/stances.ts`, `content/stances.ts`, `types/stances.ts`, check `stanceSmoke`): ONE answer, `standing(ctx, e, pl)`, a row (mood, trust, `talks`, `follows`, `fights`)
  read from their own feeling, the deeds they know, an open score, their town and, for a hired hand, `Entity.bond`. Never test `feels` or a faction for how someone treats a traveller: ask the row,
  or `asked(ctx, e, pl, ask)` for a request (null, or the words they refuse with and what would mend it). A new request is a row in `asks`, a new grievance a row in `causes`.
  Hands (`social/bonds.ts`, `social/reckoning.ts`): `judge` weighs each deed they see or hear of (their town, kin and own person more); sworn, shaken, torn (stops, comes up, scene `reckoning`: vow, amends, explain, threaten, let go), cowed (walks, will not fight, slips off by night).
  A broken word or silence ends it with a score of their own. Kin and townsfolk of a rival carry word, a sworn hand vouches (`social/goBetween.ts`): once a wrong, they speak and nothing else, as the HARD RULE below asks.
- Barks (`social/barks.ts`, one system, last in the tick, reads `ctx.heard` = this tick's events): a thing with `speech.barks`
  says a line (a 'say': bubble + its voice) for moments: events (hurt, kill, allyDied, fire, rain, thunder, magic, statuses as
  `status.<id>`), its brain turning to a behaviour (`do.<kind>`), its routine sending it somewhere (`go.<place word>`, else
  `go.work`), hired/dismissed, loot near, greeting a traveller, idle chatter. Lines: `content/barks.ts` + `barksFoes.ts` by set;
  odds and quiet time: `content/speech.ts` `BARK_RULES`. A crowd takes turns (`airtime`: calm moments and new talks keep quiet once a few lines were voiced close by; one voiced conversation per spot, the rest `hushed`) and a line said aloud is passed over for another for `again` s (`fresh`; memory beside the state, never saved). Any moment may have `<moment>.<need>` or `<moment>.<like>` lines
  (`barksTalk.ts`), said `personal` of the time by people with that need pressing or that like well above their kind's.
  Moments also include maimed/sawMaimed, trap/trapped, shatter, froze, doused, sawGlide, sawPickup, gearBroke, weather. Only talkers within earshot of a traveller bark.
  A moment's `.friend`/`.foe` lines are picked by how the speaker feels about {who} (`feelingOf`), else `.bold`/`.timid`
  (timid = likes panic); onlookers say `sawHurt` and `deathNear` with {by}.
- How you look (`content/looksSeen.ts` rows, read by `content/seenLook.ts` `looksOf`; check `lookSmoke`): blood, lost limbs, a side's colours, steel, fine clothes, no coat. One reading
  feeds `regard` (tone, prices, gates, hire), sellers' `asks`, `alarmOf` (who steps away) and `social/notice.ts` (turning, a stance, one `look.<row>` line a meeting, `look.better` once a `bad` one is gone).
  Blood: `actor.stains` by the piece it lies on (`sim/looks.ts`): striking up close and being struck add it; water, rain, a bucket wash it off (`rinsed`); wolves smell it (`SenseDef.nose`); drawn by `gearArt` and on your own arms.
  Colours: a gear material with `side` (raiders' crimson) sets `entity.guise`: `feelingOf` takes you for one of that side until one close by finds you out (charisma helps); a guard has it off you (`arrest.colours`) or it goes on the slate.
  The law goes by look: `PlaceBook.looks` keeps what the doer wore and lacked (`marksOf`); only guards who know the face (`ai.faces`) or see a fit (`looksLike`) come; someone else in that coat is `takenFor` them; folk tell it by the look.
- News (`social/news.ts`): talkers within `people.witness` (same sight test as the law: `sim/witness.ts` `sightRange`/`sees`) remember deeds (`news.deeds`: killed, hurt) on `ai.news`; once
  a second one may tell the freshest to a person beside it (`tell.<deed>` line), who likes the doer less or more by how
  they feel about the victim (`heard` line). News rides on the person, so travellers carry it. "News and rumours" in
  talk gives gossip (`talk.gossip`) or an unfound place. Personal feelings now drive greetings, refusals and "murderer!".
  Check: `barkSmoke` (ground and 3D cell).
- `interaction/`: the world's own rules (fire spread, drying, rain, traps, doors, containers) over `ctx.matter`.
- `persistence/`: fflate save (the text of each unchanged chunk and 3D brick is kept from the last one, so an autosave only writes what changed); also how the world is sent to joining friends. Version bump refuses old saves (fine in dev). Load gives a plain reason when it fails; Continue/Load never start a fresh world instead (`mainSave.ts`). `SAVE_SLOTS` slots picked on the title screen (`saveKey(n)`, `.about` line), each save keeps the one it replaces as `.backup`, opened when the save is damaged (`saveSlotSmoke`). Saves lie in the browser's database (`saveShelf.ts`, read once at the start); localStorage only takes the save made as the tab closes, which is then the newest. A changed chunk's text is kept by its `version`: anything saved with a chunk must raise it. Autosave and F5 squeeze the save off the main thread (`serializeSoon`), which is most of a save's time; closing the tab saves at once.
- `cheats/`: debug menu entries from `content/cheats.ts`, each names an action the sim knows. "Held item" rows (generated from
  lists there) set one handling number of what you hold (`tuneHeld` in `content/handling.ts`), live until reload.
  Making cheats (`sim/cheats/cheatCraft.ts`, args `recipe`/`thing`): learn recipes, a recipe's inputs, material piles, instant/free making, unbreakable tools, Craft/Labour level, set down any thing.
  Menu (`render/ui/cheatMenu.ts`) has a search box (Enter runs the first match). Your switches live in `PlayerCheats`
  (god, fly, noclip, one-hit, unseen, no load, speed); world ones in `SimState.cheats` (stop every mind, day speed).
  "Look at it" cheats march along your view (`sim/cheats/cheatAim.ts`): inspect (health, limbs, mind) or zap with plain
  effects from `content/cheats.ts` ZAPS, so creatures, tiles and 3D cells all react.

- Town records (`sim/places/`, `types/places.ts`, rows in `content/places.ts`, `rules.places`): `state.ledger.books[locId]`
  holds a land place's purse, safety, each traveller's standing there (`standing[name]`, `standingOf`; a player's deed puts `share.of` of it on friends within `share.reach`), empty seats and its last few events. Systems queue
  `state.queues.places` notes (raids `RaidDef.note`, sky calls `VoyageDef.note`, lost errands, deaths and their killers,
  quests done); `placeSystem` applies them and mends safety/standing every `every` ticks. Made on first event, host
  only, saved with the land realm, never on the wire. A safe place gives an empty seat to a newcomer (`settle`: the seat
  goes back on `Location.dropped`, `Location.kin` gives them a new name). Folk tell its fresh events (`social/placeTalk.ts`,
  rumours) and greet by its mood (`talk.town`). Check: `placeSmoke.ts`.
  Families' own news (`homely` rows: courting, wed, born, grown, passed) keeps only its last two in the log and is told after the town's troubles.
  A child's body grows with its picture: measure any body with `bodyOf` (content/needs.ts), never `def.body`, which is the grown size.
- Families (`sim/families.ts`, `sim/kin.ts`, `types/families.ts`, `rules.family`; check `familySmoke`): `PlaceBook.kin[seat]` says who lives at a land place:
  names, house, parents (`of`), day born, a bond (`fond`, 0..1, wed). Seats from `BORN` up are people born there. Founded with couples and children on the first visit
  (`foundFamilies`); a family shares its last name (`familyName`), and a bride or groom takes the house's. `familyLife` (from `keepStores`, watched or not) runs courting, weddings, births,
  growing up into a trade, orphans taken in and old age. Births follow how full the store is and need a free bed; hunger from missed meals kills, so numbers
  follow the food (no cap; food trades only as many as the land feeds, `store.land` by role). In sight, bonds grow by real talks (`social/familyTalk.ts`), and
  children walk with a parent and sweethearts with each other of an evening (`companion`, behaviour `follow`). Children can be hurt and killed but are `cherished`: `rules.law.crimes` rows marked so judge it, the town's standing drops at once (all its folk turn on a doer who is no traveller), and they never lose a limb.
  Everyone's end is on `Kin.until`; for their last `old.days` they are an elder (`growOld`: role `elder`, no trade or errands, `Kin.was` still taught to the young). `RoleDef.knows` makes elders remember and tell more (`knowsOf`: news, town log, far places, chat). Dwellers below live the same way: their record is `Location.book`, read through `bookHere`/`booksHere`/`livedIn` (`sim/homes.ts`), as are the law (no watch: they cry `talk.law.lone`, owe no fine, and all near turn on a killer), burials and stores; notes for them wait on `book.waiting` while the party is on the land. Check `dwellerFamilySmoke`.
  Newcomers need an empty house, and come faster the more seats stand empty (`settle.each`), slower below `settle.safety` (by how safe it feels, never shut out); a raid that goes badly far off is `repelled`.
  Long world run (no player, many game days, a day-by-day record, story log and a healthy-world verdict):
  `node scripts/soakRun.mjs soakWorld <seed> <days> [hop] [out]` (`soakJudge.ts` is the list; `soakVerdict` re-judges a record).
- Town stores (`sim/stores.ts`, `sim/places/placeGoods.ts`, `rules.places.goods`): a place's store is real chests, things with
  `store.common` (`storehouse`, population `at: 'store'`: by a village's square, by a city's heart and each quarter's plaza,
  `SiteLayout.stores`), holding its food, wares and silver (the purse: `purseOf`). Folk take from and put in only by hand
  (`sim/ai/chores.ts`, behaviour `chores`, `ai.chore`): by day only (night puts a chore down) reap ripe crops near their haunt with the tool for them (role `tools`),
  pick up what fell, haul their role's `yields` (and food past `goods.own` portions: bought off a traveller or the party) to the nearest store with one in hand, and fetch what their rack lacks
  (`rackWants`: role stock + recipe inputs) back to it in hand; hungry with nothing to eat they take a portion or two from the store (`feed`), and nobody sets out on an errand with an empty bag while the store has food (`errandBand.ts provisioned`). Townsfolk hunger by `needs.hunger.folk`, matched to `goods.eat`; crafters work only from the rack. Each store catches up only
  time nobody saw (`fed` gap over `unseen` hours, at most `most` days, its nearest folk; a place out of sight, folk asleep in
  memory, a day at a time): yields in, makers' `trade.make` recipes (a baker's grain to bread) up to `keep` a day for what is short, each one's meals (`shareOut`: a missed one is hunger, and starving kills), racks filled.
  Notes move goods and silver in the stores themselves (asleep too): errand finds and trade goods in, raids `take` a share.
  A note made up close (`PlaceNote.byHand`) takes nothing by count: raiders really do it. Place raiders each make for a store
  or home chest (`raids.ts markOf`), walk on round a wall till they see it, kick in locked or barred doors (`breach`), and
  carry stacks off in their bags (`rob`, a `took`); kill one and his bag drops them. Check: `homeRaidSmoke.ts`.
  What they carry is `ai.swag`: a sack on the back (`load.sack`, posture `laden`), dropped when they give up or are run down badly hurt, else emptied into the camp's strongbox (`Group.loot`).
  The first theft seen is shouted out; a bell rung in a raid sends folk indoors (`ai.tend` job `shelter`).
- Prisoners (`rules.captives`, `sim/captives.ts`): whoever has given up can be tied (E on them: `social/captiveTalk.ts`, one rope), led (`ai/captive.ts led`, `ai.bound`), asked for their camp, let go, or handed to a guard for silver.
  The watch sends a guard for any left kneeling in or by its place (`places/lockup.ts`, job `seize`) and ties them to its `holdingPost` for `days`. Raiders cut loose a comrade they come near; a traveller doing it is the crime `freed`. Check: `captiveSmoke.ts`.
- Good deeds (`social/goodDeeds.ts`, rows `rules.good`): fires put out, food brought to a bare store, broken walls put back, a grave dug (shovel) where one of theirs fell; seen by its folk they are thanked, told and gossiped. A blow is no crime if they struck first, or with raiders close (`law.answer`, `law.melee`).
  Homes travellers claimed are raided too (`raids.ts` mark `home`): only with goods in their stores and a band within reach, more the more goods, and likelier found under way after days away (`Home.seen`). In a town its own raids take those stores in.
  Prices (`social/trade.ts`) times `scarcity` over the stores standing now. Robbing a store is a `took` like any. Check: `goodsSmoke.ts`.
  A bid counts all you carry of a thing as on the shelf already, so buying out a rack to sell it back never pays; like on both sides of the box cancels,
  and warmth goes by silver over the price, `trade.day` at most from one traveller a day.
  With a traveller about, folk come home at dusk with the rest of the day's yield on their back (`homeFromWork`, less `npc.brought`).
  What lies in the streets `after.litter` hours is fetched in of an evening, never from a traveller's home or deck (`homes.ts laidBy`).
- Quests are one table (`content/quests.ts`, `QuestDef`) read by one set of goal checks (`sim/quests.ts`: cull, fetch,
  find, escort; `Quest.job` names the row). At upkeep (`sim/places/placeQuests.ts`, `rules.places.quests`) a place
  with folk about keeps up to `open` quests (`PlaceBook.quests`): its newest fresh unasked log event a row's `on` takes up (a row with `kin` words: the dead or missing one's own kin ask first, `bereftOf`/`PlaceEvent.kin`, and all of them take to you by `regard`; `bereftSmoke`)
  first, else a standing job from one of its folk whose turn has come (`PlaceBook.asked`, every `every` days, sooner by the
  party's best standing there), only while the world shows the need: a cull's creature alive within `near` m of the place
  (kills count only there; once the party had a hand in it and none are left about, awake, asleep or in a band, it is done), a fetch's goods short in the store (all fetched goods go to the store). Pay from the purse: reward + `each` a head (by foe hp) or portion, x (1 + `liked` x standing). Untaken for `stale`
  days or done: dropped. The journal row names the giver's place and the where-words; the compass marks each active
  quest's spot (find) or the asking town, and `player.fell` (a fallen bag, `dropBag`) until that bag is emptied.
  Rumours: a person keeps `npc.told` keys and tells each once (one journal line, practice only for new answers).
  Checks: `eventQuestSmoke.ts`, `jobSmoke.ts`.
- Night light (`sim/ai/lightBearing.ts`, behaviour `light`, check `nightLightSmoke`): in the dark one person of a side with a torch in
  the bag carries it, weapon at the hip; put away by day or when quiet; a foe near and it falls burning (`Entity.alight`, `burnLying`),
  lights the fight, may set dry stuff alight, and is taken up after. Groups get theirs from `GroupDef.light`, folk from loot and stores.
- Credit: `sim/behind.ts` says which traveller is behind a deed (own hand, throw, a hired hand's). A fire remembers who lit it as
  it spreads (`state.lit`, `EffectRequest.lit`, `Entity.litBy`): who burns in it is that one's kill (folk blame it only on someone
  within `law.see`). Beaten counts like killed, once a creature (`Quest.counted`): giving up (`yield`), or running below
  `rules.rout.hurt` health and getting `clear` (`sim/routed.ts`, event `beaten`); those leave their raid and band and walk away
  (`ai.beaten`: they start nothing more). The place's `defended` thanks follow the same credit. Check: `creditSmoke.ts`.
  Getting away (`sim/ai/flight.ts`, check `fleeSmoke`): a badly hurt runner knows who is after it (`ai.routed`) and keeps going, by the most open way that soonest hides it and round water, till unseen past `rout.shake` m
  or past `rout.sight` in plain view (`ai.shaken`), and never rests within `rout.rest`. Winded they jog (`sprint.jog`), faster than a walk; one beaten who is caught up with (lame, winded, cornered) kneels (`caughtUp`).
- Guilds (`content/guilds.ts`, `sim/guilds.ts`): its members are the folk of its `roles`; one takes you in (talk option)
  at `join.standing` in their place for `join.fee` (into the store). `player.guilds[id]` points: jobs done for a member
  add `per` x reward/10, judged deeds in `against` take off (below 0: thrown out); ranks by `at`. Rank is felt as
  `regard` per rank with its members (prices, tone, hiring), a greeting by title, members-only rows (`QuestDef.guild/rank`),
  and `pardon` of a fine per rank. The journal lists your ranks. Check: `jobSmoke.ts`.
- Ground bands (raiders, caravans, troupes of players, road patrols) are travelling groups (REALMS.md, `content/groups.ts`). A place raid near a traveller
  needs a group of its member kind with a `raid` journey within `rules.groups.raid.reach`; one bound there and arrived
  raids at once (`hit`: once a stay); raiders carry `ai.raid.band`, deaths thin `size`. Places below a journey's `wary`
  Raiders start nothing with bystanders; every other one (`ai.raid.take`) goes only for the goods and leaves laden. Their camps and ambushes keep `places.outside` clear of lived places (`clearHome`, `roadIn`).
  safety are passed over. Up close (`places/groundWay.ts`): at camp its `pitch` (fire, a `stash` strongbox while not
  `looted`), on the road members with `ai.trek`; `live` holds their ids. A caravan seen to a stop sets `seen`; `escort`
  event quests (on `caravanTrade`) are done on the next stop seen, lost if it got there alone.
- Visits that trade (`sim/groupGoods.ts`, `sim/social/visits.ts`, `JourneyDef.cargo/buys`, `rules.groups.deal`): a trade or
  haul journey sets out with real goods (`Group.cargo`: `loadCargo` takes up to `rules.groups.spare` of each kind out of its home town's stores, most-held first; a home never raised yet rolls its seed stock), bound by `draw` for big places (area / distance²); up close they are in its people's bags
  (`handOut`, back on the record at fold: `gather`). There, each goer gets `ai.deal` with a seller of the place nearest where
  it came in (a role with stock), walks up, offers aloud (`talk.trade.visit`) and barters through the trade box rules: its
  goods for the seller's coin at the seller's bid, then buys what it came for, never what the place is short of. Far off the note carries the goods into the
  store (no `bring` any more). Raiders `waylay` caravans (`to: 'prey'`, `takes` a share of the cargo; the town it was bound for hears its `fails` note). A journey with `apart` days never picks a place another group is bound for on it or that had one lately, and one finding it under `wary` on arrival turns back. Checks: `bandLiveSmoke`, `bandSmoke`, `goodsSmoke`.
- Fields (check `fieldSmoke.ts`): a village layout's `fields` lays plots (`site.fields`, `villageFields`) of `crop` rows with
  `between` furrows; farmers' routine word `field` puts them in one by day, where they reap (chores). A `sown` tile burnt,
  or cut where its ground has no `later` (wheat reaps to `reaped` earth), is kept in `b.burnt` as its furrow and sown
  again (tend `sow`: the cost by material, earth = grain, fetched from the store `from` in hand first; mend fetches its
  plank the same way); furrows grow `later` to sprouts then wheat. Unsown spots cut roles with `fields` (`goods.field` each)
  in unseen time. Innkeepers bake grain into bread at the hearth (`trade.make`). Raiders' `kindle` burns it on a place raid, not on an ambush (`raid.prey`).
- Travellers you meet (`sim/groupMarks.ts`, check `travellerLiveSmoke.ts`): a `show` journey (troupe) plays the tavern at `show.parts` of the
  day in a place safe enough (`sim/stage.ts`: the stage, clear spots round it, `drawCrowd`), or the square where there is none; tend `perform` and
  `watch`. The crowd (players count) is the take on its need and a `show` record row; far off the crowd is `most` x safety.
- Tunes (`social/tunes.ts`, `rules.tunes`): whoever plays (`actor.playing`, an item with `plays` in hand: a troupe at work, a traveller by a
  click) emits `tune` each phrase: foes hear it, everyone awake in the same room is `heartened` longer and less lonely, folk toss coins, a
  traveller's tune stops folk nearby and teaches charisma. Troupes take pay for a `round` (the room warms to you) or a `song` of a deed on this
  town's record: standing here and, `Group.song`, in every town they come to.
- A trade eases by the share of goods really sold (`brought`).
  A raid within a `wards` journey's range (patrol, hunt) still falls, and the band makes for it (`answer`): up close each
  hand runs (`ai.haste`) for a raider of its own, heading off one on the move, and fights; `hunt` goes after a raider band
  within `reach` of home (`bandBroken` when caught). A `storms` sky journey sends its hands ashore on `ai.raid`.
- Wealth (`wealthOf` in sim/stores.ts): silver in a place's stores / what they were `founded` with. Folk say lean/flush times (`talk.town`), newcomers settle times it (`rules.places.wealth`), `rich` journeys (raids) weigh by it. The watch offers a friend's fine to pay (`payFor`, row `paidFor`) or turns on a pointed-out friend (`pointOut`, row `pointed`).
  A place starts at its `fortuneOf` (seeded within `rules.places.fortune`; a city home by its district's wealth). `sim/racks.ts` turns wealth round a seller into quality steps (`rules.places.racks`): racks are dressed by it, crafters work at it, and unseen days change pieces a step, the store paying the difference. Counts of gear go by `bareKind` (any quality), so prices don't move. Check: `rackSmoke`.
- Town law (`sim/social/law.ts`, `sim/witness.ts`, `sim/whose.ts`, `rules.law.crimes`, place rows `murdered/thieved/vandal/arson/trespass/fined/slain/paid/heard*`):
  one row per deed by what the law hears (`on`: kill its folk, take a thing with its `site`, break or burn its property,
  use a thing of its that `claims` a home, i.e. lie in its bed). Property: anything with `site` (chest/pantry/body spills keep
  the `site`: `ctx.dropItems(..., site)`), and spots `ownerOf` gives (3D-layer cells and `made` tiles: fields, walls, doors,
  floors) within a lived place; what they yield keeps its `site`. `tileBroken`/`ignited` carry `by` (fire spread has none).
  Judged for anyone with a voice who is not its own folk (on its side), its watch or an open foe, only if a townsperson
  sees it (`seenBy`: range `see`, ×`dark` at night, clear line). Seen: the witness cries (`talk.law.cry[deed]`) and keeps
  the news; a traveller's deed goes on the record, `wanted` adds `fine` (or `worth` × value) and guards within `call` get
  `ai.arrest` (pay or fight; the sum is always read from `wanted`, `slateOf`); anyone else's turns the witness and the watch on them (feels). The same deed by the same hand
  within `hush` ticks is a spree: only the fine grows (row `again`). Check: `deedSmoke`. Unseen: `slain` only. `payFine` (talk) squares it. Other towns learn only from news (`heard` rows) and bands with
  `word` trips (`passWord`); a heard row's `bounty` is then owed there too, so its watch comes to collect (a price on your
  head travels with the news). A guard you owe always hears you out. The party's `standing` in a town feeds `regard`
  (`talk.charm.name`): warmer or colder talk and dearer or cheaper trade. A town below `rules.places.keepIn` safety keeps
  indoors by day (its folk use the rain routine). No world-wide penalty for player kills of folk. Checks: `lawSmoke`, `tradeSmoke`, `townSmoke`.
- Deeds seen (`Actor.act`, `sim/acting.ts`, check `actSmoke`; pictures: `scripts/deedShot.ts`): `act(state, e, stance, secs)` puts any body in a posture row (`content/posturesDeeds.ts`) where it stands;
  its `beat` gives the sound, cry and motes in step (`content/beats.ts`, `audio/beatSounds.ts`, `render/vfx/beatMotes.ts`). New work by hand = a row and one `act` call. Stores are opened through `openStore` (`sim/ai/storeHands.ts`).
  Fires: folk with a `bucket` fill it at a tile that `draws` or open water within `douse.draw` m and fling it (`sim/ai/bucketLine.ts`); `ItemDef.pours` does the same for a traveller's swing. `sim/gathering.ts` calls mourners to a grave and guests to a wedding.
- Bells (`rings` on a thing, `sim/bells.ts`, `sim/places/bells.ts`, `rules.after.ring`): one stands in the open of every
  living settlement (a great one in bell towers). A band at the edge sends someone to ring it: the watch turns out, sleepers
  of other sides wake, raiders hear it too. E rings it; rung for nothing, folk come to see why. A few strokes at daybreak.
- Aftermath (`sim/places/aftermath.ts`, `sim/ai/tending.ts`, `rules.after`, `talk.after`): fires lit, things smashed and
  deaths in a lived place raise alarms (kept in memory only); every `after.every` ticks the nearest free folk get `ai.tend`
  (behaviour `tend`): up to `douse.crew` to a fire (wet the nearest burning spot, `fleeFire` skipped), one to look at a
  noise or death. Its own dead go in `PlaceBook.dead`: one of its folk looks at them, then digs a grave (tile `grave`) in
  rows past the edge (`bury`), note `buried`. Burnt building cells/walls (`burntOut` carries tile and shape) go in
  `PlaceBook.burnt`, mended `mend.per` a game hour from the store (`mend.cost` by material; the store wants them), by a
  worker up close or all at once when days behind; notes `burnt`, `mended`. Old saves' folk pick up new likes
  (`senses.ts catchUp`). Check: `aftermathSmoke.ts`.
  Walls and doors broken by blows are mended too (`tileBroken.gone`; not what a traveller laid), with what fell off them if the store has none. What raiders carry off is kept in `PlaceBook.missing`: dropped nearby it is carried back by hand (`gather`), put back in the store by you (`returned`) it earns standing. A hired hand's death is a `handLost` note at home, and their kin's feelings.

## City districts

- One row a district in `content/districts.ts` (`WardLife`, laid with its build and wealth from `sitesWards.ts` as `DistrictWays`): who settles there, dress, purses, prices, how they judge looks, what stands by their doors, its sound and score (`air`). An NPC's `npc.ward` is the district of their home; `sim/wards.ts` answers for people and places (`wardWays`, `passOf`, `sheltered`).
- Folk (`sim/world/wardFolk.ts`): the site's trades are dealt to houses by the district's `folk` weights (`tradesOf`, the city's totals stay the same), and most spend the day at corners of their own district (`keepToWard`) unless a square is near.
- Crossing in (`crossWards`, once a second, `player.ward`): the sign is told once a visit. Private ground (`keep`, always or at night) lists what would let you by (`passes`); else a resident or guard sends a guard, who orders you out, fines you on the slate, then arrests (`social/law.ts` `turnOut`, `buyLeave`: leave for the day can be bought). `sanctuary` holds off arrest until you shed blood in it; `hush` folk tell the watch nothing of a small wrong.
- Purse thieves (`thieves`, behaviour `filch` in `sim/ai/filching.ts`, `social/purses.ts`): from behind, unseen, with no guard near, never from someone the place likes. Facing them foils it, a companion warns you, a blow makes them drop it and run; caught, talk decides: take it back or leave it with them.
- Checks: `wardSmoke`.

## Fires at night, graves, giving
- **Edge of the light** (`sim/ai/firelight.ts`, data `hunt.shy` on a brain): shy hunters circle a flame's light at night, eyes shining (`eyes` on the thing), and come in when it goes out, one of them is bold, or winter hunger beats nerve. A torch in hand holds them only a few seconds. Fires burn down through `feeds.as` (campfire, lowCampfire, deadCampfire; `sim/hearthwood.ts`); rain or a soaking puts them out.
- **The watch** (`sim/ai/nightWatch.ts`, `rules.camp`): while a traveller sleeps, their hands sit up by turns, feed the fire and shake them awake. A sleeper alone only starts up with a foe within `rules.rest.wake`. `sim/nightFires.ts`: raiders with a clear line come to a traveller's fire.
- **Graves** (`sim/graves.ts`): `PlaceBook.plots` holds whose each is and `talk.graves.how` the words; a traveller's falls are on `PlayerData.falls`. Kin pick flowers and lay them (`tend` job `flowers`); breaking a grave is the crime `dugUp` and gives up its `goods`. Tile trait `epitaph`.
- **Giving** (`sim/social/giving.ts`, rows `rules.gifts`): the first row that fits both thing and person decides what they do with it. New gift kind = a row and its lines in `talk.gifts`.

## Written things
Item trait `writes` (WritesDef): the id's `#n` mark names a record (`of: 'band'`: a group id); used, `sim/rpg/reading.ts`
fills its words from the live record, writes them to the journal once, finds places (`finds`) and puts a band's camp
on the map (`Location.heard`, drawn by `render/miniMap.ts`). A gone band reads `gone`. `GroupDef.writ`: one member
carries it (`groundWay.ts make`): raiders `orders`, caravans `waybill`. Check: `readSmoke.ts`.

## Whose this was
A piece of gear with `#n` on its id is one real object with a `Tale` (`state.ledger.tales`, `types/tales.ts`; rules and words `content/tales.ts`): owner, home, kin by seat, where it is.
`sim/tales.ts` makes them: losses a town starts with (`foundTales`), someone lost on an errand (`lostTale`), someone killed with gear on them (`fellTale`); it lies in a chest of
that ruin, on the ground, or in a raider's hand (`held`), and always falls with whoever has it. `social/keepsakes.ts`: kin know it on sight (once a day; on a neighbour or a rack too),
it is given or sold back in talk or the trade box, laid by the town's graves, wanted back by its thieves, and gives away a killer nobody saw (`hid`). Ribbon: `ItemLook.ribbon`,
art feature `ribbon`. Friends get tales that are out (`SharedLog.tales`); in a split party none turn up below. Check: `taleSmoke.ts`.

## Add / change
- Creature: `things` + `habitats` entries; new behaviour kind = type + one function in `BEHAVIOURS`.
- Kind of person: a `person({...})` row in `content/people.ts` (side, gear, mind); never a body or brain of its own.
- Skill growth, currency, start kit, hours, factions: `content/rules.ts`.
- Villager job: `roles` entry listed in a site's `villagers`; its day = `routine` place words (building recipe ids work).
- Town trades (`content/rolesTown.ts`): a recipe's `staff` puts its roles to work there (living over the shop, at most
  the site's `staffed` buildings); `RoleDef.body` picks the creature (guards: `guard`, armed, likes defend/hunt), `sign` the shop sign.

## Riding and passage
- Riding (`sim/rpg/riding.ts`, `sim/ai/mounted.ts`, check `rideSmoke`): a thing with `saddle` (MountDef) carries one rider. Use it (or a brain's `wantRide`) to get on: `e.seat`/`m.rider`; jump (`wantRide` -1) gets off. Physics skips a rider and sets it on the mount after moving; keys (or `drive()` for folk) write `actor.reins`, a share of the mount's own pace (bodyPace: ground, water); sprint gallops (spends its stamina, `rules.riding`), over `carry` kg it plods. A wild mount bucks (`buck`, less with Athletics) and runs where it likes until ridden `breaks` s: then it takes the rider's faction (a follower; grazer `follow` guard 0). A shove past `riding.keep`, a stun or being downed unseats. Followers mount a spare party mount when their lead rides (`saddleFor`). Guests foresee their mount (foresight.ts, prediction.ts). Posture row `astride` (cue 'riding').
  A cart is hitched behind the beast you ride or that stands by it (`sim/towed.ts`; drag falls with the puller's mass). Food it `eats`, in hand, is fed with E (`riding.feed`: health, wind, trust, a wild one broken sooner). A healer tends whoever of the party stands hurt near by.
  Mounted bands (`GroupDef.mounts`, `sim/steeds.ts`, `mounted.ts ownSaddle`, check `steedSmoke`): some raider bands and patrols ride, a beast each (`ai.mount` / `ai.keeper`); they get up when there is far to go (`riding.own.up`), down to fight, and travel faster far off. With fewer beasts than people (`Group.horses`) they walk. A dead rider's beast is loose and soon broken in; taking a living one's makes them hate you.
- Paid passage (`sim/social/passage.ts`, check `fareSmoke`): a group kind with `fare` (silver/km) sells passage to its leg's place (stopped: the next leg, chosen early as `g.ahead`). Its people (band members, crews; no NpcData) talk only of their road. Silver goes to the seller's bag and eases its coin need; `g.fares` holds who and where to. Leaving, it waits (`waitsForFare`, rules.groups.fares) for a fare within `wait` m not with it (aboard, or within the way's `board` m), then goes without them; arriving, those with it are told (`setDown`).

## Feet and crouching
- `sim/footing.ts`: `step` (`MaterialDef.step` for snow, sand, peat, ash; soaked loose ground = mud; wading depth) goes
  into `bodyPace` as `ground` for players and every brain; `keep` (ground slicker than `rules.footing.firm`: tile
  `slide`, frost/blood) holds momentum in the player's walk and `ai/gait.ts drive`, so ice slides. Physics' `slideAt` lives there.
- Crouch (hold X, `input.crouch` -> `actor.crouch`, any body): `bodyHeight` x `rules.crouch.height` for collisions,
  eye and sight lines; `pace.crouch`, steps `senses.step.crouch` as loud (startle, sound), seen from `senses.crouch` of
  the (lit) sight range (`ai/senses.ts`); stands up only with headroom.
  Postures `stoop`/`creep` (cue `crouching`). Check: `footingSmoke.ts`.

- Cells travellers build are noted in `state.laid` (`noteLaid`, `sim/whose.ts`): theirs to break, no crime, wherever they stand.
- Orders (`orderSmoke`): `working.paid` is handed back if the work cannot be finished; a done one waits a day for its buyer.

## Checks
`scripts/footingSmoke.ts`, `scripts/mechanicsSmoke.ts`, `simSmoke.ts` (tick budget, save and reload), `cheatsSmoke.ts`, `dataSmoke.ts`, `gearSmoke.ts`, `senseSmoke.ts`, `handsSmoke.ts`, `townSmoke.ts` (paths, routines, topics), `partySmoke.ts` (hire, follow, fight, dress), `stanceSmoke.ts` (every mix of feeling, deeds, town, score and bond agrees with itself), `barkSmoke.ts` (barks, news by conversation, charisma), `peopleSmoke.ts` (one body/sheet, people cast, likes, own feelings), `wildSmoke.ts` (flocks, perching, spooking, who hunts whom), `questSmoke.ts` (a quest giver dies), `downedSmoke.ts` (revived by a friend), `raidSmoke.ts` (raiders march, rob, burn and make off).
- Worn stories (`render/entities/storyDress.ts`): a foe who got away keeps the hurt you gave wrapped on that part, by harm
  (`scores.scars`); guild people and members wear its `sash`; the `lame` limp (posture `limp`).
- Old scores (`content/scores.ts`, `types/scores.ts`, `sim/scoreMarks.ts`, `sim/rivals.ts`, `sim/rivalKeep.ts`, `sim/social/scores.ts`, check `scoreSmoke`):
  anyone who speaks and is maimed, beaten off, spared by, or lays low a traveller keeps a `Score` (`Entity.scores`) and gets a name (`called`). Out of sight
  (ecology `despawn`, a band's `fold`, the deep once left) they become a `lone` travelling group holding that very entity (`Group.person`), with journeys lieLow, arm, askAfter, settle, drift.
  They know only what a place's folk saw (`PlaceBook.seen`, asked for in `askAround`). Trail: place-log rows with `who/look/whom`, folk warning unasked (`warnOf`),
  camps, `coldAsh` + `scrawl`, the journal's Old scores page (`player.rivals`, only what that traveller has learned).
  They ready themselves (`rivalArms.ts`: silver and stuff out of the town's stores, arms against the harm in `ai.saw`, felt or watched from afar), can be sent the wrong way (`PlaceBook.cover`),
  and are talked round face to face (`social/parley.ts`: they stand off first; give back, pay, duel, truce, join). Townsfolk wronged or unpaid hold scores too: `setOut` from sleep, `goHome` once it is settled.
  How they come (`content/comings.ts`, `sim/comings.ts`, `Score.way`, check `comingSmoke`): `face`, or `ambush` (`sim/ambush.ts`: down in grass or behind something ahead of the traveller; heard shifting,
  called out by a follower, found out by a straight look, which makes it talk again). By nerve and by how it went; kept till it fails, then the other (`tried`). Waiting by a place they keep to its edge on your side (`prowl`).
  Bold or timid is their own nerve beside most people's (`nerveOf`, `steady`). Left out on purpose: hired gangs and teaming up (the rule below), night visits to your camp.
  Settled wrongs stop counting (`Score.from`), and every way out closes the page (`rivalKeep.ts closeBook`).
- Words that stop a fight (`content/scenes.ts`, `sim/scenes.ts`, `sim/social/sceneTalk.ts`): anyone's code asks with `speakTo(e, kind, to)`;
  the scene opens an ordinary dialogue (options `scene`), and the world stands still (`simLoop` runs only the talk; ticks go on for friends).
  Kinds: rival met, rival made, felled, mercy, hold-up (`ai/demanding.ts`), arrest. A new one is a row in `SCENES`, an opening and what its answers do.
  Co-op: it stands still only with every traveller within `party` m, for `wait` ticks at most; else only the speaker holds off. Rules of the answers: a deed touches only who it was done to.
- Someone with a score slips onto a record at `scores.slip` m once out of every traveller's sight. In checks, the kits' `run` leaves scenes unanswered (`hearOut`).
  HARD RULE: a deed changes only the person it was done to. No ranks, no recruiting, no revenge for another, and whoever is already against a traveller takes in nothing of what befell others.
