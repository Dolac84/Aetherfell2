// A country: a stretch of the world some kilometres across whose land, air, folk and trade are all its own.
import type { RGB } from '../tiles';

/**
 * Far from the start the world is cut into countries (content/world.ts `countries`). A country shifts the climate (so its
 * biomes, weather, seasons, crops and cold follow) and says how its folk live and what things are worth to them.
 * Everything comes in over its border: nothing at the edge, all of it well inside. Which country a spot lies in is pure of
 * the seed (sim/world/countries.ts).
 */
export interface CountryDef {
  /** As folk call it ("the Great Desert"). */
  readonly name: string;
  /** How much warmer (colder below 0) and wetter (drier below 0) its land is, on the world's 0..1 scales. */
  readonly warm: number;
  readonly wet: number;
  /** Its colour on the map's edges and in its people's talk of it (default: its biomes' own). */
  readonly map?: RGB;
  /** What a traveller is told on coming well into it, and on coming home out of it. */
  readonly enter: string;
  readonly leave: string;
  /** What it is, for the journal and for talk of it: what it does to you, and what is only to be had there. */
  readonly about: string;
  /** What folk elsewhere say of it, before which way it lies. */
  readonly tell: readonly string[];
  readonly folk: CountryFolk;
}

/** How the people of a country live: everything here is laid over what the place, the building or the role says. */
export interface CountryFolk {
  /** What houses are built of, by material slot (a building's own `materials`). */
  readonly build: Readonly<Record<string, readonly string[]>>;
  /** The ground a village lays round its houses and along its lanes. */
  readonly ground?: string;
  readonly path?: string;
  /** What its fields grow (null: nothing will, and there are none). */
  readonly fields?: { readonly crop: string; readonly between: string } | null;
  /** The food its larders are filled with at first. */
  readonly larder: string;
  /** What a day's work brings in, by role, in place of the role's own (a hunter's meat where no field will grow). */
  readonly yields?: Readonly<Record<string, readonly { readonly id: string; readonly count: number }[]>>;
  /** Name styles (content/names.ts) of its places and its people. */
  readonly places: string;
  readonly names: string;
  /** What its people wear, by colour slot of a person's look, whatever their trade. */
  readonly dress: Readonly<Record<string, readonly string[]>>;
  /** What things are worth there, by item, tag or category (1: as anywhere). The first of those named wins. */
  readonly worth: Readonly<Record<string, number>>;
  /** Goods of the country on every rack, by role. */
  readonly wares: Readonly<Record<string, readonly { readonly id: string; readonly count: number }[]>>;
}
