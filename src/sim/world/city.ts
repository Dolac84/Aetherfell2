// A walled city's plan, grown like a real one: winding wall, bowed main streets to the gates, ring and side streets, houses lining them.
import { CONTENT } from '../../content';
import type { CityLayout, PlannedStructure, TileKind } from '../../types';
import type { CityPlan } from './cityParts';
import type { House, Pt, Rect, Signpost, StreetRun } from './sites';
import { hash2 } from './noise';
import { doorOnLand, houseFor, weighted } from './cityParts';
import { CellGrid, type Outline, at, bowed, depthIn, outline, pointAt, radiusAt } from './cityLines';
import { cityWall, gateSpot, outward } from './cityWall';
import { BUILD_IN, districtMap } from './cityQuarters';
import { type Lots, MAIN, PLAZA, STREET, landmarks, lineStreets } from './cityLots';
import { groundGathers, groundIndex, groundTileAt, layGrounds } from './cityGrounds';

/** Is there water at this spot? (Supplied by the world: rivers and lakes are not built on.) */
/** Water at a spot, or (with `margin`) within that many metres of it. */
export type WetProbe = (x: number, y: number, margin?: number) => boolean;

/** Where the street along the inside of the wall runs, in from the wall's face. */
const POMERIUM = 9;
/** How far a road runs out of a gate before the world's roads take over. */
const OUT = 40;

const NAMES = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
const compass = (th: number): string => NAMES[(Math.round(th / (Math.PI / 4)) % 8 + 8) % 8] ?? 'north';
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** The plan for the city whose middle is (cx, cy) in region (rx, ry); `open` = the gate mouths roads use (null: every dry gate). */
export function cityLayout(seed: number, rx: number, ry: number, cx: number, cy: number, l: CityLayout, wet: WetProbe = () => false, open: readonly Pt[] | null = null): CityPlan {
  const g = cityPlanSteps(seed, rx, ry, cx, cy, l, wet, open);
  for (;;) {
    const n = g.next();
    if (n.done) return n.value;
  }
}

/** The line of a city's wall: known at once, long before its streets are planned. */
function wallLine(seed: number, rx: number, ry: number, cx: number, cy: number, l: CityLayout): Outline {
  const r = (k: number): number => hash2(seed + 500 + k, rx * 31, ry * 17);
  return outline(cx, cy, l.size[0] + r(1) * (l.size[1] - l.size[0]), l.wobble, (k) => r(10 + k));
}

const reachOf = (o: Outline): number => o.max + 14;

/** How far a city reaches from its middle, without planning it. */
export const cityRadius = (seed: number, rx: number, ry: number, cx: number, cy: number, l: CityLayout): number => reachOf(wallLine(seed, rx, ry, cx, cy, l));

