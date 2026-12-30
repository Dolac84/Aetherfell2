// TOWNS LIVE ON: robbers camp and lie in wait clear of towns and start nothing with bystanders, folk let old jobs go, the watch eats from the store, streets are tidied but a traveller's home is left alone
import { check, failures, find, run, visit, world } from './siteKit';
import { spawner } from './smokeKit';
import { CONTENT, thingDef, ticksPerHour } from '../src/content';
import { clearHome } from '../src/sim/groupChoice';
import { claimHome } from '../src/sim/rpg/placing';
import type { Entity, SimContext } from '../src/types';

check('nobody of a place stands frozen between seen and asleep', CONTENT.rules.sites.keep <= CONTENT.rules.awake);
check('the watch fetches its food from the store like anyone', !!thingDef(CONTENT, 'guard').mind?.likes?.['chores']);

const { sim, me } = world(4242);
const s = sim.state;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const { spawn } = spawner(sim);
const v = find(sim, 'village');
if (!v) throw new Error('no village');
visit(sim, me, v);
const loc = () => s.locations.find((l) => l.name === v.name);
for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
const l = loc();
if (!l) throw new Error('not found');
if (me.player) me.player.cheats = { god: true };
const folk = (): Entity[] => [...s.entities.values()].filter((e) => e.npc?.locationId === l.id && !e.dead && !e.errand);

const camp = clearHome(ctx, 'raiders', { x: l.pos.x + 5, y: l.pos.y });
check('a robbers\' camp is pitched clear of the village', Math.hypot(camp.x - l.pos.x, camp.y - l.pos.y) > l.radius + CONTENT.rules.places.outside, `${Math.hypot(camp.x - l.pos.x, camp.y - l.pos.y).toFixed(0)} m off, village ${l.radius} m`);

// One of a band passing a farmer by, neither having struck the other.
{
  s.weather.time = 0.4;
  const mark = folk().find((e) => e.npc?.role !== 'guard');
  if (mark) {
    const r = spawn('raider', mark.pos.x + 3, mark.pos.y, { z: mark.z, prevZ: mark.z });
    const others = folk().filter((e) => e.id !== mark.id);
    for (const e of others) s.entities.delete(e.id);
    if (r.ai) r.ai.raid = { until: s.tick + 9999, off: { x: r.pos.x, y: r.pos.y }, take: true };
    const hp = mark.hp;
    run(sim, 200);
    check('a robber here for the goods leaves a bystander alone', !mark.dead && mark.hp >= hp, `${hp} -> ${mark.hp}`);
    s.entities.delete(r.id);
    for (const e of others) s.entities.set(e.id, e);
  }
}

{
  const e = folk()[0];
  if (e?.ai && e.actor) {
    e.ai.tend = { job: 'mend', place: l.id, x: 0, y: 0, z: 0, until: s.tick - 1 };
    e.actor.sheet.needs = { hunger: 0.9, rest: 0.9, company: 0, coin: 0, roam: 0 };
    run(sim, 60);
    check('a job past its time is let go, however pressing their needs', !e.ai.tend);
  }
}

// Something lost lies in the street, and the same by a traveller's bed: of an evening the first is fetched in, the second is not theirs to take.
{
  for (const e of [...s.entities.values()]) if (e.item && Math.hypot(e.pos.x - l.pos.x, e.pos.y - l.pos.y) < l.radius + 60) s.entities.delete(e.id);
  for (const e of folk()) if (e.actor) e.actor.sheet.needs = { hunger: 0, rest: 0, company: 0, coin: 0, roam: 0 };
  s.weather.time = CONTENT.rules.day.afternoonUntil + 0.01;
  const sq = l.landmarks?.['square'] ?? l.pos;
  const lay = (x: number, y: number, id: string): Entity | undefined => {
    ctx.dropItems(x, y, sim.tiles.ground(x, y) + 0.3, [{ id, count: 1 }]);
    const o = [...s.entities.values()].filter((e) => e.item?.id === id).at(-1);
    if (o) o.age = 24 * ticksPerHour(CONTENT);
    return o;
  };
  const [hx, hy] = [sq.x + 25, sq.y];
  claimHome(ctx, me, spawn('bed', hx, hy, { z: sim.tiles.ground(hx, hy), prevZ: sim.tiles.ground(hx, hy) }));
  const home = s.homes?.at(-1);
  if (home) home.radius = 6;
  const mine = lay(hx + 2, hy, 'bronzeBar');
  const lost = lay(sq.x - 3, sq.y, 'ironBar');
  let fetched = false;
  let touched = false;
  for (let t = 0; t < 20 * 90; t++) {
    run(sim, 1);
    for (const e of folk()) {
      if (e.ai?.tend?.from === lost?.id && lost) fetched = true;
      if (e.ai?.tend?.from === mine?.id && mine) touched = true;
    }
  }
  check('what lies lost in the street is fetched in of an evening', fetched);
  check('what lies about a traveller\'s home is left there', !!mine && !mine.dead && !touched);
}

console.log(failures() === 0 ? 'livingTownSmoke: all passed' : `livingTownSmoke: ${failures()} failed`);
