// The far countries: the snowy mountains and the great desert, how their folk live and what they pay for (types/defs/countries.ts)
import type { CountryDef } from '../types';

/**
 * The land round the start is nobody's and gentle. Past it lie these, dealt out by the seed (content/world.ts `countries`,
 * sim/world/countries.ts). Each has the one thing the other lacks, and the best gear is made of both (content/gear.ts
 * steel), so its folk sell their own cheaply and pay well for what is carried in. What grows and stands there is its
 * biomes' (content/biomes.ts `when.country`); a new country is a row here, its biomes and a style of names.
 */
export const COUNTRIES: Record<string, CountryDef> = {
  mountains: {
    name: 'the White Mountains',
    warm: -0.36,
    wet: -0.04,
    map: [206, 222, 238],
    enter: 'You come into the White Mountains. It is cold up here, and it only gets colder.',
    leave: 'The White Mountains fall behind you.',
    about: 'Snow all year and nothing grows. The best hides anywhere come from the herds up here, and there is hardly any metal: they pay well for steel, grain and bread.',
    tell: [
      'The best hides anywhere come off the herds in the White Mountains.',
      'Carry steel up into the White Mountains and you can name your price. They have no ore of their own.',
      'Take a warm coat and plenty of food if you go up into the White Mountains. Nothing grows there.',
    ],
    folk: {
      build: { wall: ['logWall'], trim: ['post'], floor: ['darkPlanks', 'rushFloor'], roof: ['turfRoof'], foundation: ['fieldstone'] },
      ground: 'snow',
      path: 'gravel',
      fields: null,
      places: 'placeSnow',
      names: 'folkSnow',
      larder: 'venison',
      yields: { farmer: [{ id: 'venison', count: 1.2 }, { id: 'whitePelt', count: 0.4 }] },
      dress: { tunic: ['#d8dce0', '#8a9098', '#5c6a78'], hat: ['#e8ecf0', '#8c7a68'], sleeve: ['#c8ccd0', '#6c7680'] },
      worth: { whitePelt: 0.5, hide: 0.6, leather: 0.7, metal: 1.8, ore: 1.6, weapon: 1.5, grain: 2, food: 1.5, wood: 1.2 },
      wares: { trader: [{ id: 'whitePelt', count: 4 }], tailor: [{ id: 'whitePelt', count: 3 }, { id: 'gear:tunic:whiteFur:common', count: 1 }, { id: 'gear:cap:whiteFur:common', count: 1 }, { id: 'gear:wraps:whiteFur:common', count: 1 }, { id: 'gear:leggings:whiteFur:common', count: 1 }] },
    },
  },
  desert: {
    name: 'the Great Desert',
    warm: 0.35,
    wet: -0.42,
    map: [226, 200, 148],
    enter: 'You come into the Great Desert. Sand as far as you can see.',
    leave: 'The Great Desert falls behind you.',
    about: 'Sand and red rock, and little to eat. The red ore here makes the best steel anywhere, and there are no good hides: they pay well for pelts, leather and food.',
    tell: [
      'The best steel in the world comes out of the Great Desert. It is something in the red ore.',
      'They will pay you double for a good hide in the Great Desert. Nothing out there grows a decent coat.',
      'Stay together at night in the Great Desert. The jackals hunt after dark, and they do not hunt alone.',
    ],
    folk: {
      build: { wall: ['sandstone', 'ochrePlaster'], trim: ['sandstone'], floor: ['tiledFloor'], roof: ['sandstone', 'roofTile'], foundation: ['sandstone'] },
      ground: 'sand',
      path: 'gravel',
      fields: null,
      places: 'placeDesert',
      names: 'folkDesert',
      larder: 'bread',
      yields: { farmer: [{ id: 'goatMeat', count: 1.2 }, { id: 'redOre', count: 1 }], smith: [{ id: 'steelBar', count: 0.6 }] },
      dress: { tunic: ['#efe6d4', '#e0c8a0', '#d8dcd8'], sleeve: ['#e8dcc8'], hat: ['#f4ece0', '#c86a4a'], apron: ['#c86a4a'] },
      worth: { metal: 0.65, ore: 0.6, weapon: 0.75, whitePelt: 2.2, hide: 1.8, leather: 1.7, grain: 2, food: 1.7, wood: 1.5 },
      wares: { smith: [{ id: 'steelBar', count: 4 }, { id: 'gear:sword:steel:fine', count: 1 }, { id: 'gear:cuirass:steel:common', count: 1 }], trader: [{ id: 'steelBar', count: 3 }] },
    },
  },
};