/** As cityLayout, a slice of work per `next()` (a megacity's thousands of buildings are planned over several steps). */
export function* cityPlanSteps(seed: number, rx: number, ry: number, cx: number, cy: number, l: CityLayout, wet: WetProbe = () => false, open: readonly Pt[] | null = null): Generator<void, CityPlan> {
  const rr = (w: number) => (k: number, a = 0, b = 0): number => hash2(seed + 500 + k + w * 1009, rx * 31 + a, ry * 17 + b);
  const r = rr(0);
  const o = wallLine(seed, rx, ry, cx, cy, l);
  const pad = Math.ceil(o.max) + OUT + 8;
  const box = { x0: cx - pad, y0: cy - pad, w: pad * 2 + 1, h: pad * 2 + 1 };
  const grid = new CellGrid(box.x0, box.y0, box.w, box.h);
  const taken = new CellGrid(box.x0, box.y0, box.w, box.h);
  const map = districtMap(l, o, rr(1), seed * 7 + rx * 131 + ry * 71, wet, box);
  yield;
  const style = map.streetsAt(cx, cy);
  const P = l.centre.plaza;

  // Gates spread round the wall; one opens only where the ground out front is dry (and, once roads are known, a road leaves).
  const rg = rr(2);
  const ng = l.gates[0] + Math.floor(rg(1) * (l.gates[1] - l.gates[0] + 1));
  const turn = rg(2) * Math.PI * 2;
  const gates = Array.from({ length: ng }, (_, i) => {
    const th = turn + ((i + (rg(3 + i) - 0.5) * 0.45) / ng) * Math.PI * 2;
    const g = gateSpot(o, th);
    const ax = outward(g.side);
    const mouth = { x: g.x + ax.x * OUT, y: g.y + ax.y * OUT };
    let dry = true;
    // The gate itself (it stands across the wall line) and the way out must both be dry, or a river would run through the gateway.
    for (let d = -8; d <= OUT; d += 2) if (wet(g.x + ax.x * d, g.y + ax.y * d)) dry = false;
    const used = !open || open.some((p) => Math.abs(p.x - mouth.x) < 2 && Math.abs(p.y - mouth.y) < 2);
    return { th, g, ax, mouth, open: dry && used };
  });

  const plan: PlannedStructure[] = [];
  const dry = (s: PlannedStructure): boolean =>
    !wet(s.x + s.fx / 2, s.y + s.fy / 2) && !wet(s.x, s.y) && !wet(s.x + s.fx - 1, s.y) && !wet(s.x, s.y + s.fy - 1) && !wet(s.x + s.fx - 1, s.y + s.fy - 1);
  const push = (s: PlannedStructure): boolean => {
    if (!dry(s) || !doorOnLand(s, wet)) return false;
    plan.push(s);
    return true;
  };
  const wall = cityWall(o, gates, l.walls, Math.floor(r(7) * 2147483647));
  // The wall's ground is taken, so no house is ever set into a tower where the wall bends inward.
  yield;
  let set = 0;
  for (const w of wall.pieces) {
    if (push(w)) taken.fill(w.x, w.y, w.x + w.fx - 1, w.y + w.fy - 1, 1);
    if (++set % 24 === 0) yield;
  }
  yield;

  // Plazas: the paved square at the heart, and a round one in the middle of each quarter.
  grid.fill(cx - P, cy - P, cx + P, cy + P, PLAZA);
  for (const q of map.quarters) {
    const R = q.kind.plaza;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= R * R + R) grid.set(q.x + x, q.y + y, PLAZA);
  }

  // Ring streets follow the wall's line every `rings` metres; the last runs just inside the wall.
  const rs = rr(3);
  const P0 = P * 1.5;
  const K = Math.max(2, Math.round((o.mean - POMERIUM - P0) / l.rings));
  const ringAt = (j: number, th: number): number => {
    if (j <= 0) return P / Math.max(Math.abs(Math.cos(th)), Math.abs(Math.sin(th))) + 1;
    const R = radiusAt(o, th) - POMERIUM;
    if (j >= K) return R;
    const bend = (style.bend ?? 2) * 1.5;
    return P0 + ((R - P0) * j) / K + bend * (0.6 * Math.sin(3 * th + rs(20 + j) * 6.3) + 0.4 * Math.sin(7 * th + rs(40 + j) * 6.3));
  };
  const streets: StreetRun[] = [];
  // Main streets: out of the plaza, bowing through the town, straight in through each gate (and on out when it is open).
  const mains: StreetRun[] = gates.map((gt, i) => {
    const start = at(o, gt.th, ringAt(0, gt.th) - 1);
    const inside = { x: gt.g.x - gt.ax.x * 16, y: gt.g.y - gt.ax.y * 16 };
    const pts = bowed(start, inside, style.mainBend ?? 0, rs(60 + i) * 6.3, 6, 8);
    pts.push(gt.open ? gt.mouth : { x: gt.g.x - gt.ax.x * POMERIUM, y: gt.g.y - gt.ax.y * POMERIUM });
    return { pts, w: style.main };
  });
  const rings: StreetRun[] = [];
  for (let j = 1; j <= K; j++) {
    const n = Math.ceil((Math.PI * 2 * (P0 + ((o.mean - P0) * j) / K)) / 5);
    const pts: Pt[] = [];
    for (let i = 0; i <= n; i++) pts.push(at(o, (i / n) * Math.PI * 2, ringAt(j, (i / n) * Math.PI * 2)));
    rings.push({ pts, w: j === K ? 3 : style.width });
    yield;
  }
  // Side streets: between each ring and the next, every so often round it (as the street pattern there says), never hard by a main street.
  const spokes: StreetRun[] = [];
  for (let j = 0; j < K; j++) {
    let th = rs(80 + j) * 0.3;
    for (let k = 0; th < Math.PI * 2 && k < 400; k++) {
      const mid = (ringAt(j, th) + ringAt(j + 1, th)) / 2;
      const p = at(o, th, mid);
      const st = map.streetsAt(Math.round(p.x), Math.round(p.y));
      const step = (st.every / Math.max(10, mid)) * (1 + (rs(100 + k, j) - 0.5) * 2 * ((st.jitter ?? 0) / st.every) * 3);
      const nearMain = gates.some((g) => Math.abs(((th - g.th + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * mid < st.every * 0.5);
      if (!nearMain) {
        const tw = (rs(120 + k, j) - 0.5) * (st.every * 0.35) / Math.max(10, mid);
        const a = at(o, th, ringAt(j, th) - 1);
        const b = at(o, th + tw, ringAt(j + 1, th + tw) + 1);
        spokes.push({ pts: bowed(a, b, st.bend ?? 0, rs(140 + k, j) * 6.3, 3, 3), w: st.width });
      }
      th += Math.max(0.02, step);
    }
    yield;
  }
  // Each quarter's plaza sits on a lane running straight through it between the rings either side.
  for (const q of map.quarters) {
    const th = Math.atan2(q.y - cy, q.x - cx);
    const d = Math.hypot(q.x - cx, q.y - cy);
    let j = 0;
    while (j + 1 < K && ringAt(j + 1, th) < d) j++;
    spokes.push({ pts: [at(o, th, ringAt(j, th) - 1), at(o, th, ringAt(j + 1, th) + 1)], w: q.streets.width });
  }
  for (const s of rings) (grid.line(s.pts, s.w, STREET), yield);
  for (const [i, s] of spokes.entries()) {
    grid.line(s.pts, s.w, STREET);
    if (i % 24 === 23) yield;
  }
  for (const s of mains) grid.line(s.pts, s.w, MAIN);
  yield;
  streets.push(...mains, ...rings, ...spokes);

  // Signs: where a main street enters a new district (on its right going out), and one on each plaza naming the way.
  const signs: Signpost[] = [];
  const sign = (x: number, y: number, text: string): void => {
    signs.push({ thing: 'signpost', x: x + 0.5, y: y + 0.5, text });
    taken.set(x, y, 1);
  };
  const ways: string[] = [];
  mains.forEach((m, i) => {
    const names: string[] = [];
    let was = map.at(cx, cy);
    for (let t = P; t < radiusAt(o, gates[i]?.th ?? 0) - POMERIUM - 4; t += 3) {
      const { p, dir } = pointAt(m.pts, t - P);
      const d = map.at(Math.floor(p.x), Math.floor(p.y));
      if (!d || d === was) continue;
      if (!names.includes(d.name)) names.push(d.name);
      const off = m.w / 2 + 1.5;
      const sx = Math.floor(p.x - dir.y * off);
      const sy = Math.floor(p.y + dir.x * off);
      if (grid.get(sx, sy) === 0) sign(sx, sy, d.sign ?? cap(d.name));
      was = d;
    }
    if (names.length) ways.push(`${cap(compass(gates[i]?.th ?? 0))} road: ${names.join(', ')}.`);
  });
  sign(cx + P - 1, cy + P - 1, `{place}. ${ways.join(' ')}`);
  for (const q of map.quarters) sign(q.x + q.kind.plaza - 1, q.y, `${cap(q.kind.name)}. ${[...new Set(q.kind.districts.map((d) => d.name))].map(cap).join(', ')}.`);

  // The centrepiece in the heart, landmarks round the plazas, then houses along every street (main streets first).
  const L: Lots = { o, grid, taken, keepIn: BUILD_IN, district: map.at, push, roll: rr(4) };
  const heart = weighted(l.centre.heart, rr(5)(1)) ?? 'keep';
  landmarks(L, cx, cy, [{ structure: heart, at: [0, 0], rot: 2 }, ...l.centre.landmarks], 10);
  // One the city can't do without (`must`) that found no room at its spot stands elsewhere round the plaza, else by a quarter's.
  l.centre.landmarks.forEach((m, i) => {
    if (!m.must) return;
    [{ x: cx, y: cy }, ...map.quarters].some((q, j) => Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4).some((a, k) => {
      if (plan.some((p) => p.id === m.structure)) return true;
      const at: [number, number] = [Math.round(m.at[0] * Math.cos(a) - m.at[1] * Math.sin(a)), Math.round(m.at[0] * Math.sin(a) + m.at[1] * Math.cos(a))];
      return landmarks(L, q.x, q.y, [{ structure: m.structure, at }], 60 + i * 80 + j * 8 + k).length > 0;
    }));
  });
  map.quarters.forEach((q, i) => landmarks(L, q.x, q.y, q.kind.landmarks, 100 + i * 10));
  // Open grounds among the houses, suited to how well off each district is: parks and closes for the rich, commons for the poor.
  const raised: Record<string, number> = {};
  for (const p of plan) raised[p.id] = (raised[p.id] ?? 0) + 1;
  const gc = l.grounds?.count ?? [0, 0];
  const grounds = l.grounds ? layGrounds(L, l.grounds.kinds, gc[0] + Math.floor(rr(6)(1) * (gc[1] - gc[0] + 1)), { x: cx, y: cy, r: P }, wet, raised) : [];
  for (const g of grounds) if (g.def.sign) sign(g.mx + 1, g.y0 + 1, g.def.sign);
  const groundsAt = groundIndex(grounds);
  const dwellings: House[] = [];
  yield;
  for (const { s, def } of yield* lineStreets(L, [...mains, ...rings, ...spokes])) if (def.dwelling !== false) dwellings.push(houseFor(s));
  // Only so many people live here: spread them over the dwellings.
  const houses: House[] = [];
  const take = Math.min(l.residents, dwellings.length);
  for (let n = 0; n < take; n++) {
    const h = dwellings[Math.floor((n * dwellings.length) / take)];
    if (h) houses.push(h);
  }

  // What lies at a spot: paving from the grid, district paving, cleared ground round the wall; water is never paved over.
  const paint = (x: number, y: number): TileKind | null => {
    if (wet(x, y)) return null;
    const c = grid.get(x, y);
    // A district's own banks (mud along a poor quarter's river), off its streets.
    const bank = c !== MAIN && c !== PLAZA && c !== STREET ? map.at(x, y)?.river?.bank : undefined;
    if (bank && wet(x, y, bank.within)) return CONTENT.tileIds[bank.tile] ?? null;
    if (c < STREET && grounds.length) {
      const t = groundTileAt(groundsAt, seed, x, y, (a, b) => grid.get(a, b));
      if (t !== null) return t;
    }
    if (c === MAIN || c === PLAZA) return l.tiles.main;
    if (c === STREET) return map.paving(x, y).street;
    return depthIn(o, x + 0.5, y + 0.5) >= -14 ? map.paving(x, y).ground : null;
  };

  yield;
  // The ground inside the wall as strips (for roads, water and ports to keep round).
  const footprint: Rect[] = [];
  let rows = 0;
  for (let y = Math.floor(cy - o.max) - 1; y <= cy + o.max; y += 8) {
    let x0 = Infinity;
    let x1 = -Infinity;
    for (const yy of [y, y + 4, y + 7]) {
      for (let x = Math.floor(cx - o.max) - 1; x <= cx + o.max + 1; x += 2) {
        if (depthIn(o, x, yy) < -1) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
      }
    }
    if (x0 <= x1) footprint.push({ x0: x0 - 2, y0: y, x1: x1 + 2, y1: y + 7 });
    if (++rows % 2 === 0) yield;
  }
  const mouths = wall.gates.map((g) => ({ x: g.x + outward(g.side).x * OUT, y: g.y + outward(g.side).y * OUT }));
  // Where buildings stand was only for laying them out: the plan's own closures would otherwise keep it (MBs a city).
  taken.release();
  return { plan, houses, paint, radius: reachOf(o), square: { x: cx, y: cy + Math.floor(P * 0.6) }, gathers: [{ x: cx, y: cy, r: P - 2, w: P }, ...map.quarters.map((q) => ({ x: q.x, y: q.y, r: q.kind.plaza - 1, w: q.kind.plaza })), ...groundGathers(grounds)], stores: [{ x: cx, y: cy - P + 2 }, ...map.quarters.map((q) => ({ x: q.x, y: q.y - q.kind.plaza + 2 }))], mouths, footprint, gates: wall.gates.map((g) => ({ x: g.x, y: g.y })), signs, streets, districtAt: map.at, grounds: grounds.map((g) => ({ name: g.def.name, x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1 })) };
}
