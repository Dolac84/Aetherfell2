import type { MatterAccess, MatterField, SimState, TileInfo, TileKind } from '../../types';
import { GROUND_Z, packKey, spotKey, unpackKey, unpackSpot } from '../../types';
import { TILES } from '../../content/tiles';
import { FILMS } from '../../content/matterStates';
import { soakAt } from '../../content/skyWeather';
import { yearIn } from '../../content/yearClock';
import { CONTENT } from '../../content';
import { SHAPE_OPEN, SHAPE_SWING, shapeId } from '../../content/shapes';
import { washed } from '../surf';
import { SEASON_STATE, type WorldTiles } from './worldTiles';
import type { VolumeStore } from './volume';

/**
 * The one door to "stuff at a place" (see types/matter.ts). Wraps the tile map and the 3D layer so
 * fire, rain, frost, oil, soot and blows treat a timber wall, a thatched roof and a patch of dry
 * grass by the same rules. Pure plumbing: all numbers live in content (materials, tiles, rules).
 */
const LEAF = shapeId('panelMid');
/** The six neighbours a door leaf spreads to. */
const LEAF_STEPS: readonly (readonly [number, number, number])[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export class Matter implements MatterAccess {
  constructor(
    private readonly state: SimState,
    private readonly tiles: WorldTiles,
  ) {}

  /** The 3D layer of the realm the party is in right now. */
  private get vol(): VolumeStore {
    return this.state.volume as VolumeStore;
  }

  info(x: number, y: number, z: number): TileInfo | null {
    if (z === GROUND_Z) return this.tiles.info(x, y);
    if (this.vol.shapeAt(x, y, z) === 0) return null;
    return TILES[this.vol.matAt(x, y, z)] ?? null;
  }

  doorOpen(x: number, y: number, z: number): boolean | null {
    const inf = this.info(x, y, z);
    if (!inf || inf.shape !== 'door') return null;
    if (z === GROUND_Z) return this.tiles.door(x, y) > 128;
    const s = this.vol.shapeAt(x, y, z) & 63;
    return SHAPE_SWING[s] ? SHAPE_OPEN[s] === 1 : null;
  }

  leaf(x: number, y: number, z: number): (readonly [number, number, number])[] {
    if (z === GROUND_Z) return [[x, y, z]];
    // Every touching door cell of the same stuff swings together (a tall door, a wide gate), up to 64 cells.
    const m = this.vol.matAt(x, y, z);
    const seen = new Set<string>([`${x},${y},${z}`]);
    const todo: [number, number, number][] = [[x, y, z]];
    const out: [number, number, number][] = [];
    while (todo.length > 0 && out.length < 64) {
      const c = todo.pop() as [number, number, number];
      out.push(c);
      for (const [dx, dy, dz] of LEAF_STEPS) {
        const nx = c[0] + dx, ny = c[1] + dy, nz = c[2] + dz;
        const k = `${nx},${ny},${nz}`;
        if (seen.has(k) || this.vol.matAt(nx, ny, nz) !== m || !SHAPE_SWING[this.vol.shapeAt(nx, ny, nz) & 63]) continue;
        seen.add(k);
        todo.push([nx, ny, nz]);
      }
    }
    return out;
  }

  setDoor(x: number, y: number, z: number, open: boolean): void {
    if (this.doorOpen(x, y, z) === null) return;
    if (z === GROUND_Z) {
      this.tiles.setDoor(x, y, open ? 255 : 0);
      return;
    }
    for (const [cx, cy, k] of this.leaf(x, y, z)) {
      const b = this.vol.shapeAt(cx, cy, k);
      if ((SHAPE_OPEN[b & 63] === 1) === open) continue;
      this.vol.set(cx, cy, k, (SHAPE_SWING[b & 63] ?? 0) | (b & 192), this.vol.matAt(cx, cy, k));
    }
  }

  kind(x: number, y: number, z: number): TileKind | -1 {
    if (z === GROUND_Z) return this.tiles.kind(x, y);
    return this.vol.shapeAt(x, y, z) === 0 ? -1 : this.vol.matAt(x, y, z);
  }

  solid(x: number, y: number, z: number): boolean {
    return z !== GROUND_Z && this.vol.shapeAt(x, y, z) !== 0;
  }

  get(field: MatterField, x: number, y: number, z: number): number {
    if (field === 'temp') return this.state.temp.get(spotKey(x, y, z)) ?? 0;
    if (z === GROUND_Z) {
      switch (field) {
        case 'wet': return this.tiles.wet(x, y);
        case 'fire': return this.tiles.fire(x, y);
        case 'oil': return this.tiles.oil(x, y);
        case 'soot': return this.tiles.soot(x, y);
        case 'frost': return this.tiles.frost(x, y);
        case 'fuel': return this.tiles.fuel(x, y);
        case 'wear': return this.state.tileWear.get(packKey(x, y)) ?? 0;
        default: return this.tiles.shown(field, x, y);
      }
    }
    switch (field) {
      case 'fuel': {
        const inf = this.info(x, y, z);
        return inf ? Math.max(0, inf.fuel - this.vol.cellGet('spent', x, y, z)) : 0;
      }
      case 'wear': return this.vol.cellGet('wear', x, y, z);
      default: {
        const v = this.vol.cellGet(field, x, y, z);
        if (field !== SEASON_STATE) return v;
        const lies = this.seasonLies(x, y, z);
        return lies > 0 ? Math.min(255, v + Math.max(0, lies - this.vol.cellGet('bared', x, y, z))) : v;
      }
    }
  }

  seasonLies(x: number, y: number, z: number): number {
    if (z === GROUND_Z) return this.tiles.seasonLies(x, y);
    const inf = this.info(x, y, z);
    if (!inf || !yearIn(CONTENT.realms, this.state.realm)) return 0;
    const at = this.place(x, y, z);
    // A ship's deck is swept bare by its own way through the air.
    if (Math.abs(at.x - x - 0.5) > 0.01 || Math.abs(at.y - y - 0.5) > 0.01) return 0;
    const l = this.tiles.lieOver(at.x, at.y, z + 1, inf.floor);
    return l > 0 && this.vol.openSky(x, y, z + 1) ? l : 0;
  }

  set(field: MatterField, x: number, y: number, z: number, v: number): void {
    if (field === 'temp') {
      if (v === 0) this.state.temp.delete(spotKey(x, y, z));
      else this.state.temp.set(spotKey(x, y, z), v);
      return;
    }
    if (z === GROUND_Z) {
      switch (field) {
        case 'fuel': this.tiles.setFuel(x, y, v); return;
        case 'wear':
          if (v <= 0) this.state.tileWear.delete(packKey(x, y));
          else this.state.tileWear.set(packKey(x, y), v);
          return;
        default:
          this.tiles.setShown(field, x, y, v);
          // A tile stays damp while any film on it can still dry.
          if (!FILMS.includes(field)) return;
          if (FILMS.some((f) => this.tiles.stored(f, x, y) > 0)) this.state.damp.add(packKey(x, y));
          else this.state.damp.delete(packKey(x, y));
          return;
      }
    }
    switch (field) {
      case 'fuel': {
        const inf = this.info(x, y, z);
        if (inf) this.vol.cellSet('spent', x, y, z, inf.fuel - v);
        return;
      }
      case 'wear':
        this.vol.cellSet('wear', x, y, z, v);
        return;
      case SEASON_STATE: {
        const lies = this.seasonLies(x, y, z);
        this.vol.cellSet(field, x, y, z, Math.max(0, v - lies));
        if (lies > 0) this.vol.cellSet('bared', x, y, z, Math.max(0, lies - v));
        return;
      }
      default:
        this.vol.cellSet(field, x, y, z, v);
    }
  }

  setKind(x: number, y: number, z: number, kind: TileKind): void {
    if (z === GROUND_Z) {
      this.tiles.setKind(x, y, kind);
      return;
    }
    const shape = this.vol.shapeAt(x, y, z);
    if (shape === 0) return;
    const to = TILES[kind];
    if (to && (to.shape === 'block' || to.shape === 'door')) {
      this.vol.set(x, y, z, shape, kind);
      this.set('fuel', x, y, z, to.fuel);
      return;
    }
    // It is gone. What it left behind lies where it stood, if it stood on the ground.
    this.vol.set(x, y, z, 0, 0);
    if (to && z === Math.floor(this.tiles.ground(x + 0.5, y + 0.5)) && !this.tiles.info(x, y).liquid) this.tiles.setKind(x, y, kind);
  }

  shapeAt(x: number, y: number, z: number): number {
    return z === GROUND_Z ? 0 : this.vol.shapeAt(x, y, z);
  }

  restore(x: number, y: number, z: number, shape: number, kind: TileKind): void {
    if (z === GROUND_Z) this.tiles.setKind(x, y, kind);
    else if (shape !== 0) {
      this.vol.set(x, y, z, shape, kind);
      this.set('fuel', x, y, z, TILES[kind]?.fuel ?? 0);
    }
    this.set('soot', x, y, z, 0);
    this.set('wear', x, y, z, 0);
  }

  exposed(x: number, y: number, z: number): boolean {
    return z === GROUND_Z ? this.vol.openSky(x, y, this.tiles.ground(x + 0.5, y + 0.5)) : this.vol.openSky(x, y, z + 1);
  }

  wetness(x: number, y: number, z: number): number {
    return this.get('wet', x, y, z) + this.get('frost', x, y, z) + this.get('snow', x, y, z) + (this.exposed(x, y, z) ? (z === GROUND_Z && washed({ state: this.state, tiles: this.tiles, content: CONTENT }, x + 0.5, y + 0.5) ? 1 : soakAt(this.state.weather, x, y)) * 255 : 0);
  }

  forNeighbours(x: number, y: number, z: number, fn: (x: number, y: number, z: number, weight: number) => void): void {
    const vol = this.vol;
    const hasCells = vol.bricks.size > 0;
    if (z === GROUND_Z) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          fn(x + dx, y + dy, GROUND_Z, 1);
        }
      }
      if (hasCells) {
        // Flames lick the walls and floors standing on the ground here and next door.
        const gz = Math.floor(this.tiles.ground(x + 0.5, y + 0.5));
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            for (let dz = 0; dz <= 2; dz++) {
              if (vol.shapeAt(x + dx, y + dy, gz + dz) !== 0) fn(x + dx, y + dy, gz + dz, dz === 2 ? 0.5 : 0.9);
            }
          }
        }
      }
      return;
    }
    for (let dz = -1; dz <= 1; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const n = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
          if (n === 0 || n === 3) continue;
          if (vol.shapeAt(x + dx, y + dy, z + dz) === 0) continue;
          // Fire climbs; it creeps down reluctantly; along an edge it is weaker than across a face.
          const base = dz > 0 ? 1.5 : dz < 0 ? 0.4 : 1;
          fn(x + dx, y + dy, z + dz, n === 1 ? base : base * 0.5);
        }
      }
    }
    // A cell at ground level shares fire with the ground tiles around its foot.
    const gz = Math.floor(this.tiles.ground(x + 0.5, y + 0.5));
    if (z === gz || z === gz - 1) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (z === gz || (dx === 0 && dy === 0)) fn(x + dx, y + dy, GROUND_Z, 0.8);
    }
  }

  clearLine(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    return this.reach(ax, ay, az, bx, by, bz) >= 1;
  }

  reach(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    // The water's face hides what is under it from anyone above, not what is over it from something below.
    const under = this.tiles.info(ax, ay).level && az < this.tiles.waterLevel(ax, ay);
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) / 0.5);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const z = az + (bz - az) * t;
      if (z < (under && this.tiles.info(x, y).level ? this.tiles.ground(x, y) : this.tiles.surface(x, y))) return t;
      if (this.tiles.blocked(x, y) && z < this.tiles.ground(x, y) + 2) return t;
      if (this.vol.solidBetween(x, y, z - 0.01, z + 0.01)) return t;
      // A shut leaf is thinner than a stride: the cell it closes counts, or sight slips by it.
      const c = this.vol.cellOf(x, y, z);
      if ((this.vol.shapeAt(c.x, c.y, c.z) & 63) === LEAF) return t;
    }
    return 1;
  }

  muffle(ax: number, ay: number, az: number, bx: number, by: number, bz: number, through: (stuff: TileInfo | null) => number, least: number): number {
    // Each wall, door or tile of ground crossed counts once, however thin its shape (a door leaf is a few fingers thick).
    const STEP = 0.25;
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) / STEP);
    let k = 1;
    let last = NaN;
    for (let i = 1; i < steps && k >= least; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const z = az + (bz - az) * t;
      if (z < this.tiles.surface(x, y) || (this.tiles.blocked(x, y) && z < this.tiles.ground(x, y) + 2)) {
        const key = packKey(Math.floor(x), Math.floor(y));
        if (key !== last) k *= through(this.tiles.info(x, y));
        last = key;
        continue;
      }
      const c = this.vol.cellOf(x, y, z);
      const key = spotKey(c.x, c.y, c.z);
      if (key === last) continue;
      const inf = this.info(c.x, c.y, c.z);
      if (!inf || !(this.vol.solidBetween(x, y, z - 0.01, z + 0.01) || (inf.shape === 'door' && this.doorOpen(c.x, c.y, c.z) === false))) continue;
      k *= through(inf);
      last = key;
    }
    return k;
  }

  place(x: number, y: number, z: number): { x: number; y: number; z: number } {
    return z === GROUND_Z ? { x: x + 0.5, y: y + 0.5, z: this.tiles.ground(x + 0.5, y + 0.5) } : this.vol.placeOf(x, y, z);
  }

  cellAt(x: number, y: number, z: number): { x: number; y: number; z: number } | null {
    if (this.vol.bricks.size === 0) return null;
    if (!this.vol.solidBetween(x, y, z - 0.01, z + 0.01)) return null;
    return this.vol.cellOf(x, y, z);
  }

  burning(): number[] {
    const out: number[] = [];
    for (const k of this.state.burning) {
      const t = unpackKey(k);
      out.push(spotKey(t.x, t.y, GROUND_Z));
    }
    for (const k of this.vol.burningCells) out.push(k);
    return out;
  }

  damp(of?: (x: number, y: number) => boolean): number[] {
    const out: number[] = [];
    for (const k of this.state.damp) {
      const t = unpackKey(k);
      if (of && !of(t.x, t.y)) continue;
      out.push(spotKey(t.x, t.y, GROUND_Z));
    }
    for (const k of this.vol.dampCells) {
      if (of) {
        const t = unpackSpot(k);
        if (!of(t.x, t.y)) continue;
      }
      out.push(k);
    }
    return out;
  }

  warm(): number[] {
    return [...this.state.temp.keys()];
  }

  worn(): number[] {
    const out: number[] = [];
    for (const k of this.state.tileWear.keys()) {
      const t = unpackKey(k);
      out.push(spotKey(t.x, t.y, GROUND_Z));
    }
    for (const k of this.vol.wornCells) out.push(k);
    return out;
  }

  count(): { burning: number; damp: number } {
    return { burning: this.state.burning.size + this.vol.burningCells.size, damp: this.state.damp.size + this.vol.dampCells.size };
  }
}
