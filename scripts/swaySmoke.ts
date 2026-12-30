// SWAY: plants bend with the wind by their tile's `sway`, grass ground rolls with bands by its surface's `wave`; still air barely stirs them
import { TILES } from '../src/content/tiles';
import { SURFACES } from '../src/content/surfaces';
import { packFlip, WindSway } from '../src/render/gpu/gpuSway';
import { check, failures } from './smokeKit';

const pics = Object.values(TILES).filter((t) => t.shape === 'billboard' && t.sprite);
const leafy = pics.filter((t) => (t.leafy ?? 0) >= 0.3);
check('every leafy picture (trees, bushes, ferns, reeds, flowers) bends in the wind', leafy.length > 5 && leafy.every((t) => (t.sway ?? 0) > 0), leafy.filter((t) => !t.sway).map((t) => t.id).join(','));
check('  ... and stones never do', pics.filter((t) => t.material === 'stone').every((t) => !t.sway));
const small = TILES[Object.values(TILES).find((t) => t.id === 'fern')?.code ?? 0];
const big = TILES[Object.values(TILES).find((t) => t.id === 'oak')?.code ?? 0];
check('  ... a fern bends further for its height than an oak', (small?.sway ?? 0) > (big?.sway ?? 0) * 2, `${small?.sway} vs ${big?.sway}`);
const both = [true, false].flatMap((flip) => [0, 0.03, 0.15].map((s) => ({ flip, s, v: packFlip(flip, s) })));
check('a billboard keeps its flip and its sway in one number', both.every(({ flip, s, v }) => v < 0 === flip && Math.abs(Math.abs(v) - 1 - s) < 1e-9));
check('grass, brush and sedge ground roll with wind bands, stone and road never', ['grass', 'brush', 'sedge'].every((k) => (SURFACES[k]?.wave ?? 0) > 0) && ['stone', 'road', 'cobble', 'sand'].every((k) => !SURFACES[k]?.wave));
const w = new WindSway();
w.update({ x: 0, y: 0 }, 10);
w.update({ x: 0, y: 0 }, 11);
check('in still air plants lean nowhere and grass shows no bands', Math.hypot(w.lean[0] ?? 0, w.lean[1] ?? 0) === 0 && w.wave[2] === 0 && w.wave[3] === 0);
for (let t = 0; t <= 60; t++) w.update({ x: 0, y: 12 }, 12 + t / 60);
check('in a gale they lean downwind all the way and the bands roll on with it', Math.abs((w.lean[1] ?? 0) - 1) < 1e-6 && Math.abs(w.lean[0] ?? 0) < 1e-6 && w.wave[2] === 1 && (w.wave[3] ?? 0) > 5, `lean ${w.lean[0]},${w.lean[1]} run ${w.wave[3]}`);
const run = w.wave[3] ?? 0;
for (let t = 1; t <= 60; t++) w.update({ x: 0, y: 3 }, 13 + t / 60);
check('  ... a breeze bends them less and rolls the bands slower', (w.lean[1] ?? 0) > 0.1 && (w.lean[1] ?? 0) < 0.5 && (w.wave[3] ?? 0) - run < 2, `lean ${w.lean[1]}, run +${((w.wave[3] ?? 0) - run).toFixed(2)}`);
if (failures()) throw new Error(`${failures()} sway check(s) failed`);
console.log('all sway checks passed');
