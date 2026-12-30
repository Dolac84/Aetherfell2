// Recipes for going places: rope to let down a drop, and a whole airship (its horn is the ship's deed), merged into the recipe table
import type { RecipeDef } from '../types';

export const TRAVEL_RECIPES: Record<string, RecipeDef> = {
  rope: { name: 'Rope', takes: [{ tag: 'fibre', count: 8 }], makes: { item: 'rope' }, skill: 'craft', seconds: 6 },
  // Long, real work at a bench from real stuff: a carpenter builds one to order once you bring the timber, cloth and iron.
  airship: {
    name: 'Airship',
    takes: [{ item: 'plank', count: 40 }, { tag: 'cloth', count: 16 }, { item: 'ironBar', count: 6 }, { tag: 'leather', count: 4 }],
    makes: { item: 'skyHorn' },
    at: 'bench',
    skill: 'craft',
    level: 3,
    seconds: 600,
    discover: false,
  },
  lute: { name: 'Lute', takes: [{ item: 'plank', count: 3 }, { tag: 'fibre', count: 4 }], makes: { item: 'lute' }, at: 'bench', skill: 'craft', level: 2, seconds: 20 },
  // Boats are built whole at a bench and let down on the water you stand by: too heavy to carry far, so cart her to the shore or build there.
  rowboat: { name: 'Rowboat', takes: [{ item: 'plank', count: 12 }, { item: 'rope', count: 1 }], makes: { thing: 'rowboat' }, at: 'bench', skill: 'craft', level: 1, seconds: 90 },
  smack: { name: 'Fishing smack', takes: [{ item: 'plank', count: 30 }, { tag: 'cloth', count: 10 }, { item: 'rope', count: 3 }, { item: 'ironBar', count: 2 }], makes: { thing: 'smack' }, at: 'bench', skill: 'craft', level: 2, seconds: 240 },
  longship: { name: 'Longship', takes: [{ item: 'plank', count: 48 }, { tag: 'cloth', count: 14 }, { item: 'rope', count: 5 }, { item: 'ironBar', count: 5 }], makes: { thing: 'longship' }, at: 'bench', skill: 'craft', level: 4, seconds: 480, discover: false },
};
