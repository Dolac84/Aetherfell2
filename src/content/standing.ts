// Which art stands in the world as solid pixels: everything a placed thing is drawn as (render/raycaster/stillness.ts)
import type { ArtDef, ArtId, ThingDef } from '../types';

/**
 * Marks `still` what furniture, stations, lamps and other placed things are drawn as, in each of their states (`…Open`, `…On`,
 * a gauge's `…3`: entities/spriteState.ts). Left as pictures: bodies, a craft seen from afar, and what never rests in one
 * shape (a propeller turning, oars being pulled). Art that says `still` itself keeps what it says.
 */
export function standing(art: Record<ArtId, ArtDef>, things: Readonly<Record<string, ThingDef>>): Record<ArtId, ArtDef> {
  const out = { ...art };
  for (const t of Object.values(things)) {
    if (typeof t.sprite !== 'string' || t.actor || t.craft || t.spin || t.station?.strokes) continue;
    const frames = Array.from({ length: t.station?.gauge ?? 0 }, (_, i) => `${i}`);
    for (const state of ['', 'Open', 'On', ...frames]) {
      const id = `${t.sprite}${state}`;
      const form = out[id];
      if (form && !form.gait) out[id] = { still: true, ...form };
    }
  }
  return out;
}
