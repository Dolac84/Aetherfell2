// Where a city's people settle and spend their days: trades by the district they suit, and street corners of their own to stand about at
import type { SimContext } from '../../types';
import { hash3 } from '../../content';
import type { House, SiteLayout } from './sites';
import { offPlan } from './siteGathers';

/** The district a house stands in (none outside a city). */
export const wardAt = (site: SiteLayout, h: House): string | undefined => site.districtAt?.(Math.floor(h.geometry.home.x), Math.floor(h.geometry.home.y))?.name;

const SORTED = new WeakMap<SiteLayout, string[]>();

/** A city's trades by house: as many of each as `roles` in turn would give, but every one where its kind settles (`DistrictWays.folk`). */
export function tradesOf(ctx: SimContext, site: SiteLayout, roles: readonly string[]): string[] {
  const had = SORTED.get(site);
  if (had) return had;
  const left = new Map<string, number>();
  for (let i = 0; i < site.houses.length; i++) left.set(roles[i % roles.length]!, (left.get(roles[i % roles.length]!) ?? 0) + 1);
  const roll = (i: number, salt: number): number => hash3(site.houses[i]!.geometry.out.x, site.houses[i]!.geometry.out.y, salt, ctx.state.seed);
  const out: string[] = new Array(site.houses.length);
  // Taken in no order of the map, so the last picks (whatever trades are left) are not all one street.
  for (const i of site.houses.map((_, n) => n).sort((a, b) => roll(a, 92) - roll(b, 92))) {
    const folk = ctx.content.districts[wardAt(site, site.houses[i]!) ?? '']?.folk;
    const ways = [...left].map(([role, n]): [string, number] => [role, n * Math.max(1e-6, folk?.[role] ?? 1)]);
    let r = roll(i, 93) * ways.reduce((a, [, w]) => a + w, 0);
    const role = (ways.find(([, w]) => (r -= w) < 0) ?? ways.at(-1)!)[0];
    out[i] = role;
    const n = left.get(role)! - 1;
    if (n > 0) left.set(role, n);
    else left.delete(role);
  }
  SORTED.set(site, out);
  return out;
}

/** A corner every so many metres where a district's folk stop and talk, and how far from home (m) one still counts as theirs; a square further than that draws only some of them. */
const BLOCK = 46;
const NEAR = 120;
const HOMELY = 0.75;

type Spot = { x: number; y: number };
const CORNERS = new WeakMap<SiteLayout, Map<string, Spot[]>>();

/** The meeting corners of each district: one house's front in every block of it. */
function cornersOf(site: SiteLayout, ward: string): readonly Spot[] {
  let all = CORNERS.get(site);
  if (!all) {
    CORNERS.set(site, (all = new Map()));
    const took = new Set<string>();
    for (const h of site.houses) {
      const { out, in: door } = h.geometry;
      const w = wardAt(site, h);
      const k = `${w}:${Math.floor(out.x / BLOCK)},${Math.floor(out.y / BLOCK)}`;
      const at = { x: out.x + 0.5 + Math.sign(out.x - door.x) * 4, y: out.y + 0.5 + Math.sign(out.y - door.y) * 4 };
      if (w === undefined || took.has(k) || !offPlan(site, at.x, at.y)) continue;
      took.add(k);
      const list = all.get(w);
      if (list) list.push(at);
      else all.set(w, [at]);
    }
  }
  return all.get(ward) ?? [];
}

/** Someone of a district spends the day in its own streets rather than at a square (or out past the walls) half a city away: most of them, or `always` for whoever guards it. */
export function keepToWard(ctx: SimContext, site: SiteLayout, h: House, idx: number, haunts: Record<string, Spot>, always: boolean): void {
  const ward = wardAt(site, h);
  const home = h.geometry.out;
  const roll = (salt: number): number => hash3(home.x, home.y + idx * 7, salt, ctx.state.seed);
  const near = cornersOf(site, ward ?? '').filter((c) => Math.hypot(c.x - home.x, c.y - home.y) < NEAR);
  for (const [i, word] of ['square', 'edge'].entries()) {
    const far = haunts[word] && Math.hypot(haunts[word].x - home.x, haunts[word].y - home.y) > NEAR;
    const c = near[Math.floor(roll(96 + i) * near.length)];
    if (!c || !haunts[word] || (!always && (!far || roll(98) > HOMELY))) continue;
    const a = roll(99 + i) * Math.PI * 2;
    const at = { x: c.x + Math.cos(a) * 1.7, y: c.y + Math.sin(a) * 1.7 };
    haunts[word] = offPlan(site, at.x, at.y) ? at : c;
  }
}
