// A city wall on a winding line: towers along it, a gate between two towers where each main street leaves, stepped runs between.
import type { CompassSide, PlannedStructure } from '../../types';
import { GATE_D, GATE_W, MAX_RUN, ROT_OUT, TOWER, WALL_D, planned } from './cityParts';
import { type Outline, at, radiusAt } from './cityLines';
import type { Pt } from './sites';

export interface WallKit {
  run: string;
  /** The run that carries a stair up from the inside: one per stretch between towers (its longest piece). */
  stair: string;
  tower: string;
  gate: string;
  towerEvery: number;
}

/** Where a gate opens: the side it faces and the cell of its outer face in its middle. */
export interface GateAt {
  side: CompassSide;
  x: number;
  y: number;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A tower standing on the line: its face point and the ground it covers. */
interface Stop {
  face: Pt;
  box: Box;
}

const SAMPLES = 240;

/** Which side the line faces at `th` (its outward normal, rounded to a compass side), and its face cell there. */
export function gateSpot(o: Outline, th: number): GateAt {
  const d = 0.02;
  const a = at(o, th - d, radiusAt(o, th - d));
  const b = at(o, th + d, radiusAt(o, th + d));
  // Outward normal of the tangent a->b (the line runs clockwise on screen as th grows).
  const nx = b.y - a.y;
  const ny = -(b.x - a.x);
  const side: CompassSide = Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'e' : 'w') : ny > 0 ? 's' : 'n';
  const p = at(o, th, radiusAt(o, th));
  return { side, x: Math.round(p.x), y: Math.round(p.y) };
}

/** The unit step outwards through a gate facing `side`. */
export function outward(side: CompassSide): Pt {
  return { x: side === 'e' ? 1 : side === 'w' ? -1 : 0, y: side === 's' ? 1 : side === 'n' ? -1 : 0 };
}

const boxOf = (s: PlannedStructure): Box => ({ x0: s.x, y0: s.y, x1: s.x + s.fx - 1, y1: s.y + s.fy - 1 });

/**
 * The wall along the outline: a gate (between two towers) at each angle in `gates` (open ones only get a gate; a shut one is
 * walled across), towers about every `towerEvery` m between, and runs between towers stepped to follow the line (each run
 * straight, the next set a metre or two in or out), so the wall bends with the land instead of running on a ruler.
 */
