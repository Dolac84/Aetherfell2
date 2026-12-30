// Headless checks: the snowy mountains and the great desert against plain land: the lie of them, what each has and lacks, what the best gear takes, who hauls between them, and their border as you cross it.
import { CONTENT, paysIn, waysOf } from '../src/content';
import type { Simulation } from '../src/sim';
import { makeQuest, wayTo } from '../src/sim/quests';
import { landWarmth } from '../src/sim/world/climate';
import { reply } from '../src/sim/social/answers';
import { tradeView } from '../src/sim/social/trade';
import { makeRng } from '../src/sim/rng';
import { planWay } from '../src/sim/world/errandPlan';
import { goodsOf } from '../src/sim/stores';
import { countriesRound, countryAt, countryOf } from '../src/sim/world/countries';
import type { SiteLayout } from '../src/sim/world/sites';
import type { Entity, SimContext } from '../src/types';
import { addItem, bagOf } from '../src/types';
import { calmSkies } from './smokeKit';
import { check, failures, run, visit, world } from './siteKit';

declare const process: { exit(code: number): never };
const LANDS = ['mountains', 'desert'] as const;
type Place = { sim: Simulation; me: Entity; ctx: SimContext; site: SiteLayout; folk: Entity[]; loc: number };

/** A traveller come to the nearest village wholly inside a country (or on plain land), its folk about it. */
const siteId = (sim: Simulation, s: SiteLayout): number => sim.state.locations.find((l) => l.name === s.name)?.id ?? -1;

function come(land: string | undefined): Place {
  const { sim, me } = world();
  calmSkies(sim);
  const seed = sim.state.seed;
  let site: SiteLayout | undefined;
  for (let r = land ? 1500 : 0; r < 9000 && !site; r += 250) for (let a = 0; a < 24 && !site; a++) {
    const [x, y] = [r * Math.cos((a * Math.PI) / 12), r * Math.sin((a * Math.PI) / 12)];
    const at = countryAt(seed, x, y);
    if (land ? at?.id !== land || at.share < 1 : !!at) continue;
    site = sim.terrain.sitesNear(x, y).find((s) => s.kind === 'village' && (land ? countryAt(seed, s.cx, s.cy)?.id === land && countryAt(seed, s.cx, s.cy)?.share === 1 : !countryAt(seed, s.cx, s.cy)));
  }
  if (!site) throw new Error(`no village in ${land ?? 'plain land'}`);
  visit(sim, me, site);
  // Long enough for its store to be filled.
  run(sim, CONTENT.rules.places.every);
  me.hp = me.maxHp;
  const loc = siteId(sim, site);
  return { sim, me, ctx: (sim as unknown as { ctx: SimContext }).ctx, site, loc, folk: [...sim.state.entities.values()].filter((e) => e.npc?.locationId === loc) };
}

const plain = come(undefined);
const far = { mountains: come('mountains'), desert: come('desert') };
const C = CONTENT;

// The lie of them: home is plain, both lie within reach, and each is the land its name says.
{
  const { sim } = plain;
  const seed = sim.state.seed;
  const near = new Set(countriesRound(seed, 0, 0, 1).map((k) => k.id));
  check('where you start is plain land, with both countries within a few days of it', !countryAt(seed, 0, 0) && near.size === LANDS.length, [...near].join(', '));
  const at: Record<string, { n: number; high: number; top: number; warm: number; sea: number; tiles: Record<string, number> }> = {};
  for (let y = -7000; y <= 7000; y += 110) for (let x = -7000; x <= 7000; x += 110) {
    const k = countryAt(seed, x, y);
    if (k && k.share < 1) continue;
    const a = (at[k?.id ?? 'plain'] ??= { n: 0, high: 0, top: 0, warm: 0, sea: 0, tiles: {} });
    const h = sim.terrain.ground(x, y);
    a.n++;
    if (h <= 0) { a.sea++; continue; }
    a.high += h;
    a.top = Math.max(a.top, h);
    a.warm += landWarmth(seed, x, y);
    const b = sim.terrain.biomeAt(x, y, h);
    a.tiles[b] = (a.tiles[b] ?? 0) + 1;
  }
  const mean = (l: string, k: 'high' | 'warm'): number => (at[l]?.[k] ?? 0) / Math.max(1, (at[l]?.n ?? 0) - (at[l]?.sea ?? 0));
  const show = Object.entries(at).map(([l, a]) => `${l}: ${a.n}, sea ${((100 * a.sea) / a.n).toFixed(0)}%, high ${mean(l, 'high').toFixed(0)} (top ${a.top.toFixed(0)}), warmth ${mean(l, 'warm').toFixed(2)}, ${JSON.stringify(a.tiles)}`).join(' | ');
  check('the mountains stand high and cold over everything else', mean('mountains', 'high') > 1.8 * mean('plain', 'high') && mean('mountains', 'warm') < mean('plain', 'warm') - 0.2, show);
  check('the desert is the hottest land there is', mean('desert', 'warm') > mean('plain', 'warm') + 0.15);
}

