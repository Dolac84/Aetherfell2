import type { BrickMatterField, ShownState, Volume, VolumeBrick, VolumeBrickData, VolumeFrame } from '../../types';
import { BRICK_CELLS, brickKey, cellIndex, fineIndex, spotKey } from '../../types';
import { SHAPE_FINE } from '../../content/shapes';
import { FILMS } from '../../content/matterStates';
import { refineCell, setFineCell } from './volumeFine';
import { BrickCells } from './brickCells';
import { FIELD_MAX, newMatter, packBrick, unpackFine, unpackMatter, unpackShape } from './brickData';
import { ColumnTops } from './columnTops';
import { columnCeiling, columnFloor, columnSolid } from './volumeColumns';
import { FrameIndex } from './frameIndex';
import { framedCeiling, framedCell, framedFloor, framedPlace, framedPoints, framedSolid, framedTop } from './volumeFrames';


/**
 * The 3D layer's store. Cells are 1 m; each holds a shape byte and a material (a tile kind), or is split into fine cells.
 * Beside the bricks it remembers the top of every column, so "is there a roof over me?" is a lookup.
 */
export class VolumeStore implements Volume {
  readonly bricks = new Map<number, VolumeBrick>();
  // The last brick asked for: a column's cells mostly share one, and a Map look-up by a big number key is slow.
  private lastKey = NaN;
  private lastBrick: VolumeBrick | undefined;
  version = 0;
  /** Cell height (top edge of the highest solid cell) of every column that has anything. */
  private readonly tops = new ColumnTops();
  private dirtyList = new Set<VolumeBrick>();
  /** Cells with fire / dampness in them (spot keys), kept in step with the bricks so nobody has to scan. */
  readonly burningCells = new Set<number>();
  readonly dampCells = new Set<number>();
  readonly wornCells = new Set<number>();
  private lowBrick = 0;
  private readonly index = new FrameIndex();
  readonly frames: ReadonlyMap<number, VolumeFrame> = this.index.all;
  setFrame(f: VolumeFrame): void { this.index.set(f); }
  dropFrame(id: number): void { this.index.drop(id); }
  topAt(x: number, y: number): number { return this.frames.size ? framedTop(this, this.index.at(x, y), x, y) : this.rawTop(x, y); }
  floorBelow(x: number, y: number, zMax: number, zMin?: number): number { return this.frames.size ? framedFloor(this, this.index.at(x, y), x, y, zMax, zMin) : this.rawFloor(x, y, zMax, zMin); }
  standAt(x: number, y: number, z: number, height: number): number {
    // Climb out through whatever fills the body's room, a cell top at a time, to the first floor with headroom.
    let at = z;
    for (let i = 0; i < 64 && this.solidBetween(x, y, at + 0.01, at + height); i++) {
      const top = this.floorBelow(x, y, at + height + 1, at + 0.01);
      at = top > at ? top : at + 0.5;
    }
    return at;
  }
  ceilingAbove(x: number, y: number, z: number): number { return this.frames.size ? framedCeiling(this, this.index.at(x, y), x, y, z) : this.rawCeiling(x, y, z); }
  solidBetween(x: number, y: number, z0: number, z1: number): boolean { return this.frames.size ? framedSolid(this, this.index.at(x, y), x, y, z0, z1) : this.rawSolid(x, y, z0, z1); }
  floorOn(frame: number, x: number, y: number, zMax: number): number { const f = this.frames.get(frame); return f ? framedFloor(this, [f], x, y, zMax, Infinity) : -Infinity; }
  cellOf(x: number, y: number, z: number): { x: number; y: number; z: number } { return framedCell(this, this.index.at(x, y), x, y, z); }
  placeOf(x: number, y: number, z: number): { x: number; y: number; z: number } { return framedPlace(this.frames.values(), x, y, z); }
  framePoints(x: number, y: number, z: number, pad: number): { x: number; y: number; z: number }[] { return framedPoints(this.frames.values(), x, y, z, pad); }

  private brickAt(key: number): VolumeBrick | undefined {
    if (key !== this.lastKey) (this.lastKey = key), (this.lastBrick = this.bricks.get(key));
    return this.lastBrick;
  }

  shapeAt(x: number, y: number, z: number): number {
    const b = this.brickAt(brickKey(x >> 4, y >> 4, z >> 4));
    return b ? b.cells.shapeAt(cellIndex(x, y, z)) : 0;
  }

  matAt(x: number, y: number, z: number): number {
    const b = this.brickAt(brickKey(x >> 4, y >> 4, z >> 4));
    return b ? b.cells.matAt(cellIndex(x, y, z)) : 0;
  }

