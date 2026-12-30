/**
 * Live ground cells for the GPU terrain's finest levels: the tile code (so a tile that burns out, floods or gets built on changes look at once)
 * and every matter state per cell (gpuStates layout). Refreshed every few frames; uploads only when something changed.
 */
import { CHUNK_SIZE } from '../../types';
import type { Chunk, ReadonlyTiles } from '../../types';
import { SHOWN_STATES } from '../../types';
import { MATTER_STATES } from '../../content/matterStates';
import { STATE_LAYERS } from './gpuStates';

export interface StateLevel {
  ox: number;
  oy: number;
  cs: number;
  st: Uint8Array;
  stTex: WebGLTexture;
  stDirty: boolean;
  code: Uint8Array;
  codeTex: WebGLTexture;
  /** What the last refresh read, chunk by chunk, so only ground that changed is read again. `any`: some state is set on it. */
  seen?: { ox: number; oy: number; chunks: (Chunk | undefined)[]; vers: number[]; any: boolean[]; roofs: number; white: boolean };
}

const BARED = SHOWN_STATES.findIndex((s) => MATTER_STATES[s].bares);

/** Copies one chunk's cells into the level's code and state buffers. */
function readChunk(tiles: ReadonlyTiles, l: StateLevel, V: number, ch: Chunk | undefined, cx: number, cy: number, white: boolean): { any: boolean; code: boolean } {
  const { cs, st } = l;
  const x0 = cx * CHUNK_SIZE;
  const y0 = cy * CHUNK_SIZE;
  const i0 = Math.max(0, Math.ceil((x0 - l.ox) / cs));
  const i1 = Math.min(V, Math.ceil((x0 + CHUNK_SIZE - l.ox) / cs));
  const j0 = Math.max(0, Math.ceil((y0 - l.oy) / cs));
  const j1 = Math.min(V, Math.ceil((y0 + CHUNK_SIZE - l.oy) / cs));
  let any = 0;
  let code = false;
  // Four states share a texel, so a layer is cleared or written a texel at a time.
  for (let s = 0; s < STATE_LAYERS * 4; s++) {
    const name = SHOWN_STATES[s];
    const from = ch && (ch.version > 0 || ch.dirty) && name ? ch[name] : null;
    const at = ((s >> 2) * V * V) * 4 + (s & 3);
    for (let j = j0; j < j1; j++) {
      let t = at + (j * V + i0) * 4;
      if (!from) for (let i = i0; i < i1; i++, t += 4) st[t] = 0;
      else {
        let q = (l.oy + j * cs - y0) * CHUNK_SIZE + (l.ox + i0 * cs - x0);
        for (let i = i0; i < i1; i++, t += 4, q += cs) any |= st[t] = from[q] as number;
      }
    }
  }
  if (!ch) return { any: false, code };
  for (let j = j0; j < j1; j++) {
    const y = l.oy + j * cs;
    for (let i = i0; i < i1; i++) {
      const x = l.ox + i * cs;
      const t = j * V + i;
      const kind = ch.kind[(y - y0) * CHUNK_SIZE + (x - x0)] as number;
      if (l.code[t] !== kind) (l.code[t] = kind), (code = true);
      if (white && tiles.sheltered(x + 0.5, y + 0.5)) (st[((BARED >> 2) * V * V + t) * 4 + (BARED & 3)] = 255), (any = 1);
    }
  }
  return { any: any !== 0, code };
}

/** Reads the loaded chunks under a level's cells and uploads them (nothing is sent while the ground is clean and stays clean). Says whether a tile kind
 * changed. While the season's snow may lie (`white`), ground under a roof reads as cleared of it; new roofs are looked for when `roofs`. */
export function refreshGroundState(gl: WebGL2RenderingContext, tiles: ReadonlyTiles, l: StateLevel, V: number, white: boolean, roofs: boolean): boolean {
  const seen = (l.seen ??= { ox: NaN, oy: NaN, chunks: [], vers: [], any: [], roofs: -1, white: false });
  const all = seen.ox !== l.ox || seen.oy !== l.oy || seen.white !== white || (white && roofs && seen.roofs !== tiles.roofs());
  if (all) (seen.ox = l.ox), (seen.oy = l.oy), (seen.white = white), (seen.roofs = tiles.roofs());
  let changed = false;
  let codeChanged = false;
  let k = 0;
  for (let cy = Math.floor(l.oy / CHUNK_SIZE); cy <= Math.floor((l.oy + (V - 1) * l.cs) / CHUNK_SIZE); cy++) {
    for (let cx = Math.floor(l.ox / CHUNK_SIZE); cx <= Math.floor((l.ox + (V - 1) * l.cs) / CHUNK_SIZE); cx++, k++) {
      const ch = tiles.peekChunk(cx, cy);
      const v = ch ? ch.version : -1;
      if (!all && seen.chunks[k] === ch && seen.vers[k] === v) continue;
      changed = true;
      seen.chunks[k] = ch;
      seen.vers[k] = v;
      const r = readChunk(tiles, l, V, ch, cx, cy, white);
      seen.any[k] = r.any;
      codeChanged ||= r.code;
    }
  }
  if (!changed) return false;
  seen.chunks.length = seen.vers.length = seen.any.length = k;
  if (codeChanged || l.stDirty) {
    gl.bindTexture(gl.TEXTURE_2D, l.codeTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, V, V, gl.RED_INTEGER, gl.UNSIGNED_BYTE, l.code);
  }
  const any = seen.any.includes(true);
  if (!any && !l.stDirty) return codeChanged;
  l.stDirty = any;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, l.stTex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, V, V, STATE_LAYERS, gl.RGBA, gl.UNSIGNED_BYTE, l.st);
  return codeChanged;
}
