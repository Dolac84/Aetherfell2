// Where the air is bent this frame: heat over the nearest big fires and the rings blasts throw out (content/airWarps.ts), for the post pass
import { type AirRingDef, type ReadonlyTiles, type SimEvent, type SimState, unpackKey, unpackSpot } from '../../types';
import { CONTENT, spellFor, thingDef } from '../../content';
import { AIR_WARPS } from '../../content/airWarps';
import { thingsNear } from '../../nearby';

/** Floats per warp: x y z, reach (m: a ring's widest, heat's half width), kind (0 ring, 1 heat), bend (px), age 0..1 (rings), height (m: heat's column). */
export const WARP_STRIDE = 8;

interface Ring {
  x: number;
  y: number;
  z: number;
  size: number;
  at: number;
  row: AirRingDef;
}

interface Heat {
  x: number;
  y: number;
  z: number;
  d: number;
}

export class AirWarps {
  readonly data = new Float32Array(AIR_WARPS.most * WARP_STRIDE);
  count = 0;
  private readonly rings: Ring[] = [];
  private readonly heats: Heat[] = [];
  private readonly rows = new Map<string, AirRingDef[]>();

  constructor() {
    for (const r of AIR_WARPS.rings) this.rows.set(r.from, [...(this.rows.get(r.from) ?? []), r]);
  }

  onEvent(e: SimEvent, state: SimState, time: number): void {
    const rows = this.rows.get(e.type);
    if (!rows) return;
    const ev = e as unknown as Record<string, unknown>;
    const num = (k: string): number | undefined => (typeof ev[k] === 'number' ? (ev[k] as number) : undefined);
    const ent = num('entity');
    const who = ent !== undefined ? state.entities.get(ent) : undefined;
    const x = num('tx') ?? num('x') ?? who?.pos.x;
    const y = num('ty') ?? num('y') ?? who?.pos.y;
    if (x === undefined || y === undefined) return;
    const spell = typeof ev.spell === 'string' ? spellFor(CONTENT, ev.spell) : null;
    for (const row of rows) {
      if (row.over && (num(row.over.field) ?? 0) < row.over.at) continue;
      const z = (num('tz') ?? num('z') ?? who?.z ?? NaN) + (row.height ?? 0);
      const size = row.size * (e.type === 'spellBurst' && spell ? Math.max(1, spell.burst.radius) : 1);
      this.rings.push({ x, y, z, size, at: time, row });
      if (this.rings.length > AIR_WARPS.most) this.rings.shift();
    }
  }

  /** Gathers this frame's warps: live rings first, then heat over the nearest big fires. */
  collect(state: SimState, tiles: ReadonlyTiles, camX: number, camY: number, time: number): void {
    this.count = 0;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      const age = (time - r.at) / r.row.last;
      if (age >= 1 || age < 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const z = Number.isNaN(r.z) ? tiles.ground(r.x, r.y) + (r.row.height ?? 0) : r.z;
      // Eased out: it leaps out, then slows as it fades.
      this.put(r.x, r.y, z, r.size, 0, r.row.bend * (1 - age), 1 - (1 - age) * (1 - age), 0);
    }
    const H = AIR_WARPS.heat;
    const reach2 = H.reach * H.reach;
    const hs = this.heats;
    hs.length = 0;
    const add = (x: number, y: number, z: number): void => {
      const d = (x - camX) ** 2 + (y - camY) ** 2;
      if (d < reach2) hs.push({ x, y, z, d });
    };
    for (const key of state.burning) {
      const { x, y } = unpackKey(key);
      if ((x - camX) ** 2 + (y - camY) ** 2 < reach2) add(x + 0.5, y + 0.5, Math.max(0, tiles.ground(x + 0.5, y + 0.5)) + 0.4);
    }
    for (const key of state.volume.burningCells) {
      const c = unpackSpot(key);
      const p = state.volume.placeOf(c.x, c.y, c.z);
      add(p.x, p.y, p.z);
    }
    for (const e of thingsNear(state, camX, camY, H.reach)) {
      if (e.dead || (e.pos.x - camX) ** 2 + (e.pos.y - camY) ** 2 > reach2) continue;
      const d = thingDef(CONTENT, e.def);
      // The same big flames that throw flame motes (campfires, hearths, braziers), not a torch.
      if (d.light && d.light.flame !== false && !d.body.ghost && d.body.radius > 0.3) add(e.pos.x, e.pos.y, e.z + d.body.height * 0.3 + 0.3);
    }
    if (hs.length > H.most) hs.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(H.most, hs.length); i++) {
      const h = hs[i]!;
      this.put(h.x, h.y, h.z, H.width, 1, H.bend, 0, H.tall);
    }
  }

  private put(x: number, y: number, z: number, reach: number, kind: number, bend: number, age: number, tall: number): void {
    if (this.count >= AIR_WARPS.most) return;
    const d = this.data;
    const o = this.count++ * WARP_STRIDE;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = reach;
    d[o + 4] = kind;
    d[o + 5] = bend;
    d[o + 6] = age;
    d[o + 7] = tall;
  }
}
