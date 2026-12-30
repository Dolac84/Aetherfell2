// PLACES BELOW AND ABOVE: a place number means a place of one realm: jobs, feelings, homes and the land's trade keep to the right one while the party is under the ground, over saves, and carts let go
import { check, failures, run, world } from './matterKit';
import { CONTENT } from '../src/content';
import { Simulation, openSaved, serialize } from '../src/sim';
import { landOf } from '../src/sim/world/terrain';
import { siteSpot } from '../src/sim/world/sites';
import { questCount, questGoal } from '../src/sim/quests';
import { goHome } from '../src/sim/rivalKeep';
import { placeNews } from '../src/sim/social/placeTalk';
import { shunned } from '../src/sim/social/law';
import { isTowed } from '../src/sim/towed';
import { goodsOf } from '../src/sim/stores';
import { onLand } from '../src/sim/homes';
import type { Entity, Group, Groups, Quest, SimContext } from '../src/types';

const { sim, me } = world();
const s = sim.state;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const land = landOf(s.seed);
let ruin: { cx: number; cy: number } | null = null;
let town: { cx: number; cy: number; radius?: number } | null = null;
for (let r = 0; r < 40; r++) for (let q = 0; q < 40; q++) {
  const sp = siteSpot(s.seed, r, q, (x, y) => land.rawGround(x, y, 3));
  if (sp?.kind === 'ruin') ruin ??= sp;
  if (sp?.kind === 'village') town ??= sp;
}
const go = (x: number, y: number): void => {
  me.pos = { x, y };
  me.vel = { x: 0, y: 0 };
  me.z = me.prevZ = sim.tiles.ground(x, y);
};
const travel = (to: string): void => {
  s.queues.travel.push({ to, x: me.pos.x, y: me.pos.y, by: me.id });
  run(sim, 2);
};
const look = (n = 1): void => void run(sim, n * CONTENT.rules.groups.every + 1);

