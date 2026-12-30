# Effects and combat (sim/effects, melee, magic, statuses)

**Purpose:** everything that happens to things is an *effect* on one queue, resolved in one place.
**Never:** change hp or a tile directly; add a second damage path; name a faction or creature in combat code.

- Vocabulary (`types/effects.ts`): `damage {amount, kind}` `heal` `restore` `status` `cure` `push` `heat` `soak`
  `chill` `coat` `spawn`. Targets: entity, tile/spot, or an area of tiles, cells and bodies. Requests carry the causer.
- Files: `effectsSystem.ts` (queue loop), `spotEffects.ts` (tiles/cells: ignite, strike), `entityEffects.ts`
  (bodies: guard, armour, reaction, status, death), `temperature.ts` (heat/cold of matter). Statuses tick in `sim/statuses`.
  Their look is data on `StatusDef`: `tint`, `light`, `motes` (drips, flames, frost glints shed by the body), `still` (frozen pose).
- Order for every source: guard/parry -> material reaction (resistances, burning/soaked via `rules.reactions`) ->
  status rules (cancels/blocks) -> death (`onDestroy`, loot, credit).
- Melee (`sim/melee`): swings, charge, hitstop, knockback, all numbers in `content/rules.ts` `combat`. A swing's direction is an
  analog angle (radians on screen, 0 right, PI/2 down): the way the view was dragged from where it looked when the button went down (`ChargeState.look`, `lookDrag`/`dragAngle` in content/swingAngle.ts; within `charge.aimRadius` or dragged up = thrust). Every per-way table (`combat.swings`,
  handling `angles`, region `aim`, viewmodel `block.dirs`) is keyed by the 8 named ways (`SWING_DIRS`) and read at the angle by
  `content/swingAngle.ts` (`rowAt`, `valueAt`, `feelAt`: the two ways beside it blended; a diagonal data leaves out = its neighbours
  mixed). `aimAngle` keeps it to the ways a weapon's `swings` allows. Swing/charge state, effect requests and hit events carry `angle`
  and the nearest named `dir` (which body move plays). Knockback is modest by default; big
  shoves come from gear data (`EnchantDef.push`, e.g. "of thunder"). Ground tiles and
  3D cells are hit by the same `strikeSpot`. Wear lives in `SimState.tileWear`.
  A press while a swing or hitstop is still running is kept `charge.buffer` ticks (`PlayerState.attackQueued`) and starts the next
  swing as soon as the hands are free, so a click just before a swing ends is never lost. Chaining (`combat.chain`): a press during a
  swing is kept `chain.buffer` ticks; once the blow has landed and `chain.from` of its follow-through has passed it cuts the rest short
  and the next blow begins that tick (if there is stamina to begin), winding up `chain.windup` times as long (`SwingState.chain` counts
  the run). The next blow goes the way the view was dragged since its press (`PlayerState.attackLook`). Guests foresee it with the same rules (`coopSmoke`).
- Blow feel (`rules.combat`): `momentum` adds the striker's speed toward the foe (and a drop) to a blow's harm, not its shove;
  `unaware` raises harm and stagger for a blow from behind on a brain in no fight (no target, not chasing/striking/fleeing); `slam`: a body's knockback
  into a wall (physics `bounce`) makes an `impact` and blunt harm by speed and mass. A guest's foresight copies bodies within
  reach while it swings and applies its own blow to the copies, so its `hit`/`strike` show at once; `GuestView.felt` drops the host's matching copy.
- Guard (`sim/effects/guarding.ts`): `actor.guardAngle` is the side it is held toward (a player drags the view as it goes up,
  `PlayerState.guardLook`; a brain reads the foe's wind-up with `FightStyle.read`, `wantGuardAngle`); null = straight. A blow's
  side is its swing angle upside down; `guardMiss` 0..1 sets the block's share through (`block.damage` .. `wrong`, straight meets
  all but thrusts at `still`), its stamina, and whether it parries (`parry.window` + `perLevel` x Blade, within `parry.miss`).
  Blade xp comes from harm landed on a foe fighting back (`combat.practice`, not kills), blocks and parries, so co-op friends each
  learn by what they did; Blade levels wind blows up quicker (`combat.skill`). Quest silver splits among travellers by the giver (`coop.share`).
