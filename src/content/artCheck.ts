// Checks every art recipe (creatures, trees, props): known colour slots, parents, features and move roles, sane gait
import { colourProblem } from './palettes';
import type { ArtDef, ArtId, ArtPart, MoveDef, MoveId, PaletteDef, PaletteId, PostureDef } from '../types';

/** Problems in the art table, for validateContent(). `extraFeatures` are ones a role's dress may give. */
export function artProblems(art: Readonly<Record<ArtId, ArtDef>>, extraFeatures: readonly string[], palettes?: Readonly<Record<PaletteId, PaletteDef>>, moves?: Readonly<Record<MoveId, MoveDef>>, postures?: Readonly<Record<string, PostureDef>>): string[] {
  const out: string[] = [];
  const roles = new Set([...Object.values(moves ?? {}), ...Object.values(postures ?? {})].flatMap((m) => Object.keys(m.roles)));
  const hex = /^#[0-9a-fA-F]{6}$/;
  for (const [id, p] of Object.entries(postures ?? {})) {
    if (id.includes('+') || id in (moves ?? {}) || ['idle', 'walk', 'down'].includes(id)) out.push(`posture '${id}': its name is taken by a pose`);
    if (p.frames < 1 || p.pace <= 0 || Object.values(p.roles).some((k) => !k.length)) out.push(`posture '${id}': needs frames, a pace and keys for each role`);
  }
  for (const [id, d] of Object.entries(art)) {
    const w = `art '${id}'`;
    const features = new Set([...extraFeatures, ...Object.keys(d.features ?? {}), ...Object.entries(d.styles ?? {}).flatMap(([g, ways]) => Object.keys(ways).map((k) => `${g}.${k}`))]);
    for (const [slot, list] of Object.entries(d.colors)) {
      if (!list.length) out.push(`${w}: colour slot '${slot}' has no choices`);
      for (const c of list) {
        const why = colourProblem(c, palettes);
        if (why) out.push(`${w}: in '${slot}', ${why}`);
      }
    }
    if (!d.parts.length) out.push(`${w}: has no parts`);
    const ids = new Set<string>();
    const all: ArtPart[] = [];
    const walk = (p: ArtPart): void => {
      all.push(p);
      if (p.id) ids.add(p.id);
      for (const c of p.children ?? []) walk(c);
    };
    for (const p of d.parts) walk(p);
    for (const p of all) {
      if (p.parent && !ids.has(p.parent)) out.push(`${w}: unknown parent part '${p.parent}'`);
      if ((p.id || p.parent || p.pivot || p.stride || p.mirror) && !p.at) out.push(`${w}: a joint part needs a fixed spot (at)`);
      if (!hex.test(p.color) && !(p.color in d.colors)) out.push(`${w}: unknown colour slot '${p.color}'`);
      if (p.act && moves && !roles.has(p.act)) out.push(`${w}: role '${p.act}' is in no body move or state (content/moves.ts, postures.ts)`);
      if (p.act && !p.at) out.push(`${w}: a part with a move role needs a fixed spot (at)`);
      for (const f of [p.feature ?? []].flat().map((x) => x.replace(/^!/, ''))) if (!features.has(f)) out.push(`${w}: unknown feature '${f}'`);
      if (p.curve && (p.shape !== 'drum' || p.curve.some((r) => r < 0))) out.push(`${w}: only a drum has a curve, of radii from 0`);
    }
    if (d.gait && !(d.gait.stride > 0)) out.push(`${w}: gait stride must be above 0`);
  }
  return out;
}
