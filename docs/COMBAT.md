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
- Melee (`sim/melee`): swings, charge, hitstop, knockback, all numbers in `content/rules.ts` `combat`. Knockback is modest by default; big
  shoves come from gear data (`EnchantDef.push`, e.g. "of thunder"). Ground tiles and
  3D cells are hit by the same `strikeSpot`. Wear lives in `SimState.tileWear`.
- Gear (`content/gear.ts`, made by `gearItems.ts`): weapons and armour are one table of forms x materials x qualities x
  enchantments (`gear:<form>:<material>:<quality>[:<enchant>]`). Armour: `Entity.worn` (part -> id), `pickRegion` picks the
  part hit. Hands: `actor.weapon` holds ANY item (paperdoll hand slot); `itemWeapon` swings it (its own weapon, else
  `rules.items.improvised`). Every item has durability (`rules.items.durability` by category); wear rides in the id
  (`id@wear`, `content/itemDefs.ts`). At 0 it breaks via `ctx.breakItem` (`sim/breakage.ts`): its `onBreak` burst + `into`.
  Thrown items take a blow when they strike (`physics/impacts.ts`). G (`throwHeld`) throws the held item or drops it when looking down.
- Handling (`content/handling.ts`, types `types/defs/handling.ts`): every weapon gets one flat `Handling`: per swing angle
  wind-up, swing time, damage (never above 1), knockback, stamina and optional damage kind (back of an axe = blunt), plus
  charge time, charge damage, stamina, hitstop, hitstun and thrown damage. Worked out from `rules.combat.handling` (profile per
  damage kind, then weight and push), then the weapon's own `handling` overrides (gear forms). Melee, effects and thrown
  impacts read it via `actorHandling` / `thrownDamage`; creatures use the same.
- Limbs (`sim/effects/limbs.ts`, data: `limb` on each body part in `content/gear.ts`, numbers in `combat.sever`): the part a blow
  lands on (`pickRegion`, armour or not) takes the harm on its limb (up to `share` of full health). Harm past that is overkill;
  chance to sever = `chance` x (overkill / the blow's `full` strength: the weapon's full charge on that swing) ^ `curve` x kind.
  Losing one: `effects` (bleeding, lame), `holds` drops the weapon, the last one drops its armour, `fatal` kills. `Entity.severed`
  counts lost limbs; a body's own `limbs` overrides the count (four legs). Pictures leave them out and crumble the lost one
  (`render/entities/limbArt.ts`: parts marked `wear`). Revived players get theirs back.
- Fight length: health is high (raider 160, player 250) and limb `share`s small (arms .08), so limbs usually go first
  (`fightSmoke`: ~7 charged axe blows per raider, nearly all lose a limb). Armour (`combat.armour`): each point takes off
  `flat` plus `share` of the blow (at most `most`).
  Core health: a limb blow passes only `sever.core` of its harm to `hp`; losing a limb costs `sever.shock` of full health;
  bleeding, fire, poison and torso blows hit `hp` in full, so limbs usually go first. A hit lands at the struck part
  (`limbSpot`: its paperdoll box), so its blood spurts there (`hit.region`). Wounds show: `woundsOf` (render/entities/gearArt.ts)
  smears each hurt limb (the torso by lost core health) with blood, or hit dust for bodies that do not bleed (`ArtPart.stain`).
- Creatures are geared like travellers: a thing's `outfit` rolls armour onto `worn` and a HAND_SLOT roll into `actor.weapon`
  at spawn (`rollOutfit`), so they swing, wear and drop real items. `actor.weapon` in a definition (`content/creatures.ts`)
  is only the bare body (FISTS for people, fangs for a wolf).
- Magic (`sim/magic`, `content/spellcraft.ts`, `runes.ts`): up to 3 runes (>=1 essence, <=1 shape) compose a spell;
  casters in creatures use a brain `cast` behaviour and the same code as the player.
- Fire (`interactionSystem`, numbers in `rules.fire`): spread chance/beat, fuel-left damping, no world cap (a cap once stopped all fire after big blazes), `sleep` (fires far from players burn out but
  stop spreading), sparks. Sound: `rules.fire.audio` + the audio engine's shared voice budget. Look: palette + budget in `rules.fire.vfx`,
  drawn by `render/vfx/fireEmitter.ts` as pooled hard-pixel motes. Measure with `scripts/fireBench.ts` (not in CI).
- Temperature (`sim/effects/temperature.ts`, numbers in `rules.temperature`): every ground tile and 3D cell has a `temp`
  (matter field, degrees from its surroundings, kept sparse in `state.temp`, so only warm/cold spots tick). `heat` adds degrees,
  `chill` takes them; heat first lifts cold back to 0, melts frost, dries damp, then warms. At `burns` fuel ignites; at
  `freezes` water becomes ice (`freezesInto`) and wet (>= `rules.frost.wetNeeded`) becomes a `frost` overlay; spots relax back
  and from `thaws` frost fades into wet and ice melts. No source is special-cased: a torch, bolt or spreading fire is just heat.
- Standing in stuff (`sim/effects/touch.ts`, rows in `rules.touch`): each body reads the 3D cell under its feet, or the
  ground tile when on the ground, the same way (fire, wet, wading depth incl. liquid cells, rain under open sky) and gets
  the row's effects. New "standing in" rule = a data row, never a check in another system.
- Factions decide who may hurt whom (`friendlyFire`): a swing skips its own side, and `applyToEntity` drops harmful
  effects (damage, push, heat, chill, holding/slowing/wounding statuses) a same-side source sends (blasts, bolts, thrown things).

## Add / change
- New swing: row in `combat.swings` (+ `SWING_DIRS`). Breakable: tile `durability`/`breaksInto`. Hard material:
  `hardness` + `debris`. Caster: `actor.caster` + brain with `cast`. New effect kind: extend the vocabulary once, handle in
  `spotEffects`/`entityEffects` for tiles *and* bodies.
- The first-person weapon picture is render-side (see RENDER.md); combat never reads it.

## Checks
`scripts/mechanicsSmoke.ts`, `runebookSmoke.ts`, `fireSmoke.ts`, `gearSmoke.ts`, `outfitSmoke.ts`, `limbSmoke.ts`, `torchSmoke.ts`, `senseSmoke.ts`.