- Armour vs kinds: gear materials `resist` cut/pierce/blunt (metal turns edges); `armour.pass` lets points and hammers through a
  share of worn armour's points; the hit carries `armour` (the piece's material) so plate clangs and edges spark. Worn weight
  (`rules.burden`, by share of carry limit, content/pace.ts `burdenOf`) costs pace (more swimming), stamina regain, sprint and swing stamina.
  Worn pieces are mended by trade rows `mend.materials` (smith metal, tailor cloth/hide), priced by wear and worth; a traveller gets a
  `notice` as a piece wears past `gear.rules.warn`.
- Conduct (`sim/effects/conduct.ts`, `rules.conduct`): harm of a listed kind (shock) on a body that conducts (status `conducts`: soaked;
  worn or body material `conducts`: metal) leaps to the nearest conductor within `reach` (`keep` of it, `jumps` bodies, `EffectRequest.ran`),
  drawn as a spell beam of `look`.
- Running (`retreat.nerve`, sim/ai/nerve.ts): folk turn their back only when they would likely get clear (gap, legs, breath, what the foe is busy with, bows)
  and the fight is not theirs (`sim/odds.ts`); caught up, they turn and fight. They sprint on the traveller's own rule (`rules.sprint`), and out of reach bind their wounds (`mend.bind`).
- Yield (brain behaviour `yield`, sim/ai/wiles.ts): beaten and alone, a person with no way out may give up once a fight: throws down its weapon and
  some silver, kneels (cue `yielding`, posture `kneel`), is no one's enemy (senses `isEnemy`) and gets up, grateful, once foes leave.
- Gear (`content/gear.ts`, made by `gearItems.ts`): weapons and armour are one table of forms x materials x qualities x
  enchantments (`gear:<form>:<material>:<quality>[:<enchant>]`). Armour: `Entity.worn` (part -> id), `pickRegion` picks the
  part hit. Hands: `actor.weapon` holds ANY item (paperdoll hand slot); `itemWeapon` swings it (its own weapon, else
  `rules.items.improvised`). Every item has durability (`rules.items.durability` by category); wear rides in the id
  (`id@wear`, `content/itemDefs.ts`). At 0 it breaks via `ctx.breakItem` (`sim/breakage.ts`): its `onBreak` burst + `into`.
  Thrown items take a blow when they strike (`physics/impacts.ts`). G (`throwHeld`) throws the held item or drops it when looking down.
- Bows (`bow` form, `weapon.shoots`) and arrows (`arrow` form, slot `ammo`, `ammo`/`flies`/`batch` data; heads are a make pick with `kind`/`hit`):
  drawing is the blow's charge; letting go (`sim/melee/meleeShoot.ts`) looses the first fitting ammo in the bag through the hands' own throw
  (`ThrowAim.speed`), so it flies, strikes and breaks like any thrown item. A thrown item's harm = its blow x handling `thrown` x speed /
  `rules.items.strikeSpeed`, with its kind and effects. Fast loose things move in short steps (physics). `flies` items lodge (`Entity.stuck`)
  in walls, ground or a body (riding with it, falling when it dies or the wall goes) and are drawn along their line (render/entities/flightStrip.ts).
  Brains `shoot` (sim/ai/handling.ts) with the same draw; outfits' `with` loot gives archers a quiver. Check: `bowSmoke`.
  Both take enchants (an altar binds a whole `batch` of held arrows). A loosed shaft keeps its bow in `Entity.sentBy`: impacts.ts `shotMagic`
  lands the shaft's and the bow's effects together on a body, and their heat/chill/soak/coat on the wall or ground it bites; drawn in their glows.
- Handling (`content/handling.ts`, types `types/defs/handling.ts`): every weapon gets one flat `Handling`: per swing angle
  wind-up, swing time, damage (never above 1), knockback, stamina and optional damage kind (back of an axe = blunt), plus
  charge time, charge damage, stamina, hitstop, hitstun and thrown damage. Worked out from `rules.combat.handling` (profile per
  damage kind, then weight and push), then the weapon's own `handling` overrides (gear forms). Melee, effects and thrown
  impacts read it via `actorHandling` / `thrownDamage`; creatures use the same.