// What each has that the other lacks, and what the best gear takes.
{
  const biomes = Object.values(C.biomes);
  const has = (loot: string | undefined, id: string): boolean => !!loot && !!C.loot[loot]?.entries.some((e) => e.item === id);
  const grows = (id: string): string[] => biomes.filter((b) => [...(b.scatter ?? []), ...(b.trees ? [b.trees] : [])].some((t) => has(C.tiles[C.tileIds[t.tile] ?? 0]?.yield?.loot, id))).map((b) => b.when.country ?? 'plain');
  const herd = C.habitats.filter((h) => has(C.things[h.thing]?.onDestroy?.loot, 'whitePelt'));
  check('red ore stands only in the desert', grows('redOre').length > 0 && grows('redOre').every((l) => l === 'desert'), grows('redOre').join());
  check('no ore of any kind stands in the mountains', C.items && biomes.filter((b) => b.when.country === 'mountains').every((b) => !(b.scatter ?? []).some((t) => /ore|Ore|Outcrop|crystal/.test(t.tile))));
  const hunt = C.errands && Object.values(C.errands).find((e) => e.to === 'wild' && e.prey);
  const game = (p: Place): string[] => {
    const l = p.sim.state.locations.find((q) => q.id === p.loc);
    if (!l || !hunt) return [];
    return Array.from({ length: 60 }, (_, i) => planWay(C, p.sim.state.seed, hunt, l, l.pos, p.sim.state.locations, makeRng({ rng: i * 7919 + 1 }))?.prey ?? '');
  };
  const took = [game(plain), game(far.mountains), game(far.desert)].map((g) => g.filter((t) => has(C.things[t]?.onDestroy?.loot, 'whitePelt')).length);
  check('hunters bring white pelts home in the mountains and nowhere else', took[0] === 0 && (took[1] ?? 0) > 0 && took[2] === 0, took.join(' '));
  check('white pelts come only off the mountain herds', herd.length === 1 && herd.every((h) => h.biomes?.elsewhere === 0 && Object.keys(h.biomes.weights ?? {}).every((b) => C.biomes[b]?.when.country === 'mountains')));
  const best = Object.entries(C.recipes).filter(([id]) => /^make:.*:steel$/.test(id));
  check('every piece of the best metal takes desert steel and a mountain pelt', best.length > 6 && best.every(([, r]) => r.takes.some((t) => t.item === 'steelBar') && r.takes.some((t) => t.item === 'whitePelt')), `${best.length} pieces`);
  const top = Math.max(...Object.values(C.gear.materials).filter((m) => m.worked).map((m) => m.power));
  check('and nothing that can be made is stronger', C.gear.materials['steel']?.power === top);
}

