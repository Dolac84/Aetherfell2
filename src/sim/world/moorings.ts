// A harbour's berths: where boats tie up along its piers, the posts and ladders there, and the boats its own people keep
import type { Entity, Location, SimContext } from '../../types';
import { bareCraft } from '../../types';
import { CONTENT, hash3, thingDef } from '../../content';
import { berthAt } from '../hullRoom';
import { harbourOf, type Harbour } from './crossings';
import { spanAt, type Moor, type Span, type Wet } from './decks';
import type { SiteLayout } from './sites';
import type { Terrain } from './terrain';

/** Metres in from a pier's open end to its first post, and on to a second where the pier is long enough. */
const FIRST = 2;
const NEXT = 12;

/** Metres of water dug either side of the piers, for what lies at them. */
const ASIDE = 9;

/** Digs the water round a harbour's piers and a channel from them out to where the water is as deep of itself (or as far as the water goes). */
export function digBasin(land: Wet, spans: Span[], sign: number): void {
  const C = CONTENT.world.water.harbour.channel;
  const far = furthest(spans, sign);
  const end = sign > 0 ? far.c1 : far.c0;
  const mid = (far.l0 + far.l1 + 1) / 2;
  const deck = spanAt(far, end + 0.5, mid);
  const level = land.waterLevelAt(deck.x, deck.y);
  if (Number.isNaN(level)) return;
  const floor = level - C.depth;
  let out = 0;
  for (let d = 0; d <= C.far; d += 6) {
    const p = spanAt(far, end + sign * d, mid);
    if (Number.isNaN(land.waterLevelAt(p.x, p.y))) break;
    out = d;
    if (land.groundAt(p.x, p.y) <= floor) break;
  }
  const inner = end - sign * Math.max(...spans.map((s) => s.c1 - s.c0 - 5));
  const v0 = Math.min(...spans.map((s) => s.l0)) - ASIDE;
  const v1 = Math.max(...spans.map((s) => s.l1 + 1)) + ASIDE;
  const along = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
  const [a0, a1] = along(inner, end + sign * Math.min(out, 12));
  const [b0, b1] = along(end, end + sign * out);
  far.basin = { floor, level, boxes: [[a0, v0, a1, v1], [b0, mid - C.width / 2, b1, mid + C.width / 2]] };
}

const furthest = (spans: Span[], sign: number): Span => spans.reduce((a, b) => ((sign > 0 ? b.c1 - a.c1 : a.c0 - b.c0) > 0 ? b : a));

/**
 * Lays out the berths of a harbour's piers (their open ends lie toward `sign` along them): the outer sides of the outer
 * piers (between two piers there is no room), and one across the end of the pier that reaches furthest, kept free for
 * whoever comes in from the sea. Each is a gap in the pier's rail.
 */
export function planMoors(spans: Span[], sign: number): void {
  const low = spans.reduce((a, b) => (b.l0 < a.l0 ? b : a));
  const high = spans.reduce((a, b) => (b.l1 > a.l1 ? b : a));
  const far = furthest(spans, sign);
  for (const s of spans) {
    const moors: Moor[] = [];
    const len = s.c1 - s.c0 + 1;
    const at = (d: number): number => (sign > 0 ? s.c1 - d - 1 : s.c0 + d);
    for (const side of [-1, 1] as const) {
      if (s !== (side < 0 ? low : high)) continue;
      moors.push({ side, at: at(FIRST) });
      if (len > FIRST + NEXT + 3) moors.push({ side, at: at(FIRST + NEXT) });
    }
    if (s === far) moors.push({ side: 0, at: s.l0 });
    s.moors = moors;
  }
}

/** A mooring's post in the world, facing in over the pier, and the foot of the ladder beside it. */
export function moorPost(s: Span, m: Moor): { pos: { x: number; y: number }; z: number; angle: number; ladder: { x: number; y: number } } {
  const outward = m.side === 0 ? (s.capHigh ? 1 : -1) : m.side;
  const edge = m.side === 0 ? (outward > 0 ? s.c1 + 1 : s.c0) : outward > 0 ? s.l1 + 1 : s.l0;
  // (along the pier, across it) -> the world.
  const spot = (off: number, along: number): { x: number; y: number } => {
    const [c, l] = m.side === 0 ? [edge + outward * off, along] : [along, edge + outward * off];
    return s.axis === 'x' ? { x: c, y: l } : { x: l, y: c };
  };
  const onX = (s.axis === 'x') === (m.side === 0);
  const angle = onX ? (outward > 0 ? Math.PI : 0) : outward > 0 ? -Math.PI / 2 : Math.PI / 2;
  return { pos: spot(-0.3, m.at + 0.3), z: s.top, angle, ladder: spot(0.14, m.at + 1.3) };
}