  fineAt(fx: number, fy: number, fz: number): number {
    const b = this.brickAt(brickKey(fx >> 5, fy >> 5, fz >> 5));
    return b?.fine ? (b.fine.shapeAt(fineIndex(fx, fy, fz))) : 0;
  }

  fineMatAt(fx: number, fy: number, fz: number): number {
    const b = this.brickAt(brickKey(fx >> 5, fy >> 5, fz >> 5));
    return b?.fine ? (b.fine.matAt(fineIndex(fx, fy, fz))) : 0;
  }

  /** Puts a fine cell in. A whole cell is split first (its shape becomes its eight best-matching halves). */
  setFine(fx: number, fy: number, fz: number, shape: number, mat: number): boolean {
    return setFineCell(this, fx, fy, fz, shape, mat);
  }

  cellGet(field: BrickMatterField, x: number, y: number, z: number): number {
    const b = this.brickAt(brickKey(x >> 4, y >> 4, z >> 4));
    return b?.matter ? (b.matter[field][cellIndex(x, y, z)] ?? 0) : 0;
  }

  cellSet(field: BrickMatterField, x: number, y: number, z: number, v: number): void {
    const b = this.brickAt(brickKey(x >> 4, y >> 4, z >> 4));
    if (!b) return;
    const i = cellIndex(x, y, z);
    if (b.cells.shapeAt(i) === 0) return;
    const nv = Math.max(0, Math.min(FIELD_MAX[field], Math.round(v)));
    if (!b.matter) {
      if (nv === 0) return;
      b.matter = newMatter();
    }
    const arr = b.matter[field];
    if (arr[i] === nv) return;
    arr[i] = nv;
    this.track(field, x, y, z, nv);
    // Fuel burnt is bookkeeping nobody sees: it neither needs sending nor flags the brick as changed.
    if (field !== 'spent') this.touch(b);
  }

  private track(field: BrickMatterField, x: number, y: number, z: number, v: number): void {
    if (field === 'fire') {
      if (v > 0) this.burningCells.add(spotKey(x, y, z));
      else this.burningCells.delete(spotKey(x, y, z));
    } else if (FILMS.includes(field as ShownState)) {
      if (v > 0 || FILMS.some((f) => this.cellGet(f, x, y, z) > 0)) this.dampCells.add(spotKey(x, y, z));
      else this.dampCells.delete(spotKey(x, y, z));
    } else if (field === 'wear') {
      if (v > 0) this.wornCells.add(spotKey(x, y, z));
      else this.wornCells.delete(spotKey(x, y, z));
    }
  }

  /** Forgets everything that happened to a cell (it was cleared or made of something else). */
  private wipeCell(b: VolumeBrick, x: number, y: number, z: number, i: number): void {
    const m = b.matter;
    if (!m) return;
    for (const f of Object.keys(m) as BrickMatterField[]) m[f][i] = 0;
    const k = spotKey(x, y, z);
    this.burningCells.delete(k);
    this.dampCells.delete(k);
    this.wornCells.delete(k);
  }

  /** Puts a cell in (shape 0 clears it). Returns whether anything changed. */
  set(x: number, y: number, z: number, shape: number, mat: number): boolean {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    const key = brickKey(x >> 4, y >> 4, z >> 4);
    let b = this.bricks.get(key);
    const i = cellIndex(x, y, z);
    const old = b ? b.cells.shapeAt(i) : 0;
    const oldMat = b ? b.cells.matAt(i) : 0;
    if (old === shape && (shape === 0 || oldMat === mat)) return false;
    if (!b) {
      if (shape === 0) return false;
      b = { bx: x >> 4, by: y >> 4, bz: z >> 4, cells: new BrickCells(), matter: null, fine: null, count: 0, dirty: false, rev: 0, box: new Uint8Array([15, 15, 15, 0, 0, 0]) };
      this.bricks.set(key, b);
      this.lastKey = NaN;
      this.lowBrick = Math.min(this.lowBrick, b.bz);
    }
    // New stuff in a cell starts clean; a changed shape of the same stuff keeps what has happened to it.
    if (shape === 0 || (old !== 0 && oldMat !== mat) || old === 0) this.wipeCell(b, x, y, z, i);
    if (b.fine && (old & 63) === SHAPE_FINE) refineCell(b.fine, x, y, z, shape, oldMat, mat);
    b.cells.put(i, shape, mat);
    if (old === 0) b.count++;
    if (shape === 0) b.count--;
    if (shape !== 0) {
      const box = b.box;
      const lx = x & 15;
      const ly = y & 15;
      const lz = z & 15;
      if (lx < (box[0] ?? 15)) box[0] = lx;
      if (ly < (box[1] ?? 15)) box[1] = ly;
      if (lz < (box[2] ?? 15)) box[2] = lz;
      if (lx + 1 > (box[3] ?? 0)) box[3] = lx + 1;
      if (ly + 1 > (box[4] ?? 0)) box[4] = ly + 1;
      if (lz + 1 > (box[5] ?? 0)) box[5] = lz + 1;
    }
    if (b.count === 0) this.bricks.delete(key);
    this.lastKey = NaN;
    this.touch(b);
    this.version++;
    // Column tops.
    const top = this.tops.get(x, y);
    if (shape !== 0) {
      if (top === undefined || z + 1 > top) this.tops.set(x, y, z + 1);
    } else if (top !== undefined && z + 1 >= top) {
      this.rescanColumn(x, y, z);
    }
    return true;
  }

