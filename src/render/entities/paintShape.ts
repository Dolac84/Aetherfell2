// A painted picture's shape for the light pass (Sprite.shape): per pixel how near the surface stands, which way it faces and how open it is.

/** Openness: neighbours looked at `reach` metres around (two rings), how much a nearer neighbour darkens (`dark`), and the step that counts as nearer. */
export const PAINT_SHAPE = { reach: 0.07, dark: 0.55, step: 0.04, full: 0.35 } as const;

/**
 * Per pixel, 4 bytes: [near, facing x, facing y, openness].
 * near: how far along the view the surface stands in front of the picture's plane through the foot, 0..255 of
 * (half the width + the height); the GPU puts each pixel at that depth, so a table's near legs stand over the floor in
 * front of it and a body passing behind or beside it is hidden part by part.
 * facing (scene pictures only, 0 = none): the surface's direction in the picture (x right, y up, toward the viewer
 * implied), 1..255 for -1..1, so the light pass lights it from where the sun and lamps really are.
 * openness: 255 open, less in creases and behind nearer parts (they keep sky light out).
 */
export function shapeOf(px: Uint32Array, depth: Float32Array, facing: Uint8Array | null, w: number, h: number, ppm: number, back: number): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const k = (255 * ppm) / (w / 2 + h);
  for (let o = 0; o < w * h; o++) {
    out[o * 4 + 3] = 255;
    if (!px[o]) continue;
    const n = back - (depth[o] ?? back);
    if (n > 0) out[o * 4] = Math.min(255, Math.round(n * k));
  }
  if (!facing) return out;
  const r1 = Math.max(1, Math.round(PAINT_SHAPE.reach * ppm));
  const rings = [r1, r1 * 2];
  const dirs = [1, 0, 0.7, 0.7, 0, 1, -0.7, 0.7, -1, 0, -0.7, -0.7, 0, -1, 0.7, -0.7];
  const per = 1 / (rings.length * 8);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = j * w + i;
      if (!px[o]) continue;
      out[o * 4 + 1] = facing[o * 2] ?? 0;
      out[o * 4 + 2] = facing[o * 2 + 1] ?? 0;
      const d = depth[o] ?? 0;
      let shut = 0;
      for (const r of rings) {
        for (let q = 0; q < 16; q += 2) {
          const ii = i + Math.round((dirs[q] ?? 0) * r);
          const jj = j + Math.round((dirs[q + 1] ?? 0) * r);
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
          const dq = depth[jj * w + ii] ?? Infinity;
          if (dq < d - PAINT_SHAPE.step) shut += Math.min(1, (d - dq) / PAINT_SHAPE.full);
        }
      }
      out[o * 4 + 3] = Math.round(255 * (1 - PAINT_SHAPE.dark * shut * per));
    }
  }
  return out;
}

/** A unit facing in the picture (x right, y up), as two bytes 1..255. */
export function facingBytes(x: number, y: number): [number, number] {
  return [1 + Math.round((Math.max(-1, Math.min(1, x)) * 0.5 + 0.5) * 254), 1 + Math.round((Math.max(-1, Math.min(1, y)) * 0.5 + 0.5) * 254)];
}
