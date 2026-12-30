// SEASONS: the year turns warmth, day length and colour; winter lays snow by one rule on ground and roofs, cleared ground drifts over, trees shed and leaf again.
import { check, failures, world } from './smokeKit';
import { CONTENT, YEAR, isNight, lieAt, seasonName, seasonWarmth, sunHeight, yearPhase } from '../src/content';
import { groundTile } from '../src/content/matterStates';
import { TURNS } from '../src/content/year';
import { turnAt } from '../src/content/yearClock';
import { shapeId } from '../src/content/shapes';
import { tileCode, TILES } from '../src/content/tiles';
import { heatAt } from '../src/sim/world/climate';
import { warm } from '../src/sim/effects/temperature';
import { GROUND_Z, shapeByte } from '../src/types';
import type { SimContext, WeatherState } from '../src/types';
import { TileBillboards } from '../src/render/raycaster/tileBillboards';
import { floraYear } from '../src/render/raycaster/floraYear';
import { artPaintOn, assemble, thinned } from '../src/render/entities/assembler';

const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const w = sim.state.weather;
const T = sim.tiles;
w.time = 0.5;
/** The day the year stands at `phase`. */
const dayAt = (phase: number): number => Math.round(((phase - YEAR.start + 1) % 1) * YEAR.days) + 1;
const at = (phase: number, time = 0.5): WeatherState => ({ ...w, day: dayAt(phase), time });

check('a world starts in spring and the four seasons follow', ['spring', 'summer', 'autumn', 'winter'].every((s, i) => seasonName(at(0.125 + i * 0.25)).includes(s)) && seasonName({ day: 1, time: 0.4 }).includes('spring'), [0, 1, 2, 3].map((i) => seasonName(at(0.125 + i * 0.25))).join(', '));
const hours = (phase: number): number => Array.from({ length: 240 }, (_, i) => i / 240).filter((t) => !isNight(CONTENT.rules.day, at(phase, t))).length / 10;
check('winter is colder, its days shorter and its sun lower than summer', seasonWarmth(at(0.875)) < -0.2 && seasonWarmth(at(0.5)) > 0.05 && hours(0.875) < hours(0.375) - 2 && sunHeight(CONTENT.rules.day, at(0.875)) < 0.8, `light ${hours(0.875)} h against ${hours(0.375)} h`);

