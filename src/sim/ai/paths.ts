// Finds a walkable way between two points (A* over 1 m cells: ground, walls of the 3D layer, doors, deep water) for creatures that must get somewhere.
import type { SimContext, Vec2 } from '../../types';
import { GROUND_Z } from '../../types';
import { iceBears, isNight, thingDef } from '../../content';

/** Largest box of cells one search may cover (side), and how many cells it may open before giving up. */
const SIDE = 160;
const BUDGET = 2500;
const N = SIDE * SIDE;
/** Furthest goal one search aims at (it must fit the box with the start): further goals are reached in stages. */
const STAGE = SIDE * 0.45;
/** Cells a search may open for a goal d cells away: NEAR_BUDGET + NEAR_GROW * d * d (up to BUDGET). */
const NEAR_BUDGET = 300;
const NEAR_GROW = 60;
// Scratch reused by every search, so finding a way makes no garbage. Twice over: a way to another floor (`toZ`) may cross over itself.
const walk = new Int8Array(2 * N); // 1 open, 2 blocked (once seen this search)
const high = new Float32Array(2 * N); // standing height in an open cell
const cost = new Float32Array(2 * N);
const from = new Int32Array(2 * N);
const seen = new Uint16Array(2 * N);
let stamp = 0;
/** Cells all searches opened since `pathWork(true)` (the brains share a budget a step, `rules.lod.paths`). */
let spent = 0;
export function pathWork(reset = false): number {
  if (reset) spent = 0;
  return spent;
}
const heap: number[] = [];
const heapF: number[] = [];

/** How high a walker steps up onto a floor of the 3D layer (as physics allows), and how far the ground may rise or a floor drop per cell. */
const STEP = 0.55;
const SLOPE = 1;
const TREADS = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const;
const DROP = 2.5;
/** Heights further apart than this are different floors of a building. */
const OTHER_FLOOR = 1.4;
/** How far the treads inside one cell may lift a walker above where it came from: a stair block's two half-metre treads. */
const CLIMB = 1.05;
/** What going up more than one step at once costs, in cells walked. */
const OVER = 3;
/** Head room a walker needs (physics stops a body whose head would be in a cell; folk are 1.75 m). */
const HEAD = 1.75;
/** What stepping down in under a floor too low for the head costs, in cells walked: off a stair's side the walker would hang there, its foot is the way. */
const DUCK = 12;

/**
 * Where a creature coming from height `from` would stand in the cell whose corner is (cx, cy), or NaN
 * if it cannot: a tile obstacle, a wall of the 3D layer at body height, too steep, or deep water.
 * Floors of the 3D layer within a step count (house floors, stairs). Shut doors count as open: walkers open them.
 */