- Aim (`sim/bodyParts.ts`, check `aimSmoke`): a blow is the blade's path from the eye through the look (`lookOf`), coming the way of its angle (`combat.swings` `path`).
  It strikes the first part it meets of the bodies in reach (`partsOf`: the paperdoll boxes set in the world, shorter crouched or floored), square on before a graze: a chop meets
  the head first however low you look, a sweep the arm on its side, a thrust what you look at; over or under a body it misses. Brains aim as the blow is let go (`aimBlow`, `SwingState.aim`),
  so ducking or stepping aside still works. Walls: the spot looked at first, then chest and knee. `InputSnapshot.tilt` is the true look angle at any field of view.
- Wind: all bodies pay the same for swings, wind-ups and blocks. A region's `winds` takes stamina per point of harm. Under `rules.wind.from` a body is `winded` (posture, gasps) until `until`; fighters then stand off (`tactics.ts`).
- Limbs (`sim/limbs.ts`, data: `limb` on each body part in `content/gear.ts`, numbers in `combat.sever`): the part a blow
  lands on (`pickRegion`, armour or not) takes the harm on the very limb struck (`EffectRequest.limb`, else any left; up to `share` of full health). Harm past that is overkill;
  chance to sever = `chance` x (overkill / the blow's `full` strength: the weapon's full charge on that swing) ^ `curve` x kind.
  Losing one: `effects` (bleeding, lame), the last one drops its armour, `fatal` kills. `Entity.severed`
  and `limbHarm` list them by number: pairs from the front, left first (arms 0 left, 1 right). A body's own `limbs` overrides the count (four legs). Pictures leave them out and crumble the lost one
  (`render/entities/limbArt.ts`: parts marked `wear`). Waking or being raised does not bring them back (`raiseUp`); the `regrow` effect
  (regrowthDraught, in chest loot) grows `count` back. Drinking/eating emits `consumed`: burst `CONTENT.effects[category]` + gulp/chew sound.
- One arm left (`content/hands.ts`, `limb.holds`): the weapon arm (1) gone drops what is held and the other takes over, clumsily (`wrongHand`); either gone, nothing that takes two `hands`
  (bow, war hammer, halberd, lute) is held and nothing big lifted; none left, no blow, guard or spell. A hurt arm is `shaky` only if it is in use. Such bodies are drawn as mirror images (`spriteMirror.ts`), your own view too (`viewMirror.ts`).
- Things flying into a body harm the part they fly at (`flightMeets`).
- Hurt limbs (`limb.hurt`: from what share, which status; `feelLimbs` each second): head dazed (`sight`), arms shaky (`sway`), legs limping (`limps`, slow). `StatusDef` carries
  these for any status; sight, aim, swing speed, gait and the camera read them through `content/helpers.ts`. Limbs knit by themselves slowly (`sever.knit`), faster with the `knit`
  effect (rest, bandage, draught). The HUD's body figure is `render/ui/bodyFigure.ts`. A second draught while one works (`status.again`) turns the stomach.
- Moods aloud (`sim/ai/temper.ts`, numbers `content/temper.ts`, event `mood`): wary, hailing a mark, roused, lost, afraid, let out a breath after the mind turns (stun or silence it first and nobody hears). The first of several who
  talk raises a war cry; `sim/rally.ts` brings mates to it and has fighters answer. War horns too (`ItemDef.blown`, `RaidDef.horn`): a bearer blows the charge and the call-off, villages turn out at it, and a taken horn works in your hands. Check: `warnSmoke`.
- Charges (behaviour `charge`, `sim/ai/charging.ts`, check `chargeSmoke`): warn (posture, growl), then run straight; step aside, hold a guard toward it, back off, or let it hit a wall. Heavy bodies shrug off light stuns
  (`combat.poise`). Packs ring their prey first (`hunt.pack`, `ringed`).
