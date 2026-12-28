// How far each corner of the land's grid lies from an open shore, worked out as the grid is filled: the surf's shader (gpuSurf.ts) reads it from the height map
import { CONTENT } from '../../content';
import { ease } from '../../types';

/** Codes start here in the height map's third channel; below it, that channel is how high buildings stand. */
export const SHORE_CODE = 64;
const FAR = 60;

let size = 0;
let dist = new Float32Array(0);
let sum = new Int32Array(0);
let kind = new Uint8Array(0);

/**
 * `h` (4 floats a corner: height first) and `rgba` (alpha 255: the cell is water) of a `V` x `V` grid of `cs` m cells. Writes
 * into `h`'s third value: over the sea SHORE_CODE + metres off the shore in 64ths + how open it lies (the fraction), the same
 * below 0 for the land beside it (`land`: only where the ground is drawn near). False, at once, where there is no sea.
 */
export function shoreField(h: Float32Array, rgba: Uint32Array, V: number, cs: number, land: boolean): boolean {
  const n = V * V;
  if (size !== V) (size = V), (dist = new Float32Array(n)), (sum = new Int32Array((V + 1) * (V + 1))), (kind = new Uint8Array(n));
  let sea = 0;
  for (let j = 0, k = 0; j < V; j++) {
    let row = 0;
    for (let i = 0; i < V; i++, k++) {
      const on = (rgba[k] as number) >>> 24 === 255 && Math.abs(h[k * 4] as number) < 0.02 ? 1 : 0;
      kind[k] = on;
      row += on;
      sum[(j + 1) * (V + 1) + i + 1] = (sum[j * (V + 1) + i + 1] as number) + row;
    }
    sea += row;
  }
  if (!sea) return false;
  // Metres to the nearest corner that touches both, by the two-pass sweep.
  const D = dist;
  const [side, slant] = [cs, cs * 1.41];
  for (let j = 0, k = 0; j < V; j++) for (let i = 0; i < V; i++, k++) {
    const l = i ? 1 : 0;
    const u = j ? V : 0;
    const c = (kind[k] as number) + (kind[k - l] as number) + (kind[k - u] as number) + (kind[k - u - l] as number);
    let d = 0;
    if (c === 0 || c === 4) {
      d = FAR;
      let t: number;
      if (l && (t = (D[k - 1] as number) + side) < d) d = t;
      if (u && (t = (D[k - V] as number) + side) < d) d = t;
      if (l && u && (t = (D[k - V - 1] as number) + slant) < d) d = t;
      if (u && i < V - 1 && (t = (D[k - V + 1] as number) + slant) < d) d = t;
    }
    D[k] = d;
  }
  const S = CONTENT.rules.sea.surf;
  const r = Math.max(1, Math.round(S.around / cs));
  const W = V + 1;
  for (let j = V - 1, k = n - 1; j >= 0; j--) {
    const y0 = (j > r ? j - r : 0) * W;
    const y1 = (j + r < V ? j + r : V) * W;
    const v = j < V - 1;
    for (let i = V - 1; i >= 0; i--, k--) {
      let d = D[k] as number;
      let t: number;
      if (i < V - 1 && (t = (D[k + 1] as number) + side) < d) d = t;
      if (v && (t = (D[k + V] as number) + side) < d) d = t;
      if (v && i < V - 1 && (t = (D[k + V + 1] as number) + slant) < d) d = t;
      if (v && i && (t = (D[k + V - 1] as number) + slant) < d) d = t;
      D[k] = d;
      const wet = kind[k] === 1;
      if ((!wet && !land && d > 0) || (h[k * 4 + 2] as number) > 0) continue;
      let open = 0;
      if (d < S.reach) {
        const x0 = i > r ? i - r : 0;
        const x1 = i + r < V ? i + r : V;
        const seas = (sum[y1 + x1] as number) - (sum[y0 + x1] as number) - (sum[y1 + x0] as number) + (sum[y0 + x0] as number);
        open = ease(S.open[0], S.open[1], (seas * W) / ((x1 - x0) * (y1 - y0))) * 0.999;
      }
      const code = SHORE_CODE + Math.floor(d * 64) + open;
      h[k * 4 + 2] = wet || d === 0 ? code : -code;
    }
  }
  return true;
}