  /** Marks a brick changed (sent, saved, re-copied by the renderer). */
  touch(b: VolumeBrick): void {
    b.dirty = true;
    b.rev++;
    this.dirtyList.add(b);
  }

  private rescanColumn(x: number, y: number, from: number): void {
    const low = this.lowBrick * 16;
    for (let z = from - 1; z >= low; z--) {
      if (this.shapeAt(x, y, z) !== 0) {
        this.tops.set(x, y, z + 1);
        return;
      }
    }
    this.tops.delete(x, y);
  }

  clearAll(): void {
    for (const b of this.bricks.values()) this.touch({ ...b, cells: new BrickCells(), matter: null, fine: null, count: 0 });
    this.bricks.clear();
    this.lastKey = NaN;
    this.tops.clear();
    this.burningCells.clear();
    this.dampCells.clear();
    this.wornCells.clear();
    this.version++;
  }

  clearBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    for (let bx = x0 >> 4; bx <= (x1 - 1) >> 4; bx++) for (let by = y0 >> 4; by <= (y1 - 1) >> 4; by++) for (let bz = z0 >> 4; bz <= (z1 - 1) >> 4; bz++) {
      const b = this.bricks.get(brickKey(bx, by, bz));
      if (!b) continue;
      const [lx = 0, ly = 0, lz = 0, hx = 16, hy = 16, hz = 16] = b.box;
      const [ox, oy, oz] = [bx << 4, by << 4, bz << 4];
      if (ox + lx >= x0 && oy + ly >= y0 && oz + lz >= z0 && ox + hx <= x1 && oy + hy <= y1 && oz + hz <= z1) this.dropBrick(b);
      else this.forColumns(b, (x, y, z) => { if (x >= x0 && x < x1 && y >= y0 && y < y1 && z >= z0 && z < z1) this.set(x, y, z, 0, 0); });
    }
  }

  private dropBrick(b: VolumeBrick): void {
    const from = (b.bz << 4) + 16;
    if (b.matter) this.forColumns(b, (x, y, z) => this.wipeCell(b, x, y, z, cellIndex(x, y, z)));
    this.bricks.delete(brickKey(b.bx, b.by, b.bz));
    this.lastKey = NaN;
    this.touch({ ...b, cells: new BrickCells(), matter: null, fine: null, count: 0 });
    this.version++;
    for (let y = b.by << 4, k = 0; k < 256; k++) {
      const [x, cy] = [(b.bx << 4) + (k & 15), y + (k >> 4)];
      const top = this.tops.get(x, cy);
      if (top !== undefined && top <= from && top > from - 16) this.rescanColumn(x, cy, from - 16);
    }
  }

  stamp(from: Volume, dx: number, dy: number, dz: number): void {
    for (const [, f] of from.eachBrick()) {
      const [bx, by, bz] = [f.bx + dx, f.by + dy, f.bz + dz];
      const key = brickKey(bx, by, bz);
      const old = this.bricks.get(key);
      if (old) this.dropBrick(old);
      // A new count of changes each time, so nobody takes it for the brick that stood here before.
      const b: VolumeBrick = { bx, by, bz, cells: f.cells.copy(), matter: null, fine: f.fine?.copy() ?? null, count: f.count, dirty: false, rev: ++this.version, box: f.box.slice() };
      this.bricks.set(key, b);
      this.lowBrick = Math.min(this.lowBrick, bz);
      this.touch(b);
      for (let k = 0; k < 256; k++) {
        const x = (f.bx << 4) + (k & 15);
        const y = (f.by << 4) + (k >> 4);
        const top = from.worldTop(x, y);
        if (top <= f.bz << 4 || top > (f.bz << 4) + 16) continue;
        const [tx, ty, tz] = [x + dx * 16, y + dy * 16, top + dz * 16];
        if (!(this.rawTop(tx, ty) >= tz)) this.tops.set(tx, ty, tz);
      }
    }
    this.lastKey = NaN;
  }

  blank(): VolumeStore {
    return new VolumeStore();
  }

  takeDirty(): VolumeBrick[] {
    const out = [...this.dirtyList];
    this.dirtyList.clear();
    for (const b of out) b.dirty = false;
    return out;
  }

  worldTop(x: number, y: number): number {
    return this.rawTop(x, y);
  }

  rawTop(x: number, y: number): number {
    return this.tops.get(Math.floor(x), Math.floor(y)) ?? -Infinity;
  }

  openSky(x: number, y: number, z: number): boolean {
    return this.topAt(x, y) <= z + 0.01;
  }

  rawFloor(x: number, y: number, zMax: number, zMin = this.lowBrick * 16): number {
    const top = this.tops.get(Math.floor(x), Math.floor(y));
    return top === undefined ? -Infinity : columnFloor(this, top, x, y, zMax, zMin);
  }

  rawCeiling(x: number, y: number, z: number): number {
    const top = this.tops.get(Math.floor(x), Math.floor(y));
    return top === undefined ? Infinity : columnCeiling(this, top, x, y, z);
  }

  rawSolid(x: number, y: number, z0: number, z1: number): boolean {
    const top = this.tops.get(Math.floor(x), Math.floor(y));
    return top !== undefined && columnSolid(this, top, x, y, z0, z1);
  }

  exportBrick(b: VolumeBrick): VolumeBrickData {
    return packBrick(b);
  }

  /** Lays a received brick over whatever was there (an empty brick removes it). */
  importBrick(d: VolumeBrickData): void {
    const key = brickKey(d.bx, d.by, d.bz);
    const old = this.bricks.get(key);
    const { shape, mat, count, box } = unpackShape(d);
    // Column tops over this brick's footprint are recomputed from scratch.
    if (old) this.forColumns(old, (x, y, z) => this.set(x, y, z, 0, 0));
    // The old brick's burning/damp cells are gone with it (set() wiped them); the new state is read below.
    if (count === 0) {
      this.version++;
      return;
    }
    const matter = unpackMatter(d);
    const b: VolumeBrick = { bx: d.bx, by: d.by, bz: d.bz, cells: BrickCells.fromDense(shape, mat), matter, fine: unpackFine(d), count, dirty: false, rev: (old?.rev ?? 0) + 1, box };
    this.bricks.set(key, b);
    this.lastKey = NaN;
    if (matter) {
      for (let i = 0; i < BRICK_CELLS; i++) {
        if (shape[i] === 0) continue;
        const x = (d.bx << 4) + (i & 15);
        const y = (d.by << 4) + ((i >> 4) & 15);
        const z = (d.bz << 4) + (i >> 8);
        if ((matter.fire[i] ?? 0) > 0) this.burningCells.add(spotKey(x, y, z));
        if ((matter.wet[i] ?? 0) > 0) this.dampCells.add(spotKey(x, y, z));
        if ((matter.wear[i] ?? 0) > 0) this.wornCells.add(spotKey(x, y, z));
      }
    }
    this.lowBrick = Math.min(this.lowBrick, d.bz);
    for (let i = 0; i < BRICK_CELLS; i++) {
      if (shape[i] === 0) continue;
      const x = (d.bx << 4) + (i & 15);
      const y = (d.by << 4) + ((i >> 4) & 15);
      const z = (d.bz << 4) + (i >> 8);
      const top = this.tops.get(x, y);
      if (top === undefined || z + 1 > top) this.tops.set(x, y, z + 1);
    }
    this.version++;
  }

  private forColumns(b: VolumeBrick, fn: (x: number, y: number, z: number) => void): void {
    // Gathered first: fn may clear cells, which changes the blocks being walked.
    const filled: number[] = [];
    b.cells.each((i) => filled.push(i));
    for (const i of filled) fn((b.bx << 4) + (i & 15), (b.by << 4) + ((i >> 4) & 15), (b.bz << 4) + (i >> 8));
  }

  allBricks(): VolumeBrickData[] {
    return [...this.bricks.values()].map((b) => this.exportBrick(b));
  }

  eachBrick(): IterableIterator<[number, VolumeBrick]> {
    return this.bricks.entries();
  }
}