export function walkable(ctx: SimContext, cx: number, cy: number, from: number): number {
  const x = cx + 0.5;
  const y = cy + 0.5;
  // Ground not made yet is never made by a search (that stalls a step): it counts as closed until the world loads it.
  if (!ctx.tiles.loaded(x, y)) return NaN;
  // A shut door tile on the ground is a way through like a door of the 3D layer: walkers open it.
  if (ctx.tiles.blocked(x, y) && !(ctx.tiles.info(x, y).shape === 'door' && doorway(ctx, cx, cy, GROUND_Z))) return NaN;
  const g = ctx.tiles.ground(x, y);
  let h = Math.max(g, ctx.state.volume.floorBelow(x, y, from + STEP, from - DROP));
  // The step onto the cell is what must be within reach; the treads inside it are then climbed one by one.
  if (h - from > (h === g ? SLOPE : STEP) || from - h > DROP) return NaN;
  // Fine treads inside one cell (a doorstep's two half-metre steps, a stair's half risers): climbed one after another, as a walker does.
  // A tread can top out inside the cell the last floor stands in, so the search reaches a cell below it. On bare ground they
  // are looked for only where something stands in the way at the cell's middle with head room above a climb (the first
  // stair block of a flight, not a wall).
  let shut = ctx.state.volume.solidBetween(x, y, h + 0.6, h + HEAD);
  if (h !== g || upstairs || (shut && !ctx.state.volume.solidBetween(x, y, h + CLIMB + 0.6, h + CLIMB + HEAD))) {
    const was = h;
    for (let pass = 0; pass < 2; pass++) {
      for (const [qx, qy] of TREADS) {
        const q = ctx.state.volume.floorBelow(cx + qx, cy + qy, h + STEP, h - 1);
        if (q > h) h = q;
      }
    }
    if (h - from > CLIMB) return NaN;
    if (h !== was) shut = ctx.state.volume.solidBetween(x, y, h + 0.6, h + HEAD);
  }
  if (shut && !doorway(ctx, cx, cy, Math.floor(h + 0.3))) return NaN;
  // Deep water is no way, but the boards of a pier or bridge over it are.
  if (g < -0.4 && ctx.tiles.info(x, y).liquid && h <= ctx.tiles.waterLevel(x, y)) return NaN;
  // Folk and beasts know thin ice from thick; what they stand on already they may leave.
  const ice = ctx.tiles.ice(x, y);
  return ice > 0 && iceBears(ctx.content, ice) < ctx.content.rules.ice.trust ? NaN : h;
}

/** Fires a walker can see and would burn in (a thing that lights and hurts by touch, never a hidden plate) near the way being looked for: x, y, z. */
const fires: number[] = [];
/** How near a cell's middle may be to one. */
const SINGE = 1.05;
/** What a step beside one costs, in cells walked: gone round where there is another way, dared where there is none (a fire in a narrow passage). */
const DARE = 200;
/** Cells (their low 6 bits each way) a fire may be near enough to singe: only there is each fire asked. */
const warm = new Uint8Array(4096);

function markFires(on: number): void {
  for (let i = 0; i < fires.length; i += 3) {
    const x = Math.floor(fires[i] ?? 0);
    const y = Math.floor(fires[i + 1] ?? 0);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) warm[(((y + dy) & 63) << 6) | ((x + dx) & 63)] = on;
  }
}

function seeFires(ctx: SimContext, a: Vec2, b: Vec2): void {
  markFires(0);
  fires.length = 0;
  for (const o of ctx.query.reacting()) {
    if (o.dead || Math.abs(o.pos.x - (a.x + b.x) / 2) > SIDE / 2 || Math.abs(o.pos.y - (a.y + b.y) / 2) > SIDE / 2) continue;
    const d = thingDef(ctx.content, o.def);
    if (d.contact && d.light) fires.push(o.pos.x, o.pos.y, o.z);
  }
  markFires(1);
}

function burns(x: number, y: number, h: number): boolean {
  if (warm[((y & 63) << 6) | (x & 63)] === 0) return false;
  for (let i = 0; i < fires.length; i += 3) {
    if (Math.hypot((fires[i] ?? 0) - x - 0.5, (fires[i + 1] ?? 0) - y - 0.5) < SINGE && Math.abs((fires[i + 2] ?? 0) - h) < OTHER_FLOOR) return true;
  }
  return false;
}

/** Looking for a way to another floor: every cell is looked over for the foot of a flight (it may fill only half of one). */
let upstairs = false;
/** The role of the walker whose way is being found: a door's own keepers may pass it when it is barred. */
let keeps: string | undefined;

/** A door walkers may go through: not locked, and not a kept door (tile `watch`) barred shut for the night (unless they keep it). */
function doorway(ctx: SimContext, x: number, y: number, z: number): boolean {
  const open = ctx.matter.doorOpen(x, y, z);
  if (open === null) return false;
  const inf = ctx.matter.info(x, y, z);
  if (inf?.lock !== undefined || (!open && inf?.linked?.stuck !== undefined)) return false;
  return open || inf?.watch === undefined || inf.watch === keeps || !isNight(ctx.content.rules.day, ctx.state.weather);
}

