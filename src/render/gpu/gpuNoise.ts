// The noise picture: soft noise for the land and every wall for one look-up, where working it out took a dozen sums a time
import { loc, makeTexture } from './glUtil';

/** `size`: texels round (it wraps); its red is a grain of its own to every texel, its green soft blots `blot` texels wide, in three sizes. */
export const NOISE = { size: 512, blot: 8 } as const;

/** GLSL: soft noise with a value of its own at every whole number, and again only `NOISE.size` numbers on. `salt` picks another field. */
export const NOISE_SHADER = `
uniform sampler2D uNoise;
float shNoise(vec2 p, int salt){ vec2 i = floor(p), k = p - i; k = k * k * (3.0 - 2.0 * k); return textureLod(uNoise, (i + vec2(salt * 37, salt * 71) + k + 0.5) / ${NOISE.size}.0, 0.0).r; }`;

export function noisePicture(q: number, blot: number): Uint8Array {
  const px = new Uint8Array(q * q * 2);
  let r = 1;
  for (let i = 0; i < px.length; i += 2) px[i] = (r = Math.imul(r, 1664525) + 1013904223) >>> 24;
  const sum = new Float32Array(q * q);
  for (const [times, weight, from] of [[1, 0.55, 0], [2, 0.3, 91], [5, 0.15, 173]] as const) {
    const many = (q / blot) * times;
    const at = (x: number, y: number): number => px[(((y % many) + from) * q + (x % many) + from) * 2] as number;
    for (let y = 0; y < q; y++) {
      const fy = (y * times) / blot, iy = Math.floor(fy), ky = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
      for (let x = 0; x < q; x++) {
        const fx = (x * times) / blot, ix = Math.floor(fx), kx = (fx - ix) ** 2 * (3 - 2 * (fx - ix));
        const top = at(ix, iy) * (1 - kx) + at(ix + 1, iy) * kx, low = at(ix, iy + 1) * (1 - kx) + at(ix + 1, iy + 1) * kx;
        sum[y * q + x] = (sum[y * q + x] as number) + weight * (top * (1 - ky) + low * ky);
      }
    }
  }
  sum.forEach((v, i) => (px[i * 2 + 1] = v));
  return px;
}

/** One picture for every pass of a context. */
const made = new WeakMap<WebGL2RenderingContext, WebGLTexture>();

/** For a program with NOISE_SHADER, on texture `unit`. */
export function bindNoise(gl: WebGL2RenderingContext, p: WebGLProgram, unit: number): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  let t = made.get(gl);
  if (!t) {
    const Q = NOISE.size;
    made.set(gl, (t = makeTexture(gl, gl.RG8, Q, Q, gl.RG, gl.UNSIGNED_BYTE)));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, Q, Q, gl.RG, gl.UNSIGNED_BYTE, noisePicture(Q, NOISE.blot));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.uniform1i(loc(gl, p, 'uNoise'), unit);
}
