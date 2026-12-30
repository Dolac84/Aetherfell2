// collects every table into CONTENT, re-exports helpers, runs validation
import { FAR_LOOKS, FAR_LOOT } from './creaturesFar';
import { RAIDS } from './raids';
import { BIOMES } from './biomes';
import { COUNTRIES } from './countries';
import { FAR_FORMS } from './tilesFar';
import { BRAINS, FACTIONS, HABITATS } from './living';
import { CREW_POSTS } from './crews';
import { GROUPS } from './groups';
import { JOURNEYS } from './journeys';
import { PLACE_EVENTS } from './places';
import { QUESTS } from './quests';
import { GUILDS } from './guilds';
import type { ArtDef, Content } from '../types';
import { EFFECTS } from './effects';
import { PARTICLES } from './particles';
import { FORMS } from './forms';
import { SMALL_FORMS } from './smallForms';
import { ITEM_GEAR_ART } from './itemGearArt';
import { ITEM_GOODS_ART } from './itemGoodsArt';
import { ITEM_WILD_ART } from './itemWildArt';
import { ITEM_RAW_ART } from './itemRawArt';
import { ITEM_WEAPON_ART } from './itemWeaponArt';
import { ITEM_WORN_ART } from './itemWornArt';
import { FISH, FISH_ART, FISH_ITEMS, FISH_RECIPES, FISH_THINGS } from './fish';
import { GEAR } from './gear';
import { HUD, UI_LOOK } from './hud';
import { ITEMS } from './items';
import { LOOKS } from './looks';
import { WILD_LOOKS } from './looksWild';
import { LOOT } from './loot';
import { MATERIALS } from './materials';
import { PALETTES } from './palettes';
import { PROPS } from './props';
import { SHIP_PROPS } from './shipProps';
import { BELL_ART } from './propsBells';
import { SHIP_DECK_ART } from './shipDeckProps';
import { BOAT_PROPS } from './boatProps';
import { UNDER_PROPS } from './propsUnder';
import { WONDER_ART, WONDER_LOOT } from './thingsWonders';
import { REALMS } from './realms';
export { latticeRealm, latticeRealmDef } from './realms';
import { ROLES } from './roles';
import { TOWN_ROLES } from './rolesTown';
import { TOWN_THINGS } from './thingsTown';
import { TALK } from './talk';
import { BARKS } from './barks';
import { BARK_RULES } from './speech';
import { RULES } from './rules';
import { MAKING } from './making';
import { ERRANDS, NEEDS } from './needs';
import { RUNES, RUNE_ORDER, STARTING_RUNES } from './runes';
import { DEEP_BRAINS, DEEP_CREATURES, DEEP_HABITATS, DEEP_ITEMS, DEEP_LOOT, DEEP_MATERIALS, DEEP_RECIPES, DEEP_STATUSES, DEEP_THINGS } from './deepLife';
import { DEEP_ART } from './deepArt';
import { DEEP_FOLK, DEEP_FOLK_BRAINS, DEEP_FOLK_LOOT, DEEP_GROUPS, DEEP_JOURNEYS, DEEP_NOTES } from './deepFolk';
import { DEEP_FOLK_ART } from './deepFolkArt';
import { SEA_ART, SEA_BRAINS, SEA_CREATURES, SEA_HABITATS, SEA_ITEMS, SEA_LOOT, SEA_RECIPES } from './sealife';
import { SITES } from './sites';
import { standing } from './standing';
import { NAME_STYLES } from './names';
import { SCORES } from './scores';
import { SCENES } from './scenes';
import { STANCES } from './stances';
import { SEEN } from './looksSeen';
import { DISTRICTS } from './districts';
import { SKY } from './sky';
import { SURFACE_FOG } from './surfaceFog';
import { STATUSES } from './statuses';
import { STRUCTURES } from './structures';
import { SURFACES } from './surfaces';
import { MATTER_STATES } from './matterStates';
import { THINGS } from './things';
import { MADE_ART, MADE_THINGS } from './thingsMade';
import { STATION_ART, STATION_THINGS } from './stations';
import { RECIPES } from './recipes';
import { TRAVEL_RECIPES } from './recipesTravel';
import { CRAFT_GROUPS } from './craftGroups';
import { gearRecipes, recipeNotes } from './gearRecipes';
import { pieceArt } from './pieceArt';
import { runeArt } from './runeArt';
import { pieceItems } from './pieces';
import { TILES, TILE_IDS } from './tiles';
import { VIEWMODEL } from './viewmodel';
import { VIEW_FEEL } from './viewFeel';
import { EYES } from './eyes';
import { SCREEN_FEEL } from './screenFeel';
import { MINI_MAP } from './miniMap';
import { MOVES } from './moves';
import { POSTURES } from './postures';
import { MOTIONS } from './motion';
import { WORLD } from './world';
import { validateContent } from './validate';