function push(i: number, f: number): void {
  heap.push(i);
  heapF.push(f);
  let k = heap.length - 1;
  while (k > 0) {
    const p = (k - 1) >> 1;
    if ((heapF[p] ?? 0) <= f) break;
    heap[k] = heap[p] ?? 0;
    heapF[k] = heapF[p] ?? 0;
    k = p;
  }
  heap[k] = i;
  heapF[k] = f;
}

function pop(): number {
  const top = heap[0] ?? -1;
  const i = heap.pop() ?? 0;
  const f = heapF.pop() ?? 0;
  if (heap.length === 0) return top;
  let k = 0;
  for (;;) {
    const l = k * 2 + 1;
    if (l >= heap.length) break;
    const r = l + 1;
    const c = r < heap.length && (heapF[r] ?? 0) < (heapF[l] ?? 0) ? r : l;
    if ((heapF[c] ?? 0) >= f) break;
    heap[k] = heap[c] ?? 0;
    heapF[k] = heapF[c] ?? 0;
    k = c;
  }
  heap[k] = i;
  heapF[k] = f;
  return top;
}

/**
 * Cell-centre waypoints from `a` to `b` (the last is `b` itself), straightened where a line is clear.
 * When the budget runs out first, the way to the nearest cell reached (walk it, then search again);
 * null when there is no way that gets meaningfully closer. An unreachable goal cell (furniture,
 * a wall) is swapped for the nearest open cell next to it. A goal further than one search box reaches
 * is searched towards along the line (a stage of the way; walked, it is searched again from there).
 * With `toZ` it must end on that floor (up a stair, over the room it came from), or there is no way.
 */
export function findPath(ctx: SimContext, a: Vec2, b: Vec2, z: number, keeper?: string, toZ?: number, radius = 0): Vec2[] | null {
  keeps = keeper;
  side = Math.max(SLIM, radius * 0.8 + 0.06);
  upstairs = toZ !== undefined;
  seeFires(ctx, a, b);
  const far = Math.hypot(b.x - a.x, b.y - a.y);
  const to = far > STAGE ? { x: a.x + ((b.x - a.x) / far) * STAGE, y: a.y + ((b.y - a.y) / far) * STAGE } : b;
  try {
    return search(ctx, a, to, z, toZ);
  } finally {
    keeps = undefined;
    upstairs = false;
    side = SLIM;
  }
}

/** Half the width a person walks through, and that of the body the search is for (a horse or a bear needs more room beside it). */
const SLIM = 0.35;
let side = SLIM;
/** What a gap one cell wide costs a body that all but fills it: gone round where there is another way. */
const SQUEEZE = 8;

/** Whether the last search got all the way, not just nearer. */
let whole = false;
/** Looking for any way off this floor, down to the ground. */
let down = false;

/**
 * As `findPath`, for somebody who may stand upstairs: a goal this floor doesn't lead to is reached by going down first.
 * The way found then ends at the foot of the stair; walked, the rest is searched from there.
 */
export function findWay(ctx: SimContext, a: Vec2, b: Vec2, z: number, keeper?: string, radius = 0): Vec2[] | null {
  const path = findPath(ctx, a, b, z, keeper, undefined, radius);
  if ((path && whole) || z - ctx.tiles.ground(a.x, a.y) < OTHER_FLOOR || ctx.tiles.info(a.x, a.y).liquid) return path;
  down = true;
  try {
    return findPath(ctx, a, a, z, keeper, ctx.tiles.ground(a.x, a.y), radius) ?? path;
  } finally {
    down = false;
  }
}

