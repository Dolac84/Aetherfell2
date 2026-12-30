// Content type + re-exports of defs/*
import type { ScoreRules } from './scores';
import type { SceneRules } from './scenes';
import type { StanceRules } from './stances';
import type { TaleRules } from './tales';
import type { SeenRules } from './looks';
import type { BiomeDef, SurfaceDef, TileInfo, TileKind, WorldGenDef } from './tiles';
import type { CrewPostDef } from './crew';
import type { FishDef } from './fish';
import type { PlaceEventDef } from './places';
import type { GuildDef, QuestDef } from './defs/quests';
import type { GroupDef, JourneyDef } from './groups';
import type { BrainDef, HabitatDef, LootDef } from './defs/brains';
import type { BrainId, FactionId, ItemId, LootId, MaterialId, RealmId, RoleId, RuneId, SiteId, StatusId, ThingId } from './defs/ids';
import type { BurstDef, ParticleDef, ParticleKind, EyesDef, ScreenFeelDef, ViewFeelDef } from './vfx';
import type { ViewmodelDef } from './viewmodel';
import type { FactionDef, RoleDef, TalkDef } from './defs/social';
import type { MakingRules } from './player';
import type { BarkRules, BarkSet } from './defs/speech';
import type { GearTables } from './gear';
import type { HudTheme, RulesDef } from './defs/rules';
import type { CraftGroupDef, RecipeDef } from './defs/recipes';
import type { MiniMapDef, UiLookDef } from './defs/ui';
import type { ItemDef } from './defs/items';
import type { ArtDef, ArtId, MoveDef, MoveId, PostureDef } from './art';
import type { MaterialDef, MotionDef, RealmDef, ThingDef } from './defs/things';
import type { PaletteDef, PaletteId } from './palettes';
import type { ShownState, StateLookDef } from './matter';
import type { RuneDef, StatusDef } from './defs/magic';
import type { NameStyle, SiteDef } from './defs/sites';
import type { RaidDef } from './defs/raids';
import type { CountryDef } from './defs/countries';
import type { SkyDef, SurfaceFogDef } from './sky';
import type { StructureDef } from './volume';
import type { ErrandDef, NeedDef } from './defs/needs';

export type { MaterialId, ThingId, ItemId, SpellId, RuneId, StatusId, BrainId, LootId, SiteId, FactionId, RoleId, SpriteId, RealmId } from './defs/ids';
export type { SoundClass, MaterialDef, LightDef, HeldLightDef, WeaponStats, ShootDef, FlightDef, Burst, RealmDef, ThingDef, FlyDef, SwimDef, MotionDef, MountDef } from './defs/things';
export type { BreakDef, ItemCategory, ItemForm, VesselBody, ItemLook, ItemDef, GlideDef } from './defs/items';
export type { Delivery, DeliveryType, SpellDef, MoteLook, SpellLook, SpellPart, EssenceLook, LookTweak, EssencePart, FormPart, AugmentPart, RuneDef, RuneRingRules, StatusDef } from './defs/magic';
export type { CastBeat, CastGather, CastGesture, CastKey, CastWay, HandManner, RuneManner, VoiceManner } from './defs/casting';
export type { BehaviourDef, BehaviourKind, BrainDef, SenseDef, FightStyle, PersonMind, SpellHabit, LootEntry, LootDef, HabitatDef, Placement, PopulationEntry } from './defs/brains';
export type { RaidDef } from './defs/raids';
export type { HeartDef } from './defs/hearts';
export type { CountryDef, CountryFolk } from './defs/countries';
export type { MassDef, MassPart, MassPoint, MassSpot, RoundPoint, Copies } from './defs/mass';
export type { SiteLayoutDef, CompassSide, DistrictDef, DistrictRiver, Landmark, GroundDef, CityLayout, WardDef, NameStyle, SiteDef, StreetStyle, VillageStyle } from './defs/sites';
import type { DistrictWays } from './defs/districts';
export type { DistrictWays, WardLife, WardPass } from './defs/districts';
export type { QuestDef, QuestGoal, GuildDef } from './defs/quests';
export type { TradeDef, RoleDef, FactionDef, DayPart, Routine, GiftDef, TalkDef } from './defs/social';
export type { VoiceSpan, VoiceDef, SpeechDef, BarkSet, BarkRules } from './defs/speech';
export type { SwingFeel, Handling, HandlingDef, HandlingTune } from './defs/handling';
export type { LinkedDoorDef, ScatterDef, UnderRoomDef, UnderBiomeDef } from './defs/under';
export type { ReactionDef, SwingDef, RulesDef, TouchDef, HudTheme, DayRules, CurrentRules, SwellRules, SurfRules } from './defs/rules';
export type { CraftGroupDef, CraftMakes } from './defs/recipes';
export type { BlownDef, TemperRules } from './defs/temper';
export type { AlarmCue, HerdRules, PaceRules, SenseRules } from './defs/senseRules';
export type { YieldDef, RecipeDef, RecipeTake, HitchDef, GatherRules, CarryRules, CraftRules } from './defs/recipes';
export type { NeedId, NeedPlace, NeedDef, ErrandDef, ErrandStage, Errand, LifeRules, TravelRules } from './defs/needs';
export type { UiGrain, UiMaterialDef, UiPieceId, UiPieceDef, UiLookDef, UiShapeDef, MiniMapDef } from './defs/ui';