export { aName, composeName, fillText, pickWeighted, pluralName, siteBaseName, thingDef, isCreature, isFollower, knowsOf, looksDangerous, moveFactor, swingSlow, sightLeft, unsteady, limps, isFloored, statusWeakness, soundShare, isMute, isDisabled, isPanicking, isShut, rolling, rollLoot, raiseSkill, skillXp, stackWeight, weighs, throwSpeed, liftable, heaveSpeed, holdsLoot, restStamina, feelWind, feelingOf, keepNews, sway, swimming, swims, direction } from './helpers';
export { craftProblem, freeCraft, enchantPlan, misfireChance, type EnchantPlan, fits, gather, gatherStrike, noMoreThanItTook, hasTool, haveFor, heldTool, spotYield, keeperIn, madeCount, madeItem, shortOf, takeInputs, wouldTake, halfKnown, workplaceIn, recipeAt, takeName, towSpeed, workTicks, workedOf, workMaterials, madeMaterial, craftName, ablaze, fireIn, learnRecipe, teachersOf } from './crafting';
export { craftAid, gradeOf, graded, meanGrade, paceTime, qualityWord, rankOdds, rollRank, type CraftAid } from './craftGrade';
export { canHold, handsOf, holder, holdingArm, limbsLost, lostLimbs, offHanded, otherSide } from './hands';
export { validateContent } from './validate';
export { consonantTime, lineBeats, lineSeconds, beatMarks, ownValue, paceOf, seeded, spokenMarks, stable, type SpokenMarks } from './speechPace';
export { guildRank } from './guilds';
export { biomeShare, biomeTop } from './biomes';

export { column, densOf, shape, layerSpan, layerCover, layerDensity, layerEdge, levelFor, levelTable, stormOf, lumpShift, hash3, noise3, MOIST_SHIFT, FLAT, DOME, LUMP_WRAP, LUMP_SEED, airAt } from './skyField';
export { wetAt, rainAt, rainFrom, sunThrough, soakAt, overcastAt, airChill, snowShare } from './skyWeather';
export { cloudPattern } from './cloudPatterns';
export { airMoisture, airWater, airGround, setAirMoisture, setAirWater, setAirGround, moistCell, waterCell, groundCell, airCellOf, MOIST_CELL, GROUND_MAX, type AirGrid } from './airWet';
export { dayPart, isDark, isNight, longer as nightLater, nightFalls, skyOver, sunAngle, sunHeight } from './day';
export { YEAR, TURNS, TURN_IDS } from './year';
export { actTime, beatRow, beatsBy } from './beats';
export { bearing, cropRipe, floodAt, growthDry, harvest, lieAt, seasonName, seasonOf, seasonWarmth, seasonWet, summerness, sunLift, turnAt, turnPhase, yearIn, yearPhase } from './yearClock';
export { KEEPERS, keptDoorNear } from './watch';
export type { DayPart } from './day';
export { hauntNow } from './routine';
export { bloodOf, bloodOn, coloursOf, forWho, lookFeel, looksLike, looksOf, lookWords, marksOf, stainOn } from './seenLook';
export { fromAfar, paysIn, rackOf, wardOf, waysBy, waysOf, worthIn, yieldsOf } from './folkways';
export { bodyHeight, bodyOf, grownBy, isYoung, errandRealm, growNeeds, lasting, needSpot, pickErrand, pressing, ticksPerHour, tooFull, wantOf } from './needs';

export { composeSpell, spellFor, spellKey } from './spellcraft';
export { castBeats, castManner, castPose, castProgress, gestureOf, looseTime } from './casting';
export { runeRing } from './runeRing';
export { BOOK_MAP, BOOK_MAP_HOLD } from './bookMap';
export { PAGES, pagesRoom, recentSpells, rememberSpell, pageRow, pageRowUnder } from './spellPages';
export { demoAt, spellDemo } from './spellDemo';
export { describeSpell, effectWords } from './spellText';
export { composeLook, essenceLook } from './spellLook';
export type { Composed } from './spellcraft';
export { GEAR } from './gear';
export { facingRot, kitSite, kitSize } from './kitPlan';
export { dialsOf, makeFor, type MakeDial } from './gearMakes';
export { gearEffect, gearId, gearItem, parseGear, pickRegion, rollGear, rollOutfit } from './gearItems';
export { bodyLoad, bodyPace, burdenCost, burdenOf, iceBears } from './pace';
export { breakOf, carryLimit, gearCondition, heldLight, itemDef, itemWeapon, mended, takeBlows, weaponStats, withWear, wornGlider, wornWeight } from './itemDefs';
export { gearProblems } from './gearCheck';
import { TALES } from './tales';
export { taleLines, taleNo, taleOf, taleWords, withTale } from './tales';
export { handTaken, tileAhead } from './picking';
export { pieceOf, placedBy, placesInWorld } from './pieces';
export { actorHandling, chargeTicks, feelAt, handlingOf, thrownDamage, tunedValue, tuneHeld } from './handling';
export { aimAngle, blendShape, dirAngle, dirBlend, dragAngle, dragLook, lookDrag, nearestDir, rowAt, thrustShare, valueAt, wrapAngle } from './swingAngle';

