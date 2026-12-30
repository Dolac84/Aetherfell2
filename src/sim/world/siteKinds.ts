// Which kind of place a region holds and its name: pure rolls of the seed per region (great places claim room round them).
import { tileCode } from '../../content/tiles';
import { countryOf } from './countries';
import type { CountryId, PlannedStructure, SiteLayoutDef, TileKind, LocationKind } from '../../types';
import { CONTENT, biomeShare, biomeTop, composeName, fillText } from '../../content';
import { hash2 } from './noise';
import { biomeOf } from './climate';

/** World is divided into 256 m regions; each may hold one site (kinds and odds in content/sites.ts). */
export const REGION_SIZE = 256;

/** A made-up name for the place in region (rx, ry), shaped by its site's name pattern. */
/** Whether the n-th of entry `k` of a place's population is there: a roll of the seed, so the underworld knows its stairs unbuilt. */
export function featureRoll(seed: number, rx: number, ry: number, k: number, n: number, chance: number): boolean {
  return chance >= 1 || hash2(seed + 6101 + k * 37 + n, rx, ry) < chance;
}

export function siteName(seed: number, rx: number, ry: number, kind: LocationKind): string {
  const at = (list: readonly string[], salt: number): string | undefined => list[Math.floor(hash2(seed + salt, rx, ry) * list.length)];
  const ways = CONTENT.countries[countryOf(seed, (rx + 0.5) * REGION_SIZE, (ry + 0.5) * REGION_SIZE) ?? '']?.folk;
  const base = composeName(CONTENT.nameStyles[ways?.places ?? 'place'], (list, slot) => at(list, 11 + slot));
  return fillText(at(CONTENT.sites[kind]?.name ?? [], 13) ?? '{base}', { ...base.words, base: base.name });
}

type VillageDef = Extract<SiteLayoutDef, { shape: 'village' }>;

/** A village as the country it stands in lays it: its own ground and lanes, and what its fields will grow. */
export function villageIn(l: VillageDef, country: CountryId | undefined): VillageDef {
  const ways = CONTENT.countries[country ?? '']?.folk;
  if (!ways) return l;
  const { fields, ...rest } = l;
  const own = ways.fields === undefined ? fields : ways.fields && fields ? { ...fields, ...ways.fields } : undefined;
  return { ...rest, ground: ways.ground ? (tileCode(ways.ground) as TileKind) : l.ground, path: ways.path ? (tileCode(ways.path) as TileKind) : l.path, ...(own ? { fields: own } : {}) };
}

/** A place's buildings in the stuff its country builds of: all but great halls and wonders, which were there first. */
export function builtIn(plan: PlannedStructure[], country: CountryId | undefined): PlannedStructure[] {
  const build = CONTENT.countries[country ?? '']?.folk.build;
  return build ? plan.map((s) => (s.mid || s.fx * s.fy > GREAT_HALL ? s : { ...s, look: { ...s.look, ...build } })) : plan;
}

/** Ground (cells) past which a building is too great to be put up in the country's way. */
const GREAT_HALL = 260;

/** A steady number for a site id, so its rolls depend on its name, not on where it is listed. */
function idSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** What kind `id` rolls in a region, against its `chance`. */
export const rollOf = (seed: number, id: string, rx: number, ry: number): number => hash2((seed + 3) ^ idSeed(id), rx, ry);

/**
 * Which kind of site a region holds, its centre at (cx, cy) on ground `groundAtCentre` high. Every kind rolls
 * for itself, by its own id, against its `chance` (scaled by the biome there); kinds whose ground does not suit
 * the spot drop out. If several are left, the higher `priority` wins, then the one that rolled furthest under
 * its chance. So adding a new kind of place never moves an old one, except where the new one wins an overlap
 * (give it a lower priority than the old ones to rule that out too).
 */
export function kindFor(seed: number, rx: number, ry: number, cx: number, cy: number, groundAtCentre: number): LocationKind | null {
  let best: LocationKind | null = null;
  let bestPriority = -Infinity;
  let bestScore = Infinity;
  let biome: string | undefined;
  for (const [id, def] of Object.entries(CONTENT.sites)) {
    if (def.chance <= 0 || def.shore) continue;
    const roll = rollOf(seed, id, rx, ry);
    if (roll >= def.chance * biomeTop(def.biomes)) continue;
    if (!(groundAtCentre > def.ground[0] && groundAtCentre < def.ground[1])) continue;
    let chance = def.chance;
    if (def.biomes) {
      biome ??= biomeOf(seed, cx, cy, groundAtCentre);
      chance *= biomeShare(def.biomes, biome);
      if (roll >= chance) continue;
    }
    const priority = def.priority ?? 0;
    const score = roll / chance;
    if (priority > bestPriority || (priority === bestPriority && score < bestScore)) {
      best = id;
      bestPriority = priority;
      bestScore = score;
    }
  }
  return best;
}

/** Sites at least this wide claim the ground round them. */
const GREAT = 100;

/** The site kinds that claim ground round them, and the widest reach (from the content, worked out once). */
let greatKinds: [string, number][] | undefined;
let widest = 0;
function greats(): [string, number][] {
  if (!greatKinds) {
    greatKinds = Object.entries(CONTENT.sites).filter(([, d]) => d.radius >= GREAT && d.chance > 0).map(([id, d]) => [id, d.chance * biomeTop(d.biomes)]);
    widest = Math.max(0, ...Object.values(CONTENT.sites).map((d) => d.radius));
  }
  return greatKinds;
}
/** The widest radius any kind of place has. */
export function greatest(): number {
  greats();
  return widest;
}
/** Pure rolls only: could region (rx, ry) hold a place that claims ground? (No ground probe, so it is cheap to ask far out.) */
export function mayBeGreat(seed: number, rx: number, ry: number): boolean {
  for (const [id, chance] of greats()) if (hash2((seed + 3) ^ idSeed(id), rx, ry) < chance) return true;
  return false;
}

/** Does a bigger (or equal and earlier) place in a neighbouring region cover this one's spot? */
export function yieldsToGreater(seed: number, rx: number, ry: number, cx: number, cy: number, kind: LocationKind, rawGround: (x: number, y: number) => number): boolean {
  const mine = CONTENT.sites[kind];
  if (!mine) return false;
  // As far out as the widest place could claim this spot; only regions whose roll could hold a great place probe the ground.
  const span = Math.ceil((2 * greatest() + 30 + 192) / REGION_SIZE);
  for (let j = -span; j <= span; j++) {
    for (let i = -span; i <= span; i++) {
      if (i === 0 && j === 0) continue;
      const nx = rx + i;
      const ny = ry + j;
      if (!mayBeGreat(seed, nx, ny)) continue;
      const ncx = Math.floor(nx * REGION_SIZE + 64 + hash2(seed + 4, nx, ny) * 128);
      const ncy = Math.floor(ny * REGION_SIZE + 64 + hash2(seed + 5, nx, ny) * 128);
      const k = kindFor(seed, nx, ny, ncx, ncy, rawGround(ncx, ncy));
      const other = k ? CONTENT.sites[k] : undefined;
      if (!k || !other || other.radius < GREAT) continue;
      const stronger = other.radius > mine.radius || (other.radius === mine.radius && (other.priority ?? 0) >= (mine.priority ?? 0) && (nx < rx || (nx === rx && ny < ry)));
      if (stronger && Math.hypot(ncx - cx, ncy - cy) < other.radius + (mine.radius >= GREAT ? mine.radius : 0) + 30) return true;
    }
  }
  return false;
}