/** Every registry, collected by src/content/index.ts. Systems receive it as ctx.content. */
export interface Content {
  materials: Readonly<Record<MaterialId, MaterialDef>>;
  /** Tile kinds by code (what chunks store). */
  tiles: Readonly<Record<TileKind, TileInfo>>;
  /** Tile codes by string id ('peat' → 20). */
  tileIds: Readonly<Record<string, TileKind>>;
  /** Procedural surfaces (textures) by id. */
  surfaces: Readonly<Record<string, SurfaceDef>>;
  /** How soot, wet, oil, frost and fire look blended over the stuff they are on. */
  matterStates: Readonly<Record<ShownState, StateLookDef>>;
  /** Kinds of landscape, in the order they are tried. */
  biomes: Readonly<Record<string, BiomeDef>>;
  countries: Readonly<Record<string, CountryDef>>;
  /** World-wide generation choices (land shape, moisture, roads, far colours). */
  world: WorldGenDef;
  things: Readonly<Record<ThingId, ThingDef>>;
  /** What swims in the sea, rivers and lakes, by the item it is once caught (content/fish.ts). */
  fish: Readonly<Record<ItemId, FishDef>>;
  items: Readonly<Record<ItemId, ItemDef>>;
  runes: Readonly<Record<RuneId, RuneDef>>;
  /** Runes every traveller knows from the start. */
  startingRunes: readonly RuneId[];
  /** The order runes appear in the runebook. */
  runeOrder: readonly RuneId[];
  statuses: Readonly<Record<StatusId, StatusDef>>;
  brains: Readonly<Record<BrainId, BrainDef>>;
  /** The posts a ship's crew keeps aboard (content/crews.ts). */
  crewPosts: Readonly<Record<string, CrewPostDef>>;
  /** Travelling groups (sky companies, bands, caravans…) and the journeys they make (content/groups.ts, journeys.ts). */
  groups: Readonly<Record<string, GroupDef>>;
  journeys: Readonly<Record<string, JourneyDef>>;
  /** What each kind of event does to a place's record (content/places.ts). */
  places: Readonly<Record<string, PlaceEventDef>>;
  /** Jobs folk put to travellers, standing or made from what befell a place (content/quests.ts, sim/quests.ts). */
  quests: Readonly<Record<string, QuestDef>>;
  /** Bodies of folk a traveller can join and rise in (content/guilds.ts). */
  guilds: Readonly<Record<string, GuildDef>>;
  factions: Readonly<Record<FactionId, FactionDef>>;
  loot: Readonly<Record<LootId, LootDef>>;
  habitats: readonly HabitatDef[];
  /** Raids: bands that waylay the roads or fall on a place (content/raids.ts). */
  raids: readonly RaidDef[];
  sites: Readonly<Record<SiteId, SiteDef>>;
  /** How each district of a city lives, by its name (content/districts.ts). */
  districts: Readonly<Record<string, DistrictWays>>;
  /** Recipes for buildings in the 3D layer, by id (content/structures.ts). */
  structures: Readonly<Record<string, StructureDef>>;
  /** What can be made from what (content/recipes.ts). */
  recipes: Readonly<Record<string, RecipeDef>>;
  /** The making window's dropdowns, in the order shown (content/craftGroups.ts). */
  craftGroups: readonly CraftGroupDef[];
  roles: Readonly<Record<RoleId, RoleDef>>;
  /** What people need and the errands that meet it (content/needs.ts). */
  needs: Readonly<Record<string, NeedDef>>;
  errands: Readonly<Record<string, ErrandDef>>;
  /** The words of conversation (content/talk.ts). */
  talk: TalkDef;
  /** What people blurt out at moments of their day and of a fight, by bark set (content/barks*.ts), and how often. */
  barks: Readonly<Record<string, BarkSet>>;
  barkRules: BarkRules;
  seen: SeenRules;
  /** Every picture built from parts (creatures, trees, rocks, props), by the sprite id a thing or tile names (types/art.ts). */
  art: Readonly<Record<ArtId, ArtDef>>;
  /** Colour palettes that colour regions are filled from ('@bark', '@fur.grey'), content/palettes.ts. */
  palettes: Readonly<Record<PaletteId, PaletteDef>>;
  /** Kinds of building that village-shaped sites put together (content/buildings.ts). */
  /** Ways of making up names from parts: 'place' builds place names, 'folk' villagers' names (content/names.ts). */
  nameStyles: Readonly<Record<string, NameStyle>>;
  /** What lies between people and travellers, and what they make of it (content/scores.ts). */
  scores: ScoreRules;
  scenes: SceneRules;
  /** How people stand with a traveller, and what they do for it (content/stances.ts). */
  stances: StanceRules;
  tales: TaleRules;
  rules: RulesDef;
  making: MakingRules;
  /** Armour: body parts, garments, materials and qualities (content/gear.ts). */
  gear: GearTables;
  /** The spaces the world is made of (content/realms.ts). */
  realms: Readonly<Record<RealmId, RealmDef>>;
  /** Cloud layers, sky colours, sun, moon, stars and aurora (content/sky.ts). */
  sky: SkyDef;
  /** The thin fog over the ground and what stirs it (content/surfaceFog.ts). */
  surfaceFog: SurfaceFogDef;
  /** Colours of bars, panels and menus (content/hud.ts). */
  hud: HudTheme;
  /** Materials and pieces every window and HUD part is built from (content/hud.ts). */
  ui: UiLookDef;
  /** Bursts of motes for things that happen (sparks, blood, dust, splashes), content/effects.ts. */
  effects: Readonly<Record<string, BurstDef>>;
  particles: Readonly<Record<ParticleKind, ParticleDef>>;
  /** How the weapon in your hand moves, is lit and reacts to blows in the first-person view (content/viewmodel.ts). */
  viewmodel: ViewmodelDef;
  /** How your own view shakes, flinches and moves in first person (content/viewFeel.ts). */
  viewFeel: ViewFeelDef;
  /** How your whole view feels when badly hurt or freezing (content/screenFeel.ts). */
  screenFeel: ScreenFeelDef;
  /** How your eyes get used to light and dark (content/eyes.ts). */
  eyes: EyesDef;
  /** The map (M): the knee-high miniature of the land round you (content/miniMap.ts). */
  miniMap: MiniMapDef;
  /** How bodies move their joints through each swing and the throw, seen from outside (content/moves.ts). */
  moves: Readonly<Record<MoveId, MoveDef>>;
  /** Body states seen from outside (swimming, gliding, climbing, in the air, casting), in the order they are tried (content/postures.ts). */
  postures: Readonly<Record<string, PostureDef>>;
  /** How each kind of body turns and gathers speed, and turns its parts in pictures (content/motion.ts). */
  motions: Readonly<Record<string, MotionDef>>;
}
