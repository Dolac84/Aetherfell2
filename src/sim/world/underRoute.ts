// The way a band on foot takes below ground: hall by hall through the passages that join them, over the 16 m lattice the rock is dug on
import type { Vec2 } from '../../types';
import { tileCode } from '../../content/tiles';
import { hash2 } from './noise';
import { wayDownNear } from './underDepth';
import { PITCH } from './underPlan';
import { biomeOf } from './underBiome';
import { doorOf, hall, hasHall, link } from './underRooms';
import { underAt } from './underSpot';

/** Halls looked at for one way: past this it is too far to know. */
const MOST = 900;
/** Spots looked at in one go; who finds none looks again later. */
const TRIES = 8;
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** Where along a passage water is looked for. */
const WET = [0.15, 0.3, 0.42, 0.58, 0.7, 0.85];
/** The rock never changes, so a way looked at once is known (this many are kept). */
const KEEP = 40000;
let known: { seed: number; ways: Map<number, boolean> } = { seed: 0, ways: new Map() };

interface Node {
  i: number;
  j: number;
  /** Metres walked to it, and with what is left as the crow flies. */
  g: number;
  f: number;
  from: Node | null;
}

/** Ground open to walk at a hall's middle: dry, dug out. */
function middle(seed: number, i: number, j: number): Vec2 | null {
  const mid = { x: i * PITCH + 8, y: j * PITCH + 8 };
  const cave = underAt(seed, mid.x, mid.y).spot === 'cavern';
  if (!cave && !hasHall(seed, i, j)) return null;
  const h = cave ? { cx: mid.x, cy: mid.y } : hall(seed, i, j);
  const s = underAt(seed, h.cx, h.cy).spot;
  return s === 'water' || s === 'rock' ? null : { x: h.cx + 0.5, y: h.cy + 0.5 };
}

/** No door on this side of a hall (0..3 = -x, +x, -y, +y), or one that opens to anybody: they carry no keys and know no levers. */
function ajar(seed: number, i: number, j: number, side: number): boolean {
  const door = doorOf(seed, i, j, side);
  return door === undefined || door === tileCode(biomeOf(seed, i, j).def.doors?.tile ?? '');
}

/** Whether one can walk between two neighbouring halls: both lie in one great cave (straight or slantwise), or a passage joins them with no locked door on it and no water across it (a bridge will do). */
function open(seed: number, i: number, j: number, di: number, dj: number): boolean {
  if (known.seed !== seed || known.ways.size > KEEP) known = { seed, ways: new Map() };
  const key = ((i + 0x8000) * 0x10000 + (j + 0x8000)) * 9 + (di + 1) * 3 + dj + 1;
  let is = known.ways.get(key);
  if (is === undefined) known.ways.set(key, (is = dugOpen(seed, i, j, di, dj)));
  return is;
}

function dugOpen(seed: number, i: number, j: number, di: number, dj: number): boolean {
  const spot = (k: number): string => underAt(seed, Math.round((i + di * k) * PITCH + 8), Math.round((j + dj * k) * PITCH + 8)).spot;
  if (spot(0) === 'cavern' && spot(0.5) === 'cavern' && spot(1) === 'cavern') return true;
  if ((di && dj) || WET.some((k) => spot(k) === 'water')) return false;
  const out = (di ? 0 : 2) + (di + dj > 0 ? 1 : 0);
  return link(seed, Math.min(i, i + di), Math.min(j, j + dj), di ? 0 : 1) && ajar(seed, i, j, out) && ajar(seed, i + di, j + dj, out ^ 1);
}

/** The hall nearest a spot, within a few of it; null: solid rock and water all round. */
export function hallNear(seed: number, x: number, y: number): Vec2 | null {
  const n = nodeNear(seed, x, y);
  return n && middle(seed, n.i, n.j);
}

