// How your first-person hand and arm are lit and coloured: the light on them, and the colour and texture at each point of the arm
import type { Surface as Texture } from '../../types';
import type { ArmLook } from './viewArm';

export const ARM = 1;
export const BAR = 9;

export const AMB = 0.42;
export const DIF = 0.72;

/** How bright a texture is at a point: its weave, grain or shine on top of the light (`n·l`, `spec` its highlight). */
export function textured(tex: Texture, lambert: number, spec: number, along: number, across: number, x: number, y: number): number {
  const grain = (((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 8) & 255) / 255;
  if (tex === 'metal') return AMB * 0.7 + DIF * 0.6 * lambert + 0.9 * Math.max(0, (spec - 0.72) / 0.28) * Math.max(0, (spec - 0.72) / 0.28) + (grain - 0.5) * 0.05;
  if (tex === 'cloth') return (AMB + DIF * lambert) * (frac(along * 7 + across * 0.7) < 0.14 ? 0.78 : 1);
  if (tex === 'skin' || tex === 'scales') {
    const s2 = spec * spec;
    const s4 = s2 * s2;
    // No grain: banded into flat tones, grain would only speckle the edges between them.
    return AMB + DIF * lambert + 0.14 * s4 * s4 * s2;
  }
  return AMB + DIF * lambert;
}
const frac = (v: number): number => v - Math.floor(v);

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
