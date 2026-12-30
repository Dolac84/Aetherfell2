// Where an errand leads, from the seed: the road to a neighbouring place, a spot in the wild where prey lives, or a way down
import type { Content, ErrandDef, Location, Rng, ThingId, Vec2 } from '../../types';
import { biomeShare, latticeRealm } from '../../content';
import { landOf } from './terrain';
import { REGION_SIZE } from './siteKinds';
import { siteShape } from './siteShape';
import { SPAN, chosen, netOf, shapesAround, siteKey } from './wayParts';
import { wayKey, wayStep } from './wayRoute';
import { underDepth, wayDownNear } from './underDepth';
import { passageWalk } from './passageWalk';

export interface ErrandWay {
  way: Vec2[];
  prey?: ThingId;
  deep?: number;
  door?: number;
}

/** Animals living in this biome whose own drops hold an item of this kind. */
function preyFor(c: Content, kind: string, biome: string): ThingId[] {
  return c.habitats.filter((h) => (!h.realm || h.realm === 'overworld') && biomeShare(h.biomes, biome) > 0).map((h) => h.thing).filter((t) => (c.loot[c.things[t]?.onDestroy?.loot ?? '']?.entries ?? []).some((en) => c.items[en.item]?.category === kind));
}

/** Something scattered over this biome gives an item with this tag. */
function growsIn(c: Content, tag: string, biome: string): boolean {
  return (c.biomes[biome]?.scatter ?? []).some((s) => (c.loot[c.tiles[c.tileIds[s.tile] ?? -1]?.yield?.loot ?? '']?.entries ?? []).some((en) => c.items[en.item]?.tags?.includes(tag)));
}

/** Deeper than this (m) nobody wades across on the way to a day's work, looked for every so many metres. */
const WADE = 1.2;
const LOOK = 10;

/** Whether the straight way between two spots goes through water too deep to wade. */
function swims(land: ReturnType<typeof landOf>, a: Vec2, b: Vec2): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / LOOK);
  for (let i = 1; i < n; i++) {
    const [x, y] = [a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n];
    const g = land.ground(x, y, 6, false);
    if (Math.max(0, land.streamLevelAt(x, y) || 0) - g > WADE) return true;
  }
  return false;
}

/** The way for an errand from `home` in place `loc`, or null when there is none (yet: a road still being worked out is tried again later). */
export function planWay(c: Content, seed: number, def: ErrandDef, loc: Location, home: Vec2, places: readonly Location[], rng: Rng): ErrandWay | null {
  const land = landOf(seed);
  if (def.to === 'town') {
    const rx = Math.floor(loc.pos.x / REGION_SIZE);
    const ry = Math.floor(loc.pos.y / REGION_SIZE);
    const a = siteShape(seed, rx, ry, (x, y) => land.rawGround(x, y, 3));
    const keys = a ? chosen(land, a) : [];
    const key = keys[rng.int(keys.length)];
    const b = key ? shapesAround(land, rx, ry, SPAN + 1).find((s) => siteKey(s) === key) : undefined;
    if (!a || !b) return null;
    // A few pieces of routing at most: a long road is finished over later tries rather than all at once.
    for (let i = 0; i < 6 && !wayStep(land, a, b); i++);
    const w = netOf(seed).ways.get(wayKey(a, b));
    if (!w || w.pts.length < 2) return null;
    const pts = w.pts.map((p) => ({ x: p.x, y: p.y }));
    const first = pts[0] as Vec2;
    const last = pts[pts.length - 1] as Vec2;
    if (Math.hypot(first.x - home.x, first.y - home.y) > Math.hypot(last.x - home.x, last.y - home.y)) pts.reverse();
    return { way: [home, ...pts, { x: b.cx, y: b.cy }] };
  }
  if (def.to === 'wild') {
    for (let tries = 0; tries < 24; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(def.range[0], def.range[1]);
      const x = home.x + Math.cos(a) * d;
      const y = home.y + Math.sin(a) * d;
      // Dry land (rivers, lakes, the sea; the plateau without its buildings' pads, so no city plan is laid out for it), out of every place.
      const g = land.ground(x, y, 6, false);
      if (!Number.isNaN(land.streamLevelAt(x, y)) || g < 0 || places.some((l) => Math.hypot(l.pos.x - x, l.pos.y - y) < l.radius + 30)) continue;
      if (swims(land, home, { x, y })) continue;
      if (def.grows && growsIn(c, def.grows, land.biomeAt(x, y, g))) return { way: [home, { x, y }] };
      const kinds = def.prey ? preyFor(c, def.prey, land.biomeAt(x, y, g)) : [];
      const prey = kinds[rng.int(kinds.length)];
      if (prey) return { way: [home, { x, y }], prey };
    }
    return null;
  }
  const down = wayDownNear(seed, home.x, home.y, def.range[1]);
  if (!down) return null;
  // Down the stair, then on through the deep to a spot as far below as they dare.
  const realm = def.realm ?? latticeRealm(c);
  if (realm === undefined) return null;
  const a = rng.range(0, Math.PI * 2);
  const d = rng.range(0.15, 1) * (c.realms[realm]?.lattice?.depth?.far ?? 800);
  const spot = { x: down.x + Math.cos(a) * d, y: down.y + Math.sin(a) * d };
  // A barrow: in at its mouth, down its stair and along the hallway to the way, then on down and out of the twin below.
  const walk = passageWalk(seed, down, land);
  if (walk) return { way: [home, ...walk.pts, spot], door: 1 + walk.door, deep: underDepth(seed, spot.x, spot.y, realm) };
  return { way: [home, down, spot], door: 1, deep: underDepth(seed, spot.x, spot.y, realm) };
}
