// Doors on the move: the sim opens or shuts them at once, this draws the way between (content/shapeTable.ts ShapeMove)
/**
 * A door of the 3D layer keeps its cells; while it moves they are drawn, and stop light, as spare shape numbers past the
 * palette's own, whose pieces are written anew each frame (`table`). A door on a ground tile is drawn as boxes by
 * gpuTileBlocks from the same share of the way (`openness`).
 */
import { brickKey, packKey, type ReadonlyTiles, type SimEvent, spotKey } from '../types';
import { moveOf, PIECE_FLOATS, rotatePiece, SHAPE_LEDGER, type ShapeMove, type ShapePiece, SHAPES, shutOf } from '../content/shapes';
import { rhash } from './color';
import { fx } from './vfx/particleKinds';
import type { PuffSink } from './vfx/eventPuffs';

/** Metres from the eye within which doors are seen to move; how far a jammed one gets before it falls back; seconds between what a gate sheds; pieces a shape may have. */
const DOORS = { reach: 56, jam: 0.22, jamSecs: 0.4, shed: 0.12, pieces: 4 } as const;
/** Shape bytes no cell of the world ever holds. */
const SPARE: number[] = [];
for (let id = SHAPE_LEDGER.length + 1; id < 64; id++) for (let r = 0; r < 4; r++) SPARE.push(id | (r << 6));
export const DOOR_PIECES = DOORS.pieces;
/** The first of the spare shape numbers. */
export const MOVING_SHAPE = SHAPE_LEDGER.length + 1;
const NOTHING: ShapePiece = { box: [0, 0, 0, 1, 1, 1], cuts: [[0, 0, 1, -1e9]] };

interface Swing {
  move: ShapeMove;
  shape: number;
  open: boolean;
  /** Share of the way it was at when it started (a door caught mid-swing turns back from there). */
  from: number;
  at: number;
  jam: boolean;
  /** Cells and their turn, rows counted from the foot; none for a ground door. */
  cells: { x: number; y: number; z: number; rot: number; row: number }[];
  rows: number;
  /** The spare byte of each row and turn. */
  bytes: Map<number, number>;
  x: number;
  y: number;
  z: number;
  /** Which way a ground door faces. */
  rot: number;
  shed: number;
  /** This door's own hang, 0..1 twice: how briskly it goes, how it knocks back off its jamb. */
  brisk: number;
  knock: number;
}

/** Pushed open: a stiff door is slow to give, a loose one flies back and knocks off its jamb before it settles. */
function hung(u: number, s: Swing): number {
  const e = 1 - (1 - u) ** (1.8 + s.brisk * 1.6);
  const back = Math.max(0, (u - 0.55) / 0.45);
  return e - 0.09 * s.knock * Math.sin(back * Math.PI) * (1 - back * 0.5);
}

/** Whether a ground door's leaf spans x (0) or y (1): it reaches from wall to wall. */
export function groundTurn(tiles: ReadonlyTiles, x: number, y: number): 0 | 1 {
  const wall = (i: number, j: number): boolean => tiles.info(i, j).shape === 'block' || tiles.info(i, j).shape === 'door';
  return !(wall(x - 1, y) && wall(x + 1, y)) && wall(x, y - 1) && wall(x, y + 1) ? 1 : 0;
}

