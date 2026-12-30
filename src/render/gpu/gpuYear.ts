// The year on the graphics card: how growing things turn and where the season's snow lies, by one table and four numbers shared by every pass
/**
 * The same rules as content/yearClock.ts (`turnAt`, `turnPhase`, `lieAt`, `iceFrom`, `floodAt`), so what is drawn white is what is walked on.
 * The colours are a small picture (a row per kind of growth, the year across it); the land's own warmth is known per
 * vertex on the ground and taken as the eye's own for buildings and trees near it (it changes over kilometres).
 */
import { CONTENT } from '../../content';
import { TURN_IDS, YEAR } from '../../content/year';
import { ICE_SALT, LIE_SALT, seasonWarmth, turnAt, yearIn, yearPhase } from '../../content/yearClock';
import type { WeatherState } from '../../types';
import { landWarmth } from '../../sim/world/climate';
import { loc, makeTexture } from './glUtil';

const WIDE = 128;
const ROWS = TURN_IDS.length;
/** Texture unit kept for the year's picture in every pass that shows it. */
const UNIT = 15;
/** Phase shown where there is no sky (nothing turns there). */
const EVEN = 0.27;
const f = (v: number): string => v.toFixed(4);

/** GLSL, once per program. Tints are stored over 4, so they can brighten as well as darken. */
export const YEAR_SHADER = `
uniform sampler2D uYearTex; uniform vec4 uYear; // phase, the season's warmth, the land's warmth at sea level round the eye, its fall per metre up
float yrLand(float z){ return clamp(uYear.z - max(z, 0.0) * uYear.w, 0.0, 1.0); }
vec4 yrTurn(int row, float land){
  if (row <= 0) return vec4(1.0);
  float p = uYear.x - ${f(YEAR.early.by)} * (${f(YEAR.early.mid)} - land) * cos(6.2831853 * uYear.x);
  vec4 t = textureLod(uYearTex, vec2(p, (float(row) - 0.5) / ${ROWS}.0), 0.0); return vec4(t.rgb * 4.0, t.a);
}
float yrRand(ivec3 k){ uvec3 v = uvec3(k) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; return float(v.x >> 8u) / 16777216.0; }
float yrNoise(vec2 p, int salt){ ivec2 i = ivec2(floor(p)); vec2 g = fract(p); g = g * g * (3.0 - 2.0 * g);
  return mix(mix(yrRand(ivec3(i, salt)), yrRand(ivec3(i + ivec2(1, 0), salt)), g.x), mix(yrRand(ivec3(i + ivec2(0, 1), salt)), yrRand(ivec3(i + 1, salt)), g.x), g.y); }
// How thick the season's snow lies on open ground at p on land this warm, 0..1.
float yrLie(vec2 p, float land){
  float h = land + uYear.y; if (h > ${f(YEAR.lie.from + YEAR.lie.ragged)}) return 0.0;
  vec2 q = p / ${f(YEAR.lie.patch)}; float n = yrNoise(q, ${LIE_SALT}) * 0.65 + yrNoise(q * 3.1, ${LIE_SALT + 1}) * 0.35;
  return smoothstep(0.0, 1.0, (${f(YEAR.lie.from)} - h - (n - 0.5) * ${f(2 * YEAR.lie.ragged)}) / ${f(YEAR.lie.from - YEAR.lie.full)});
}
// How much faster running water runs with the melt (yearClock floodAt).
float yrFlood(){ float k = max(0.0, 1.0 - abs(fract(uYear.x - ${f(YEAR.flood.at)} + 0.5) - 0.5) / ${f(YEAR.flood.width)}); return 1.0 + ${f(YEAR.flood.more)} * k * k * (3.0 - 2.0 * k); }
// The air's warmth below which water freezes this far from its bank, running this fast; and how thick its ice then is at p (yearClock iceFrom).
float yrHold(float bank, float flow){ return ${f(YEAR.ice.from)} - ${f(YEAR.ice.out)} * min(1.0, bank / ${f(YEAR.ice.reach)}) - ${f(YEAR.ice.flow)} * min(1.0, flow); }
float yrIce(vec2 p, float land, float hold){
  float h = land + uYear.y; if (h > ${f(YEAR.ice.from + YEAR.ice.ragged)}) return 0.0;
  return clamp((hold - (yrNoise(p / ${f(YEAR.ice.patch)}, ${ICE_SALT}) - 0.5) * ${f(2 * YEAR.ice.ragged)} - h) / ${f(YEAR.ice.hard)}, 0.0, 1.0);
}
const vec3 YR_SNOW = vec3(${CONTENT.world.far.snow.map((c) => f(c / 255)).join(', ')});
const vec3 YR_TWIG = vec3(0.33, 0.28, 0.24);
// A far crown's colour through the year: its leaves turned, and bare twigs where they have gone.
vec3 yrCrown(vec3 col, vec4 t){ return mix(YR_TWIG, min(col * t.rgb, vec3(1.0)), t.a); }`;

export class GpuYear {
  private readonly tex: WebGLTexture;
  private at = { x: NaN, y: NaN, seed: NaN, warmth: 0 };
  private now: [number, number, number, number] = [EVEN, 9, 1, 0];

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.tex = makeTexture(gl, gl.RGBA8, WIDE, ROWS, gl.RGBA, gl.UNSIGNED_BYTE);
    const px = new Uint8Array(WIDE * ROWS * 4);
    TURN_IDS.forEach((id, r) => {
      for (let i = 0; i < WIDE; i++) {
        const t = turnAt(id, (i + 0.5) / WIDE);
        for (let c = 0; c < 4; c++) px[(r * WIDE + i) * 4 + c] = Math.round(Math.min(1, t[c as 0 | 1 | 2 | 3] / (c < 3 ? 4 : 1)) * 255);
      }
    });
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDE, ROWS, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  /** The season this frame, round the eye. */
  update(w: WeatherState, realm: string, seed: number, x: number, y: number): void {
    if (!yearIn(CONTENT.realms, realm)) {
      this.now = [EVEN, 9, 1, 0];
      return;
    }
    const a = this.at;
    if (a.seed !== seed || !(Math.abs(a.x - x) < 8 && Math.abs(a.y - y) < 8)) this.at = { x, y, seed, warmth: landWarmth(seed, x, y) };
    this.now = [yearPhase(w), seasonWarmth(w), this.at.warmth, CONTENT.world.heat.lapse];
  }

  /** Can the season's snow lie anywhere (the coldest land there is)? */
  get white(): boolean {
    return this.now[1] <= YEAR.lie.from + YEAR.lie.ragged;
  }

  bind(p: WebGLProgram): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(loc(gl, p, 'uYearTex'), UNIT);
    gl.uniform4f(loc(gl, p, 'uYear'), ...this.now);
    gl.activeTexture(gl.TEXTURE0);
  }
}
