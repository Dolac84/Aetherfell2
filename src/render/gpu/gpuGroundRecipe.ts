// Every surface as numbers the graphics card lays it out from (the ground: gpuGroundShader; walls and all 3D cells: gpuSheets): colour, bumps, layers, patches, blades, laid stones
import { SURFACE_DRIFT, SURFACE_RELIEF, SURFACES } from '../../content/surfaces';
import { TILES } from '../../content/tiles';
import type { SurfaceDef, SurfaceLayer } from '../../types';
import type { GroundLook, GroundPatch } from '../../types/ground';
import type { SurfaceRelief } from '../../types/tiles';
import { TEX } from '../materials';

type V4 = [number, number, number, number];

/** Rows of the recipe picture (a column per tile code): what each holds is in `recipe` below. */
export const RECIPE = { patches: 4, layers: 5, patchAt: 9, patchSalt: 80, layerAt: 21, topAt: 36, rows: 37 } as const;
const R = RECIPE;
/** Layer kinds, as the shader's switch knows them. */
const KIND: Record<SurfaceLayer['kind'], number> = { grain: 1, noise: 2, speckle: 3, waves: 4, lines: 5, bricks: 6, boards: 7, rings: 8, patches: 9, frame: 10 };
const STYLE = { coursed: 0, scattered: 1, mixed: 2, stacked: 3 } as const;
const ON = { all: 0, joints: 1, stones: 2 } as const;

const rgb = (a: number | readonly number[]): [number, number, number] => (typeof a === 'number' ? [a / 255, a / 255, a / 255] : [(a[0] ?? 0) / 255, (a[1] ?? 0) / 255, (a[2] ?? 0) / 255]);
/** A wave's turn per texel, whole waves to the metre as the walls' pictures have them. */
const waves = (freq: number): number => Math.round((freq * TEX) / (2 * Math.PI));

/** How high the land's soft noise (sum of three octaves, near enough a bell curve) must stand to cover `share` of the ground. */
export function patchLevel(share: number): number {
  const p = Math.min(0.98, Math.max(0.02, share));
  const t = Math.sqrt(-2 * Math.log(Math.min(p, 1 - p)));
  const z = t - (2.30753 + 0.27061 * t) / (1 + 0.99229 * t + 0.04481 * t * t);
  return 0.5 + 0.118 * (p < 0.5 ? z : -z);
}

/** A ground that names no look of its own still differs over the land, by its own colour. */
export function lookOf(def: SurfaceDef): GroundLook {
  const shade = (k: number): [number, number, number] => [def.base[0] * k, def.base[1] * k, def.base[2] * k];
  return { patches: [{ size: 2.6, share: 0.3, soft: 0.12, colour: shade(1.08), keep: 1 }, { size: 4.3, share: 0.26, soft: 0.14, colour: shade(0.91), keep: 1 }], ...def.ground };
}

/** `fleck`: how high a patch stands that does not say; `whole`: its boards are held by straps, so those are studded and the boards have no end joints. */
function layer(l: SurfaceLayer, fleck: number, whole: boolean): V4[] {
  const k = KIND[l.kind];
  const turn = l.turn ?? 0;
  switch (l.kind) {
    case 'grain': return [[k, l.salt, 0, 0], [...rgb(l.amount), 0], [0, 0, 0, turn]];
    case 'noise': return [[k, l.salt, TEX / l.cells, 0], [...rgb(l.amount), 0], [0, 0, 0, turn]];
    case 'speckle': return [[k, l.salt, l.chance, 0], [...rgb(l.add), 0], [0, 0, 0, turn]];
    case 'waves': return [[k, l.warp?.salt ?? 1, waves(l.freq), waves(l.tilt ?? 0)], [...rgb(l.amount), l.line ?? -1], [TEX / (l.warp?.cells ?? 4), l.warp?.amount ?? 0, 0, turn]];
    case 'lines': {
      const at = l.at ?? [0];
      return [[k, l.axis === 'x' ? 0 : 1, l.period, at.reduce((m, i) => m | (1 << i), 0)], [...rgb(l.set ?? l.add ?? 0), l.set ? 1 : 0], [(l.stand ?? 0) / 100, whole ? 1 : 0, 0, turn]];
    }
    case 'bricks': return [[k, l.salt, l.w, l.h], [...rgb(l.mortar), l.vary / 255], [(l.lap ?? 0) / 100, 0, 0, turn]];
    case 'boards': return [[k, l.size, l.dir === 'vertical' ? 1 : 0, l.joint?.every ?? 0], [...rgb(l.seam), 0], [(l.lap ?? 0) / 100, whole ? 1 : 0, 0, turn]];
    case 'rings': return [[k, l.salt, l.board, l.warp.amount], [...rgb(l.amount), 0], [0, 0, 0, turn]];
    case 'patches': return [[k, l.salt, TEX / l.cells, l.above], [...rgb(l.colour), (l.rise ?? fleck) / 100], [...rgb(typeof l.keep === 'number' || l.keep === undefined ? (l.keep ?? 0) * 255 : l.keep.map((v) => v * 255)), turn]];
    case 'frame': return [[k, l.salt, l.beam, l.brace], [...rgb(l.colour), 0], [l.stand / 100, 0, 0, turn]];
  }
}

