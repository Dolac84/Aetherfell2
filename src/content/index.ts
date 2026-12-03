// collects every table into CONTENT, re-exports helpers, runs validation
import { BIOMES } from './biomes';
import { BRAINS, FACTIONS, HABITATS } from './living';
import type { Content } from '../types';
import { EFFECTS } from './effects';
import { FORMS } from './forms';
import { SMALL_FORMS } from './smallForms';
import { ITEM_GEAR_ART } from './itemGearArt';
import { ITEM_GOODS_ART } from './itemGoodsArt';
import { GEAR } from './gear';
import { HUD } from './hud';
import { ITEMS } from './items';
import { LOOKS } from './looks';
import { LOOT } from './loot';
import { MATERIALS } from './materials';
import { PALETTES } from './palettes';
import { PROPS } from './props';
import { SHIP_PROPS } from './shipProps';
import { UNDER_PROPS } from './propsUnder';
import { REALMS } from './realms';
import { ROLES, VILLAGER_NAMES } from './roles';
import { TOWN_ROLES } from './rolesTown';
import { TOWN_THINGS } from './thingsTown';
import { TALK } from './talk';
import { BARKS } from './barks';
import { BARK_RULES } from './speech';
import { RULES } from './rules';
import { RUNES, RUNE_ORDER, STARTING_RUNES } from './runes';
import { SITES } from './sites';
import { SKY } from './sky';
import { STATUSES } from './statuses';
import { STRUCTURES } from './structures';
import { SURFACES } from './surfaces';
import { MATTER_STATES } from './matterStates';
import { THINGS } from './things';
import { TILES, TILE_IDS } from './tiles';
import { VIEWMODEL } from './viewmodel';
import { MOVES } from './moves';
import { WORLD } from './world';
import { validateContent } from './validate';

export { fillText, pluralName, siteBaseName, thingDef, isCreature, isFollower, looksDangerous, moveFactor, isDisabled, isPanicking, rollLoot, skillXp, stackWeight, throwSpeed, liftable, heaveSpeed, holdsLoot } from './helpers';
export { validateContent } from './validate';

export { cloudDensity3, layerSpan, layerCover, layerDensity, layerEdge, levelFor, MOIST_SHIFT, airColumn, airAt, rainAt, rainFrom, sunThrough, soakAt, overcastAt } from './skyField';
export { cloudPattern } from './cloudPatterns';
export { airMoisture, airWater, airGround, setAirMoisture, setAirWater, setAirGround, moistCell, waterCell, groundCell, MOIST_CELL, GROUND_MAX } from './airWet';
export { dayPart, isDark, isNight, nightFalls, sunAngle, sunHeight } from './day';
export { KEEPERS, keptDoorNear } from './watch';
export type { DayPart } from './day';
export { hauntNow } from './routine';

export { MAX_SPELL_RUNES, composeSpell, describeSpell, effectWords, spellFor, spellKey } from './spellcraft';
export type { Composed } from './spellcraft';
export { GEAR } from './gear';
export { gearEffect, gearId, gearItem, parseGear, pickRegion, rollGear, rollOutfit } from './gearItems';
export { breakOf, gearCondition, heldLight, itemDef, itemWeapon, mended, takeBlows, weaponStats, withWear, wornGlider, wornWeight } from './itemDefs';
export { gearProblems } from './gearCheck';
export { actorHandling, chargeTicks, handlingOf, thrownDamage, tunedValue, tuneHeld } from './handling';

/** Every definition in the game, in one object. */
export const CONTENT: Content = {
  materials: MATERIALS,
  tiles: TILES,
  tileIds: TILE_IDS,
  surfaces: SURFACES,
  matterStates: MATTER_STATES,
  biomes: BIOMES,
  world: WORLD,
  things: { ...THINGS, ...TOWN_THINGS },
  items: ITEMS,
  runes: RUNES,
  startingRunes: STARTING_RUNES,
  runeOrder: RUNE_ORDER,
  statuses: STATUSES,
  brains: BRAINS,
  factions: FACTIONS,
  loot: LOOT,
  habitats: HABITATS,
  sites: SITES,
  structures: STRUCTURES,
  roles: { ...ROLES, ...TOWN_ROLES },
  talk: TALK,
  barks: BARKS,
  barkRules: BARK_RULES,
  villagerNames: VILLAGER_NAMES,
  rules: RULES,
  gear: GEAR,
  // One table of pictures built from parts: creatures (looks.ts), trees, rocks and plants (forms.ts, smallForms.ts), props (props.ts), item pieces (itemGearArt.ts, itemGoodsArt.ts).
  art: { ...LOOKS, ...FORMS, ...SMALL_FORMS, ...PROPS, ...SHIP_PROPS, ...UNDER_PROPS, ...ITEM_GEAR_ART, ...ITEM_GOODS_ART },
  palettes: PALETTES,
  realms: REALMS,
  sky: SKY,
  hud: HUD,
  effects: EFFECTS,
  viewmodel: VIEWMODEL,
  moves: MOVES,
};

const problems = validateContent(CONTENT);
if (problems.length) console.error(`Content problems:\n  ${problems.join('\n  ')}`);
