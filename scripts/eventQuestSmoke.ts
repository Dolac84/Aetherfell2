// EVENT QUESTS: a raid, a dry larder and a lost errand each become a quest a place puts to travellers (rows of content/quests.ts with `on`); rout, bring food and find work; old ones go.
import { goodsOf, purseOf, storesOf } from '../src/sim/stores';
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, thingDef, ticksPerHour } from '../src/content';
import { questOptions, takeQuest, turnInQuest } from '../src/sim/social/questTalk';
import { addItem, bagOf, countItem, type Entity, type SimContext } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'village');
check('a village', !!v);
const every = CONTENT.rules.places.every;
/** Jumps `days` on and runs the next upkeep of the records (a day must pass for events to age). */
const later = (days: number): void => {
  sim.state.tick += Math.round(ticksPerHour(CONTENT) * 24 * days);
  sim.state.weather.day += Math.round(days);
  sim.state.tick += every - (sim.state.tick % every) - 1;
  run(sim, 2);
};
if (v) {
  visit(sim, me, v);
  const loc = () => sim.state.locations.find((l) => l.name === v.name);
  for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
  const l = loc();
  const id = l?.id ?? -1;
  later(0);
  const b = () => sim.state.ledger?.books[id];
  // Standing jobs wait (their folk asked just now), so only what befell the place is put here.
  const hold = (): void => {
    const bk = b();
    if (bk) bk.asked = Object.fromEntries([...sim.state.entities.values()].flatMap((e) => (e.npc?.locationId === id ? [[e.npc.name, sim.state.weather.day + 99]] : [])));
  };
  hold();
  const open = () => sim.state.quests.find((q) => q.id === b()?.quests?.[(b()?.quests?.length ?? 0) - 1]?.id);
  const giverOf = (): Entity | undefined => [...sim.state.entities.values()].find((e) => e.npc?.locationId === id && e.npc.name === open()?.giverName && !e.dead);
  check('no event quest before anything happens', !sim.state.quests.some((q) => q.targetLocation === id && q.job && CONTENT.quests[q.job]?.on));
  // No standing jobs meanwhile: one could tie up the only guard who would ask.
  const book = b();
  sim.state.quests = sim.state.quests.filter((q) => !book?.quests?.some((o) => o.id === q.id));
  delete book?.quests;
  if (book) book.asked = Object.fromEntries([...sim.state.entities.values()].flatMap((e) => (e.npc?.locationId === id ? [[e.npc.name, 1e9]] : [])));
  // A raid: the guard or elder asks for the raiders to be routed.
  sim.state.queues.places.push({ place: id, what: 'raided', foe: 'bandit', n: 4 });
  run(sim, 1);
  const purse = purseOf(sim.state, CONTENT, id);
  hold();
  later(0);
  const rout = open();
  check('a raid becomes a quest to rout the raiders', rout?.kind === 'cull' && rout.targetKind === 'bandit' && rout.needed === 4 && rout.state === 'offered', `${rout?.kind} ${rout?.targetKind} x${rout?.needed}`);
  const job = Math.round(CONTENT.quests.rout.reward + (CONTENT.quests.rout.each ?? 0) * 4 * (thingDef(CONTENT, 'bandit').health?.hp ?? 100) / 100);
  check('it pays by the job: so much a head, by how hard the foe is to bring down', !!rout && rout.reward === Math.min(job, purse) && job > CONTENT.quests.rout.reward + (CONTENT.quests.rout.each ?? 0), `${rout?.reward} of ${job} (purse ${purse})`);
  check('its reward is set aside from the place\'s purse', !!rout && purseOf(sim.state, CONTENT, id) === purse - rout.reward, `${purse} -> ${purseOf(sim.state, CONTENT, id)}, reward ${rout?.reward}`);
  const g = giverOf();
  check('its giver offers it', !!g && ['guard', 'elder'].includes(g.npc?.role ?? '') && questOptions(ctx, g, me).some((o) => o.action === 'quest' && o.arg === String(rout?.id)), g?.npc?.role ?? 'nobody');
  const asked = g ? takeQuest(ctx, g, String(rout?.id)) : undefined;
  check('taking it on, they say what is wanted', !!asked && asked.includes('4') && rout?.state === 'active', asked ?? '');
  sim.state.queues.places.push({ place: id, what: 'hungry' });
  run(sim, 1);
  later(0);
  check('a second trouble is put beside the first', sim.state.quests.some((q) => q.job === 'larder' && q.targetLocation === id) && rout?.state === 'active', `${b()?.quests?.length} ${open()?.job}`);
  for (let i = 0; i < 4; i++) sim.state.queues.kills.push({ killer: me.id, def: 'bandit', victim: -1 - i });
  run(sim, 1);
  const coin0 = countItem(bagOf(me), CONTENT.rules.currency);
  const thanks = g && rout ? turnInQuest(ctx, g, me, String(rout.id)) : undefined;
  check('routing them and reporting back pays the reward', rout?.state === 'done' && countItem(bagOf(me), CONTENT.rules.currency) === coin0 + (rout?.reward ?? 0), thanks ?? '');
  // Next upkeep: the done quest is let go, and the dry larder becomes the next quest.
  later(0);
  check('a finished event quest leaves the shared list', !sim.state.quests.some((q) => q.id === rout?.id));
  const food = open();
  check('a dry larder becomes a quest to bring food', food?.kind === 'fetch' && food.targetKind === 'food', `${food?.kind} ${food?.targetKind}`);
  const fg = giverOf();
  if (fg && food) takeQuest(ctx, fg, String(food.id));
  addItem(bagOf(me), 'venison', 5);
  addItem(bagOf(me), 'bread', 3);
  run(sim, 21);
  check('any food counts toward it', (food?.progress ?? 0) >= (food?.needed ?? 99) && !!fg && questOptions(ctx, fg, me).some((o) => o.action === 'turnIn'), `${food?.progress}/${food?.needed}`);
  const store0 = goodsOf(sim.state, CONTENT, id).reduce((n, s) => n + (CONTENT.items[s.id]?.category === 'food' ? s.count : 0), 0) ?? 0;
  if (fg && food) turnInQuest(ctx, fg, me, String(food.id));
  run(sim, 1);
  const store1 = goodsOf(sim.state, CONTENT, id).reduce((n, s) => n + (CONTENT.items[s.id]?.category === 'food' ? s.count : 0), 0) ?? 0;
  check('the food goes into the place\'s larder', food?.state === 'done' && store1 >= store0 + 8, `${store0} -> ${store1}`);
  // Someone lost on an errand: find where they were last.
  const spot = { x: (l?.pos.x ?? 0) + 90, y: l?.pos.y ?? 0 };
  // (Silver to pay with: a town that has none asks nobody.)
  const chest = storesOf(sim.state, CONTENT, id)[0];
  if (chest) addItem((chest.stored ??= []), CONTENT.rules.currency, 100);
  sim.state.queues.places.push({ place: id, what: 'lost', by: 'Tam', at: spot, realm: 'overworld' });
  run(sim, 1);
  later(0);
  const lost = open();
  check('a lost errand becomes a quest to find them', lost?.kind === 'find' && lost.targetKind === 'Tam' && !!lost.at, `${lost?.kind} ${lost?.title}`);
  const lg = giverOf();
  const words = lg && lost ? takeQuest(ctx, lg, String(lost.id)) : '';
  check('the giver says how far and which way', !!words && /east/.test(words), words);
  me.pos = { x: spot.x + 2, y: spot.y };
  run(sim, 25);
  check('reaching the spot finds it', (lost?.progress ?? 0) >= 1 && sim.state.journal.some((j) => j.text.includes('where Tam was last')), sim.state.journal[sim.state.journal.length - 1]?.text);
  // A quest nobody takes is let go after a while.
  if (lg && lost) turnInQuest(ctx, lg, me, String(lost.id));
  later(1);
  sim.state.queues.places.push({ place: id, what: 'hungry' });
  run(sim, 1);
  later(0);
  const left = open();
  const saved = purseOf(sim.state, CONTENT, id);
  hold();
  later(CONTENT.rules.places.quests.stale + 1);
  check('a quest nobody took is let go', !!left && !sim.state.quests.some((q) => q.id === left.id), `${left?.title}`);
  const open2 = sim.state.quests.filter((q) => q.targetLocation === id && q.state === 'offered').reduce((n, q) => n + q.reward, 0);
  check('and the silver set aside for it is back in the store', !!left && purseOf(sim.state, CONTENT, id) + open2 >= saved + left.reward, `${saved} + ${left?.reward} -> ${purseOf(sim.state, CONTENT, id)} (+${open2} set aside anew)`);
  check('event quests keep the shared list small', sim.state.quests.filter((q) => q.targetLocation === id).length <= CONTENT.rules.places.quests.open);
}
if (failures() > 0) throw new Error(`${failures()} event quest check(s) failed`);
