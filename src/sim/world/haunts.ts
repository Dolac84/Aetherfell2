// Where a townsperson goes for each word of their routine: home, the square, the edge, or inside a building of a recipe
import { turnCell, type SimContext } from '../../types';
import type { House, SiteLayout } from './sites';
import { houseFor } from './cityParts';
import type { Span } from './decks';
import { offPlan, pickGather } from './siteGathers';

/** A place's buildings of each recipe id asked for (worked out once per plan and id: most ids, the dwellings, never are). */
const kinds = new WeakMap<SiteLayout, Map<string, House[]>>();
function ofKind(site: SiteLayout, id: string): House[] {
  let m = kinds.get(site);
  if (!m) kinds.set(site, (m = new Map()));
  let list = m.get(id);
  if (list) return list;
  list = [];
  for (const s of site.plan) if (s.id === id) list.push(houseFor(s));
  m.set(id, list);
  return list;
}


/** Open ground here: no tile obstacle near and nothing of the 3D layer overhead. */
function openAt(ctx: SimContext, x: number, y: number): boolean {
  const ring = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]];
  return ring.every(([dx, dy]) => !ctx.tiles.blocked(x + (dx ?? 0), y + (dy ?? 0))) && ctx.state.volume.topAt(x, y) <= ctx.tiles.ground(x, y) + 0.05;
}

/**
 * One person's spot for a place word of a routine: 'home', 'square' (somewhere open near the middle),
 * 'work' (where their own trade works), 'edge' (out past the houses), 'pier' (out along one of its `piers`, at the side), 'field' (in one of its fields) or a building recipe id (a clear cell inside the nearest such building).
 * Null when the place has none, so the routine skips that word.
 */
export function hauntSpot(ctx: SimContext, site: SiteLayout, word: string, home: { x: number; y: number }, piers: readonly Span[] = [], role = ''): { x: number; y: number } | null {
  const { rng, state } = ctx;
  const sx = site.square.x + 0.5;
  const sy = site.square.y + 0.5;
  if (word === 'home') return home;
  if (word === 'square') {
    // A gathering place near home (a plaza, the square, a church's steps), and somewhere open across it.
    const g = pickGather(site, home, rng.next(), ctx.content.rules.sites.gather);
    if (!g) return null;
    for (let tries = 0; tries < 16; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * g.r;
      const x = g.x + Math.cos(a) * r;
      const y = g.y + Math.sin(a) * r;
      // Ground not loaded yet (far across a vast place) is taken as it is, never made just to look at it.
      if (offPlan(site, x, y) && (!ctx.tiles.loaded(x, y) || openAt(ctx, x, y))) return { x, y };
    }
    return { x: g.x, y: g.y };
  }
  if (word === 'pier') {
    const p = piers[rng.int(Math.max(1, piers.length))];
    if (!p) return null;
    const k = 0.45 + rng.next() * 0.4;
    const c = p.capHigh ? p.c0 + (p.c1 - p.c0) * k : p.c1 - (p.c1 - p.c0) * k;
    const l = rng.chance(0.5) ? p.l0 + 0.6 : p.l1 + 0.4;
    return p.axis === 'x' ? { x: c, y: l } : { x: l, y: c };
  }
  if (word === 'field') {
    // Somewhere in one of its fields, the nearest home first more often than not.
    const fs = site.fields ?? [];
    if (!fs.length) return null;
    const near = [...fs].sort((a, b) => Math.hypot(a.x0 - home.x, a.y0 - home.y) - Math.hypot(b.x0 - home.x, b.y0 - home.y));
    const f = rng.chance(0.7) ? near[0] : near[rng.int(near.length)];
    if (!f) return null;
    return { x: f.x0 + rng.int(f.x1 - f.x0 + 1) + 0.5, y: f.y0 + rng.int(f.y1 - f.y0 + 1) + 0.5 };
  }
  if (word === 'edge') {
    for (let tries = 0; tries < 16; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const r = site.radius + rng.range(2, 8);
      const x = sx + Math.cos(a) * r;
      const y = sy + Math.sin(a) * r;
      if (!ctx.tiles.loaded(x, y) || openAt(ctx, x, y)) return { x, y };
    }
    return null;
  }
  // Any building raised here, not only the ones someone lives in (taverns, barns and halls have no householder).
  // One fitted out for their own trade (a brewer of draughts wants the cauldron, not the loom) is worth a longer walk.
  // Their own trade's building, whatever kind it is here ('work'): the one they live in, else the nearest.
  const kinds = word === 'work' ? Object.keys(ctx.content.structures).filter((k) => ctx.content.structures[k]?.staff?.roles.includes(role)) : [word];
  let best: House | null = null;
  let bd = Infinity;
  for (const h of kinds.flatMap((k) => ofKind(site, k))) {
    const crew = ctx.content.structures[h.building]?.staff?.roles;
    const other = crew?.includes(role) && crew[h.structure.seed % crew.length] !== role;
    const d = Math.hypot(h.x0 - home.x, h.y0 - home.y) + (other ? 150 : 0);
    if (d < bd) [best, bd] = [h, d];
  }
  if (!best) return null;
  // A post outside its front, beside the door (a gate's watch keeps the way from outside).
  const s = best.structure;
  if (ctx.content.structures[best.building]?.post === 'front') {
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