if (ruin && town) {
  me.hp = me.maxHp = 1e9;
  go(town.cx + 0.5, town.cy + 0.5);
  const home = () => s.locations.find((l) => l.kind === 'village' && Math.hypot(l.pos.x - (town?.cx ?? 0), l.pos.y - (town?.cy ?? 0)) < 4);
  for (let t = 0; t < 120 && !home()?.populated; t++) run(sim, 20);
  run(sim, CONTENT.rules.places.every + 1);
  const v = home();
  const cart = ctx.spawn('handcart', me.pos.x + 1.5, me.pos.y, { z: me.z, prevZ: me.z });
  if (me.actor) me.actor.wantLift = cart.id;
  run(sim, 2);
  const pulled = isTowed(s, cart);

  travel('underworld');
  if (me.actor) check('gone below, nobody is pulling the cart left above', pulled && me.actor.towing !== cart.id, `${pulled} ${me.actor.towing}`);
  go(ruin.cx + 6, ruin.cy + 6);
  const den = () => s.locations.find((l) => l.kind === 'ruin' && Math.hypot(l.pos.x - (ruin?.cx ?? 0), l.pos.y - (ruin?.cy ?? 0)) < 4);
  for (let t = 0; t < 120 && !den()?.populated; t++) run(sim, 20);
  const id = den()?.id ?? -1;
  const folk = (): Entity[] => [...s.entities.values()].filter((e) => e.npc?.locationId === id && !e.dead);
  for (const e of folk()) e.hp = e.maxHp = 1e9;
  for (let t = 0; t < 60 && !s.quests.some((q) => q.home?.realm === 'underworld'); t++) run(sim, 40);
  const job = s.quests.find((q) => q.home?.realm === 'underworld');
  const cuth = folk().find((e) => e.id === job?.giver) ?? folk()[0];
  check('a dweller\'s home is a place below', !!cuth && cuth.npc?.realm === 'underworld');
  check('their job says where they live', !!job && job.home?.name === den()?.name, job?.home?.name);

  // Loading does not make them ask again.
  let w = s;
  const asks = (): number => w.quests.filter((q) => q.giver === job?.giver).length;
  for (let k = 0; k < 3; k++) {
    const back = openSaved([serialize(w)], (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => Simulation.newVolume()).state;
    if (!back) break;
    const next = new Simulation(back);
    next.enqueue({ type: 'join', playerId: Object.keys(s.players)[0] ?? 'local', name: 'Tester' });
    run(next, CONTENT.rules.places.every * 2 + 2);
    w = next.state;
  }
  check('saved and loaded three times, they have asked once', w !== s && asks() === 1, `${asks()}`);

  // What a land place of the same number thinks and knows is nothing to them.
  const L = (s.ledger ??= { books: {} });
  const was = L.books[id];
  const name = me.player?.name ?? '';
  L.books[id] = { safety: 0.1, standing: { [name]: -1 }, empty: [], log: [{ what: 'raided', day: s.weather.day, by: 'Edda' }], kept: s.tick };
  if (cuth) check('they do not judge you by a town they never saw, nor tell its news', shunned(ctx, cuth, me) === null && !placeNews(ctx, cuth, 0)?.text.includes('Edda'));
  if (was) L.books[id] = was;
  else delete L.books[id];

  // A land town's job, carried below.
  const cull: Quest = { id: s.nextQuestId++, title: 'Raiders', giver: -1, giverName: 'Ann', kind: 'cull', job: Object.keys(CONTENT.quests).find((k) => CONTENT.quests[k]?.goal === 'cull' && CONTENT.quests[k]?.near !== undefined) ?? '', targetKind: 'raider', targetLocation: v?.id ?? 0, home: { realm: 'overworld', name: v?.name ?? '', at: { ...(v?.pos ?? me.pos) } }, needed: 3, progress: 0, state: 'active', since: s.tick, reward: 5 };
  s.quests.push(cull);
  check('a job from a town above still names that town', questGoal(ctx, cull).goal.includes(v?.name ?? '-'), questGoal(ctx, cull).goal);
  questCount(ctx, 'raider', 900001, den()?.pos);
  questCount(ctx, 'raider', 900002, v?.pos);
  check('a raider killed under the ground is none of those near it', cull.progress === 0, `${cull.progress}`);

  // The land goes on: a caravan arrives while nobody of the party is up there, and the town has the goods and remembers.
  const food = (): number => {
    let n = 0;
    onLand(ctx, (up) => { n = goodsOf(up.state, CONTENT, v?.id ?? -1, true).filter((x) => x.id === 'plank').reduce((m, x) => m + x.count, 0); });
    return n;
  };
  const n0 = food();
  let G: Groups = { list: [], next: 0 };
  onLand(ctx, (up) => { G = up.state.groups ?? G; });
  check('the land\'s groups are still on the road', G.list.length > 0, `${G.list.length}`);
  const haul: Group = { id: G.next++, kind: 'caravan', name: 'Test Carts', home: { ...(v?.pos ?? me.pos) }, needs: { trade: 1, rest: 0 }, journey: 'haul', stage: 'out', from: { ...(v?.pos ?? me.pos) }, to: { ...(v?.pos ?? me.pos) }, start: s.tick - 100, end: s.tick - 1, target: v?.id ?? 0, cargo: [{ id: 'plank', count: 9 }] };
  let told = false;
  for (let k = 0; k < 12 && !told; k++) {
    // Its luck on the road is a roll: sent again till it comes through.
    Object.assign(haul, { stage: 'out', journey: 'haul', target: v?.id ?? 0, start: s.tick - 100 - k, end: s.tick - 1 - k, cargo: [{ id: 'plank', count: 9 }] });
    delete haul.lost;
    if (!G.list.includes(haul)) G.list.push(haul);
    look();
    told = !!L.books[v?.id ?? -1]?.log.some((e) => e.what === CONTENT.journeys.haul?.note && e.by === 'Test Carts');
  }
  check('a caravan that arrives while the party is below brings its goods, and the town remembers it', told && food() >= n0 + 9, `told ${told}, planks ${n0} -> ${food()}`);
  check('and nothing is left waiting', !s.ledger?.waiting?.length);

  // One who climbed out after you goes back down to their own home.
  if (cuth?.npc) {
    s.entities.delete(cuth.id);
    travel('overworld');
    const notes = L.books[id]?.log.length ?? 0;
    const lone: Group = { id: G.next++, kind: CONTENT.scores.group, name: 'C', home: { x: 0, y: 0 }, needs: {}, journey: 'home', stage: 'there', from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, start: 0, end: 0, person: cuth };
    cuth.scores = [{ with: name, marks: [] }];
    if (me.player) (me.player.rivals ??= {})[cuth.id] = { name: 'C', look: '', marks: [], word: [] };
    goHome(ctx, lone);
    run(sim, 1);
    check('someone from below who lets it go is home below again, and no town above claims them', !!s.stash.underworld?.entities.includes(cuth) && Math.hypot(cuth.pos.x - cuth.npc.home.x, cuth.pos.y - cuth.npc.home.y) < 1 && (L.books[id]?.log.length ?? 0) === notes);
    check('and your page on them is closed', !!me.player?.rivals?.[cuth.id]?.over, me.player?.rivals?.[cuth.id]?.over);
  } else travel('overworld');

  // The cart: free again after the journey, and after whoever pulled it died.
  go(cart.pos.x - 1.5, cart.pos.y);
  if (me.actor) me.actor.wantLift = cart.id;
  run(sim, 2);
  const c2 = s.entities.get(cart.id);
  check('back up, the cart can be hitched again', !!c2 && me.actor?.towing === cart.id, `${!!c2} ${me.actor?.towing}`);
  if (me.actor) me.actor.wantLift = cart.id;
  run(sim, 2);
  const carter = ctx.spawn('villager', cart.pos.x - 1, cart.pos.y + 1, { z: cart.z, prevZ: cart.z });
  if (carter.actor) carter.actor.towing = cart.id;
  cart.towedBy = carter.id;
  carter.dead = true;
  run(sim, 2);
  go(cart.pos.x - 1.5, cart.pos.y);
  if (me.actor) me.actor.wantLift = cart.id;
  run(sim, 2);
  check('a carter killed on the road leaves a cart anyone can take', me.actor?.towing === cart.id && cart.towedBy === me.id, `${me.actor?.towing} ${cart.towedBy}`);
} else check('a ruin and a village', false);
if (failures() > 0) throw new Error(`${failures()} home check(s) failed`);
console.log('home checks passed');
