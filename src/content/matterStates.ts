import { type ReadonlyTiles, SHOWN_STATES, type ShownState, type StateLookDef, type TileKind } from '../types';
import { tileCode } from './tiles';

/**
 * How the states of stuff look on top of it (soot, wet, blood, oil, frost, red ice, fire). The stuff itself never changes: a frozen
 * roof is still a thatch roof with frost blended over it, and when the frost thaws it looks exactly as before. The
 * renderer reads this table and blends each state by how strong it is on that ground tile or 3D cell (0..255).
 * A new look for a state is a change here; the order of blending is SHOWN_STATES in types/matter.ts.
 */
export const MATTER_STATES: Readonly<Record<ShownState, StateLookDef>> = {
  // Scorch marks left by fire on whatever did not burn away.
  soot: { shade: [0.3, 0.3, 0.3] },
  // Puddles, splashes and rain: darker and a touch cooler; soaked ground ripples.
  wet: { shade: [0.72, 0.72, 0.75], rain: 1, shine: 0.7, ripple: 1, freezes: 'frost', dries: 6 },
  // Spilt blood: a dark red pool that shines and ripples while fresh and slowly soaks away; on water it clouds the water
  // red and the current carries it off.
  blood: { shade: [0.75, 0.5, 0.5], cover: { amount: 0.75, colour: '#5c0b0b' }, shine: 0.75, ripple: 0.8, slide: 0.1, freezes: 'bloodIce', dries: 1, stain: [1.25, 0.3, 0.28] },
  // Lamp oil: a brown film with a sheen.
  oil: { cover: { amount: 0.6, colour: '#43321e' }, glint: { share: 0.1, amount: 0.24 }, shine: 0.4 },
  // The wetness in it, frozen: a crust of ice over the stuff, glittering, slick underfoot, and shining like any ice
  // (frozen water too): a cover surface lies on top, so it shines with that surface's own shine whatever is under it.
  frost: { cover: { amount: 0.8, surface: 'ice' }, glint: { share: 0.04, amount: 0.3 }, slide: 0.3 },
  // Frozen blood: the same crust of ice, stained deep red; it thaws back into blood.
  bloodIce: { cover: { amount: 0.8, surface: 'ice' }, shade: [0.95, 0.3, 0.3], glint: { share: 0.04, amount: 0.25 }, slide: 0.3 },
  // Fallen snow: a white blanket that grows while it snows, glitters a little, melts into wet in warm air or by a fire,
  // and once deep enough it is the ground underfoot (soft steps, slow feet, prints).
  snow: { cover: { amount: 0.95, surface: 'snow' }, glint: { share: 0.03, amount: 0.2 }, season: true, snow: 6, melts: { into: 'wet', rate: 1.5 }, lies: { tile: 'snow', from: 90 } },
  // Where the season's snow has been trodden, melted or dug away: nothing to see but the ground, until it drifts over again.
  bared: { bares: true, dries: 0.12 },
  // Flames make what burns glow.
  fire: { glow: [1.4, 0.6, 0.15], smoke: 0.7, light: { r: 1.1, g: 0.55, b: 0.18, radius: 5, flicker: 0.4 } },
};

/** The states that are films which dry or soak away (they keep a spot on the damp list until gone). */
export const FILMS: readonly ShownState[] = SHOWN_STATES.filter((s) => MATTER_STATES[s].dries !== undefined || MATTER_STATES[s].melts !== undefined);

/** What the sky lays on open land (wet, snow) and what that freezes into: it is weather's, so land nobody is near need not remember it. */
export const WEATHER_FILMS: readonly ShownState[] = SHOWN_STATES.filter((s) => {
  const fromSky = (k: ShownState): boolean => MATTER_STATES[k].rain !== undefined || MATTER_STATES[k].snow !== undefined;
  return fromSky(s) || SHOWN_STATES.some((k) => MATTER_STATES[k].freezes === s && fromSky(k));
});

/** Pairs of [frozen state, what it thaws back into]: frost into wet, red ice into blood, snow into wet. */
export const THAWS: readonly (readonly [ShownState, ShownState])[] = SHOWN_STATES.flatMap((s): (readonly [ShownState, ShownState])[] => {
  const d = MATTER_STATES[s];
  return [...(d.freezes ? [[d.freezes, s] as const] : []), ...(d.melts ? [[s, d.melts.into] as const] : [])];
});

/** The tile a state lying deep enough on a spot makes of its ground (snow), else undefined; `get` reads a state's strength there. */
export function lyingTile(get: (s: ShownState) => number): TileKind | undefined {
  for (const s of SHOWN_STATES) {
    const l = MATTER_STATES[s].lies;
    if (l && get(s) >= l.from) return tileCode(l.tile);
  }
  return undefined;
}

/** The tile underfoot on the ground at (x, y): what lies deep on it (snow), else the tile itself. */
export function groundTile(tiles: ReadonlyTiles, x: number, y: number): TileKind {
  return lyingTile((s) => tiles.shown(s, x, y)) ?? tiles.kind(x, y);
}