// Folk of each: dressed and named for it, and paying for what the other has.
{
  for (const l of LANDS) check(`folk in ${C.countries[l]?.name} live by its ways`, far[l].folk.length > 5 && far[l].folk.every((e) => e.npc?.country === l), `${far[l].folk.length}`);
  const bid = (p: Place, id: string): number => {
    const npc = p.folk.find((e) => e.npc?.stock?.length);
    if (!npc) return 0;
    if (!bagOf(p.me).some((s) => s.id === id)) addItem(bagOf(p.me), id, 1);
    return tradeView(p.ctx, npc, p.me).bids[id] ?? 0;
  };
  for (const [id, from, to] of [['whitePelt', 'mountains', 'desert'], ['steelBar', 'desert', 'mountains'], ['leather', 'mountains', 'desert'], ['ironBar', 'desert', 'mountains']] as const) {
    const [a, home, b] = [bid(far[from], id), bid(plain, id), bid(far[to], id)];
    check(`${C.items[id]?.name} sells for at least twice as much across the world, and better than at home`, b >= 2 * a && b >= home, `${a} -> home ${home} -> ${b}`);
  }
  for (const id of ['bread', 'grain']) check(`${id} sells better in both than at home`, bid(far.desert, id) >= bid(plain, id) && bid(far.mountains, id) >= bid(plain, id), `${bid(plain, id)}, desert ${bid(far.desert, id)}, mountains ${bid(far.mountains, id)}`);
  const own = (p: Place): string[] => goodsOf(p.sim.state, C, p.loc, true).map((s) => s.id);
  const show = (p: Place): string => own(p).filter((i) => i === 'steelBar' || i === 'whitePelt' || i === 'redOre').join(' ') || 'neither';
  check('a desert store holds steel and no pelts', own(far.desert).includes('steelBar') && !own(far.desert).includes('whitePelt'), show(far.desert));
  check('a mountain store holds pelts and no steel', own(far.mountains).includes('whitePelt') && !own(far.mountains).includes('steelBar'), show(far.mountains));
  check('and a town store at home opens with neither', own(plain).length > 3 && !own(plain).includes('steelBar') && !own(plain).includes('whitePelt'), show(plain));
}

// Those who haul: every kind of trader carries both, and what sells best is what they load.
{
  for (const j of ['trade', 'haul', 'seaTrade']) check(`${j} carries both`, ['steelBar', 'whitePelt'].every((i) => C.journeys[j]?.cargo?.goods.includes(i)));
  const [m, d] = [far.mountains, far.desert].map((p) => waysOf(C, p.sim.state.locations.find((l) => l.id === p.loc)));
  check('pelts pay a mountain trader in the desert, and steel pays a desert one in the mountains', paysIn(C, m, d, 'whitePelt') > 2 && paysIn(C, d, m, 'steelBar') > 2);
}

// Talk: folk tell of countries you have not seen and which way they lie; some want what only those have.
{
  const { ctx, me, folk, sim } = plain;
  const npc = folk.find((e) => e.npc);
  let told = '';
  if (npc) for (let i = 0; i < 40 && !told; i++) {
    const said = reply(ctx, npc, me, { label: '', action: 'rumour' } as never, (i * 0.137) % 1).text;
    if (Object.values(C.countries).some((c) => c.tell.some((t) => said.includes(t)))) told = said;
  }
  check('asked for news, plain folk tell of a far country and which way it lies', /north|south|east|west/.test(told), told);
  const loc = sim.state.locations.find((l) => l.id === plain.loc);
  const row = Object.entries(C.quests).find(([, q]) => q.from && loc && wayTo(ctx, loc.pos, q.from));
  check('some folk ask for what only a far country has', !!row);
  if (row && npc && loc) {
    const q = makeQuest(ctx, loc.id, row[0], npc);
    check('and say how much of it', !!q, `${row[0]}: ${q?.needed ?? 0}`);
    const there = far[row[1].from as 'desert'];
    const their = there.folk[0];
    check('which nobody asks for where it comes from', !!their && !makeQuest(there.ctx, there.loc, row[0], their));
  }
}

// The border: you are told as you come in, and it goes in the journal once.
{
  const { sim, me, site } = come('mountains');
  check('coming into a country is noted', countryOf(sim.state.seed, me.pos.x, me.pos.y) === 'mountains' && me.player?.land === 'mountains' && !!me.player.lands?.includes('mountains'));
  me.pos.x = me.pos.y = 0.5;
  me.z = me.prevZ = sim.tiles.ground(0.5, 0.5);
  run(sim, 45);
  const left = me.player?.land;
  visit(sim, me, site);
  run(sim, 45);
  check('leaving it is noted too, and coming back writes no second page', left === undefined && me.player?.land === 'mountains' && sim.state.journal.filter((j) => j.text.startsWith('Came to')).length === 1);
}

if (failures()) {
  console.log(`${failures()} failed`);
  process.exit(1);
}
