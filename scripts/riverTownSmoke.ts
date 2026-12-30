// RIVERS THROUGH TOWNS: street bridges cross at the street's own slant and never touch each other; each district meets its river its own way (stone quays and grand bridges, muddy banks and plank bridges or none).
import { CONTENT, validateContent } from '../src/content';
import { CHUNK_SIZE } from '../src/types';
import { tileCode } from '../src/content/tiles';
import { Simulation, createState } from '../src/sim';
import { landOf } from '../src/sim/world/terrain';
import { spanAt, spanBox, spanCells } from '../src/sim/world/decks';
import { streetBridges } from '../src/sim/world/streetBridges';
import { spansMeet } from '../src/sim/world/crossings';
import { quayTop } from '../src/sim/world/banks';
import type { SiteLayout } from '../src/sim/world/sites';
import { check, failures } from './siteKit';
import { doorOnLand } from '../src/sim/world/cityParts';
import { isWater } from '../src/sim/world/water';

validateContent(CONTENT);
const seed = 1;
const land = landOf(seed);
// Seed 1 has a city with a river through it near (3185, -3650); a few more cities are looked for round it.
const towns: SiteLayout[] = [];
for (const [x, y] of [[3185, -3650], [4462, 3418], [-3224, -1185], [600, -900], [1600, 1600], [-2200, -1800]] as const) {
  for (const s of land.sitesNear(x, y)) if (s.layout.shape === 'city' && s.districtAt && !towns.includes(s)) towns.push(s);
}
let bridges = 0;
let wetDoors = 0;
const ends: { s: ReturnType<typeof streetBridges>[number] }[] = [];
let meet = 0;
let slant = 0;
let kindOk = 0;
let kindAll = 0;
const mud: [number, number] = [0, 0];
const quay: [number, number] = [0, 0];
const walls: { x: number; y: number; block: string }[] = [];
for (const t of towns) {
  const list = streetBridges(land, t);
  bridges += list.length;
  if (ends.length < 6) ends.push(...list.slice(0, 2).map((s) => ({ s })));
  // No house's door opens onto the river.
  wetDoors += t.plan.filter((s) => !doorOnLand(s, (x, y) => isWater(seed, x, y))).length;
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
  // On a stone quay a bridge's ramps land at the quay's height, not in a dip cut into it.
  for (const s of list) for (const { x, y, c } of spanCells(s, spanBox(s))) {
    if (c >= s.c0 && c <= s.c1) continue;
    const q = quayTop(land, t, x, y);
    if (Number.isNaN(q)) continue;
    quay[1]++;
    if (s.top - 1 >= q) quay[0]++;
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
check('no house door opens onto water', wetDoors === 0, `${wetDoors} doors over water`);
check('no two street bridges touch or cross', meet === 0, `${meet} pairs meet`);
check('streets cross rivers at their own slant, not only square', slant > 0, `${slant} of ${bridges} slanted`);
check("a slanted bridge is a kind its district builds", kindAll === 0 || kindOk === kindAll, `${kindOk}/${kindAll}`);
check('bridge ramps land on the quay, not in a dip cut into it', quay[1] > 0 && quay[0] === quay[1], `${quay[0]}/${quay[1]} ramp cells`);
// Streets, lanes and plazas reach down to the water in places, so not every bank point is mud.
check("a poor district's river banks are mud (ground)", mud[1] > 0 && mud[0] / mud[1] > 0.4, `${mud[0]}/${mud[1]}`);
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
  // Each bridge end meets its bank: the cell under a ramp (or level slab) is solid or the ground itself.
  let ok = 0;
  let all = 0;
  for (const { s } of ends) {
    const b = spanBox(s);
    for (let cy = Math.floor(b.y0 / CHUNK_SIZE); cy <= Math.floor(b.y1 / CHUNK_SIZE); cy++) for (let cx = Math.floor(b.x0 / CHUNK_SIZE); cx <= Math.floor(b.x1 / CHUNK_SIZE); cx++) sim.tiles.chunk(cx, cy);
    for (const { x, y, c } of spanCells(s, b)) {
      if (c >= s.c0 && c <= s.c1) continue;
      all++;
      if (land.ground(x + 0.5, y + 0.5) >= s.top - 1.05 || sim.state.volume.shapeAt(x, y, s.top - 2) !== 0) ok++;
    }
  }
  check('bridge ends rest on the bank (no floating ramps)', all > 0 && ok === all, `${ok}/${all} end cells`);
  // Walking on: the ground just past each ramp's foot lies level with it, and the street stops at the deck (no paving under it).
  let flat = 0;
  let ramps = 0;
  let under = 0;
  let paved = 0;
  for (const { s } of ends) {
    const lc = (s.l0 + s.l1 + 1) / 2;
    for (const u of [s.c0 - 2, s.c1 + 3]) {
      const p = spanAt(s, u, lc);
      ramps++;
      if (Math.abs(sim.tiles.ground(p.x, p.y) - (s.top - 1)) < 0.35) flat++;
    }
    const street = sim.tiles.kind(Math.floor(spanAt(s, s.c0 - 3, lc).x), Math.floor(spanAt(s, s.c0 - 3, lc).y));
    for (let c = s.c0; c <= s.c1; c++) {
      const p = spanAt(s, c + 0.5, lc);
      if (sim.tiles.surface(p.x, p.y) > sim.tiles.ground(p.x, p.y) + 0.05) continue; // water under the deck
      under++;
      if (sim.tiles.kind(Math.floor(p.x), Math.floor(p.y)) === street) paved++;
    }
  }
  check('the ground meets each bridge ramp level (no dip or hump stepping on)', ramps > 0 && flat >= ramps * 0.95, `${flat}/${ramps} ends level`);
  check('no street or path is painted under a bridge deck', paved === 0, `${paved}/${under} dry cells under decks paved`);
  check("a rich district's river is walled in stone (3D cells)", walls.length > 0 && stone >= walls.length * 0.7, `${stone}/${walls.length} bank cells walled`);
}
if (failures() > 0) throw new Error(`${failures()} river town check(s) failed`);
