// The materials sprites are made of: grain, relief, patches and grime of fur, cloth, bark, iron… (drawn by render/entities/grown.ts)
import type { Surface } from '../types';
import type { GroundPatch } from '../types/ground';
import type { SpriteGrain, SpriteGrime, SpriteLook } from '../types/spriteLooks';
import type { RGB } from '../types/tiles';
import { WALL } from './wallLooks';

const g = (form: SpriteGrain['form'], across: number, along: number, rise: number, tone: number, hang = false): SpriteGrain => ({ form, size: [across, along], rise, tone, ...(hang ? { hang } : {}) });
const patch = (colour: RGB): GroundPatch => ({ size: 0.4, share: 0.3, soft: 0.12, colour, keep: 1 });

const MUD: SpriteGrime = { colour: [98, 77, 54], share: [0.05, 0.75] };
const DUST: SpriteGrime = { colour: [142, 126, 98], share: [0, 0.6] };
const MOSS: SpriteGrime = { colour: [80, 98, 58], share: [0.05, 0.75] };
const LICHEN: SpriteGrime = { colour: [142, 142, 122], share: [0, 0.6] };
const RUST: SpriteGrime = { colour: [112, 62, 36], share: [0.1, 0.8] };
const SOOT: SpriteGrime = { colour: [44, 38, 34], share: [0, 0.6] };

/** Grime is trodden and splashed up from the ground, lies on what faces up, or sits in the hollows. */
const splashed = { low: 0.75, up: 0, hollow: 0.25 };
const settled = { low: 0.4, up: 0.45, hollow: 0.35 };

