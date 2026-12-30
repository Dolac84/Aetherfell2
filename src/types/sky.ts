import type { SimEvent } from './events';
import type { Effect } from './effects';
import type { NightSkyDef } from './nightSky';
/** RGB, 0..255. */
export type Rgb = readonly [number, number, number];

/**
 * One layer of cloud: a sheet of drifting shapes at a height, made from a tileable pattern. How much
 * of the sky it covers follows how wet the air over each spot is (`SkyDef.mass`).
 */
export interface CloudLayerDef {
  name: string;
  /** Height of the layer above sea level (metres). */
  height: number;
  /** Size of one cloud shape (metres). `stretch` > 1 draws them out along the wind (wisps, streaks). */
  scale: number;
  stretch?: number;
  /** Share of sky covered over a spot: `base` + `perCloud` × the air's wetness there + `perRain` × its storminess (each 0..1). */
  cover: { base: number; perCloud: number; perRain: number };
  /** How soft the edges are (0.05 crisp puffs … 0.4 hazy sheets). */
  softness: number;
  /** Lumpiness of the pattern: 1 smooth sheet … 5 billowing heaps. */
  detail: number;
  /** Colour in full sun, and how much darker the thick middle gets (storm bellies). */
  tint: Rgb;
  belly: number;
  /** Most it hides the sky behind it (0..1). */
  opacity: number;
  /** How much sun it keeps off the ground below (0 = no shadow). */
  shadow: number;
  /**
   * How tall the cloud is (metres above `height`). 0 = a flat sheet. A thick layer is a real slab of
   * cloud: you see its flat dark base from below, its bright billowing top from above (a glider,
   * a mountain top), and you can fly into it.
   */
  thickness?: number;
  /** 0..1: how much taller the thick middle of a cloud stands than its thin edge (heaps and towers). 0 = a slab of even height. */
  tower?: number;
  /** 0..1: how lumpy the sides and top are. */
  billow?: number;
  /**
   * How the land under a cloud moves it, as real clouds form where rising air cools to its dew point:
   * `dry` metres its base climbs over dry land (and sinks over wet), `ground` 0..1 how much its base rides up over high
   * ground (heaps cap the hills; high sheets ignore them), `grow` 0..1 how much thicker it grows over damp or high land
   * (thinner over dry lowland), `hills` how much more of it gathers over high ground (pattern units per km, like `softness`).
   */
  land?: { dry: number; ground: number; grow: number; hills: number };
  /** 0..1: how much the land's moisture matters to this layer: more cloud over wet land, less over dry (0 = none). */
  wet?: number;
  /** 0..1: how much open water close by (rivers, lakes: `SkyDef.damp`) thickens this layer (ground mist over a river). */
  water?: number;
  /** Rain falls from this layer where it is thick enough (storm cells), see `SkyDef.rain`. */
  rain?: boolean;
  /** Pattern seed, so layers never line up with each other. */
  seed: number;
}