export function cityWall(o: Outline, gates: readonly { th: number; open: boolean }[], kit: WallKit, salt: number): { pieces: PlannedStructure[]; gates: GateAt[] } {
  const pieces: PlannedStructure[] = [];
  const out: GateAt[] = [];
  let k = 0;
  const add = (id: string, x: number, y: number, rot: number, w: number, d: number): PlannedStructure | null => {
    const p = planned(id, x, y, rot, w, d, salt + k++ * 7919);
    if (pieces.some((q) => q.x < p.x + p.fx && q.x + q.fx > p.x && q.y < p.y + p.fy && q.y + q.fy > p.y)) return null;
    pieces.push(p);
    return p;
  };
  const tower = (x0: number, y0: number, side: CompassSide, face: Pt): Stop | null => {
    const p = add(kit.tower, x0, y0, ROT_OUT[side], TOWER, TOWER);
    return p ? { face, box: boxOf(p) } : null;
  };
  const towerAt = (th: number): Stop | null => {
    const g = gateSpot(o, th);
    const h = Math.floor(TOWER / 2);
    const x0 = g.side === 'w' ? g.x : g.side === 'e' ? g.x - TOWER + 1 : g.x - h;
    const y0 = g.side === 'n' ? g.y : g.side === 's' ? g.y - TOWER + 1 : g.y - h;
    return tower(x0, y0, g.side, { x: g.x, y: g.y });
  };

  // Arc length round the line, to space towers evenly whatever its shape.
  const th = (i: number): number => (i / SAMPLES) * Math.PI * 2;
  const cum = new Float64Array(SAMPLES + 1);
  for (let i = 0; i < SAMPLES; i++) {
    const a = at(o, th(i), radiusAt(o, th(i)));
    const b = at(o, th(i + 1), radiusAt(o, th(i + 1)));
    cum[i + 1] = (cum[i] ?? 0) + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const total = cum[SAMPLES] ?? 1;
  const sOf = (t: number): number => {
    const f = ((((t / (Math.PI * 2)) % 1) + 1) % 1) * SAMPLES;
    const i = Math.floor(f);
    return (cum[i] ?? 0) + ((cum[i + 1] ?? 0) - (cum[i] ?? 0)) * (f - i);
  };
  const thOf = (s: number): number => {
    const v = ((s % total) + total) % total;
    let i = 0;
    while (i < SAMPLES - 1 && (cum[i + 1] ?? 0) < v) i++;
    const seg = (cum[i + 1] ?? 0) - (cum[i] ?? 0) || 1;
    return th(i) + ((v - (cum[i] ?? 0)) / seg) * (th(1) - th(0));
  };

  // Gates first (each with its two towers), in order round the line.
  const order = [...gates].sort((a, b) => sOf(a.th) - sOf(b.th));
  const half = GATE_W / 2 + TOWER;
  const stops: { s: number; stop: Stop }[] = [];
  for (const g of order) {
    const at0 = gateSpot(o, g.th);
    const along = at0.side === 'n' || at0.side === 's';
    const g0 = (along ? at0.x : at0.y) - Math.floor(GATE_W / 2);
    const depth = (f: number, d: number): number => (at0.side === 'n' || at0.side === 'w' ? f : f - d + 1);
    const face = along ? at0.y : at0.x;
    const place = (a: number, w: number, d: number, id: string, rot: number): PlannedStructure | null =>
      along ? add(id, a, depth(face, d), rot, w, d) : add(id, depth(face, d), a, rot, w, d);
    if (g.open) {
      if (place(g0, GATE_W, GATE_D, kit.gate, ROT_OUT[at0.side])) out.push(at0);
    } else place(g0, GATE_W, WALL_D, kit.run, ROT_OUT[at0.side]);
    const s = sOf(g.th);
    // Which tower comes first round the line: the line may run either way along the gate's axis here.
    const t0 = at(o, g.th - 0.02, radiusAt(o, g.th - 0.02));
    const t1 = at(o, g.th + 0.02, radiusAt(o, g.th + 0.02));
    const fwd = (along ? t1.x - t0.x : t1.y - t0.y) >= 0 ? 1 : -1;
    for (const [a, ds] of [[g0 - TOWER, -fwd], [g0 + GATE_W, fwd]] as const) {
      const p = place(a, TOWER, TOWER, kit.tower, ROT_OUT[at0.side]);
      const fp = along ? { x: a + TOWER / 2, y: face } : { x: face, y: a + TOWER / 2 };
      if (p) stops.push({ s: s + ds * (half - TOWER / 2), stop: { face: fp, box: boxOf(p) } });
    }
  }
  // Towers spaced evenly along each stretch between gates (the whole loop when there are none).
  const marks = order.length > 0 ? order.map((g) => sOf(g.th)) : [0];
  for (let i = 0; i < marks.length; i++) {
    const from = (marks[i] ?? 0) + (order.length > 0 ? half : 0);
    const to = (marks[(i + 1) % marks.length] ?? 0) + (i + 1 >= marks.length ? total : 0) - (order.length > 0 ? half : 0);
    const len = to - from;
    if (len <= TOWER) continue;
    const n = Math.max(order.length > 0 ? 0 : 3, Math.floor(len / Math.max(8, kit.towerEvery)));
    for (let t = order.length > 0 ? 1 : 0; t <= (order.length > 0 ? n : n - 1); t++) {
      const s = from + (len * t) / (order.length > 0 ? n + 1 : n);
      const st = towerAt(thOf(s));
      if (st) stops.push({ s: s % total, stop: st });
    }
  }
  stops.sort((a, b) => a.s - b.s);

  // Runs between each tower and the next, stepped along the line between their faces.
  for (let i = 0; i < stops.length; i++) {
    const A = stops[i]?.stop;
    const B = stops[(i + 1) % stops.length]?.stop;
    if (!A || !B || A === B) continue;
    const dx = B.face.x - A.face.x;
    const dy = B.face.y - A.face.y;
    // Outward: away from the middle, across the line from A to B.
    let nx = dy;
    let ny = -dx;
    const mx = (A.face.x + B.face.x) / 2 - o.cx;
    const my = (A.face.y + B.face.y) / 2 - o.cy;
    if (nx * mx + ny * my < 0) (nx = -nx), (ny = -ny);
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const side: CompassSide = horizontal ? (ny < 0 ? 'n' : 's') : nx < 0 ? 'w' : 'e';
    const [P, Q] = (horizontal ? A.face.x <= B.face.x : A.face.y <= B.face.y) ? [A, B] : [B, A];
    const a0 = horizontal ? P.box.x1 + 1 : P.box.y1 + 1;
    const a1 = horizontal ? Q.box.x0 - 1 : Q.box.y0 - 1;
    if (a1 < a0) continue;
    const pa = horizontal ? P.face.x : P.face.y;
    const pf = horizontal ? P.face.y : P.face.x;
    const slope = (horizontal ? Q.face.y - P.face.y : Q.face.x - P.face.x) / ((horizontal ? Q.face.x - P.face.x : Q.face.y - P.face.y) || 1);
    // Each run steps at most two metres off the last, so the walkway on top always joins (it is three wide).
    const L = Math.abs(slope) < 1e-3 ? MAX_RUN : Math.max(2, Math.min(MAX_RUN, Math.floor(2 / Math.abs(slope))));
    const runs: { a: number; w: number; f: number }[] = [];
    for (let a = a0; a <= a1; a += L) runs.push({ a, w: Math.min(L, a1 - a + 1), f: 0 });
    // Each end run overlaps its tower by at least 3 across (the walkway's width), and the runs between drift toward Q's
    // span no faster than they can still step onto it, so both ends join their towers instead of touching a corner.
    const span = (b: Box): [number, number] => {
      const [b0, b1] = horizontal ? [b.y0, b.y1] : [b.x0, b.x1];
      return side === 'n' || side === 'w' ? [b0 - WALL_D + 3, b1 - 2] : [b0 + 2, b1 + WALL_D - 3];
    };
    const [p0, p1] = span(P.box);
    const [q0, q1] = span(Q.box);
    const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
    let last = 0;
    runs.forEach((r, i) => {
      // Two-metre steps where the line allows; three (still joined) where the stretch must turn harder to meet Q.
      const left = 3 * (runs.length - 1 - i);
      const want = Math.round(pf + slope * (r.a + r.w / 2 - pa));
      const toQ = (v: number): number => clamp(v, q0 - left, q1 + left);
      r.f = i === 0 ? clamp(toQ(want), p0, p1) : clamp(toQ(clamp(want, last - 2, last + 2)), last - 3, last + 3);
      last = r.f;
    });
    // The longest piece of the stretch carries the stair up (one row deeper, on the inside).
    const up = runs.reduce((best, r) => (r.w > best.w ? r : best), runs[0] ?? { a: 0, w: 0, f: 0 });
    for (const r of runs) {
      const stair = r === up;
      const d = stair ? WALL_D + 1 : WALL_D;
      const fo = side === 'n' || side === 'w' ? r.f : r.f - d + 1;
      if (horizontal) add(stair ? kit.stair : kit.run, r.a, fo, ROT_OUT[side], r.w, d);
      else add(stair ? kit.stair : kit.run, fo, r.a, ROT_OUT[side], r.w, d);
    }
  }
  return { pieces, gates: out };
}
