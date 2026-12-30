// How your first-person hand and arm are lit and coloured: the light on them, and the colour and texture at each point of the arm
import type { Surface as Texture } from '../../types';
import type { Solid } from './artGrow';
import type { ArmLook } from './viewArm';
import { INK, inked, plainRow } from '../spriteInk';
import { growOn, spot, type Grown } from './grown';

export const ARM = 1;
export const BAR = 9;

export const AMB = 0.42;
export const DIF = 0.72;

/** How bright a material's light is (`lambert`): iron keeps a hard highlight, skin and leather a soft one. */
export function litAs(tex: Texture, lambert: number): number {
  const s2 = lambert * lambert;
  if (tex === 'metal') return AMB * 0.7 + DIF * 0.6 * lambert + 0.9 * (Math.max(0, lambert - 0.72) / 0.28) ** 2;
  return AMB + DIF * lambert + (tex === 'cloth' ? 0 : 0.14 * s2 * s2 * s2 * s2 * s2);
}

const UPRIGHT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const parts = new Map<string, Grown>();
let lastPart: { id: number; tex: Texture; ppm: number; g: Grown } | null = null;
let lastRow: { c: number; tex: Texture; row: Uint32Array } | null = null;
/** The material `tex` grown on one part of your hand or arm (`id`; half-sizes `size` m), at `ppm` cells a metre: fixed to the part, however it turns. */
export function skinOf(id: number, tex: Texture, size: readonly number[], ppm: number): Grown {
  if (lastPart?.id === id && lastPart.tex === tex && lastPart.ppm === ppm) return lastPart.g;
  const key = `${id},${tex},${ppm.toFixed(1)}`;
  let g = parts.get(key);
  if (!g) {
    if (parts.size > 200) parts.clear();
    // Well off the ground, so no mud splashes up it.
    g = growOn({ shape: 'ball', c: [id * 0.31, 1, 0], a: UPRIGHT, size: [size[0] as number, size[1] as number, size[2] as number], color: 0, region: 0, tone: 1, surface: tex, joint: -1 } as Solid, ppm, 1);
    parts.set(key, g);
  }
  lastPart = { id, tex, ppm, g };
  return g;
}

/** Colour `c` as its material shows at the point `grain` last looked at. */
export const worked = (c: number, tex: Texture): number => {
  if (lastRow?.c !== c || lastRow.tex !== tex) lastRow = { c, tex, row: plainRow(c, tex) };
  const row = lastRow.row;
  return inked(row[1] ?? c, row[1 + INK.regions] ?? c, row[1 + INK.regions * 2] ?? 0xff000000, 1, spot.patch, spot.grime);
};

/** Colour (packed) and texture of the arm at `along` (0 wrist .. 1 elbow, more past it), `across` (-1..1 over its face). */
const mat: { c: number; tex: Texture } = { c: 0, tex: 'cloth' };
const is = (c: number, tex: Texture): { c: number; tex: Texture } => {
  mat.c = c;
  mat.tex = tex;
  return mat;
};
/** Is there blood on this spot of the arm or hand: runs and clots, thickest at the hand (`along` 0) and thinning up the arm. */
export function bloodyAt(blood: number, along: number, across: number): boolean {
  const a = along * 9;
  const c = across * 3.5;
  const n = 0.5 + 0.22 * Math.sin(a * 1.7 + c * 2.3) + 0.18 * Math.sin(a * 0.9 - c * 4.1 + 1.3) + 0.1 * Math.sin(a * 5.3 + c * 7.7);
  return n < blood * (0.85 - 0.45 * Math.min(1, Math.max(0, along)));
}
export const BLOOD = 0xff141a6e;

export function armAt(look: ArmLook, along: number, across: number, cuff: number): { c: number; tex: Texture } {
  const piece = look.piece;
  if (!piece) return along < cuff ? is(look.glove, look.gloveTex) : is(look.sleeve, 'cloth');
  if (along <= 1) {
    // The piece's own parts in its shell's units (bands round it, plates and studs on its face), as on a body.
    const y = -1 + 2 * along;
    for (let i = piece.details.length - 1; i >= 0; i--) {
      const q = piece.details[i];
      if (!q?.at) continue;
      const sy = typeof q.size[1] === 'number' ? q.size[1] : (q.size[1][0] + q.size[1][1]) / 2;
      const sz = typeof q.size[2] === 'number' ? q.size[2] : (q.size[2][0] + q.size[2][1]) / 2;
      const dy = (y - q.at[1]) / Math.max(0.02, sy);
      const hit = q.shape === 'drum' ? Math.abs(dy) < 1 : q.at[0] > 0.5 && dy * dy + ((across - q.at[2]) / Math.max(0.05, sz)) ** 2 < 1;
      if (hit) return is(q.color.startsWith('#') ? 0xff141210 : piece.colour(q.color), q.color === 'trim' ? 'metal' : q.color === 'rune' ? 'glow' : piece.surface);
    }
  }
  return is(piece.colour('shell'), piece.surface);
}
