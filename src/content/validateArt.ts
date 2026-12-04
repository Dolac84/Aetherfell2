// Art checks: every picture is sound, palettes are sound, and people are dressed only in colours that exist.
import type { Content } from '../types';
import { colourProblem, paletteProblems } from './palettes';
import { artProblems } from './artCheck';

/** Problems with the art, the palettes and every role's dress colours; empty when all is well. */
export function artAndColourProblems(c: Content): string[] {
  const out: string[] = [];
  // Colours: palettes are sound, and jobs dress people only in colours that exist.
  out.push(...paletteProblems(c.palettes));
  for (const [k, r] of Object.entries(c.roles)) for (const [slot, list] of Object.entries(r.dress?.colors ?? {})) for (const col of list) {
    const why = colourProblem(col, c.palettes);
    if (why) out.push(`role '${k}' dress '${slot}': ${why}`);
  }
  const dressed = Object.values(c.roles).flatMap((r) => [...(r.dress?.features ?? []), ...(r.dress?.without ?? [])]);
  out.push(...artProblems(c.art, dressed, c.palettes, c.moves));
  return out;
}
