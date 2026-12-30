// Glowing moss and fungus underground: drawn as light on the tiles that carry it (TileInfo.moss), sending rings of light out from whatever touches or shakes it.
import { GLOW_MOSS } from '../../content/glowMoss';
import { TILES } from '../../content/tiles';
import { SHOWN_STATES, type ReadonlyTiles, type SimEvent, type SimState } from '../../types';
import { GUST_STRIDE, type Gusts } from '../vfx/moteGusts';
import type { NearBody } from '../vfx/wakes';
import { loc } from './glUtil';

const M = GLOW_MOSS;
const N = M.rings;
const B = M.brush;
const DEAD = SHOWN_STATES.flatMap((st, i) => (M.dead[st] ? [{ i, k: M.dead[st] ?? 0 }] : []));
const f = (x: number): string => x.toFixed(3);
const v3 = (c: readonly number[]): string => `vec3(${c.map(f).join(', ')})`;

/** How much glowing moss a tile code carries (0..1), on its floor and its wall alike. */
export const tileMoss = (code: number): number => Math.min(1, Math.max(0, TILES[code]?.moss ?? 0));

/**
 * GLSL (after SURFACE_SHADER): `mossOn(mat, wall, p, dist, albedo)` darkens `albedo` under the clumps of tile `mat` at
 * world point p and returns the light they give; bind with `MossRings.bind`. `mossAlive(at)` (after STATE_SHADER) is the
 * share of that light left by what lies on or happened to the spot at texel `at` of uState.
 */
export const MOSS_SHADER = `
uniform vec4 uMossRing[${N}]; uniform float uMossPow[${N}]; uniform float uMossNow;
uniform vec4 uMossTouch[${B.most}]; uniform float uMossPush[${B.most}]; uniform int uMossTouches;
float mossAlive(ivec2 at){
  float k = 1.0;
${DEAD.map((d) => `  k *= 1.0 - ${f(d.k)} * smoothstep(0.1, 0.7, texelFetch(uState, ivec3(at, ${d.i >> 2}), 0)[${d.i & 3}]);\n`).join('')}  return k;
}
vec3 mossOn(int mat, bool wall, vec3 p, float dist, inout vec3 albedo){
  float amt = surfMossOf(mat); if (amt <= 0.0) return vec3(0.0);
  vec2 q = wall ? vec2(p.x + p.y, p.z) : p.xy;
  float c = surfNoise(q / ${f(M.clump)}, 11) * 0.7 + surfNoise(q * ${f(1.9 / M.clump)}, 12) * 0.3;
  float clump = smoothstep(1.0 - amt * ${f(M.spread)}, 1.06 - amt * ${f(M.spread)}, c * 0.85 + surfNoise(q / 0.35, 17) * 0.15); // ragged edges
  clump = max(clump, ${f(M.tufts.glow)} * smoothstep(${f(M.tufts.from)}, ${f(M.tufts.from + 0.06)}, surfNoise(q / ${f(M.tufts.size)}, 18)) * smoothstep(0.0, 0.4, amt));
  if (clump <= 0.0) return vec3(0.0);
  albedo = mix(albedo, ${v3(M.under)}, clump * ${f(M.cover)});
  float sharp = 1.0 - smoothstep(${f(M.speckFade[0])}, ${f(M.speckFade[1])}, dist);
  float speck = mix(0.6, 0.3 + 0.7 * surfRand(ivec3(ivec2(floor(q * 16.0)), 13)).x, sharp); // moss: many tiny points
  vec2 cell = floor(q / 0.6); vec3 r = surfRand(ivec3(ivec2(cell), 14));
  if (r.x < ${f(M.caps)}) { // a fungus cap, drawn in whole texels like everything else
    float d = length(floor(q * 16.0) / 16.0 + 1.0 / 32.0 - (cell + 0.2 + 0.6 * r.yz) * 0.6);
    speck += ${f(M.capGlow)} * (1.0 - smoothstep(${f(M.capSize * 0.35)}, ${f(M.capSize * 0.5)}, d));
  }
  float region = step(0.62, surfNoise(q / 6.0, 15));
  vec3 col = mix(${v3(M.colours[0])}, ${v3(M.colours[1])}, region);
  float wave = 0.0;
  for (int i = 0; i < ${N}; i++){
    float pw = uMossPow[i]; if (pw <= 0.0) continue;
    float size = clamp(sqrt(pw), 0.4, 2.0), life = ${f(M.ring.life)} * size, far = ${f(M.ring.reach)} * size;
    vec4 rg = uMossRing[i]; float age = uMossNow - rg.w; if (age < 0.0 || age > life) continue;
    float d = length(p - rg.xyz), k = (d - age * ${f(M.ring.speed)}) / ${f(M.ring.width)};
    wave += min(pw, 2.5) * (exp(-k * k) * (1.0 - age / life) * (1.0 - smoothstep(far * 0.6, far, d)) * ${f(M.ring.power)}
      + exp(-d * d / ${f(M.glowAt * M.glowAt)} - age * ${f(M.afterRate)}));
  }
  for (int i = 0; i < uMossTouches; i++){
    vec4 b = uMossTouch[i]; vec3 to = p - b.xyz; float q = dot(to, to) / (b.w * b.w);
    if (q < 1.0) wave += (1.0 - q) * (1.0 - q) * uMossPush[i];
  }
  float rest = ${f(M.rest)} * (1.0 + ${f(M.breathe)} * sin(uMossNow * ${f(M.breatheRate)} + c * 9.0));
  return col * clump * speck * (rest + wave);
}`;

