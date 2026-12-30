// How the light pass lights a sprite pixel that has a painted facing (Sprite.shape, `spriteFacing`): from where each light
// really is, with its own raised parts shading the rest (a raised arm over the face), and its creases kept from the sky.
import { SPRITE_NORMAL } from './gpuSurfaces';

/**
 * All numbers live here. A light reaches a sprite surface by `back + gain * wrap(n.l)` (wrapped by `wrap`: fur and cloth
 * take light round their edges; `back` is the light every side still gets, as a flat sprite got it all); the sky by
 * `sky[0] + sky[1] * n.z`, less in creases by `open` of the painted openness (the sun by `openSun`; `solidSun` for a solid set of pixels, which looks for no shadow of its own). Its own shadow: `steps` looks over `len` m
 * toward the light on the depth already drawn; a nearer surface there (more than `bias` + `biasPerM` per metre away, at
 * most `thick` m in front) blocks it by `dark`.
 */
export const GPU_SPRITE_LIGHT = { back: 0.45, gain: 1.35, wrap: 0.35, sky: [1.0, 0.16], open: 0.6, openSun: 0.2, solidSun: 0.65, steps: 6, len: 0.55, bias: 0.03, biasPerM: 0.003, thick: 0.4, dark: 0.85 } as const;

const f = (v: number): string => v.toFixed(3);
const S = GPU_SPRITE_LIGHT;

/** GLSL (needs uDepth, uEye, uFwd, uRight, uUp, uTan, uSize, uNear, uFar): facingLit, spriteSky, selfShade. */
export const SPRITE_LIGHT_SHADER = `${SPRITE_NORMAL}
float facingLit(float nl){ return ${f(S.back)} + ${f(S.gain)} * max(0.0, (nl + ${f(S.wrap)}) / ${f(1 + S.wrap)}); }
float spriteSky(vec3 n, float open){ return (${f(S.sky[0])} + ${f(S.sky[1])} * n.z) * mix(1.0, open, ${f(S.open)}); }
// 1 = lit, down to 1 - dark where a nearer part of the picture (or anything just in front) stands toward the light.
float selfShade(vec3 p, vec3 dir, float len, float jit){
  for (int i = 0; i < ${S.steps}; i++){
    vec3 c = p + dir * (len * (float(i) + jit) / ${f(S.steps)}) - uEye; float z = dot(c, uFwd);
    if (z < uNear) break;
    vec2 s = vec2(dot(c, uRight) / (z * uTan.x), dot(c, uUp) / (z * uTan.y));
    if (abs(s.x) >= 1.0 || abs(s.y) >= 1.0) break;
    float zn = texelFetch(uDepth, ivec2((s * 0.5 + 0.5) * uSize), 0).r * 2.0 - 1.0;
    float dz = z - 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear));
    if (dz > ${f(S.bias)} + ${f(S.biasPerM)} * z && dz < ${f(S.thick)}) return ${f(1 - S.dark)};
  }
  return 1.0;
}`;
