// Building pieces drawn as the very shape they lay (content/shapeTable.ts) in its tile's stuff: a stair looks like a stair, a ridge like a ridge
import type { ArtDef, ArtId, ArtPart, RecipeDef, Surface, TileInfo } from '../types';
import { insideShape, shapeId } from './shapes';
import { tileCode } from './tiles';

/** Cuts of a cell the shape is read at, across and up. */
const N = 8;
const SURFACE: Readonly<Record<string, Surface>> = { wood: 'wood', stone: 'stone', earth: 'stone', clay: 'stone', grass: 'thatch', plant: 'thatch' };
const hex = (rgb: readonly number[], k: number): string => `#${rgb.map((v) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, '0')).join('')}`;

/** Runs of the shape along x, each a box; runs alike in the row above are one taller box. */
function boxesOf(byte: number, tall: number): ArtPart[] {
  const parts: ArtPart[] = [];
  for (let k = 0; k < N; k++) {
    let open = new Map<string, { a: number; b: number; from: number }>();
    for (let j = 0; j <= N * tall; j++) {
      const now = new Map<string, { a: number; b: number; from: number }>();
      let a = -1;
      for (let i = 0; i <= N; i++) {
        const full = i < N && j < N * tall && (byte === 0 || insideShape(byte, (i + 0.5) / N, (k + 0.5) / N, ((j + 0.5) / N) % 1));
        if (full && a < 0) a = i;
        else if (!full && a >= 0) {
          const key = `${a},${i}`;
          now.set(key, open.get(key) ?? { a, b: i, from: j });
          a = -1;
        }
      }
      for (const [key, r] of open) {
        if (now.has(key)) continue;
        parts.push({ shape: 'box', at: [(r.a + r.b) / 2 / N - 0.5, (r.from + j) / 2 / N, (k + 0.5) / N - 0.5], size: [(r.b - r.a) / 2 / N, (j - r.from) / 2 / N, 0.5 / N], color: 'stuff' });
      }
      open = now;
    }
  }
  return parts;
}

export const pieceForm = (recipe: string): string => `@piece.${recipe}`;

/** `piece.<recipe>` for each recipe that lays a cell or paves. */
export function pieceArt(recipes: Readonly<Record<string, RecipeDef>>, tiles: Readonly<Record<number, TileInfo>>): Record<ArtId, ArtDef> {
  const out: Record<ArtId, ArtDef> = {};
  for (const [id, r] of Object.entries(recipes)) {
    const tile = r.makes.tile ? tiles[tileCode(r.makes.tile)] : undefined;
    if (!tile) continue;
    const surface = SURFACE[tile.material] ?? 'stone';
    const flags = [-0.26, 0.26].flatMap((x) => [-0.26, 0.26].map((z): ArtPart => ({ shape: 'box', at: [x, 0.07, z], size: [0.235, 0.07, 0.235], color: 'stuff' })));
    const parts = r.makes.ground ? flags : boxesOf(r.makes.shape ? shapeId(r.makes.shape) : 0, r.makes.tall ?? 1);
    out[pieceForm(id).slice(1)] = { ppm: 20, variants: 1, colors: { stuff: [hex(tile.far ?? [150, 120, 90], 1.25)] }, parts: parts.map((p) => ({ ...p, surface })) };
  }
  return out;
}