type Feel = (typeof M.feels)[number];

/** What the moss feels now: the rings in flight (where each began, when on the renderer's clock, how strong) and what brushes past it. */
export class MossRings {
  private readonly rings = new Float32Array(N * 4).fill(-1e9);
  private readonly power = new Float32Array(N);
  private readonly touch = new Float32Array(B.most * 4);
  private readonly push = new Float32Array(B.most);
  private touches = 0;
  /** How far each walker has gone since its last ring (m). */
  private readonly gone = new Map<number, number>();
  private walked = 0;
  private readonly feels = new Map<string, Feel>(M.feels.map((r) => [r.from, r]));

  /** A ring from (x, y, z) at `time`, in the place of the faintest one (a new faint one never puts out a stronger). */
  add(x: number, y: number, z: number, time: number, power = 1): void {
    let at = 0;
    let least = Infinity;
    for (let i = 0; i < N; i++) {
      const left = (this.power[i] ?? 0) * Math.max(0, 1 - (time - (this.rings[i * 4 + 3] ?? 0)) / (M.ring.life * Math.min(2, Math.max(0.4, Math.sqrt(this.power[i] ?? 0)))));
      if (left < least) {
        least = left;
        at = i;
      }
    }
    if (least > power) return;
    this.rings.set([x, y, z, time], at * 4);
    this.power[at] = power;
  }

  /** Whatever the moss feels (`GLOW_MOSS.feels`) sends a ring out from where it happened, at its own height (a 3D floor too). */
  onEvent(e: SimEvent, state: SimState, time: number, eye?: { x: number; y: number }, tiles?: Pick<ReadonlyTiles, 'ground'>): void {
    const row = this.feels.get(e.type);
    if (!row) return;
    const ev = e as unknown as Record<string, unknown>;
    const n = (k: string): number | undefined => (typeof ev[k] === 'number' ? ev[k] : undefined);
    const who = state.entities.get(n('entity') ?? n('target') ?? -1);
    const mid = row.tile ? 0.5 : 0;
    const x = n('tx') ?? n('x') ?? who?.pos.x;
    const y = n('ty') ?? n('y') ?? who?.pos.y;
    if (x === undefined || y === undefined) return;
    // Another's steps far off would only push the near ones out.
    if (eye && Math.hypot(x - eye.x, y - eye.y) > M.heard) return;
    const z = n('tz') ?? n('z') ?? who?.z ?? tiles?.ground(x + mid, y + mid);
    if (z === undefined) return;
    let power = row.power;
    for (const k in row.by) power += (row.by[k] ?? 0) * (n(k) ?? 0);
    this.add(x + mid, y + mid, z, time, power);
  }

  /** Steps of every walker but a traveller (theirs are events): a ring every `stride` m it goes, stronger the bigger it is. */
  walk(bodies: readonly NearBody[], state: SimState, eye: { x: number; y: number }, time: number): void {
    const dt = Math.min(0.1, Math.max(0, time - this.walked));
    this.walked = time;
    const W = M.walkers;
    const seen = new Set<number>();
    for (const b of bodies) {
      const a = state.entities.get(b.id);
      if (!a?.actor || a.player || a.actor.aloft || a.seat !== undefined || Math.hypot(b.x - eye.x, b.y - eye.y) > M.heard) continue;
      seen.add(b.id);
      let gone = (this.gone.get(b.id) ?? 0) + Math.hypot(b.vx, b.vy) * dt;
      if (gone >= W.stride) {
        gone = 0;
        this.add(b.x, b.y, b.z, time, Math.min(W.most, Math.max(W.least, b.radius * W.size)));
      }
      this.gone.set(b.id, gone);
    }
    for (const id of this.gone.keys()) if (!seen.has(id)) this.gone.delete(id);
  }

  /** This frame's pushes in the air: the strongest brush the moss as they go by. */
  brush(gusts: Gusts): void {
    this.touches = 0;
    const g = gusts.data;
    for (let i = 0; i < gusts.count && this.touches < B.most; i++) {
      const o = i * GUST_STRIDE;
      const v = Math.hypot(g[o + 4] ?? 0, g[o + 5] ?? 0) + Math.abs(g[o + 6] ?? 0);
      if (v < 0.1) continue;
      this.touch.set([g[o] ?? 0, g[o + 1] ?? 0, g[o + 2] ?? 0, (g[o + 3] ?? 0) + B.wide], this.touches * 4);
      this.push[this.touches++] = B.power * Math.min(1, v / B.full);
    }
  }

  /** The rings now (read-only copy for checks): x, y, z, time for each. */
  get list(): Float32Array {
    return this.rings;
  }

  /** How strong each ring began, and what brushes past now (x, y, z, reach each), for checks. */
  get felt(): { power: Float32Array; touches: number; touch: Float32Array } {
    return { power: this.power, touches: this.touches, touch: this.touch };
  }

  bind(gl: WebGL2RenderingContext, p: WebGLProgram, now: number): void {
    gl.uniform4fv(loc(gl, p, 'uMossRing'), this.rings);
    gl.uniform1fv(loc(gl, p, 'uMossPow'), this.power);
    gl.uniform4fv(loc(gl, p, 'uMossTouch'), this.touch);
    gl.uniform1fv(loc(gl, p, 'uMossPush'), this.push);
    gl.uniform1i(loc(gl, p, 'uMossTouches'), this.touches);
    gl.uniform1f(loc(gl, p, 'uMossNow'), now);
  }
}
