// A YEAR LIVED: fields, stores, prices, beasts, roads and talk go round with the seasons, and towns nobody visits come through years of winters.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, YEAR, harvest, seasonOf, seasonWarmth, ticksPerHour } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { foodIn, storesOf } from '../src/sim/stores';
import { choose } from '../src/sim/groupChoice';
import { fieldsNow } from '../src/sim/world/worldPopulate';
import { landWarmth } from '../src/sim/world/climate';
import type { Entity, Group, SimContext } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const S = sim.state;
const dayAt = (phase: number): number => Math.round(((phase - YEAR.start + 1) % 1) * YEAR.days) + 1;
const DAY = Math.round(ticksPerHour(CONTENT) * 24);
/** Goes on `days` days and runs the upkeep of the places. */
const later = (days: number): void => {
  S.tick += DAY * days;
  S.weather.day += days;
  S.tick += CONTENT.rules.places.every - (S.tick % CONTENT.rules.places.every) - 1;
  run(sim, 2);
};
check('the fields bring in most in autumn and nothing in winter, as much over the year as before', harvest({ day: dayAt(0.6), time: 0.5 }) > 1.8 && harvest({ day: dayAt(0.9), time: 0.5 }) === 0 && Math.abs(Array.from({ length: YEAR.days }, (_, i) => harvest({ day: i + 1, time: 0.5 })).reduce((a, b) => a + b, 0) / YEAR.days - 1) < 0.05);

const v = find(sim, 'village');
check('a village', !!v);
if (v) {
  visit(sim, me, v);
  const l = S.locations.find((q) => q.name === v.name);
  for (let t = 0; t < 20 * 60 && !l?.populated; t++) run(sim, 1);
  const kinds = (): Record<string, number> => {
    const n: Record<string, number> = { wheat: 0, sprouts: 0, furrow: 0 };
    if (l) for (let y = Math.floor(l.pos.y - l.radius); y <= l.pos.y + l.radius; y++) for (let x = Math.floor(l.pos.x - l.radius); x <= l.pos.x + l.radius; x++) for (const k in n) if (sim.tiles.kind(x, y) === tileCode(k)) n[k]!++;
    return n;
  };
  const spring = kinds();
  check('in spring its fields stand green or bare, not ripe', !!l?.populated && spring.wheat === 0 && spring.sprouts! + spring.furrow! > 20, JSON.stringify(spring));
  if (l) {
    // Warm days ripen what stands green; the hard frost takes what is still out.
    const grown = (days: number): void => {
      S.tick += DAY * days;
      S.weather.day += days;
      S.tick -= S.tick % 20;
      for (let k = 0; k < 20 * 20 && [...S.later.values()].some((t) => t <= S.tick && k < 20 * 6); k++) run(sim, 1);
    };
    S.weather.day = dayAt(0.3);
    for (let k = 0; k < 4; k++) grown(2);
    const summer = kinds();
    check('by late summer the wheat stands ripe', summer.wheat! > spring.wheat! + 10, JSON.stringify(summer));
    S.weather.day = dayAt(0.88);
    grown(1);
    const winter = kinds();
    const air = sim.tiles.heat(l.pos.x, l.pos.y);
    check('what still stands at the hard frost is lost', air > 0.12 || winter.wheat! < summer.wheat! / 2, `${JSON.stringify(winter)}, air ${air.toFixed(2)}`);
    fieldsNow(ctx, l);
  }
  // Years go by with nobody there to see.
  const folk = [...S.entities.values()].filter((e): e is Entity => !!e.npc && e.npc.locationId === l?.id && !e.dead);
  const id = l?.id ?? -1;
  me.pos.x = me.prev.x = me.pos.x + 4000;
  run(sim, 40);
  const lows: number[] = [];
  const log: string[] = [];
  let bare = 0;
  let folkDays = 0;
  let starving = 0;
  S.weather.day = dayAt(0.13) + YEAR.days;
  for (let d = 0; d < YEAR.days * 4; d++) {
    later(1);
    const food = storesOf(S, CONTENT, id).reduce((n, s) => n + foodIn(CONTENT, s.stored ?? []), 0);
    if (food === 0) bare++;
    const live = [...S.entities.values(), ...[...S.asleep.values()].flat()].filter((e) => e.npc?.locationId === id && e.npc.seat !== undefined && !e.dead);
    folkDays += live.length;
    starving += live.filter((e) => (e.actor?.sheet.needs?.['hunger'] ?? 0) >= 0.9).length;
    lows.push(food);
    if (d % 3 === 0) log.push(`${seasonOf(S.weather).id[1]}${food}`);
  }
  console.log('INFO', folk.length, 'folk', log.join(' '));
  const of = (id: string): number[] => lows.filter((_, d) => seasonOf({ day: S.weather.day - lows.length + 1 + d, time: S.weather.time }).id === id);
  const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  check('the store is fullest going into winter and lowest in spring', mean(of('autumn')) > mean(of('spring')), `${['spring', 'summer', 'autumn', 'winter'].map((s) => `${s} ${mean(of(s)).toFixed(0)}`).join(', ')}`);
  check('years with nobody by leave it alive and mostly fed', folkDays > lows.length * 5 && starving < folkDays * 0.12 && bare < lows.length * 0.35 && lows.slice(-YEAR.days).some((n) => n > 0), `${(folkDays / lows.length).toFixed(1)} folk, ${starving} of ${folkDays} folk-days starving, ${bare} bare days of ${lows.length}`);
}
// The roads: caravans take none in deep winter, and go again when it eases.
const g = S.groups?.list.find((q: Group) => q.kind === 'caravan' && !q.lost);
if (g) {
  g.needs = { trade: 1, rest: 0 };
  const cold = CONTENT.groups.caravan?.winters ?? 0;
  /** A town the roads out of are used in summer, and the coldest such land of this kind. */
  const goes = (at: { x: number; y: number }, phase: number): boolean => { S.weather.day = dayAt(phase); return CONTENT.journeys[choose(ctx, g, at).id]?.to !== 'home'; };
  for (const o of S.groups?.list ?? []) if (o !== g) o.lost = true;
  for (const b of Object.values(S.ledger?.books ?? {})) if (b) b.log = [];
  const winter = seasonWarmth({ day: dayAt(0.9), time: S.weather.time });
  const homes = Array.from({ length: 900 }, (_, i) => ({ x: g.home.x + ((i % 30) - 15) * 700, y: g.home.y + (Math.floor(i / 30) - 15) * 700 }));
  const cold0 = homes.filter((p) => landWarmth(S.seed, p.x, p.y) + winter < cold - 0.02).find((p) => goes(p, 0.4));
  const mild0 = homes.filter((p) => landWarmth(S.seed, p.x, p.y) + winter > cold + 0.02).find((p) => goes(p, 0.4));
  check('a caravan that trades in summer stays home when winter shuts the roads', !!cold0 && !goes(cold0, 0.9));
  check('  ... and where winters are mild it goes on trading', !!mild0 && goes(mild0, 0.9));
} else check('a caravan', false);
const bear = CONTENT.habitats.find((h) => h.thing === 'bear');
check('bears sleep the winter out and are about most in autumn', bear?.seasons?.winter === 0 && (bear.seasons.autumn ?? 1) > 1);
check('folk have a word for every season and the one coming', ['spring', 'summer', 'autumn', 'winter'].every((s) => Object.values(CONTENT.barks).some((b) => !!b[`season.${s}`] && !!b[`before.${s}`]) && Object.values(CONTENT.talk.larder).some((q) => q.season === s)));
if (failures()) throw new Error(`${failures()} year check(s) failed`);
console.log('all year checks passed');
