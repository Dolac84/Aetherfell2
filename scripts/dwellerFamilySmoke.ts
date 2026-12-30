// Checks: folk below have families like any town's, share a store they fill by hand, bury their dead, mind a thief, and live on (births, deaths, newcomers) while the party is away
import { check, failures, run, world } from './matterKit';
import { CONTENT, isYoung, ticksPerHour } from '../src/content';
import { landOf } from '../src/sim/world/terrain';
import { siteInRegion, siteSpot } from '../src/sim/world/sites';
import { familyName, kinOf } from '../src/sim/kin';
import { familyWords } from '../src/sim/social/familyTalk';
import { placeNews } from '../src/sim/social/placeTalk';
import { shunned } from '../src/sim/social/law';
import { foodIn, storesOf } from '../src/sim/stores';
import type { Entity, SimContext } from '../src/types';

const { sim, me } = world();
const S = sim.state;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const DAY = Math.round(ticksPerHour(CONTENT) * 24);
const land = landOf(S.seed);
let ruin: { cx: number; cy: number } | null = null;
for (let r = 0; r < 40 && !ruin; r++) for (let q = 0; q < 40 && !ruin; q++) {
  // One with a few dwellings: enough people for a life together.
  const raw = (x: number, y: number): number => land.rawGround(x, y, 3);
  const sp = siteSpot(S.seed, r, q, raw);
  if (sp?.kind === 'ruin' && (siteInRegion(S.seed, r, q, raw)?.houses.length ?? 0) >= 6) ruin = sp;
}
if (!ruin) throw new Error('no ruin to go under');
const spot = ruin;
S.queues.travel.push({ to: 'underworld', x: spot.cx + 6, y: spot.cy + 6, by: me.id });
run(sim, 2);
me.hp = me.maxHp = 1e9;
const at = (): (typeof S.locations)[number] | undefined => S.locations.find((l) => l.kind === 'ruin' && Math.hypot(l.pos.x - spot.cx, l.pos.y - spot.cy) < 4);
for (let t = 0; t < 120 && !at()?.populated; t++) run(sim, 20);
const l = at();
const id = l?.id ?? -1;
const folk = (): Entity[] => [...S.entities.values(), ...[...S.asleep.values()].flat()].filter((e) => e.npc?.locationId === id && !e.dead && e.site !== undefined);
// What roams the cavern is down to the dice, and this checks their lives.
const calm = (): void => {
  for (const e of [...S.entities.values()]) if (e.actor && !e.npc && !e.player) S.entities.delete(e.id);
};
const kin = (e: Entity) => kinOf(S, CONTENT, e);
const seat = (n: number | undefined): Entity | undefined => folk().find((e) => e.npc?.seat === n);
const pair = folk().find((e) => kin(e)?.fond?.wed);
const mate = seat(pair && kin(pair)?.fond?.seat);
check('below there are couples sharing a name and a home', !!pair?.npc && !!mate?.npc && familyName(pair.npc.name) === familyName(mate.npc.name) && pair.npc.home.x === mate.npc.home.x, `${pair?.npc?.name} & ${mate?.npc?.name}`);
check('asked about themselves they tell of their family', !!pair && familyWords(ctx, pair).length > 5, pair && familyWords(ctx, pair));
const store = storesOf(S, CONTENT, id)[0];
calm();
run(sim, CONTENT.rules.places.every + 1);
check('they share a common store, standing on open floor by a door, with their own food in it', !!store && (store.stored ?? []).some((s) => s.id === 'caveCaps') && !(store.stored ?? []).some((s) => s.id === 'bread'), JSON.stringify(store?.stored?.slice(0, 5)));
if (!l || !store || !pair || !mate) throw new Error('nobody below');

// Watched: caps past their own go to the store by hand.
S.weather.time = 0.3;
const cutter = folk().find((e) => e.npc?.role === 'scavenger' && e !== pair && e !== mate) ?? pair;
if (cutter.actor) cutter.actor.inventory.push({ id: 'caveCaps', count: 9 });
const caps0 = foodIn(CONTENT, store.stored ?? []);
let carried = false;
for (let t = 0; t < 90 && !carried; t++) {
  calm();
  // A burn from a stray cookfire would have them sit and nurse it first.
  cutter.hp = cutter.maxHp;
  run(sim, 20);
  carried = foodIn(CONTENT, store.stored ?? []) >= caps0 + 5;
}
check('they carry what they cut to the store by hand', carried, `${caps0} -> ${foodIn(CONTENT, store.stored ?? [])}, chore ${cutter.ai?.chore?.job}`);

