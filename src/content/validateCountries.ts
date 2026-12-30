// Checks the far countries: every ground, stuff, name style, colour and good they name exists, and their numbers make sense.
import type { Content } from '../types';
import { itemDef } from './itemDefs';
import { colourProblem } from './palettes';

export function countryProblems(c: Content): string[] {
  const out: string[] = [];
  const need = (ok: boolean, where: string, what: string): void => {
    if (!ok) out.push(`${where}: unknown ${what}`);
  };
  const N = c.world.countries;
  if (!(N.cell > 0 && N.fade > 0 && N.fade < N.cell / 2 && N.edge > 0 && N.edge < 1 && N.stray >= 0 && N.stray < 0.5 && N.plain >= 0 && N.plain < 1)) out.push('world.countries: cell and fade above 0, edge 0..1, stray below half a cell, plain a share below 1');
  const kinds = new Set(Object.values(c.items).flatMap((i) => [i.category as string, ...(i.tags ?? [])]));
  for (const [id, k] of Object.entries(c.countries)) {
    const w = `country '${id}'`;
    const F = k.folk;
    const tiles = [...Object.values(F.build).flat(), F.ground, F.path, F.fields?.crop, F.fields?.between];
    for (const t of tiles) if (t !== undefined) need(t in c.tileIds, w, `tile '${t}'`);
    if (!Object.values(c.biomes).some((b) => b.when.country === id)) out.push(`${w}: has no biome of its own`);
    if (Math.abs(k.warm) > 1 || Math.abs(k.wet) > 1) out.push(`${w}: warm and wet are shifts of -1..1`);
    for (const s of [F.places, F.names]) need(s in c.nameStyles, w, `name style '${s}'`);
    need(!!itemDef(c, F.larder)?.use, w, `food '${F.larder}'`);
    for (const [slot, list] of Object.entries(F.dress)) for (const col of list) {
      const why = colourProblem(col, c.palettes);
      if (why) out.push(`${w} dress '${slot}': ${why}`);
    }
    for (const [what, rows] of [['wares', F.wares], ['yields', F.yields ?? {}]] as const) for (const [role, list] of Object.entries(rows)) {
      need(role in c.roles, w, `role '${role}' in ${what}`);
      for (const s of list) need(!!itemDef(c, s.id), w, `item '${s.id}' in ${what}`);
    }
    for (const x of Object.keys(F.worth)) need(kinds.has(x) || !!itemDef(c, x), w, `item, tag or kind '${x}' in worth`);
  }
  return out;
}