/** Every definition in the game, in one object. */
const ALL_RECIPES = { ...RECIPES, ...TRAVEL_RECIPES, ...FISH_RECIPES, ...SEA_RECIPES, ...DEEP_RECIPES, ...gearRecipes(GEAR) };
const ALL_THINGS = { ...THINGS, ...TOWN_THINGS, ...MADE_THINGS, ...STATION_THINGS, ...FISH_THINGS, ...SEA_CREATURES, ...DEEP_CREATURES, ...DEEP_THINGS, ...DEEP_FOLK };
const ALL_MATERIALS = { ...MATERIALS, ...DEEP_MATERIALS };
const ALL_ITEMS = { ...ITEMS, ...FISH_ITEMS, ...SEA_ITEMS, ...DEEP_ITEMS };

export const CONTENT: Content = {
  materials: ALL_MATERIALS,
  tiles: TILES,
  tileIds: TILE_IDS,
  surfaces: SURFACES,
  matterStates: MATTER_STATES,
  biomes: BIOMES,
  countries: COUNTRIES,
  world: WORLD,
  things: ALL_THINGS,
  items: { ...ALL_ITEMS, ...recipeNotes(ALL_RECIPES, GEAR), ...pieceItems(ALL_RECIPES, { items: ALL_ITEMS, tiles: TILES, things: ALL_THINGS, materials: ALL_MATERIALS }, { ...PROPS, ...SHIP_PROPS, ...BOAT_PROPS, ...FISH_ART, ...MADE_ART, ...STATION_ART }) },
  runes: RUNES,
  startingRunes: STARTING_RUNES,
  runeOrder: RUNE_ORDER,
  statuses: { ...STATUSES, ...DEEP_STATUSES },
  brains: { ...BRAINS, ...SEA_BRAINS, ...DEEP_BRAINS, ...DEEP_FOLK_BRAINS },
  crewPosts: CREW_POSTS,
  groups: { ...GROUPS, ...DEEP_GROUPS },
  journeys: { ...JOURNEYS, ...DEEP_JOURNEYS },
  places: { ...PLACE_EVENTS, ...DEEP_NOTES },
  quests: QUESTS,
  guilds: GUILDS,
  factions: FACTIONS,
  loot: { ...LOOT, ...FAR_LOOT, ...SEA_LOOT, ...DEEP_LOOT, ...DEEP_FOLK_LOOT, ...WONDER_LOOT },
  habitats: [...HABITATS, ...SEA_HABITATS, ...DEEP_HABITATS],
  raids: RAIDS,
  sites: SITES,
  districts: DISTRICTS,
  structures: STRUCTURES,
  recipes: ALL_RECIPES,
  fish: FISH,
  craftGroups: CRAFT_GROUPS,
  roles: { ...ROLES, ...TOWN_ROLES },
  needs: NEEDS,
  errands: ERRANDS,
  talk: TALK,
  barks: BARKS,
  barkRules: BARK_RULES,
  seen: SEEN,
  nameStyles: NAME_STYLES,
  scores: SCORES,
  scenes: SCENES,
  stances: STANCES,
  tales: TALES,
  rules: RULES,
  making: MAKING,
  gear: GEAR,
  // One table of pictures built from parts: creatures (looks.ts), trees, rocks and plants (forms.ts, smallForms.ts), props (props.ts), item pieces (itemGearArt.ts, itemGoodsArt.ts).
  art: standing({ ...LOOKS, ...WILD_LOOKS, ...FAR_LOOKS, ...FORMS, ...FAR_FORMS, ...SMALL_FORMS, ...PROPS, ...SHIP_PROPS, ...SHIP_DECK_ART, ...BELL_ART, ...BOAT_PROPS, ...FISH_ART, ...SEA_ART, ...DEEP_ART, ...DEEP_FOLK_ART, ...UNDER_PROPS, ...WONDER_ART, ...ITEM_GEAR_ART, ...ITEM_WEAPON_ART, ...ITEM_WORN_ART, ...ITEM_GOODS_ART, ...ITEM_RAW_ART, ...ITEM_WILD_ART, ...MADE_ART, ...STATION_ART, ...pieceArt(ALL_RECIPES, TILES), ...runeArt(RUNES, ITEM_GOODS_ART['item.stone'] as ArtDef) }, ALL_THINGS),
  palettes: PALETTES,
  realms: REALMS,
  sky: SKY,
  surfaceFog: SURFACE_FOG,
  hud: HUD,
  ui: UI_LOOK,
  effects: EFFECTS,
  particles: PARTICLES,
  viewmodel: VIEWMODEL,
  viewFeel: VIEW_FEEL,
  screenFeel: SCREEN_FEEL,
  eyes: EYES,
  miniMap: MINI_MAP,
  moves: MOVES,
  postures: POSTURES,
  motions: MOTIONS,
};

const problems = validateContent(CONTENT);
if (problems.length) console.error(`Content problems:\n  ${problems.join('\n  ')}`);
export { kindCount, takeKind, workProgress } from './crafting';
export { headingShare, motionOf, motionScale } from './motion';
