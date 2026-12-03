// RIVERS THROUGH TOWNS: street bridges cross at the street's own slant and never touch each other; each district meets its river its own way (stone quays and grand bridges, muddy banks and plank bridges or none).
import { CONTENT, validateContent } from '../src/content';
import { CHUNK_SIZE } from '../src/types';
import { tileCode } from '../src/content/tiles';
import { Simulation, createState } from '../src/sim';
import { landOf } from '../src/sim/world/terrain';
import { spanAt, spanBox } from '../src/sim/world/decks';
import { streetBridges } from '../src/sim/world/crossings';
import { spansMeet } from '../src/sim/world/crossings';
import type { SiteLayout } from '../src/sim/world/sites';
import { check, failures } from './siteKit';

validateContent(CONTENT);
const seed = 1;
const land = landOf(seed);
// Seed 1 has a city with a river through it near (-897, 1111); a few more cities are looked for round it.
const towns: SiteLayout[] = [];
for (const [x, y] of [[-897, 1111], [-1500, 900], [600, -900], [1600, 1600], [-2200, -1800]] as const) {
  for (const s of land.sitesNear(x, y)) if (s.layout.shape === 'city' && s.districtAt && !towns.includes(s)) towns.push(s);
}
let bridges = 0;
let meet = 0;
let slant = 0;
let kindOk = 0;
let kindAll = 0;
const mud: [number, number] = [0, 0];
const walls: { x: number; y: number; block: string }[] = [];
for (const t of towns) {
  const list = streetBridges(land, t);
  bridges += list.length;
  list.forEach((a, i) => list.forEach((b, j) => (i < j && spansMeet(a, b, 0) ? meet++ : 0)));
  slant += list.filter((s) => s.turn).length;
  // Each bridge is a kind its own district builds.
  for (const s of list) {
    const p = spanAt(s, (s.c0 + s.c1 + 1) / 2, (s.l0 + s.l1 + 1) / 2);
    const looks = s.turn ? t.districtAt?.(Math.floor(p.x), Math.floor(p.y))?.river?.bridges : undefined;
    if (!looks) continue;
    kindAll++;
    if (looks.includes(s.look)) kindOk++;
  }
  // The banks: a poor district's dry bank is mud; a walled district's is stone in the 3D layer.
  for (let y = Math.floor(t.cy - t.radius); y < t.cy + t.radius; y += 2) {
    for (let x = Math.floor(t.cx - t.radius); x < t.cx + t.radius; x += 2) {
      const r = t.districtAt?.(x, y)?.river;
      if (!r || (!r.bank && !r.wall)) continue;
      const ws = land.waterSpotAt(x + 0.5, y + 0.5);
      if (!ws || !ws.flows || ws.edge < 0.2 || ws.edge > 0.8) continue;
      if (r.bank) (mud[1]++, t.paint?.(x, y) === tileCode(r.bank.tile) && mud[0]++);
      // (bridges keep their ends clear of the wall)
      if (r.wall && walls.length < 12 && !list.some((b) => { const k = spanBox(b); return x >= k.x0 - 2 && x <= k.x1 + 2 && y >= k.y0 - 2 && y <= k.y1 + 2; })) walls.push({ x, y, block: r.wall.block });
    }
  }
}
check('cities with rivers plan street bridges', bridges >= 4, `${bridges} bridges in ${towns.length} cities`);
check('no two street bridges touch or cross', meet === 0, `${meet} pairs meet`);
check('streets cross rivers at their own slant, not only square', slant > 0, `${slant} of ${bridges} slanted`);
check("a slanted bridge is a kind its district builds", kindAll === 0 || kindOk === kindAll, `${kindOk}/${kindAll}`);
check("a poor district's river banks are mud (ground)", mud[1] > 0 && mud[0] / mud[1] > 0.8, `${mud[0]}/${mud[1]}`);
// The walls stand in the 3D layer: stone at the street's height with a low wall along the water.
{
  const sim = new Simulation(createState(seed));
  let stone = 0;
  for (const w of walls) {
    sim.tiles.chunk(Math.floor(w.x / CHUNK_SIZE), Math.floor(w.y / CHUNK_SIZE));
    const v = sim.state.volume;
    let hit = false;
    for (let z = -4; z < 99; z++) if (v.shapeAt(w.x, w.y, z) !== 0 && v.matAt(w.x, w.y, z) === tileCode(w.block)) hit = true;
    if (hit) stone++;
    else console.log('  open bank', w.x, w.y);
  }
  check("a rich district's river is walled in stone (3D cells)", walls.length > 0 && stone >= walls.length * 0.7, `${stone}/${walls.length} bank cells walled`);
}
if (failures() > 0) throw new Error(`${failures()} river town check(s) failed`);
