// Where the season's ice lies on water: one number per tile, how cold the season must be before it freezes, worked out once from its bank, its current and its land
import type { Chunk, ReadonlyTiles } from '../../types';
import { CHUNK_AREA, CHUNK_SIZE, waterCurrent } from '../../types';
import { CONTENT, YEAR } from '../../content';
import { iceFrom } from '../../content/yearClock';

const CS = CHUNK_SIZE;
/** Eight ways out from a corner, as the shader looks for the bank (render/gpu/gpuWater.ts waterBank). */
const RING = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;
const cur = { x: 0, y: 0, rush: 0, drop: 0 };

/** The water as the seed and the shovel left it, blind to the season's own ice. */
export interface BareWater extends Pick<ReadonlyTiles, 'waterLevel' | 'ground' | 'info' | 'flood'> {
  /** Open water here under any season's ice; undefined where the ground is not made yet. */
  open(x: number, y: number): boolean | undefined;
}

export class SeasonIce {
  private readonly known = new WeakMap<Chunk, Float32Array>();
  /** How far the bank is from each tile corner of a chunk: four tiles share one. */
  private readonly banks = new WeakMap<Chunk, Float32Array>();

  constructor(
    private readonly water: BareWater,
    private readonly landHeat: (x: number, y: number, z: number) => number,
    private readonly chunkAt: (cx: number, cy: number) => Chunk | undefined,
  ) {}

  /** The season's own warmth below which tile `i` (at x, y) of chunk `c` freezes. */
  from(c: Chunk, i: number, x: number, y: number): number {
    let row = this.known.get(c);
    if (!row) this.known.set(c, (row = new Float32Array(CHUNK_AREA).fill(Number.NaN)));
    const had = row[i] ?? Number.NaN;
    if (!Number.isNaN(had)) return had;
    this.whole = true;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    let banks = this.banks.get(c);
    if (!banks) this.banks.set(c, (banks = new Float32Array((CS + 1) ** 2).fill(Number.NaN)));
    const [ox, oy] = [c.cx * CS, c.cy * CS];
    const bank = (this.bank(banks, tx, ty, ox, oy) + this.bank(banks, tx + 1, ty, ox, oy) + this.bank(banks, tx, ty + 1, ox, oy) + this.bank(banks, tx + 1, ty + 1, ox, oy)) / 4;
    waterCurrent(this.water, CONTENT.rules.current, tx + 0.5, ty + 0.5, cur);
    const v = iceFrom(tx + 0.5, ty + 0.5, bank, Math.hypot(cur.x, cur.y) / CONTENT.rules.current.speed) - this.landHeat(tx + 0.5, ty + 0.5, c.level[i] ?? 0);
    // Beside ground not made yet it is only a guess: asked again until that is there.
    if (this.whole) row[i] = v;
    return v;
  }

  /** Water was dug, filled, frozen or thawed here: its neighbours' banks may have moved. */
  forget(x: number, y: number): void {
    const cx = Math.floor(x / CS);
    const cy = Math.floor(y / CS);
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const c = this.chunkAt(cx + k, cy + j);
      if (c) this.known.delete(c), this.banks.delete(c);
    }
  }

  private whole = true;

  /** The same corner() once worked out; one beside ground not made yet is not kept. */
  private bank(banks: Float32Array, x: number, y: number, ox: number, oy: number): number {
    const i = (y - oy) * (CS + 1) + x - ox;
    const had = banks[i] ?? Number.NaN;
    if (!Number.isNaN(had)) return had;
    const before = this.whole;
    this.whole = true;
    const v = this.corner(x, y);
    if (this.whole) banks[i] = v;
    this.whole = before && this.whole;
    return v;
  }

  private dry(x: number, y: number): boolean {
    const o = this.water.open(x, y);
    if (o === undefined) this.whole = false;
    return o === false;
  }

  /** About how far (m) the bank is from tile corner (x, y). */
  private corner(x: number, y: number): number {
    const reach = YEAR.ice.reach;
    if (this.dry(x, y) || this.dry(x - 1, y) || this.dry(x, y - 1) || this.dry(x - 1, y - 1)) return 0;
    for (let s = 1; s <= reach; s++) for (const [dx, dy] of RING) if (this.dry(x + dx * s - (dx < 0 ? 1 : 0), y + dy * s - (dy < 0 ? 1 : 0))) return s - 0.5;
    return reach;
  }
}