// A traveller helps themselves in front of them.
const say: string[] = [];
const watcher = pair;
// Whichever side has no wall between them.
const [bx, by] = ([[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]] as const).find(([x, y]) => ctx.matter.clearLine(watcher.pos.x, watcher.pos.y, watcher.z + 1, watcher.pos.x + x, watcher.pos.y + y, watcher.z + 0.4)) ?? [1.5, 0];
const beside = { x: watcher.pos.x + bx, y: watcher.pos.y + by };
me.pos = { ...beside };
me.z = watcher.z;
watcher.angle = Math.atan2(by, bx);
run(sim, 1);
S.weather.time = 0.4;
ctx.emit({ type: 'took', entity: me.id, place: id, item: 'caveCaps', count: 6, x: me.pos.x, y: me.pos.y, z: me.z });
for (let t = 0; t < 4; t++) for (const ev of sim.step()) if (ev.type === 'say') say.push(ev.text);
const st = l.book?.standing[me.player?.name ?? ''] ?? 0;
check('seen at their store, a thief is cried out on (no guards to call) and thought less of', st < 0 && say.some((t) => CONTENT.talk.law.lone['pilfered']?.includes(t)), `${st}; ${say.join(' | ')}`);
check('no fine is owed where there is no watch', !l.book?.wanted);
if (l.book && me.player) l.book.standing[me.player.name] = -0.8;
check('they turn away whoever they think badly of, with no talk of a watch', CONTENT.talk.law.shunLone.includes(shunned(ctx, pair, me) ?? ''));

// One dies: the mate is alone, the others bury them.
const dead = mate.npc?.name ?? '';
const deadSeat = mate.npc?.seat ?? -1;
S.queues.effects.push({ target: { kind: 'entity', id: mate.id }, effects: [{ type: 'damage', amount: 1e5, kind: 'want' }], source: null, from: null });
run(sim, 3);
check('a death below empties their seat and leaves the other alone', !!l.book?.empty.includes(deadSeat) && !kin(pair)?.fond, `${JSON.stringify(l.book?.empty)} ${JSON.stringify(kin(pair)?.fond)}`);
me.pos = { x: l.pos.x, y: l.pos.y };
let grave = false;
for (let t = 0; t < 300 && !grave; t++) {
  calm();
  if (t % 20 === 0) S.weather.time = 0.35;
  run(sim, 20);
  grave = l.book?.log.some((e) => e.what === 'buried' && e.by === dead) ?? false;
}
check('the others carry them out and bury them', grave, `${JSON.stringify(l.book?.dead)} ${folk().map((e) => e.ai?.tend?.job).join()}`);
check('and they tell of it', !!placeNews(ctx, pair, 0));

// Away for a season: they go on by what they have to eat.
const seen = new Set(folk().map((e) => e.npc?.name));
const n0 = folk().length;
me.pos = { x: l.pos.x + 4000, y: l.pos.y };
run(sim, 200);
const story: Record<string, number> = {};
const sizes: number[] = [];
for (let d = 0; d < 48; d++) {
  S.tick += DAY;
  S.weather.day++;
  S.tick += CONTENT.rules.places.every - (S.tick % CONTENT.rules.places.every) - 1;
  const had = new Set(l.book?.log ?? []);
  run(sim, 2);
  for (const e of l.book?.log ?? []) if (!had.has(e)) story[e.what] = (story[e.what] ?? 0) + 1;
  sizes.push(folk().length);
}
console.log(`folk ${n0}: ${sizes.join(' ')}; ${JSON.stringify(story)}; food ${storesOf(S, CONTENT, id).map((s) => foodIn(CONTENT, s.stored ?? []))}`);
check('unseen, they wed, have children and grow old', (story['born'] ?? 0) > 0 && (story['passed'] ?? 0) + (story['retired'] ?? 0) + (story['grown'] ?? 0) > 0, JSON.stringify(story));
check('their numbers settle by their food: neither gone nor without end', folk().length > 2 && folk().length < 60, `${folk().length}`);
const kids = folk().filter(isYoung);
check('those born below belong below', folk().every((e) => e.npc?.realm === 'underworld'), `${kids.length} children`);
me.pos = { x: l.pos.x, y: l.pos.y };
me.z = sim.tiles.ground(l.pos.x, l.pos.y);
for (let t = 0; t < 40; t++) run(sim, 20);
const back = [...S.entities.values()].filter((e) => e.npc?.locationId === id && !e.dead);
check('coming back you meet people you never saw', back.some((e) => !seen.has(e.npc?.name)), back.map((e) => `${e.npc?.name} ${e.npc?.role}`).join(', '));

console.log(failures() === 0 ? 'dweller family checks passed' : `${failures()} dweller family checks FAILED`);
if (failures() > 0) throw new Error('dweller family checks failed');