const mild = (() => {
  for (let j = 0; j < 40; j++)
    for (let i = 0; i < 40; i++) {
      const x = i * 3000 + 500;
      const y = j * 3000 + 500;
      const h = heatAt(sim.state.seed, x, y, T.ground(x, y));
      if (T.ground(x, y) > T.waterLevel(x, y) + 1 && h > 0.42 && h < 0.5) return { x, y };
    }
  return null;
})();
check('the world has mild land', !!mild);
if (mild) {
  const { x, y } = mild;
  const grass = tileCode('grass');
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 10; i++) T.setKind(x + i, y + j, grass as 0);
  const rz = Math.floor(T.ground(x + 6.5, y + 0.5)) + 4;
  for (let j = -1; j <= 1; j++) for (let i = 5; i <= 7; i++) sim.state.volume.set(x + i, y + j, rz, shapeByte(shapeId('cube'), 0), tileCode('flagstone'));
  me.pos.x = me.prev.x = x + 0.5;
  me.pos.y = me.prev.y = y + 0.5;
  me.z = me.prevZ = T.ground(x + 0.5, y + 0.5);
  const land = heatAt(sim.state.seed, x, y, T.ground(x, y));
  const snow = (i: number, z = GROUND_Z): number => ctx.matter.get('snow', x + i, y, z);
  w.day = dayAt(0.375);
  check('no snow lies on mild land in summer', snow(0) === 0 && snow(6, rz) === 0);
  const h0 = T.heat(x, y);
  w.day = dayAt(0.9);
  check('the same spot is much colder in winter, though the land (and so its biome) is the same', T.heat(x, y) < h0 - 0.3 && heatAt(sim.state.seed, x, y, T.ground(x, y)) === land, `${h0.toFixed(2)} -> ${T.heat(x, y).toFixed(2)}`);
  check('winter lies white on the open ground', snow(0) > 180 && groundTile(T, x, y) === tileCode('snow'), `snow ${snow(0)}`);
  check('  ... and on a roof (a 3D cell), not on the ground under it', snow(6, rz) > 60 && snow(6) === 0, `roof ${snow(6, rz)}, under ${snow(6)}`);
  check('  ... by a rule of place and day that everyone works out alike', Math.abs(lieAt(T.heat(x, y), x, y) * 255 - snow(0)) < 2);
  warm(ctx, x + 1, y, GROUND_Z, 120);
  const cleared = snow(1);
  check("a fire's heat clears a patch of it, and leaves it wet", cleared < 20 && ctx.matter.get('wet', x + 1, y, GROUND_Z) > 0, `snow ${cleared}`);
  warm(ctx, x + 6, y, rz, 160);
  check('  ... on the roof too', snow(6, rz) < 20, `snow ${snow(6, rz)}`);
  for (let i = 0; i < 20 * 400 && snow(1) <= cleared + 30; i++) sim.step();
  check('  ... which drifts over again', snow(1) > cleared + 30, `snow ${snow(1)}`);
  w.day = dayAt(0.9) + YEAR.days - Math.round(0.52 * YEAR.days);
  check('by summer it is gone', snow(0) === 0, seasonName(w));

  // Trees near the eye, as they are drawn through the year.
  T.setKind(x + 3, y, tileCode('oak') as 0);
  const look = (phase: number): { green: number; red: number; solids: number; snow: number } => {
    w.day = dayAt(phase);
    let got = { green: 0, red: 0, solids: 0, snow: 0 };
    new TileBillboards().each(T, x + 0.5, y + 0.5, T.ground(x, y) + 1.6, 1, 0, 0, 1, floraYear(w, sim.state.realm), (b) => {
      if (TILES[b.kind]?.name !== 'oak' || !b.bank) return;
      const c = b.colours?.[Object.keys(b.bank.asm.def.colors).indexOf('leaf') + 1] ?? 0;
      got = { green: (c >>> 8) & 255, red: c & 255, solids: b.bank.asm.solids.length, snow: b.snow };
    });
    return got;
  };
  const summer = look(0.375);
  const autumn = look(0.63);
  const winter = look(0.9);
  const spring = look(0.2);
  check('an oak is green in summer, gold or red in autumn', summer.green > summer.red && autumn.red > autumn.green, `summer ${summer.red}/${summer.green}, autumn ${autumn.red}/${autumn.green}`);
  check('  ... bare in winter, with snow on its limbs, and in leaf again in spring', winter.solids < summer.solids && winter.solids > 8 && winter.snow > 0.5 && spring.solids === summer.solids && spring.green > spring.red, `${winter.solids} of ${summer.solids} parts`);
  // Pictures painted on another core: this one never brings any.
  const kept = new TileBillboards();
  const drawn = (phase: number): boolean => {
    w.day = dayAt(phase);
    let seen = false;
    kept.each(T, x + 0.5, y + 0.5, T.ground(x, y) + 1.6, 1, 0, 0, 1, floraYear(w, sim.state.realm), (b) => (seen ||= TILES[b.kind]?.name === 'oak'));
    return seen;
  };
  const before = drawn(0.375);
  artPaintOn({ workers: 1, ask: () => undefined });
  const turning = Array.from({ length: 12 }, () => drawn(0.9)).every((v) => v);
  artPaintOn(null);
  check('a tree turning bare keeps its old picture until the new one is painted', before && turning);
}
const oak = CONTENT.art.oak;
if (oak) {
  const a = assemble('oak', oak, 1);
  const bare = thinned(a, Object.keys(oak.colors).reduce<number[]>((k, s) => [...k, s === 'bark' ? 1 : 0], [1]));
  check('a bare oak keeps its own trunk and branches', bare.solids.every((s) => a.solids.includes(s)) && bare.solids.length > 8, `${bare.solids.length} parts`);
}
check('no kind of growth jumps as the year comes round', Object.keys(TURNS).every((id) => Array.from({ length: 480 }, (_, i) => i / 480).every((p) => { const a = turnAt(id, p), b = turnAt(id, p + 1 / 480); return a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < 0.12); })));
check('phase runs once round in a year', Math.abs(yearPhase({ day: 1 + YEAR.days, time: 0 }) - yearPhase({ day: 1, time: 0 })) < 1e-9);
if (failures()) throw new Error(`${failures()} season check(s) failed`);
console.log('all season checks passed');
