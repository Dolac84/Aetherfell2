// WAYS DOWN: no way into the underworld is taken by pressing a key; every place that rolls a stair down raises it as a
// walk-in barrow (its own buildings give way, water moves it), and a delver walks each one down into the underworld.
import { Simulation, createState } from '../src/sim';
import { CONTENT } from '../src/content';
import { landOf } from '../src/sim/world/terrain';
import { rawSiteInRegion } from '../src/sim/world/sites';
import { featureRoll } from '../src/sim/world/siteKinds';
import { passageWalk } from '../src/sim/world/passageWalk';
import { isWater } from '../src/sim/world/water';
import type { Entity } from '../src/types';
import { emptyInput } from '../src/types';
import { check, failures } from './smokeKit';

const pressed = Object.entries(CONTENT.things).filter(([, d]) => d.portal && d.portal.walk === undefined).map(([id]) => id);
check('no way between realms is taken by pressing a key', pressed.length === 0, pressed.join(', '));
check('no realm raises a press-a-key stair where a party arrives', Object.values(CONTENT.realms).every((r) => r.arrival === undefined));
const built = Object.values(CONTENT.sites).flatMap((s) => s.population ?? []).filter((e) => e.build);
check('every stair a place rolls is raised as a walk-in structure', built.length > 0 && built.every((e) => !!CONTENT.structures[e.build ?? '']?.passage));

// Across three worlds: each stair rolled is raised, unless the place stands nearly all in water.
let wanted = 0;
let raised = 0;
let drowned = 0;
let homeless = 0;
const near: { seed: number; x: number; y: number }[] = [];
for (const seed of [4242, 7, 99]) {
  const land = landOf(seed);
  for (let ry = -6; ry <= 6; ry++) for (let rx = -6; rx <= 6; rx++) {
    const site = rawSiteInRegion(seed, rx, ry, (x, y) => land.rawGround(x, y, 3));
    if (!site) continue;
    let want = 0;
    (CONTENT.sites[site.kind]?.population ?? []).forEach((e, k) => {
      if (e.build) for (let n = 0; n < e.count; n++) if (featureRoll(seed, site.rx, site.ry, k, n, e.chance)) want++;
    });
    const got = site.plan.filter((s) => CONTENT.structures[s.id]?.passage);
    wanted += want;
    raised += got.length;
    homeless += site.houses.filter((h) => !site.plan.includes(h.structure)).length;
    if (got.length < want) {
      let wet = 0;
      let all = 0;
      for (let y = -site.radius; y <= site.radius; y++) for (let x = -site.radius; x <= site.radius; x++) if (x * x + y * y <= site.radius ** 2) {
        all++;
        if (isWater(seed, site.cx + x + 0.5, site.cy + y + 0.5)) wet++;
      }
      if (wet / all < 0.5) check(`a stair rolled at the ${site.kind} at ${site.cx},${site.cy} is raised`, false, `${got.length}/${want}, wet ${(wet / all).toFixed(2)}`);
      else drowned++;
    }
    if (seed === 4242) for (const b of got) near.push({ seed, x: b.x + 1, y: b.y + 1 });
  }
}
check('every stair rolled on dry enough ground is raised as a barrow', raised + drowned >= wanted && wanted > 40, `${raised} raised, ${drowned} drowned, ${wanted} rolled`);
check('a building cleared for a stair takes its home with it (no one lives in a house that is not there)', homeless === 0, `${homeless}`);

// Walk the nearest down, as a player does: in at the mouth, down the stair, along the hallway, past the way.
near.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
let down = 0;
const tried = near.slice(0, 8);
for (const t of tried) {
  const walk = passageWalk(t.seed, t, landOf(t.seed));
  if (!walk) continue;
  const sim = new Simulation(createState(t.seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const me = sim.state.entities.get(sim.state.players['local'] ?? -1);
  const p0 = walk.pts[0];
  if (!me || !p0) continue;
  const put = (e: Entity): void => {
    e.pos.x = e.prev.x = p0.x;
    e.pos.y = e.prev.y = p0.y;
    e.z = e.prevZ = sim.tiles.ground(p0.x, p0.y) + 0.5;
    e.vel.x = e.vel.y = e.vz = 0;
  };
  let seq = 0;
  const tick = (angle: number, forward: number): void => {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, angle), forward } });
    sim.step();
  };
  for (let i = 0; i < 1500 && ![...sim.state.entities.values()].some((e) => e.def === 'wayDown'); i++) {
    tick(0, 0);
    put(me);
  }
  // Whatever guards the mouth (a ruin's fire plates) is a fight, not a wall: walk past it unhurt.
  let next = 1;
  for (let i = 0; i < 600 && sim.state.realm === 'overworld' && next < walk.pts.length; i++) {
    const p = walk.pts[next];
    if (!p) break;
    tick(Math.atan2(p.y - me.pos.y, p.x - me.pos.x), 1);
    me.hp = Math.max(me.hp, 50);
    if (Math.hypot(p.x - me.pos.x, p.y - me.pos.y) < 0.6) next++;
  }
  if (sim.state.realm === 'underworld') down++;
  else check(`the barrow at ${t.x},${t.y} can be walked down`, false, `stopped at ${me.pos.x.toFixed(1)},${me.pos.y.toFixed(1)} z ${me.z.toFixed(1)}`);
}
check('a delver walks down every barrow tried into the underworld', tried.length >= 6 && down === tried.length, `${down}/${tried.length}`);

// An old save may hold a stair that has left the game: it is left behind, and the rest loads.
{
  const sim = new Simulation(createState(5));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const me = sim.state.entities.get(sim.state.players['local'] ?? -1);
  const old = me ? { ...me, id: sim.state.nextEntityId++, def: 'descent', player: undefined } : undefined;
  if (old) sim.state.entities.set(old.id, old);
  const loaded = Simulation.fromSave(sim.save());
  check('a save holding an old press-a-key stair loads without it', !!loaded && !!old && !loaded.state.entities.has(old.id) && loaded.state.entities.has(me?.id ?? -1));
}

if (failures()) throw new Error(`${failures()} stair check(s) failed`);