/** The sky as data: cloud layers, sky colours by time of day, sun, moon and the night's lights. */
export interface SkyDef {
  layers: readonly CloudLayerDef[];
  colours: {
    zenith: { night: Rgb; day: Rgb; dusk: Rgb };
    horizon: { night: Rgb; day: Rgb; dusk: Rgb };
    /** Overcast grey at full day (it darkens toward night). */
    overcast: Rgb;
  };
  /** Daylight the cloud deck spreads: at full overcast this much of the day's ambient is added back as soft fill, so an overcast day reads flat and grey, not just dim. */
  overcastFill: number;
  /** `twilight`: at dusk the low sky toward the sun warms by `warm` × the glow colour and the side away from it loses `cool` of each channel (the bluer far side).
   * `low`: while the sun's height (sine of its elevation) is under `below`, its light is up to `warm` warmer (as at dusk) and `dim` weaker, easing to plain noon light. */
  sun: { size: number; glow: Rgb; disc: Rgb; twilight: { warm: number; cool: readonly [number, number, number] }; low: { below: number; warm: number; dim: number } };
  /** `halo`: glow added round the moon at full night, fading over six moon radii. */
  moon: { size: number; colour: Rgb; halo: Rgb };
  /** Stars, the galactic belt, nebulae, aurora and falling stars (content/nightSky.ts). */
  nightSky: NightSkyDef;
  /** Beyond this distance clouds fade out (metres). */
  cloudRange: number;
  /** How much clearer the air is up at cloud height than the ground haze: clouds fade into the horizon over `haze` × the fog distance. */
  haze: number;
  /**
   * The air mass: how wet the air is over each spot (0..1), a slow pattern of wet and dry air `scale` metres across that the
   * wind carries and that changes shape by `change` per day (pattern sizes). There is no global weather: wet air grows
   * more cloud, its wettest cores (past `storm`) grow storm cells, and they rain; all of it rides the wind, so weather rolls
   * in and out. `contrast` spreads wet from dry, `bias` shifts the whole world wetter (+) or drier (-).
   */
  mass: { scale: number; change: number; contrast: number; bias: number; storm: number; seed: number };
  /**
   * Drawing the clouds (render only): every layer's cloud over the land is kept in 2D maps round the eye (`map` texel
   * sizes, metres, `size` texels a side, `rows` refreshed a frame) and a shader walks them per pixel. `ext`: how much a
   * metre of full cloud hides; `self`: how much cloud toward the sun darkens it; `fine`: size of the wispy detail that
   * frays edges (metres) and `fray` how much it eats in.
   */
  look: { map: readonly number[]; size: number; rows: number; ext: number; self: number; fine: number; fray: number };
  /**
   * Damp air over open water: `count` × `count` cells `cell` wide round the eye hold how close a river or lake is (1 on
   * the water, 0 beyond `reach` metres); a layer's `water` × `shift` moves its edge there, so mist gathers over water.
   */
  damp: { cell: number; count: number; reach: number; shift: number };
  /** Cloud shadows on the land, straight from the cloud maps: `ext` per metre of shadowing cloud, never darker than `floor`. */
  shade: { ext: number; floor: number };
  /** Sun rays (god rays): light streaming past clouds, hills and trees toward the eye. `strength`, `samples` along each ray, `decay` per sample, `reach` (share of the screen a ray spans). */
  rays: { strength: number; samples: number; decay: number; reach: number };
  /** Light shafts seen in the air: `samples` along each view ray up to `reach` metres, `steps` per shadow ray, `density` of the air per lit metre, `open` how much all-sunlit air still shows, `forward` extra toward the sun. */
  shafts: { strength: number; samples: number; steps: number; reach: number; density: number; open: number; forward: number };
  /**
   * Smoke: a live level of air cells (`cell` wide, `count` × `count` × `tall`, round the eye) that burning stuff puts
   * smoke into (matter state look `smoke`). Every `step` seconds smoke rises (`rise` m/s), spreads to its sides
   * (`spread`, share per step) and thins (`fade`, share per second); the wind carries it like all the air. `ext`: how
   * much a metre of full smoke hides; `colour`: its colour in full light.
   */
  smoke: LiveAirDef;
  /**
   * Fog: a second live level, coarser and wider, that damp places breathe fog into (open water close by, wet land),
   * `rate` per second at full damp, most at night; then the wind rolls it away and it thins slowly.
   */
  fog: LiveAirDef & { rate: number };
  /**
   * Rain from the clouds: a `rain` layer rains where its column density passes `from` (lower in wetter air), and the
   * falling rain is a grey curtain of density `veil` × how hard it rains, brightness `lite`, from the cloud's base to the
   * ground, falling at `fall` m/s (so the wind slants it); seen from km away it thickens up to `far` × and resists haze.
   */
  rain: { from: number; veil: number; lite: number; fall: number; far: number };
  /**
   * Snow: what the clouds let fall comes down as snow where the air's chill (content/skyWeather airChill) is past `from`, all
   * of it past `full`. It settles on open ground and roofs within `reach` m of each traveller, every `every` ticks (each spot on every `turns`th of them, that much at once); it melts
   * (matter state `melts`) when the air is warmer than `melt` under the freezing line.
   */
  snow: { from: number; full: number; reach: number; every: number; turns: number; melt: number };
  /** Lightning from rain cores at least `core` strong: `tries` spots looked at per second within `reach` m of each player, struck by chance `odds` × how hard it rains. */
  lightning: { core: number; tries: number; reach: number; odds: number; land: LightningLand };
}

/** Bolts that come down close: `tries` spots a second within `reach` m of a player, struck as any bolt is; one that strikes lays `effects` over `radius` m there. */
export interface LightningLand {
  tries: number;
  reach: number;
  radius: number;
  effects: readonly Effect[];
}

/** A live level of air cells (smoke, fog): see `SkyDef.smoke`. */
export interface LiveAirDef { cell: number; count: number; tall: number; step: number; rise: number; spread: number; fade: number; ext: number; colour: Rgb }

/** Floating motes in the air (dust, pollen, ash): a cheap way to make depth felt. Ambient per biome and realm. */
export interface AirDef {
  /** How many motes hang in the air around you. */
  count: number;
  colour: Rgb;
  /** 0..1 strength. */
  alpha: number;
  /** Drift in metres per second (x, y, z; z negative = falling). */
  drift: readonly [number, number, number];
  /** Size of the cloud of motes around you (metres), and how big each dot is (pixels). */
  box: number;
  size: number;
}

