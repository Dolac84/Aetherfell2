import type { BiomeId, RGB } from '../../types';
import { CONTENT } from '../../content';
import { TILES } from '../../content/tiles';
import { SURFACES } from '../../content/surfaces';
import { turnRow } from '../../content/yearClock';
import { surfaceTexture } from '../materials';
import { ArtBank, assemble } from '../entities/assembler';
import { artColours } from '../entities/artGrow';
import { codeColour } from '../spriteInk';


/** How a biome looks from far away, worked out once from its data. */
export interface BiomeLook {
  far: RGB;
  tree: RGB;
  canopy: number;
  bareSlopes: boolean;
  water: boolean;
  /** Rows of the year's picture its ground and its trees turn by (0: never). */
  turn: number;
  treeTurn: number;
}

export function key(level: number, bx: number, by: number): number {
  return (level * 65536 + (bx + 32768)) * 65536 + (by + 32768);
}

export function unpackRGB(c: number): RGB {
  return [c & 255, (c >>> 8) & 255, (c >>> 16) & 255];
}

/**
 * A tile's look from far: its picture's average as drawn near (several individuals' colours, painted shade), over its
 * floor by how much of a square metre the picture covers (a tree or boulder hides it, flowers barely tint it).
 */
function pictureColour(id: string, floor: RGB): RGB | null {
  const def = CONTENT.art[id];
  if (!def) return null;
  const sp = new ArtBank(assemble(id, def, 0), 1).sprite('idle', 0, 2);
  let r = 0, g = 0, b = 0, n = 0;
  for (let seed = 0; seed < 8; seed++) {
    const cols = artColours(def, seed * 977 + 13);
    for (let i = 0; i < sp.px.length; i++) {
      let c = sp.px[i] ?? 0;
      if (c >>> 24 < 128) continue;
      if (sp.code?.[i]) c = codeColour(sp.code[i] ?? 0, cols);
      r += c & 255;
      g += (c >>> 8) & 255;
      b += (c >>> 16) & 255;
      n++;
    }
  }
  if (!n) return null;
  const ppm = sp.w / sp.worldW;
  const cover = Math.min(1, n / 8 / (ppm * ppm));
  return [floor[0] + (r / n - floor[0]) * cover, floor[1] + (g / n - floor[1]) * cover, floor[2] + (b / n - floor[2]) * cover];
}

/** Far colour of every tile code: its picture's average (trees, rocks), else its own `far`, else its floor surface's average. */
export let farTable: Float32Array | null = null;
export function farColours(): Float32Array {
  if (farTable) return farTable;
  const t = new Float32Array(256 * 3).fill(100);
  for (const info of Object.values(TILES)) {
    const floor = unpackRGB(surfaceTexture(info.floor).avg);
    const c = (info.sprite ? pictureColour(info.sprite, floor) : null) ?? info.far ?? floor;
    t[info.code * 3] = c[0];
    t[info.code * 3 + 1] = c[1];
    t[info.code * 3 + 2] = c[2];
  }
  farTable = t;
  return t;
}

export const looks = new Map<BiomeId, BiomeLook>();
export function biomeLook(id: BiomeId): BiomeLook {
  const hit = looks.get(id);
  if (hit) return hit;
  const def = CONTENT.biomes[id];
  const groundCode = def ? (CONTENT.tileIds[def.ground] ?? 0) : 0;
  const far = farColours();
  const tileRGB = (code: number): RGB => [far[code * 3] ?? 100, far[code * 3 + 1] ?? 100, far[code * 3 + 2] ?? 100];
  const treeCode = def?.trees ? (CONTENT.tileIds[def.trees.tile] ?? 0) : -1;
  const look: BiomeLook = {
    far: def?.far ?? tileRGB(groundCode),
    tree: treeCode >= 0 ? tileRGB(treeCode) : [40, 74, 34],
    canopy: def?.canopy ?? 60,
    bareSlopes: def?.bareSlopes ?? true,
    water: TILES[groundCode]?.liquid ?? false,
    turn: turnRow(SURFACES[TILES[groundCode]?.floor ?? '']?.turn),
    treeTurn: turnRow(Object.values(CONTENT.art[TILES[treeCode]?.sprite ?? '']?.turns ?? {})[0]),
  };
  looks.set(id, look);
  return look;
}