/** One piece of a leaf `p` of the way open (0 shut, 1 open) in row `row` of `rows`; null when none of it is in the cell. */
export function movedPiece(move: ShapeMove, k: number, piece: ShapePiece, p: number, row: number, rows: number): ShapePiece | null {
  const [x0, y0, z0, x1, y1, z1] = piece.box;
  if (move.how === 'part') {
    const s = (move.slides?.[k] ?? 0) * p;
    const a = Math.max(0, x0 + s);
    const b = Math.min(1, x1 + s);
    return b - a > 0.01 ? { box: [a, y0, z0, b, y1, z1] } : null;
  }
  if (move.how === 'lift') {
    const up = rows * p;
    const foot = Math.max(0, up - row);
    if (z0 <= 0 && z1 >= 1) return foot < 1 ? { box: [x0, y0, foot, x1, y1, 1] } : null;
    let a = z0 + (up % 1);
    if (a >= 1) a -= 1;
    const b = Math.min(1, a + z1 - z0);
    return a >= foot && b > a ? { box: [x0, y0, a, x1, y1, b] } : null;
  }
  const [px, py, deg] = move.pins?.[k] ?? [0, 0, 0];
  const t = (deg * p * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const pin = c * px + s * py;
  const across = -s * px + c * py;
  // The pin rides in the middle of the box, for the shader to hang the wood's grain on (`leafGrain`).
  return {
    box: [px - 4, py - 4, z0, px + 4, py + 4, z1],
    cuts: [[c, s, 0, pin + x1 - px], [-c, -s, 0, px - x0 - pin], [-s, c, 0, across + y1 - py], [s, -c, 0, py - y0 - across]],
  };
}

export class DoorSwings {
  /** Rows of the spare shapes in the shape table: DOORS.pieces for each spare byte. */
  readonly table = new Float32Array(SPARE.length * DOORS.pieces * PIECE_FLOATS);
  /** Moves whenever a door starts or comes to rest: cells drawn by a spare shape change then. */
  rev = 0;
  /** Bricks holding a door that moves, or just came to rest. */
  readonly bricks = new Set<number>();
  private readonly live = new Map<number, Swing>();
  private readonly cells = new Map<number, number>();
  private readonly free = [...SPARE];
  private time = 0;

  static readonly spare: readonly number[] = SPARE;

  /** Something moves this frame. */
  get moving(): boolean {
    return this.live.size > 0;
  }

  /** A door on a ground tile moves this frame. */
  get onGround(): boolean {
    for (const s of this.live.values()) if (!s.cells.length) return true;
    return false;
  }

  /** The byte to draw for a cell: a spare one while its door moves. */
  byteAt(x: number, y: number, z: number, byte: number): number {
    return this.cells.size === 0 ? byte : (this.cells.get(spotKey(x, y, z)) ?? byte);
  }

  /** Every cell drawn by a spare byte now: fn(x, y, z, byte). */
  eachCell(fn: (x: number, y: number, z: number, byte: number) => void): void {
    for (const s of this.live.values()) for (const c of s.cells) fn(c.x, c.y, c.z, this.cells.get(spotKey(c.x, c.y, c.z)) ?? 0);
  }

  /** How far a ground door is open, 0..1. */
  openness(x: number, y: number, open: boolean): number {
    const s = this.live.size ? this.live.get(packKey(x, y)) : undefined;
    return s && s.cells.length === 0 ? this.share(s) : open ? 1 : 0;
  }

  /** The spare byte a moving ground door stops light by, or -1. */
  groundByte(x: number, y: number): number {
    const s = this.live.size ? this.live.get(packKey(x, y)) : undefined;
    return s && s.cells.length === 0 ? (s.bytes.get(s.rot) ?? -1) : -1;
  }

  private share(s: Swing): number {
    const secs = s.jam ? DOORS.jamSecs : s.move.secs;
    const u = Math.min(1, Math.max(0, (this.time - s.at) / secs));
    if (s.jam) return 1 - DOORS.jam * Math.sin(Math.PI * u);
    // Pushed, a leaf starts fast and drifts home; pulled shut, it gathers way and meets the frame. A gate on its chain runs even, and drops ever faster.
    const e = s.open ? (s.move.how === 'turn' ? hung(u, s) : u * u * (3 - 2 * u)) : s.move.how === 'part' ? u * u * (3 - 2 * u) : u ** (1.5 + s.brisk);
    return s.from + ((s.open ? 1 : 0) - s.from) * e;
  }

  onEvent(e: SimEvent, tiles: ReadonlyTiles | null, eyeX: number, eyeY: number, time: number): void {
    if ((e.type !== 'doorToggled' && e.type !== 'doorJammed') || !tiles || Math.hypot(e.x - eyeX, e.y - eyeY) > DOORS.reach) return;
    this.time = time;
    const jam = e.type === 'doorJammed';
    const raw = e.cells ?? [];
    const ground = raw.length === 0;
    const key = ground ? packKey(e.x, e.y) : spotKey(raw[0] ?? 0, raw[1] ?? 0, raw[2] ?? 0);
    const cells: Swing['cells'] = [];
    let shape = ground ? (tiles.info(e.x, e.y).hung ?? 0) : 0;
    let foot = Infinity;
    for (let i = 0; i < raw.length; i += 4) {
      const b = raw[i + 3] ?? 0;
      if (!moveOf(b)) continue;
      shape = shutOf(b);
      const z = raw[i + 2] ?? 0;
      foot = Math.min(foot, z);
      cells.push({ x: raw[i] ?? 0, y: raw[i + 1] ?? 0, z, rot: b >> 6, row: z });
    }
    const move = moveOf(shape);
    if (!move || (!ground && !cells.length)) return;
    let rows = 1;
    for (const c of cells) rows = Math.max(rows, (c.row -= foot) + 1);
    // The leaf is told by any of its cells, so a door caught mid-swing is found by a shared one.
    let from = jam || e.type !== 'doorToggled' || !e.open ? 1 : 0;
    for (const [k, s] of this.live) {
      if (k !== key && !s.cells.some((c) => cells.some((d) => d.x === c.x && d.y === c.y && d.z === c.z))) continue;
      if (jam) return;
      from = this.share(s);
      this.rest(k, s);
    }
    const rot = ground ? groundTurn(tiles, e.x, e.y) : 0;
    const bytes = new Map<number, number>();
    const need = ground ? (move.how === 'lift' ? [] : [rot]) : [...new Set(cells.map((c) => this.slot(move, c)))];
    if (need.length > this.free.length) return;
    for (const n of need) bytes.set(n, this.free.pop() ?? 0);
    const s: Swing = { move, shape, open: !jam && e.type === 'doorToggled' && e.open, from, at: time, jam, cells, rows, bytes, x: e.x + 0.5, y: e.y + 0.5, z: e.z ?? tiles.ground(e.x + 0.5, e.y + 0.5), rot, shed: time, brisk: (rhash(Math.floor(e.x), Math.floor(e.y), 911) + Math.random()) / 2, knock: (rhash(Math.floor(e.x), Math.floor(e.y), 912) + Math.random()) / 2 };
    this.live.set(key, s);
    for (const c of cells) this.cells.set(spotKey(c.x, c.y, c.z), bytes.get(this.slot(move, c)) ?? 0);
    this.touch(s);
    this.write(s);
  }

  /** Cells of one turn share a spare byte; on a gate that lifts, each row has its own. */
  private slot(move: ShapeMove, c: { rot: number; row: number }): number {
    return move.how === 'lift' ? c.row * 4 + c.rot : c.rot;
  }

  private touch(s: Swing): void {
    this.rev++;
    for (const c of s.cells) this.bricks.add(brickKey(c.x >> 4, c.y >> 4, c.z >> 4));
  }

  private rest(key: number, s: Swing): void {
    this.live.delete(key);
    for (const c of s.cells) this.cells.delete(spotKey(c.x, c.y, c.z));
    this.free.push(...s.bytes.values());
    this.touch(s);
  }

  /** The picture has taken in every change: bricks with nothing moving in them are let go. */
  settle(): void {
    this.bricks.clear();
    for (const s of this.live.values()) for (const c of s.cells) this.bricks.add(brickKey(c.x >> 4, c.y >> 4, c.z >> 4));
  }

  /** Writes where every moving leaf is now, and sheds its grit and dust. */
  step(time: number, out: PuffSink): void {
    this.time = time;
    for (const [key, s] of this.live) {
      if (time - s.at >= (s.jam ? DOORS.jamSecs : s.move.secs)) {
        this.rest(key, s);
        // It meets its frame (a hinged leaf only as it shuts), dust off the sill.
        if (!s.jam && s.move.lands && (!s.open || s.move.how !== 'turn')) this.puff(out, s, s.move.lands, 0.05, 0.1);
        continue;
      }
      this.write(s);
      if (s.move.runs && time - s.shed >= DOORS.shed) {
        s.shed = time;
        this.puff(out, s, s.move.runs, 0.2, 2.2);
      }
    }
  }

  /** A burst along the door's foot, or for `tall` anywhere up to that high. */
  private puff(out: PuffSink, s: Swing, burst: string, low: number, tall: number): void {
    const d = fx(burst);
    const wide = s.cells.length ? new Set(s.cells.map((c) => c.x * 65536 + c.y)).size : 1;
    const along = (s.cells[0]?.rot ?? s.rot) % 2 === 0;
    const mid = s.cells.length ? s.cells.reduce((n, c) => n + (along ? c.x : c.y), 0) / s.cells.length - (along ? (s.cells[0]?.x ?? 0) : (s.cells[0]?.y ?? 0)) : 0;
    for (let i = d.count * wide * (0.6 + Math.random() * 0.8); i > 0; i--) {
      const u = (Math.random() - 0.5) * wide + mid;
      const v = (Math.random() - 0.5) * 0.5;
      const a = Math.random() * Math.PI * 2;
      const sp = d.speed * (0.3 + Math.random() * 0.7);
      out.one(d, s.x + (along ? u : v), s.y + (along ? v : u), s.z + low + Math.random() * tall, Math.cos(a) * sp, Math.sin(a) * sp, Math.random() * d.speed * 0.5, 0.6 + Math.random() * 0.6, 0.7 + Math.random() * 0.6);
    }
  }

  private write(s: Swing): void {
    const p = this.share(s);
    const pieces = SHAPES[SHAPE_LEDGER[s.shape - 1] ?? '']?.pieces ?? [];
    for (const [slot, byte] of s.bytes) {
      const rot = slot & 3;
      const row = slot >> 2;
      for (let k = 0; k < DOORS.pieces; k++) {
        const from = pieces[k];
        let q = (from && movedPiece(s.move, k, from, p, row, s.rows)) || NOTHING;
        for (let r = 0; r < rot; r++) q = rotatePiece(q);
        this.put(SPARE.indexOf(byte) * DOORS.pieces + k, q, s.move.how === 'turn' && rot >= 2);
      }
    }
  }

  /** `back`: shut, the leaf runs toward -x or -y from its pin (a wider box says so to the shader). */
  private put(row: number, q: ShapePiece, back: boolean): void {
    const o = row * PIECE_FLOATS;
    const wide = back ? 2 : 0;
    const [x0, y0, z0, x1, y1, z1] = q.box;
    this.table.set([x0 - wide, y0 - wide, z0, x1 + wide, y1 + wide, z1, q.cuts?.length ?? 0], o);
    for (let c = 0; c < 4; c++) this.table.set(q.cuts?.[c] ?? [0, 0, 0, 0], o + 7 + c * 4);
  }
}

/** The boxes a ground door stands as, `p` of the way open: fn(box in the tile, turn (radians) about pin, slide x, y, share of its height sunk). */
export function groundBoxes(hung: number, rot: number, p: number, fn: (box: ShapePiece['box'], turn: number, px: number, py: number, sx: number, sy: number, sunk: number) => void): void {
  const def = SHAPES[SHAPE_LEDGER[hung - 1] ?? ''];
  const move = def?.move;
  if (!def || !move || (p >= 1 && move.how !== 'turn')) return;
  def.pieces.forEach((piece, k) => {
    const [px, py, deg] = move.pins?.[k] ?? [0, 0, 0];
    const slide = (move.slides?.[k] ?? 0) * p;
    const turn = (deg * p * Math.PI) / 180;
    const sunk = move.how === 'lift' ? p : 0;
    if (rot === 0) fn(piece.box, turn, px, py, slide, 0, sunk);
    else fn(rotatePiece(piece).box, turn, 1 - py, px, 0, slide, sunk);
  });
}