/** One thing that stirs the surface fog, read by one generic gatherer (render/vfx/fogStirs.ts). */
export interface FogStirDef {
  /** 'bodies' = every body moving on the ground near the eye (things thrown too); 'wind' = the open air's wind; else an event type (at its x, y). */
  from: 'bodies' | 'wind' | SimEvent['type'];
  /** Push (m/s) at the middle; for bodies a share of their own speed, for the wind a share of it. */
  push: number;
  /** Reach (m); for bodies times their body radius. */
  radius: number;
  /** Metres in front of the event's entity (its facing) where the push is: a swing stirs where the blade goes. */
  ahead?: number;
  /** Pushes outward from the middle (blasts, landings) instead of along the facing or motion. */
  burst?: boolean;
  /** Also shoves fog outward from the middle, as a share of the push: leaves a hollow where it passed, heaped at the rim. */
  spread?: number;
  /** Seconds an event's push lasts, fading out. */
  last?: number;
  /** Share of the fog cleared at the middle (heat and blasts thin it). */
  clear?: number;
  /** A blow sweeps round its maker this far (radians) for a level cut, less as it turns upright (the event's analog angle). */
  sweep?: number;
  /** Push grows by this share of how wound up the blow was (the event's power, 0..1). */
  charge?: number;
  /** Wind it gives the one particle system's particles (m/s at the middle; for bodies a share of their speed). None: they don't feel it. */
  gust?: number;
  /** Metres over the event's entity where it pushes particles (a blade at hand height); events with their own height use that. */
  height?: number;
  /** The event's x, y name a tile (a door): push at its middle. */
  tile?: boolean;
}

/**
 * Surface fog: a thin sheet a few centimetres over the ground near the eye whose fog moves as a 2D fluid (stable fluids
 * on the graphics card), stirred by `stirs` and kept out of walls. Where it lies: the realm's own (`RealmDef.surfaceFog`), open water
 * close by, damp land and the low fog level (`SkyDef.fog`) where it has rolled in.
 */
export interface SurfaceFogDef {
  /** Size of one fluid cell (m), and of the fog's square round the eye (m): small, so its cells can be fine. */
  cell: number;
  span: number;
  /** Extra height over water (m), over its waves, so fog and water never cross. */
  overWater: number;
  /** Over water the sheet heaves this much of what it does on land (flat sea smoke, not dunes). */
  calmOnWater: number;
  /** Height of the sheet over the ground (m). */
  lift: number;
  colour: Rgb;
  /** How thick full fog looks looking straight down; grazing views look through more of it, up to `grazing`. */
  thick: number;
  grazing: number;
  /** Pressure solve steps a frame (more = rounder swirls), swirl kept alive (vorticity), how fast motion settles (/s). */
  solve: number;
  swirl: number;
  settle: number;
  /** Eddies that keep still air moving: push (m/s per s) and size (m). */
  breeze: { push: number; size: number };
  /** How fast fog gathers toward its amount and thins above it (/s): slow, so hollows refill mostly by flowing back. */
  gather: number;
  thin: number;
  /** How fast heaps slump outward (m2/s at full fog; thicker slumps faster). */
  slump: number;
  /** Fog lies in banks and gaps: their size (m), how much they differ (0..1), what share of the wind carries them and
   * how fast they reshape (pattern units/s), so the fog never settles into one even sheet round you. `part`: how hard thick
   * fog draws together and thin fog clears (/s), which keeps both however long the air stirs them; `share` of the ground round any spot ends up thick. */
  banks: { size: number; depth: number; drift: number; morph: number; part: number; share: number };
  /** Height full fog seems to have, for light on its heaps and hollows (m); how much lamps light it up. */
  relief: number;
  glow: number;
  /** Its own faint pale glow, so it reads in the dark where no lamp reaches. */
  shine: number;
  /** Fine wisps: size (m) and how strongly they break the fog up (0..1). */
  wisp: number;
  wispy: number;
  /** How far wisps smear along moving fog (m at 1 m/s), so they streak with the flow. */
  streak: number;
  /** Piles look no thicker than about this much fog; a faint pale rim on steep fog edges (swirls' outlines). */
  cap: number;
  /** However hard sun and lamps shine on it, it nears this brightness and no more; the most it hides of what lies under it. */
  bright: number;
  veil: number;
  rim: number;
  /** The sheet swells up over thick fog (m at full fog) and rolls with the wind (m, noise `size` m across). Keep small. */
  heave: { den: number; wind: number; size: number; from: number };
  /** How uneven pushes are round their middle (0..1) and how much turning shove (eddies) they shed, as a share of the push. */
  lumps: number;
  /** How fast fog slides down the ground's slope (m/s on a 1:1 slope), on its own, as heavy fog does. */
  downhill: number;
  eddies: number;
  /** The swirl pattern the air carries (dye): its size (m), how much it thins and thickens the fog (0..1), how fast it returns (/s),
   * how fast streaks finer than a cell blur away (/s), and how hard it keeps its thick and thin apart (as the banks' `part`). */
  dye: { size: number; depth: number; relax: number; blur: number; part: number };
  /** Amount from open water close by, from damp land, from the low fog level (x its density); x(1 - day x `day`). */
  from: { water: number; damp: number; live: number; day: number };
  stirs: readonly FogStirDef[];
}