function search(ctx: SimContext, a: Vec2, b: Vec2, z: number, toZ?: number): Vec2[] | null {
  let fromH = z;
  // Which floor it is stepping from: 0 the one it set out on, N any other.
  let lay = 0;
  const step = (h: number): void => {
    fromH = h;
    lay = toZ !== undefined && Math.abs(h - z) > OTHER_FLOOR ? N : 0;
  };
  const there = (h: number, x = 0, y = 0): boolean => down ? lay > 0 && h - ctx.tiles.ground(x + 0.5, y + 0.5) < OTHER_FLOOR : toZ === undefined || Math.abs(h - toZ) < OTHER_FLOOR;
  const ax = Math.floor(a.x);
  const ay = Math.floor(a.y);
  let bx = Math.floor(b.x);
  let by = Math.floor(b.y);
  const ox = Math.floor((ax + bx) / 2) - SIDE / 2;
  const oy = Math.floor((ay + by) / 2) - SIDE / 2;
  const inBox = (x: number, y: number): boolean => x >= ox && y >= oy && x < ox + SIDE && y < oy + SIDE;
  if (!inBox(ax, ay) || !inBox(bx, by)) return null;
  stamp = (stamp + 1) & 0xffff;
  if (stamp === 0) {
    seen.fill(0);
    stamp = 1;
  }
  const idx = (x: number, y: number): number => lay + (y - oy) * SIDE + (x - ox);
  const open = (x: number, y: number): boolean => {
    if (!inBox(x, y)) return false;
    const i = idx(x, y);
    // Shut from one height may be open from another (a stair from its side, and from its foot).
    if (seen[i] !== stamp || (toZ !== undefined && walk[i] === 2)) {
      seen[i] = stamp;
      const h = walkable(ctx, x, y, fromH);
      walk[i] = Number.isNaN(h) ? 2 : 1;
      high[i] = h;
      cost[i] = Infinity;
      from[i] = -1;
    }
    return walk[i] === 1;
  };
  // The start cell is where the walker already stands.
  if (inBox(ax, ay)) {
    const i0 = (ay - oy) * SIDE + (ax - ox);
    seen[i0] = stamp;
    walk[i0] = 1;
    // Standing on a stair's lower tread, the walker plans from the top of the cell's treads, where its next step starts.
    const w = walkable(ctx, ax, ay, z);
    high[i0] = w > z ? w : z;
    cost[i0] = Infinity;
    from[i0] = -1;
  }
  heap.length = 0;
  heapF.length = 0;
  const start = idx(ax, ay);
  const end = idx(bx, by);
  let goal = end;
  cost[start] = 0;
  push(start, 0);
  // Bound for a spot right beside a fire: a step or two off it will do.
  const hot = fires.length > 0 && burns(bx, by, toZ ?? z) && !burns(ax, ay, z);
  let opened = 0;
  let found = false;
  // The cell nearest the goal reached so far: when the way is too long for one search, walk that far and look again.
  let best = start;
  let bestH = Math.hypot(bx - ax, by - ay);
  // A near spot gets a small search: proving a spot a few steps off unreachable must not open the whole box.
  const budget = down ? BUDGET : Math.min(BUDGET, NEAR_BUDGET * (toZ !== undefined ? 3 : 1) + NEAR_GROW * bestH * bestH);
  while (heap.length > 0 && opened++ < budget) {
    const i = pop();
    const x = (i % SIDE) + ox;
    const y = Math.floor((i % N) / SIDE) + oy;
    step(high[i] ?? z);
    // There, or next to a goal nobody can stand in (furniture, a wall): close enough.
    if (there(fromH, x, y) && (down || i % N === end || (seen[lay + end] === stamp && walk[lay + end] === 2 && Math.abs(x - bx) <= 1 && Math.abs(y - by) <= 1) || (hot && Math.abs(x - bx) <= 2 && Math.abs(y - by) <= 2 && !burns(x, y, fromH)))) {
      found = true;
      goal = i;
      break;
    }
    const c = cost[i] ?? 0;
    const hh = Math.hypot(bx - x, by - y);
    if (hh < bestH) {
      bestH = hh;
      best = i;
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx === 0 && dy === 0) || !open(x + dx, y + dy)) continue;
        // No cutting corners past a wall.
        if (dx !== 0 && dy !== 0 && (!open(x + dx, y) || !open(x, y + dy))) continue;
        const j = idx(x + dx, y + dy);
        // Over a doorstep only when that is the way in: passed by, its high side stops a walker coming along the wall.
        const lower = high[j] ?? 0;
        let nc = c + (dx !== 0 && dy !== 0 ? 1.414 : 1) + (lower - fromH > STEP ? OVER : 0);
        // Reached as cheaply already: what else this step may cost need not be asked (all it could do is add).
        if (side <= 0.45 && nc >= (cost[j] ?? Infinity)) continue;
        if (fires.length && burns(x + dx, y + dy, lower)) nc += DARE;
        if (fromH - lower > STEP && ctx.state.volume.solidBetween(x + dx + 0.5, y + dy + 0.5, lower + HEAD, fromH + HEAD)) nc += DUCK;
        if (side > 0.45 && ((!open(x + dx - 1, y + dy) && !open(x + dx + 1, y + dy)) || (!open(x + dx, y + dy - 1) && !open(x + dx, y + dy + 1)))) nc += SQUEEZE;
        if (nc >= (cost[j] ?? Infinity)) continue;
        cost[j] = nc;
        from[j] = i;
        push(j, down ? nc : nc + Math.hypot(bx - x - dx, by - y - dy));
      }
    }
  }
  spent += opened;
  whole = found;
  if (!found) {
    if (toZ !== undefined) return null;
    // No progress worth walking for: give up.
    if (Math.hypot(bx - ax, by - ay) - bestH < 3) return null;
    goal = best;
  }
  const cells: Vec2[] = [];
  const at: number[] = [];
  for (let i = goal; i !== start && i >= 0; i = from[i] ?? -1) {
    cells.push({ x: (i % SIDE) + ox + 0.5, y: Math.floor((i % N) / SIDE) + oy + 0.5 });
    at.push(i);
  }
  cells.reverse();
  at.reverse();
  if (!down && goal % N === end) cells[cells.length - 1] = { x: b.x, y: b.y };
  // Straighten: from each kept point, skip ahead to the furthest point in clear sight.
  const out: Vec2[] = [];
  let here: Vec2 = a;
  let hereAt = start;
  let k = 0;
  while (k < cells.length) {
    let far = k;
    if (toZ !== undefined) fromH = high[hereAt] ?? z;
    lay = hereAt >= N ? N : 0;
    for (let m = Math.min(cells.length - 1, k + 24); m > k; m--) {
      const c = cells[m];
      if (c && (at[m] ?? 0) >= N === hereAt >= N && clear(here, c, open, (x, y) => high[idx(x, y)] ?? z)) {
        far = m;
        break;
      }
    }
    const p = cells[far];
    if (!p) break;
    out.push(p);
    here = p;
    hereAt = at[far] ?? start;
    k = far + 1;
  }
  return out;
}

/** Every cell a body (`side` m either way) touches along the line is open, with no step up or down bigger than a stair. */
function clear(a: Vec2, b: Vec2, open: (x: number, y: number) => boolean, height: (x: number, y: number) => number): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const n = Math.ceil(len / 0.25);
  const px = len > 0 ? (-dy / len) * side : 0;
  const py = len > 0 ? (dx / len) * side : 0;
  let was = height(Math.floor(a.x), Math.floor(a.y));
  for (let i = 1; i <= n; i++) {
    const x = a.x + (dx * i) / n;
    const y = a.y + (dy * i) / n;
    if (!open(Math.floor(x), Math.floor(y)) || !open(Math.floor(x + px), Math.floor(y + py)) || !open(Math.floor(x - px), Math.floor(y - py))) return false;
    const h = height(Math.floor(x), Math.floor(y));
    if (Math.abs(h - was) > STEP || (fires.length && burns(Math.floor(x), Math.floor(y), h))) return false;
    was = h;
  }
  return true;
}
