// HEALERS: they keep the sick in the church (a chapel in a village), with beds and a pot there, and every city and most villages have one
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, hauntNow } from '../src/content';
import { type Entity } from '../src/types';

const HOUSES = ['church', 'cathedral', 'chapel'];
const tends = (v: { workplaces: readonly { building: string }[] } | null | undefined): boolean => !!v?.workplaces.some((h) => CONTENT.structures[h.building]?.staff?.roles.includes('healer') && HOUSES.includes(h.building));
const has = { village: [0, 0], haven: [0, 0], city: [0, 0] } as Record<string, [number, number]>;
for (let seed = 1; seed <= 10; seed++) {
  const { sim } = world(seed * 977);
  for (const kind of Object.keys(has)) {
    const v = find(sim, kind);
    const n = has[kind];
    if (!v || !n) continue;
    n[1]++;
    if (tends(v)) n[0]++;
  }
}
const of = (k: string): number => (has[k]?.[0] ?? 0) / Math.max(1, has[k]?.[1] ?? 0);
check('over ten worlds every city has a healer in its church, and most villages in their chapel', of('city') === 1 && of('village') >= 0.8 && of('haven') >= 0.6, JSON.stringify(has));

let { sim, me } = world(4242);
let v = find(sim, 'village');
for (let seed = 1; !tends(v) && seed < 6; seed++) {
  ({ sim, me } = world(seed * 977));
  v = find(sim, 'village');
}
if (v) {
  visit(sim, me, v);
  const name = v.name;
  const loc = () => sim.state.locations.find((l) => l.name === name);
  for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
  const house = v.workplaces.find((h) => HOUSES.includes(h.building));
  const r = house?.geometry.interior;
  const inside = (p: { x: number; y: number }): boolean => !!r && p.x >= r.x0 - 0.5 && p.x <= r.x1 + 1.5 && p.y >= r.y0 - 0.5 && p.y <= r.y1 + 1.5;
  const healer = [...sim.state.entities.values()].find((e): e is Entity => e.npc?.role === 'healer');
  const things = [...sim.state.entities.values()].filter((e) => inside(e.pos)).map((e) => e.def);
  check('the chapel has beds for the sick and a pot', things.includes('bed') && things.includes('cauldron'), things.join());
  check('its sign says whose door it is', [...sim.state.entities.values()].some((e) => !!e.label?.includes('Healer')));
  sim.state.weather.time = 0.45;
  check('its healer spends the day in it', !!healer?.npc && hauntNow(CONTENT, sim.state, healer) === 'work' && inside(healer.npc.haunts.work ?? { x: 0, y: 0 }), JSON.stringify(healer?.npc?.haunts));
  if (healer) {
    for (const k of Object.keys(healer.actor?.sheet.needs ?? {})) if (healer.actor?.sheet.needs) healer.actor.sheet.needs[k] = 0;
    let near = 0;
    for (let i = 0; i < 20 * 60; i++) {
      sim.state.weather.time = 0.45;
      run(sim, 1);
      if (inside(healer.pos)) near++;
    }
    check('and can be found there', near > 20 * 30, `${near} of 1200`);
  }
} else check('a village', false);
if (failures() > 0) throw new Error(`${failures()} healer check(s) failed`);