function nodeNear(seed: number, x: number, y: number): { i: number; j: number } | null {
  const [ci, cj] = [Math.floor(x / PITCH), Math.floor(y / PITCH)];
  let best: { i: number; j: number } | null = null;
  let bd = Infinity;
  for (let r = 0; r <= 3 && !best; r++)
    for (let i = ci - r; i <= ci + r; i++)
      for (let j = cj - r; j <= cj + r; j++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
        const m = middle(seed, i, j);
        const d = m ? Math.hypot(m.x - x, m.y - y) : Infinity;
        if (d < bd) [best, bd] = [{ i, j }, d];
      }
  return best;
}

/** The halls passed through from a to b, their middles in order (b's own left off); null: no way joins them (in `most` m of walking). The same on every machine. */
export function underRoute(seed: number, a: Vec2, b: Vec2, most = Infinity): Vec2[] | null {
  const from = nodeNear(seed, a.x, a.y);
  const to = nodeNear(seed, b.x, b.y);
  if (!from || !to) return null;
  const far = (i: number, j: number): number => Math.hypot(i - to.i, j - to.j) * PITCH;
  const key = (i: number, j: number): string => `${i},${j}`;
  const best = new Map<string, number>([[key(from.i, from.j), 0]]);
  const rim: Node[] = [{ ...from, g: 0, f: far(from.i, from.j), from: null }];
  for (let n = 0; rim.length && n < MOST; n++) {
    let k = 0;
    for (let q = 1; q < rim.length; q++) if ((rim[q] as Node).f < (rim[k] as Node).f) k = q;
    const at = rim[k] as Node;
    rim[k] = rim[rim.length - 1] as Node;
    rim.pop();
    if (at.i === to.i && at.j === to.j) {
      const out: Vec2[] = [];
      for (let p = at.from; p; p = p.from) out.push(middle(seed, p.i, p.j) as Vec2);
      return out.reverse();
    }
    if (at.g > (best.get(key(at.i, at.j)) ?? Infinity)) continue;
    for (const [di, dj] of SIDES) {
      const [i, j, g] = [at.i + di, at.j + dj, at.g + PITCH * Math.hypot(di, dj)];
      if (g >= (best.get(key(i, j)) ?? Infinity) || !open(seed, at.i, at.j, di, dj) || !middle(seed, i, j)) continue;
      if (g + far(i, j) > most) continue;
      best.set(key(i, j), g);
      rim.push({ i, j, g, f: g + far(i, j), from: at });
    }
  }
  return null;
}

/** A hall `span` metres from a spot that can be walked to from it (`roll` picks which), on the side of `lean` where one is there; null: none found in a few tries. */
export function hallOff(seed: number, at: Vec2, span: readonly [number, number], roll: number, lean?: Vec2): Vec2 | null {
  for (let n = 0; n < TRIES; n++) {
    const a = lean && n % 4 < 3 ? Math.atan2(lean.y - at.y, lean.x - at.x) + (hash2(seed + 4701, roll, n) - 0.5) * 1.6 : hash2(seed + 4701, roll, n) * Math.PI * 2;
    const d = span[0] + hash2(seed + 4702, roll, n) * (span[1] - span[0]);
    const h = hallNear(seed, at.x + Math.cos(a) * d, at.y + Math.sin(a) * d);
    if (h && Math.hypot(h.x - at.x, h.y - at.y) >= span[0] * 0.7 && underRoute(seed, at, h, Math.max(80, span[1] * 1.4))) return h;
  }
  return null;
}

/** The hall by a way up to the land, `span` metres from a spot; null: no way up lies so. */
export function stairOff(seed: number, at: Vec2, span: readonly [number, number], roll: number): Vec2 | null {
  for (let n = 0; n < TRIES; n++) {
    const a = hash2(seed + 4703, roll, n) * Math.PI * 2;
    const d = hash2(seed + 4704, roll, n) * span[1];
    const s = wayDownNear(seed, at.x + Math.cos(a) * d, at.y + Math.sin(a) * d, 200);
    const off = s ? Math.hypot(s.x - at.x, s.y - at.y) : 0;
    if (s && off >= span[0] && off <= span[1]) return hallNear(seed, s.x, s.y);
  }
  return null;
}
