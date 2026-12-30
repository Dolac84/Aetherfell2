// Checks: the fallen places below have folk of their own, at home in the ruin by a lit hearth, keeping a routine, staying below, with work for the party, living off fungus beds they cut by hand
import { check, failures, run, world } from './matterKit';
import { CONTENT } from '../src/content';
import { landOf } from '../src/sim/world/terrain';
import { siteSpot } from '../src/sim/world/sites';
import { foodIn, storesOf } from '../src/sim/stores';
import type { Entity } from '../src/types';

// A ruin with several households: one lone family by a doorstep leaves the routine to chance.
const { sim, me } = world(7);
const seed = sim.state.seed;
const land = landOf(seed);
let ruin: { cx: number; cy: number } | null = null;
for (let r = 0; r < 40 && !ruin; r++) for (let q = 0; q < 40 && !ruin; q++) {
  const sp = siteSpot(seed, r, q, (x, y) => land.rawGround(x, y, 3));
  if (sp?.kind === 'ruin') ruin = sp;
}
check('a ruin is found to go under', ruin !== null);
if (ruin) {
  sim.state.queues.travel.push({ to: 'underworld', x: ruin.cx + 6, y: ruin.cy + 6, by: me.id });
  run(sim, 2);
  me.hp = me.maxHp = 1e9;
  const loc = (): number => sim.state.locations.find((l) => l.kind === 'ruin' && Math.hypot(l.pos.x - ruin.cx, l.pos.y - ruin.cy) < 4)?.id ?? -1;
  for (let t = 0; t < 120 && !sim.state.locations.find((l) => l.id === loc())?.populated; t++) run(sim, 20);
  const id = loc();
  const folk = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.npc?.locationId === id && e.npc.role === 'scavenger');
  const here = folk();
  check('in the underworld, the fallen ruin has folk living in it', sim.state.realm === 'underworld' && here.length > 0, `${sim.state.realm}, ${here.length} dwellers`);
  const fires = [...sim.state.entities.values()].filter((e) => e.def === 'firePit' && e.site === id);
  const doors = new Set(here.map((e) => `${e.npc?.door?.out.x},${e.npc?.door?.out.y}`));
  check('each home has a hearth burning at its door', fires.length >= doors.size && here.length > 0, `${fires.length} fires, ${doors.size} doors`);
  const v = sim.state.volume;
  const roofed = here.filter((e) => Number.isFinite(v.ceilingAbove(e.npc?.home.x ?? 0, e.npc?.home.y ?? 0, sim.tiles.ground(e.npc?.home.x ?? 0, e.npc?.home.y ?? 0) + 0.5)));
  check('their homes are in the fallen buildings under the cavern roof (3D cells over them)', roofed.length === here.length, `${roofed.length}/${here.length}`);
  const capsKind = Object.keys(CONTENT.tiles).find((k) => CONTENT.tiles[Number(k)]?.name === 'cave caps');
  const bedsBy = (k: string | undefined): number => {
    let n = 0;
    for (const e of here) for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (String(sim.tiles.kind(Math.floor((e.npc?.home.x ?? 0) + i), Math.floor((e.npc?.home.y ?? 0) + j))) === k) n++;
    return n;
  };
  const caps0 = bedsBy(capsKind);
  check('fungus caps grow in beds by their doors', caps0 > 0, `${caps0} ripe beds`);
  check('each carries a knife to cut them', here.every((e) => e.actor?.weapon === 'knife' || e.actor?.inventory.some((st) => st.id === 'knife')));
  // Hold their lives fixed: whatever roams the cavern that run is down to the shared dice, and this checks their routine.
  for (const e of here) e.hp = e.maxHp = 1e9;
  const start = new Map(here.map((e) => [e.id, { x: e.pos.x, y: e.pos.y }]));
  sim.state.weather.time = 0.3;
  let errands = 0;
  // Cut beds grow back in minutes: the fewest that stood at any time tells whether they were cut.
  let least = caps0;
  for (let k = 0; k < 150; k++) {
    run(sim, 40);
    errands += folk().filter((e) => e.errand).length;
    least = Math.min(least, bedsBy(capsKind));
  }
  const moved = folk().filter((e) => {
    const s = start.get(e.id);
    return s && Math.hypot(e.pos.x - s.x, e.pos.y - s.y) > 3;
  });
  check('by day they walk out about their routine', moved.length > 0, `${moved.length}/${folk().length} moved`);
  check('they stay below (no errand takes them up to the land)', errands === 0, `${errands}`);
  // Dusk: they keep to their door and its beds.
  sim.state.weather.time = 0.75;
  for (let k = 0; k < 55; k++) {
    run(sim, 40);
    least = Math.min(least, bedsBy(capsKind));
  }
  const capsIn = (): number => foodIn(CONTENT, storesOf(sim.state, CONTENT, id)[0]?.stored ?? []) + folk().reduce((a, e) => a + (e.actor?.inventory.filter((st) => st.id === 'caveCaps').reduce((b, st) => b + st.count, 0) ?? 0), 0);
  check('they cut the ripe caps by hand: fewer stand, caps go into their bags and the store', least < caps0 && capsIn() > 0, `${caps0} -> ${least} beds, ${capsIn()} caps carried`);
  const had = capsIn();
  for (const e of folk()) if (e.actor?.sheet.needs) e.actor.sheet.needs.hunger = 0.95;
  for (let k = 0; k < 20; k++) run(sim, 40);
  const fed = folk().filter((e) => (e.actor?.sheet.needs?.hunger ?? 1) < 0.8);
  check('hungry, they eat of the caps (their own or the store\'s)', fed.length > 0, `${had} -> ${capsIn()} caps, ${fed.length} fed`);
  const q = sim.state.quests.find((qq) => here.some((e) => e.id === qq.giver));
  check('a dweller asks for help with what lives below', !!q && CONTENT.habitats.some((h) => h.realm === 'underworld' && h.thing === q.targetKind), q?.title ?? 'none');
}
console.log(failures() === 0 ? "dweller checks passed" : `${failures()} dweller checks FAILED`);
if (failures() > 0) throw new Error("dweller checks failed");