/** The last number of its first row: where it may lie (ON), and 4 more where nothing grows on it. Its noise is `patchSalt` and three on for each patch before it. */
function patch(p: GroundPatch): V4[] {
  return [[p.size, patchLevel(p.share), p.soft, ON[p.on ?? 'all'] + (p.bare ? 4 : 0)], [...rgb(p.colour), p.keep ?? 0.6], [(p.rise ?? 0) / 100, 0, 0, 0]];
}

/** How far a ground's lights and darks lie apart (share of its own light), for the ground past the painted map. */
function mottle(def: SurfaceDef, drift: number): number {
  const light = (c: readonly number[]): number => ((c[0] ?? 0) + (c[1] ?? 0) + (c[2] ?? 0)) / 3;
  const spread = def.layers.reduce((m, l) => m + ('amount' in l && l.amount !== undefined ? light(rgb(l.amount)) : l.kind === 'bricks' ? l.vary / 255 + 0.1 : 0), 0);
  return Math.min(0.7, spread / Math.max(0.1, light(rgb(def.base))) + drift);
}

/** How high (cm) a surface's highest texels stand over its own middle: about what its layers add up to. */
function top(def: SurfaceDef, r: Required<SurfaceRelief>, blades: number): number {
  const of = (l: SurfaceLayer): number => {
    switch (l.kind) {
      case 'grain': return r.rough * 0.45;
      case 'noise': case 'waves': return ('line' in l && l.line !== undefined) ? 0 : r.rough * 0.35;
      case 'speckle': return Math.max(...rgb(l.add)) > 0 ? r.fleck : 0;
      case 'bricks': return r.rough * 0.4 + r.round + (l.lap ?? 0);
      case 'boards': return r.rough * 0.15 + r.round + (l.lap ?? 0);
      case 'patches': return Math.max(0, l.rise ?? r.fleck);
      case 'lines': return Math.max(0, l.stand ?? 0);
      case 'frame': return l.stand;
      case 'rings': return 0;
    }
  };
  const covers = (l: SurfaceLayer): boolean => l.kind === 'frame' || (l.kind === 'lines' && (l.stand ?? 0) > 0); // these lie over the rest, not on top of its bumps
  const sum = def.layers.filter((l) => !covers(l)).reduce((m, l) => m + of(l), blades * 1.1);
  return Math.max(sum, ...def.layers.filter(covers).map((l) => of(l) + 0.2));
}

/** One tile's column: `roots` is how far its own tree's roots run (m). */
export function recipe(def: SurfaceDef, roots: number, liquid: boolean, reach: number): V4[] {
  const r = { ...SURFACE_RELIEF, ...def.relief };
  const d = { ...SURFACE_DRIFT, ...def.drift };
  const g = lookOf(def);
  const strapped = def.layers.some((l) => l.kind === 'lines' && l.set !== undefined) && def.layers.some((l) => l.kind === 'boards');
  const laid = def.layers.some((l) => l.kind === 'bricks' || l.kind === 'boards' || l.kind === 'frame');
  const b = g.blades;
  const w = g.ripples;
  const out: V4[] = [
    [...rgb(def.base), Math.min(R.layers, def.layers.length)],
    [r.rough / 100, r.seam / 100, r.fleck / 100, r.round / 100],
    [(d.hue * Math.PI) / 180, d.sat, d.light, def.turn ? 1 : 0],
    [r.stones, r.roots, roots / reach, liquid ? 2 : laid ? 1 : 0],
    [STYLE[g.lay?.style ?? 'coursed'], g.lay?.size ?? 7, g.lay?.jitter ?? 0, g.lay?.missing ?? 0],
    [(g.lay?.sunk ?? 0) / 100, b ? b.tall / 100 : 0, b?.loose ?? 0, Math.min(R.patches, g.patches?.length ?? 0)],
    [...rgb(b?.tone ?? 0), b ? b.dense + Math.min(6, Math.round(b.long)) * 2 : 0],
    [w?.wave ?? 0, (w?.tall ?? 0) / 100, w ? patchLevel(w.share) : 1, b?.hang ? 1 : 0],
    [...rgb(w?.tone ?? 0), mottle(def, d.light)],
  ];
  (g.patches ?? []).slice(0, R.patches).forEach((p, i) => patch(p).forEach((v, j) => (out[R.patchAt + i * 3 + j] = v)));
  def.layers.slice(0, R.layers).forEach((l, i) => layer(l, r.fleck, strapped).forEach((v, j) => (out[R.layerAt + i * 3 + j] = v)));
  out[R.topAt] = [top(def, r, b?.tall ?? 0) / 100, 0, 0, 0];
  return Array.from({ length: R.rows }, (_, i) => out[i] ?? [0, 0, 0, 0]);
}

/** All of them, 256 across and `RECIPE.rows` down (RGBA32F); a code with no tile is grass. */
export function recipes(reach: number): Float32Array {
  const px = new Float32Array(256 * R.rows * 4);
  for (let code = 0; code < 256; code++) {
    const t = TILES[code];
    const def = SURFACES[t?.floor ?? 'grass'] as SurfaceDef;
    recipe(def, t?.roots ?? 0, !!t?.liquid, reach).forEach((v, row) => px.set(v, (row * 256 + code) * 4));
  }
  return px;
}