- Fight length: health is high (people 170) and limb `share`s small (arms .08), so limbs usually go first
  (`fightSmoke`: ~10 charged axe blows per armoured raider, fewer with a hammer or spear, nearly all lose a limb). Armour (`combat.armour`): each point takes off
  `flat` plus `share` of the blow (at most `most`).
  Core health: a limb blow passes only `sever.core` of its harm to `hp`; losing a limb costs `sever.shock` of full health;
  bleeding, fire, poison and torso blows hit `hp` in full, so limbs usually go first. A hit lands at the struck part
  (`limbSpot`: its paperdoll box), so its blood spurts there (`hit.region`). Wounds show: `woundsOf` (render/entities/gearArt.ts)
  smears each hurt limb (the torso by lost core health) with blood, or hit dust for bodies that do not bleed (`ArtPart.stain`).
- Creatures are geared like travellers: a thing's `outfit` rolls armour onto `worn` and a HAND_SLOT roll into `actor.weapon`
  at spawn (`rollOutfit`), so they swing, wear and drop real items. `actor.weapon` in a definition (`content/creatures.ts`)
  is only the bare body (FISTS for people, fangs for a wolf).
- Magic (`sim/magic`, `content/spellcraft.ts`, `runes.ts` elements, `runeForms.ts` forms + augments): any number of runes
  (>=1 element, <=1 form, repeats count again) compose a spell; cost and channel time (`RuneDef.channel`, seconds) add up,
  augments multiply. Pairs of elements `twists` into hidden ones (Life+Earth = Rot, Fire+Water = Steam, Sound+Earth = Silence). Forms (`Delivery`):
  bolt (bare spells), beam (instant line), cone, nova, body (Aura: `actor.aura` pulses the element's `ward`), brand
  (`actor.brand`: melee blows carry `hit`, sim/melee/meleeBrand.ts), glyph (lands, waits, bursts near a foe), sprite (roams ahead of you
  within `roam` m, shoots `shot` at foes engaged with you). Augments are dials every form reads: power, area, speed, copies, seek, lasting
  (zones: a resting projectile pulsing the burst). Pressing cast channels (`actor.sheet.channel`); a brain's `cast` prepares one of its sheet's
  `spells` and presses cast the same way (same channel time, aether and evocation skill). Statuses can make bodies `weak` to a damage kind (soaked: shock x2). Drawing (`input.drawing` -> `sheet.drawing`, sim/player/runebookHand.ts, needs a carried `tool: 'runebook'`, which preparing does too; empty while the book is held open to read or for the map) emits `bookRaised`, `runeLinked` per rune and `bookShut` (heard: `senses.loud`, a note, hand motes); a gathering or drawn spell lights the hand (`heldLight` -> `handLight`, so it shows you in the dark); both slow you (`pace.channel`/`draw`); a channel broken by a disabling status fizzles. Checks: `runeDrawSmoke`,
  (`castSmoke`: gesture, body, sound and words of a cast). A new element or augment needs a `manner` (validated); a new form needs a `CAST_GESTURES` row and its `FORM_WINDS`/`DELIVERY_SOUNDS`. `spellFormsSmoke`
  casts every element x form x augment on the ground and on 3D cells.
- Sound: effect `voice` (sim/effects/voice.ts, `rules.senses.voice`) emits `voiceThrown` where a spell lands: heard like any noise (`loud.voiceThrown`), and `heed` goes to it
  even with the spot in sight. Harm kind `sonic` does nothing to a material unless its `resist` says so (ice, glass, clay). Statuses `quiet` (share of its noise let out),
  `ears` (hearing left) and `mute` (no spell, speech, growl or witness's cry): `hushed` from the aura, `silenced` from Silence. Check: `soundRuneSmoke`.
- Fire (`interactionSystem`, numbers in `rules.fire`): spread chance/beat, fuel-left damping, no world cap (a cap once stopped all fire after big blazes), `sleep` (fires far from players burn out but
  stop spreading), sparks. Sound: `rules.fire.audio` + the audio engine's shared voice budget. Look: palette + budget in `rules.fire.vfx`,
  drawn by `render/vfx/fireEmitter.ts` as pooled hard-pixel motes. Measure with `scripts/fireBench.ts` (not in CI).
- Temperature (`sim/effects/temperature.ts`, numbers in `rules.temperature`): every ground tile and 3D cell has a `temp`
  (matter field, degrees from its surroundings, kept sparse in `state.temp`, so only warm/cold spots tick). `heat` adds degrees,
  `chill` takes them; heat first lifts cold back to 0, melts frost, dries damp, then warms. At `burns` fuel ignites; at
  `freezes` water becomes ice (`freezesInto`) and every film with `freezes` in its matterStates row (>= `rules.frost.wetNeeded`)
  becomes its frozen state (wet -> frost, blood -> bloodIce); spots relax back and from `thaws` frozen films thaw back and ice melts.
- Films (`sim/interaction/films.ts`, `rules.films`): states with `dries` soak away; one with `stain` lies on water too and the
  current carries it (blood). A `bleeds` body spills `coat blood` (`rules.bleed`) under it, on a floor cell or the ground. No source is special-cased: a torch, bolt or spreading fire is just heat.
- Standing in stuff (`sim/effects/touch.ts`, rows in `rules.touch`): each body reads the 3D cell under its feet, or the
  ground tile when on the ground, the same way (fire, wet, wading depth incl. liquid cells, rain under open sky) and gets
  the row's effects. New "standing in" rule = a data row, never a check in another system.
- Factions decide who may hurt whom (`friendlyFire`): a swing skips its own side, and `applyToEntity` drops harmful
  effects (damage, push, heat, chill, holding/slowing/wounding statuses) a same-side source sends (blasts, bolts, thrown things).
- Grass mown: an edged swing (`w.kind === 'cut'`) sends its damage to every tile of standing grass under its arc (`meleeSurface.ts` `mow`), as an effect like any blow; fists and clubs do not. Crouched in it you are seen from nearer (`sim/sight.ts` `inGrass`).
- Water stirred (`sim/splash.ts`, `rules.splash`): one `splash` event (surface z, force from ½·mass·speed², size, velocity)
  for a body falling through the surface, any body wading or swimming (a ring every `step` metres moved), and a blow whose tip
  path (`swings[dir].tip`: lowest point, dive share, tip speed) passes under it (weapon weight, reach, pace, charge).
  Ripples, spray (`render/vfx/splashEmitter.ts`) and sound read only the event. Check: `splashSmoke.ts`.
- Held fire: a blow that meets no body puts the weapon's non-damage `effects` (a torch's heat) into the spot it strikes,
  or, for a chop reaching below the feet, the ground in front (`meleeSurface.ts`); striking a burning spot kindles it.
  `ItemDef.quench`/`kindle` (sim/heldReact.ts) swap the held item: touch rows with `held` (water over the hand, rain)
  and any water or frost aimed at the body (spells, `rime` blows; kinds in `quench.by`) put a torch out (`doused`), any heat
  lights it (`ignited`); a brand soaking into the hand meets what it holds; recipe `relight` at a fire.
  `ItemDef.burns` (`burnHeld`): a held flame eats its wear over `secs`, then becomes `into` (torch -> `torchStub`, no light).
  Check: `torchFireSmoke.ts`.

## Add / change
- Swing feel: edit a row of `combat.swings` or a weapon's handling `angles` (diagonals optional). Breakable: tile `durability`/`breaksInto`. Hard material:
  `hardness` + `debris`. Caster: a person whose `mind` knows `runes` + `spells` and likes `cast`; to change spell it draws the new one rune by rune (`sim/ai/spellDrawing.ts`, `sheet.drawing` as a traveller's), wipes it if you leave that spell's band, loses it to a stagger or silence (`casterSmoke`). New effect kind: extend the vocabulary once, handle in
  `spotEffects`/`entityEffects` for tiles *and* bodies.
- The first-person weapon picture is render-side (see RENDER.md); combat never reads it.

## Checks
`scripts/aimSmoke.ts`, `mechanicsSmoke.ts`, `runebookSmoke.ts`, `spellFormsSmoke.ts`, `fireSmoke.ts`, `gearSmoke.ts`, `outfitSmoke.ts`, `limbSmoke.ts`, `torchSmoke.ts`, `torchFireSmoke.ts`, `senseSmoke.ts`, `fallSmoke.ts` (drops onto ground, floors and water), `blowFeelSmoke.ts` (guest blows at once, wall slams, momentum, unaware), `fightChoiceSmoke.ts` (guard sides, armour kinds, burden, shock, yield, practice, mending).
