// Settling a place's people: one villager per house, their routine spots, stock, quest and body.
import { turnCell, type Location, type SimContext } from '../../types';
import type { House, SiteLayout } from './sites';
import { fillText } from '../../content';
import { houseFor } from './cityParts';
import { place } from './worldPlacer';


/** Someone who lives in house `h` and works as `role`: their routine spots, rack, quest and body. */
export function settle(ctx: SimContext, loc: Location, site: SiteLayout, role: string, h: House, idx: number): void {
  const { state } = ctx;
  const job = ctx.content.roles[role];
  const names = ctx.content.villagerNames;
  const name = names[(loc.id * 7 + idx * 3) % names.length] ?? 'Nell';
  const g = h.geometry;
  const home = { x: g.home.x + 0.5, y: g.home.y + 0.5 };
  const door = { out: { x: g.out.x + 0.5, y: g.out.y + 0.5 }, in: { x: g.in.x + 0.5, y: g.in.y + 0.5 }, room: g.interior };
  // Their own spot at every place their routine (or the shared one) names.
  const haunts: Record<string, { x: number; y: number }> = { home };
  const words = new Set([...Object.values(job?.routine ?? {}), ...Object.values(ctx.content.rules.routine)].flat());
  for (const w of words) {
    const spot = hauntSpot(ctx, site, w, home);
    if (spot) haunts[w] = spot;
  }
  const stock = (job?.stock ?? []).map((st) => ({ ...st }));
  let questId: number | null = null;
  const qt = job?.quest;
  if (qt) {
    questId = state.nextQuestId++;
    state.quests.push({
      id: questId,
      title: fillText(qt.title, { place: loc.name }),
      giver: 0,
      giverName: name,
      kind: qt.kind,
      targetKind: qt.kind === 'cull' ? qt.target : qt.kind === 'fetch' ? qt.item : qt.site,
      ...(qt.kind === 'explore' ? { what: qt.what } : {}),
      targetLocation: loc.id,
      needed: qt.kind === 'explore' ? 1 : qt.count,
      progress: 0,
      state: 'offered',
      reward: qt.reward,
    });
  }
  // They start the day at home and walk out to wherever their routine sends them.
  const v = place(ctx, job?.body ?? 'villager', home.x, home.y, { site: loc.id, npc: { name, role, home, haunts, door, locationId: loc.id, questId, stock } });
  const q = questId === null ? undefined : state.quests.find((qq) => qq.id === questId);
  if (q) q.giver = v.id;
}

/** A place's buildings by recipe id (worked out once per plan). */
const kinds = new WeakMap<SiteLayout, Map<string, House[]>>();
function byKind(site: SiteLayout): Map<string, House[]> {
  let m = kinds.get(site);
  if (m) return m;
  kinds.set(site, (m = new Map()));
  for (const s of site.plan) {
    const list = m.get(s.id) ?? [];
    list.push(houseFor(s));
    m.set(s.id, list);
  }
  return m;
}

/** Open ground here: no tile obstacle near and nothing of the 3D layer overhead. */
function openAt(ctx: SimContext, x: number, y: number): boolean {
  const ring = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]];
  return ring.every(([dx, dy]) => !ctx.tiles.blocked(x + (dx ?? 0), y + (dy ?? 0))) && ctx.state.volume.topAt(x, y) <= ctx.tiles.ground(x, y) + 0.05;
}

/**
 * One person's spot for a place word of a routine: 'home', 'square' (somewhere open near the middle),
 * 'edge' (out past the houses) or a building recipe id (a clear cell inside the nearest such building).
 * Null when the place has none, so the routine skips that word.
 */
function hauntSpot(ctx: SimContext, site: SiteLayout, word: string, home: { x: number; y: number }): { x: number; y: number } | null {
  const { rng, state } = ctx;
  const sx = site.square.x + 0.5;
  const sy = site.square.y + 0.5;
  if (word === 'home') return home;
  if (word === 'square' || word === 'edge') {
    // Spread over the whole open square, not bunched at its middle.
    const around = Math.max(5, site.layout.shape === 'village' ? site.layout.square * 0.7 : 5);
    for (let tries = 0; tries < 16; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const r = word === 'square' ? rng.range(0, around) : site.radius + rng.range(2, 8);
      const x = sx + Math.cos(a) * r;
      const y = sy + Math.sin(a) * r;
      // Ground not loaded yet (far across a vast place) is taken as it is, never made just to look at it.
      if (!ctx.tiles.loaded(x, y) || openAt(ctx, x, y)) return { x, y };
    }
    return word === 'square' ? { x: sx, y: sy } : null;
  }
  // Any building raised here, not only the ones someone lives in (taverns, barns and halls have no householder).
  let best: House | null = null;
  for (const h of byKind(site).get(word) ?? []) {
    if (!best || Math.hypot(h.x0 - home.x, h.y0 - home.y) < Math.hypot(best.x0 - home.x, best.y0 - home.y)) best = h;
  }
  if (!best) return null;
  // A post outside its front, beside the door (a gate's watch keeps the way from outside).
  const s = best.structure;
  if (ctx.content.structures[word]?.post === 'front') {
    const [px, py] = turnCell(Math.floor(s.w / 2) + (rng.chance(0.5) ? -1 : 1) * Math.ceil(s.w / 4), -2, s.w, s.d, s.rot);
    return { x: s.x + px + 0.5, y: s.y + py + 0.5 };
  }
  const r = best.geometry.interior;
  for (let tries = 0; tries < 12; tries++) {
    const x = r.x0 + rng.int(r.x1 - r.x0 + 1) + 0.5;
    const y = r.y0 + rng.int(r.y1 - r.y0 + 1) + 0.5;
    if (!ctx.tiles.loaded(x, y)) return { x, y };
    const g = ctx.tiles.ground(x, y);
    if (!state.volume.solidBetween(x, y, g + 0.6, g + 1.5)) return { x, y };
  }
  return { x: best.geometry.home.x + 0.5, y: best.geometry.home.y + 0.5 };
}