/** Where a pier's light stands: the corner of its open end away from the post there. */
export function pierLight(s: Span, m: Moor): { x: number; y: number } {
  const c = s.capHigh ? s.c1 + 0.65 : s.c0 + 0.35;
  const l = m.at - s.l0 < 1 ? s.l1 + 0.65 : s.l0 + 0.35;
  return s.axis === 'x' ? { x: c, y: l } : { x: l, y: c };
}

/** Puts out the posts, ladders and boats of each harbour as the party comes near it (once; asleep they go and come with their place). */
export function moorFleets(ctx: SimContext, land: Terrain, players: readonly Entity[], siteOf: (l: Location) => SiteLayout | null): void {
  const H = CONTENT.world.water.harbour;
  const fill = ctx.content.rules.sites.fill;
  for (const loc of ctx.state.locations) {
    if (loc.moored || !H.sites.includes(loc.kind)) continue;
    if (!players.some((p) => Math.hypot(p.pos.x - loc.pos.x, p.pos.y - loc.pos.y) < loc.radius + H.reach + fill)) continue;
    const site = siteOf(loc);
    if (!site) continue;
    const h = harbourOf(land, site);
    if (!h) {
      loc.moored = true;
      if (loc.falls?.pier === null) delete loc.falls;
      continue;
    }
    const mid = { x: (h.quay.x0 + h.quay.x1) / 2, y: (h.quay.y0 + h.quay.y1) / 2 };
    const known = [[0, 0], [32, 0], [-32, 0], [0, 32], [0, -32], [32, 32], [-32, 32], [32, -32], [-32, -32]].every(([i, j]) => ctx.tiles.loaded(mid.x + (i ?? 0), mid.y + (j ?? 0)));
    if (!known || !players.some((p) => Math.hypot(p.pos.x - mid.x, p.pos.y - mid.y) < fill)) continue;
    putOut(ctx, loc, h);
    loc.moored = true;
    if (loc.falls?.pier === null) delete loc.falls;
  }
}

function putOut(ctx: SimContext, loc: Location, h: Harbour): void {
  const B = CONTENT.world.water.harbour.boats;
  const kinds = B.kinds[loc.kind] ?? [];
  for (const s of h.spans) {
    for (const m of s.moors ?? []) {
      const at = moorPost(s, m);
      const post = ctx.spawn('mooringPost', at.pos.x, at.pos.y, { z: at.z, prevZ: at.z, angle: at.angle, site: loc.id });
      if (m.side === 0) {
        const l = pierLight(s, m);
        ctx.spawn('pierLamp', l.x, l.y, { z: s.top, prevZ: s.top, site: loc.id });
      }
      const lvl = ctx.tiles.waterLevel(at.ladder.x, at.ladder.y);
      const foot = Math.max(ctx.tiles.ground(at.ladder.x, at.ladder.y), lvl - 1.6);
      ctx.spawn('pierLadder', at.ladder.x, at.ladder.y, { z: foot, prevZ: foot, angle: at.angle, site: loc.id, tether: { ...at.ladder, z: at.z, len: 8 } });
      const roll = (k: number): number => hash3(ctx.state.seed + 811 + k, Math.floor(at.pos.x), Math.floor(at.pos.y), 0);
      if (m.side === 0 || roll(0) > B.taken) continue;
      berth(ctx, loc, s, post, kinds, roll);
    }
  }
}

/** One of the place's boats tied up at a post: the kind its lot fell on, else one that needs less water. */
function berth(ctx: SimContext, loc: Location, s: Span, post: Entity, kinds: readonly (readonly [string, number])[], roll: (k: number) => number): void {
  let lot = roll(1) * kinds.reduce((n, [, k]) => n + k, 0);
  let first = kinds.findIndex(([, k]) => (lot -= k) < 0);
  if (first < 0) first = 0;
  const lvl = ctx.tiles.waterLevel(post.pos.x, post.pos.y);
  // Lying within the pier's length, clear of the berth across its end.
  const inward = s.capHigh ? -1 : 1;
  for (let i = first; i >= 0; i--) {
    const thing = kinds[i]?.[0] ?? '';
    const cd = thingDef(ctx.content, thing).craft;
    const f = cd?.float;
    if (!cd || !f) continue;
    const back = inward * ((f.keel[2] - f.keel[0]) / 2 - FIRST + 0.5);
    const from = s.axis === 'x' ? { x: post.pos.x + back, y: post.pos.y } : { x: post.pos.x, y: post.pos.y + back };
    const z = lvl - f.draught;
    const at = berthAt(ctx, post, post.angle + (roll(2) < 0.5 ? 1 : -1) * (Math.PI / 2), cd, z, from);
    if (!at) continue;
    ctx.spawn(thing, at.x, at.y, { z, prevZ: z, angle: at.yaw, site: loc.id, craft: bareCraft(at.yaw, { post: post.id, ...at }) });
    return;
  }
}
