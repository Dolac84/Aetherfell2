// Which surfaces have a sheet (gpuSheets.ts), and how each is cut up where it is drawn: into courses of stones, boards or storeys that take any other's place
import { SURFACES } from '../../content/surfaces';
import { TILES } from '../../content/tiles';
import type { SurfaceDef, SurfaceLayer } from '../../types';

/** The surface of every tile's floor and wall, once each: its place here is its layer in the sheets. */
export const SHEET_IDS: readonly string[] = [...new Set(['grass', ...Object.values(TILES).flatMap((t) => (t ? [t.floor, t.wall] : []))])];

/** `upright`: its courses run up and down; `bond`: every other one is half a stone along; `whole`: laid or built, so it keeps its edge where it meets another surface. */
export const CUT = { upright: 1, bond: 2, whole: 4 } as const;

/** `band`: texels across a course (0 = it has none), `unit`: how far one may slide along (whole stones; 1 = anywhere), both powers of two; `uneven` 0..1: how far courses wander. */
export interface SheetCut {
  readonly band: number;
  readonly unit: number;
  readonly flags: number;
  readonly uneven: number;
}

const most = (l: readonly SurfaceLayer[], axis: 'x' | 'y'): number => l.reduce((m, a) => (a.kind === 'lines' && a.axis === axis ? Math.max(m, a.period) : m), 0);

export function cutOf(def: SurfaceDef): SheetCut {
  const upright = most(def.layers, 'x');
  const across = most(def.layers, 'y');
  const lay = def.ground?.lay;
  const main = def.layers.find((l) => l.kind === 'frame' || l.kind === 'bricks' || l.kind === 'boards');
  if (main?.kind === 'frame') return { band: 32, unit: 32, flags: CUT.whole, uneven: 0 };
  if (main?.kind === 'boards') {
    const up = main.dir === 'vertical';
    return { band: main.size, unit: Math.max(1, up ? across : upright), flags: CUT.whole + (up ? CUT.upright : 0), uneven: 0 };
  }
  if (main?.kind === 'bricks') {
    if (lay?.style === 'scattered') return { band: 0, unit: 1, flags: CUT.whole, uneven: 0 };
    if (lay?.style === 'mixed') return { band: main.h * 2, unit: main.w, flags: CUT.whole, uneven: lay.jitter };
    return { band: main.h, unit: main.w, flags: CUT.whole + (lay?.style === 'stacked' ? 0 : CUT.bond), uneven: main.lap ? 0 : (lay?.jitter ?? 0) };
  }
  if (upright && !across) return { band: upright, unit: 1, flags: CUT.whole + CUT.upright, uneven: 0 };
  if (across) return { band: across, unit: Math.max(1, upright), flags: CUT.whole, uneven: 0 };
  return { band: 0, unit: 1, flags: 0, uneven: 0 };
}

/** As one texel of the surface atlas: layer, log2 of band and unit (4 bits each), flags, unevenness. */
export function cutTexel(id: string): [number, number, number, number] {
  const c = cutOf(SURFACES[id] as SurfaceDef);
  return [SHEET_IDS.indexOf(id), (c.band ? Math.log2(c.band) : 0) + Math.log2(c.unit) * 16, c.flags, Math.round(Math.min(1, c.uneven) * 255)];
}