export const SPRITE_LOOKS: Readonly<Record<Surface, SpriteLook>> = {
  smooth: { grain: [g('grain', 0.12, 0.12, 0.6, 0.18), g('grain', 0.05, 0.05, 0.3, 0.14)], patches: [], pull: [0, 0], grime: [DUST], gather: splashed, shine: 0.15 },
  skin: { grain: [g('grain', 0.12, 0.12, 0.3, 0.06), g('grain', 0.05, 0.05, 0.1, 0.04)], patches: [patch([196, 104, 82]), patch([112, 74, 56]), patch([222, 178, 146])], pull: [0.05, 0.18], grime: [MUD], gather: splashed, shine: 0.1 },
  /** A head of it is a handful of pixels: long soft strands, no speckle. */
  hair: { grain: [g('strand', 0.07, 0.5, 0.9, 0.42, true), g('grain', 0.16, 0.16, 0.4, 0.1)], patches: [patch([64, 48, 36]), patch([176, 146, 104])], pull: [0.08, 0.3], grime: [], gather: settled, shine: 0.12 },
  fur: { grain: [g('strand', 0.07, 0.22, 1.3, 0.4, true), g('grain', 0.2, 0.2, 0.7, 0.2), g('strand', 0.045, 0.09, 0.6, 0.3, true)], patches: [patch([64, 48, 36]), patch([176, 146, 104]), patch([120, 78, 46]), patch([188, 180, 166])], pull: [0.3, 0.7], grime: [MUD], gather: splashed, shine: 0 },
  hide: { grain: [g('grain', 0.16, 0.16, 0.8, 0.24), g('strand', 0.05, 0.12, 0.5, 0.2, true), g('crack', 0.3, 0.3, 0.8, 0.22)], patches: [patch([70, 50, 38]), patch([160, 128, 96]), patch([112, 80, 60])], pull: [0.25, 0.6], grime: [MUD], gather: splashed, shine: 0.05 },
  feather: { grain: [g('cells', 0.1, 0.13, 1.1, 0.26, true), g('strand', 0.04, 0.1, 0.3, 0.2, true)], patches: [patch([58, 54, 56]), patch([172, 160, 140]), patch([104, 82, 62])], pull: [0.25, 0.6], grime: [DUST], gather: splashed, shine: 0.05 },
  cloth: { grain: [g('strand', 0.14, 0.8, 1.9, 0.3, true), g('grain', 0.2, 0.2, 0.7, 0.16), g('grain', 0.05, 0.05, 0.4, 0.24)], patches: [patch([192, 178, 146]), patch([72, 62, 58]), patch([138, 116, 92])], pull: [0.1, 0.36], grime: [MUD, DUST], gather: splashed, edge: -0.25, shine: 0 },
  leather: { grain: [g('grain', 0.13, 0.13, 0.8, 0.26), g('grain', 0.05, 0.05, 0.4, 0.2), g('crack', 0.2, 0.2, 0.9, 0.3)], patches: [patch([84, 56, 36]), patch([152, 108, 68]), patch([60, 46, 38])], pull: [0.25, 0.65], grime: [MUD], gather: splashed, edge: 0.28, shine: 0.16 },
  scales: { grain: [g('cells', 0.1, 0.1, 1.38, 0.26), g('grain', 0.22, 0.22, 0.25, 0.09)], patches: [patch([54, 70, 62]), patch([150, 142, 96]), patch([92, 66, 58])], pull: [0.25, 0.6], grime: [MOSS, MUD], gather: splashed, shine: 0.3 },
  shell: { grain: [g('boards', 0.12, 0.3, 0.62, 0.13), g('strand', 0.05, 0.2, 0.5, 0.13)], patches: [patch([96, 80, 60]), patch([196, 184, 152])], pull: [0.2, 0.5], grime: [MUD], gather: splashed, shine: 0.25 },
  bone: { grain: [g('strand', 0.06, 0.3, 0.5, 0.14), g('crack', 0.2, 0.2, 0.62, 0.3)], patches: [patch([150, 128, 88]), patch([214, 206, 184])], pull: [0.25, 0.6], grime: [MUD, MOSS], gather: settled, shine: 0.08 },
  metal: { grain: [g('grain', 0.09, 0.09, 1.2, 0.26), g('strand', 0.04, 0.4, 0.2, 0.14)], patches: WALL.rusty.patches, pull: [0.05, 0.4], grime: [RUST, RUST, SOOT], gather: settled, edge: 0.34, shine: 0.6 },
  glass: { grain: [g('grain', 0.16, 0.16, 0.7, 0.07)], patches: [], pull: [0, 0], grime: [DUST], gather: settled, shine: 0.7 },
  clay: { grain: [g('strand', 0.7, 0.06, 0.6, 0.18), g('grain', 0.13, 0.13, 0.5, 0.22), g('grain', 0.05, 0.05, 0.3, 0.16)], patches: WALL.clayTiles.patches, pull: [0.2, 0.6], grime: [SOOT, DUST, LICHEN], gather: settled, edge: 0.2, shine: 0.1 },
  glow: { grain: [], patches: [], pull: [0, 0], grime: [], gather: { low: 0, up: 0, hollow: 0 }, shine: 0, glows: true },
  leaves: { grain: [g('grain', 0.34, 0.34, 3, 0.4), g('grain', 0.09, 0.09, 1.3, 0.5)], patches: WALL.foliage.patches, pull: [0.3, 0.75], grime: [{ colour: [132, 116, 52], share: [0, 0.5] }], gather: { low: 0, up: 0.3, hollow: 0.2 }, shine: 0 },
  bark: { grain: [g('strand', 0.1, 0.55, 2, 0.42), g('crack', 0.18, 0.18, 1, 0.26), g('strand', 0.05, 0.2, 0.7, 0.26)], patches: [patch([96, 80, 62]), patch([58, 46, 38]), patch([130, 122, 104])], pull: [0.25, 0.6], grime: [MOSS, MOSS, LICHEN], gather: { low: 0.65, up: 0.4, hollow: 0.2 }, shine: 0 },
  stone: { grain: [g('grain', 0.3, 0.3, 1.8, 0.28), g('crack', 0.45, 0.45, 1.3, 0.3), g('grain', 0.08, 0.08, 0.8, 0.26)], patches: WALL.rubble.patches, pull: [0.25, 0.7], grime: [MOSS, LICHEN, MOSS], gather: { low: 0.55, up: 0.45, hollow: 0.35 }, edge: 0.12, shine: 0.05 },
  thatch: { grain: [g('strand', 0.05, 0.35, 1.3, 0.42), g('grain', 0.2, 0.2, 0.8, 0.2)], patches: WALL.reed.patches, pull: [0.25, 0.6], grime: [MUD, MOSS], gather: settled, shine: 0 },
  wood: { grain: [g('boards', 0.18, 0.18, 0.9, 0.26), g('strand', 0.08, 0.7, 0.6, 0.17), g('strand', 0.2, 1.2, 0.5, 0.12), g('crack', 0.4, 0.4, 0.7, 0.2)], patches: WALL.boards.patches, pull: [0.15, 0.5], grime: [MUD, DUST, MUD, MOSS], gather: settled, edge: 0.25, shine: 0.04 },
};

/** What a colour slot is made of when its part does not say. */
export const SLOT_SURFACE: Readonly<Record<string, Surface>> = { bone: 'bone', hoof: 'shell', beak: 'shell', clay: 'clay', glass: 'glass', stone: 'stone', cord: 'cloth', twine: 'cloth', char: 'stone', bloom: 'feather', stem: 'hide', cap: 'hide', crust: 'stone', seam: 'wood' };
