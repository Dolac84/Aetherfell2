// How a body walks, as its footfalls tell it: its own manner, what it carries, what is on its feet, a bad leg
import type { Entity } from '../types';
import { CONTENT, itemDef, limps, stackWeight, wornWeight } from '../content';
import type { StepOpts } from './sfx';

export function gaitOf(o: Entity | undefined): Pick<StepOpts, 'own' | 'load' | 'shod' | 'lame'> {
  if (!o) return {};
  let shod = 0;
  for (const [region, id] of Object.entries(o.worn ?? {})) if (region === 'legs') shod = itemDef(CONTENT, id)?.look?.plate ?? 0;
  return {
    own: o.id,
    load: wornWeight(CONTENT, o.worn) + (o.actor?.inventory ? stackWeight(o.actor.inventory) : 0),
    shod: shod > 0.5 ? shod : 0,
    lame: (o.status !== undefined && limps(CONTENT, o.status)) || !!o.severed?.['legs']?.length,
  };
}
