// JOBS: standing jobs put only while the world shows the need (creatures about, a short store), kills near the place, many jobs over time, pay by name, the bag mark, rumours told once, guilds (ground and 3D floor)
import { storesOf } from '../src/sim/stores';
import { check, failures, find, run, visit, world } from './siteKit';
import { CUBE, STONE } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT, ticksPerHour } from '../src/content';
import { dropBag, makeQuest } from '../src/sim/quests';
import { questOptions, takeQuest, turnInQuest } from '../src/sim/social/questTalk';
import { joinGuild } from '../src/sim/social/guildTalk';
import { reply } from '../src/sim/social/answers';
import { regard } from '../src/sim/stances';
import { addItem, bagOf, type Entity, type RoleId, type SimContext } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const { spawn } = spawner(sim);
const v = find(sim, 'village');
check('a village', !!v);
const later = (days: number): void => {
  sim.state.tick += Math.round(ticksPerHour(CONTENT) * 24 * days);
  sim.state.weather.day += Math.round(days);
  const every = CONTENT.rules.places.every;
  sim.state.tick += every - (sim.state.tick % every) - 1;
  run(sim, 2);
};
if (v && me.player) {
  visit(sim, me, v);
  const loc = () => sim.state.locations.find((l) => l.name === v.name);
  for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
  const l = loc();
  const id = l?.id ?? -1;
  later(0);
  const b = () => sim.state.ledger?.books[id];
  const name = me.player.name;
  addItem(storesOf(sim.state, CONTENT, id)[0]?.stored ?? [], CONTENT.rules.currency, 2000);
  const person = (role: RoleId, dx: number): Entity => spawn('villager', me.pos.x + dx, me.pos.y, { z: me.z, prevZ: me.z, site: id, npc: { name: `${role}Test`, role, home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: id, questId: null, stock: [] } });
  const elder = person('elder', 1.2);
  const smith = person('smith', -1.2);
  const guard = person('guard', 0.4);

  // A standing cull is put only while the creature is really about the place, for no more than are about.
  for (const e of sim.state.entities.values()) if (e.def === 'wolf') e.dead = true;
  check('no wolves about: no wolf job', !makeQuest(ctx, id, 'wolves', elder));
  const edge = (l?.radius ?? 40) + 60;
  const w1 = spawn('wolf', (l?.pos.x ?? 0) + edge, l?.pos.y ?? 0, {});
  const w2 = spawn('wolf', (l?.pos.x ?? 0) - edge, l?.pos.y ?? 0, {});
  const wolves = makeQuest(ctx, id, 'wolves', elder);
  check('wolves out past the houses: the elder asks, for as many as are about', wolves?.kind === 'cull' && wolves.needed === 2, `${wolves?.needed}`);
  if (wolves) {
    sim.state.quests.push(wolves);
    takeQuest(ctx, elder, String(wolves.id), me);
    const far = spawn('wolf', (l?.pos.x ?? 0) + 5000, l?.pos.y ?? 0, {});
    sim.state.queues.kills.push({ killer: me.id, def: 'wolf', victim: far.id });
    run(sim, 1);
    check('a wolf killed far away does not count', wolves.progress === 0, `${wolves.progress}`);
    // One near the place on the ground, one on a 3D floor near it: both count.
    const z0 = Math.floor(w2.z) + 3;
    sim.state.volume.set(Math.floor(w2.pos.x), Math.floor(w2.pos.y), z0, CUBE, STONE);
    w2.z = w2.prevZ = z0 + 1;
    sim.state.queues.kills.push({ killer: me.id, def: 'wolf', victim: w1.id }, { killer: me.id, def: 'wolf', victim: w2.id });
    run(sim, 1);
    check('wolves killed near it count (on the ground and on a 3D floor)', wolves.progress === 2, `${wolves.progress}`);
    const asked = sim.state.journal.find((j) => j.text.startsWith(`Quest accepted: ${wolves.title}`))?.text ?? '';
    check('the journal says who asked and from where', asked.includes(`of ${l?.name}`) && asked.includes('near'), asked);
  }

  // A standing fetch is asked only while the store is short of it.
  const store = storesOf(sim.state, CONTENT, id)[0];
  if (store) {
    addItem((store.stored ??= []), 'ironOre', 20);
    check('ore in the store: the smith asks for none', !makeQuest(ctx, id, 'ore', smith));
    store.stored = store.stored.filter((s) => s.id !== 'ironOre');
    check('the store out of ore: the smith asks for it', makeQuest(ctx, id, 'ore', smith)?.targetKind === 'ironOre');
  }

  // Pay rises with the party's name in the place.
  if (store) store.stored = (store.stored ?? []).filter((s) => s.id !== 'wolfPelt');
  const bk = b();
  if (bk) bk.standing[name] = 0;
  const r0 = makeQuest(ctx, id, 'pelts', smith)?.reward ?? 0;
  if (bk) bk.standing[name] = 1;
  const r1 = makeQuest(ctx, id, 'pelts', smith)?.reward ?? 0;
  check('a well-liked traveller is paid more', r1 > r0 && r0 > 0, `${r0} -> ${r1}`);
  if (bk) bk.standing[name] = 0;

  // Folk put new jobs over the days, not one each ever.
  const by = new Map<string, Set<number>>();
  for (let d = 0; d < 16; d++) {
    later(1);
    for (const q of sim.state.quests) if (q.targetLocation === id) by.set(q.giverName, (by.get(q.giverName) ?? new Set()).add(q.id));
  }
  const most = Math.max(0, ...[...by.values()].map((s) => s.size));
  check('someone in the village put more than one job over the days', most >= 2, `${[...by.entries()].map(([k, s]) => `${k}:${s.size}`).join(' ')}`);
  check('a place never has more than a few open at once', (b()?.quests?.length ?? 0) <= CONTENT.rules.places.quests.open);

  // The fallen bag is marked until it is emptied.
  addItem(bagOf(me), 'bread', 2);
  dropBag(ctx, me);
  const fell = me.player.fell;
  check('falling marks where the bag lies', !!fell && fell.realm === sim.state.realm);
  run(sim, 21);
  check('the mark stays while the bag holds goods', !!me.player.fell);
  for (const e of sim.state.entities.values()) if (e.def === CONTENT.rules.items.fallenBag) e.stored = [];
  run(sim, 21);
  check('emptied, the mark goes', !me.player.fell);

  // A person tells each rumour once: no second journal line for it, no practice for it.
  const talker = [...sim.state.entities.values()].find((e) => e.npc?.locationId === id && !e.dead && e !== elder && e !== smith && e !== guard) ?? elder;
  const tag = talker.npc?.name ?? '';
  for (let i = 0; i < 12; i++) reply(ctx, talker, me, { label: '', action: 'rumour' }, 0.3);
  const lines = sim.state.journal.filter((j) => j.text.includes(`from ${tag}:`)).map((j) => j.text);
  check('asking one person again and again never writes the same rumour twice', lines.length > 0 && new Set(lines).size === lines.length, `${lines.length} lines`);

  // Guilds: joining, being greeted and liked by rank, members' jobs, rank by work, lost by deeds, thrown out.
  if (bk) bk.standing[name] = 0;
  const low = joinGuild(ctx, guard, me, 'watch');
  check('not known well enough here: the watch will not take you yet', low === CONTENT.guilds.watch?.words.low && me.player.guilds?.['watch'] === undefined, low);
  if (bk) bk.standing[name] = 0.5;
  addItem(bagOf(me), CONTENT.rules.currency, 50);
  const r = regard(ctx, guard, me);
  joinGuild(ctx, guard, me, 'watch');
  check('liked enough, with the fee: you are in the watch', me.player.guilds?.['watch'] === 0 && sim.state.journal.some((j) => j.text.includes('joined the Watch')));
  check('the watch takes a fellow warmer', regard(ctx, guard, me) > r, `${r.toFixed(2)} -> ${regard(ctx, guard, me).toFixed(2)}`);
  const hex = makeQuest(ctx, id, 'hexers', guard);
  if (hex) sim.state.quests.push(hex);
  const offered = (): boolean => questOptions(ctx, guard, me).some((o) => o.action === 'quest' && o.arg === String(hex?.id));
  check('a recruit is not given the watch\'s own deeper work', !!hex && !offered());
  if (me.player.guilds) me.player.guilds['watch'] = CONTENT.guilds.watch?.ranks[1]?.at ?? 6;
  check('a watchman is', offered());
  if (hex) {
    takeQuest(ctx, guard, String(hex.id), me);
    hex.progress = hex.needed;
    const p0 = me.player.guilds?.['watch'] ?? 0;
    turnInQuest(ctx, guard, me, String(hex.id));
    check('work done for the watch raises you in it', (me.player.guilds?.['watch'] ?? 0) > p0, `${p0} -> ${me.player.guilds?.['watch']}`);
  }
  check('every guild has work of its own for those who have risen in it', Object.keys(CONTENT.guilds).every((g) => Object.values(CONTENT.quests).some((q) => q.guild === g && (q.rank ?? 0) >= 1)));
  const hall = smith ? makeQuest(ctx, id, 'silverwork', smith) : undefined;
  if (hall && smith) {
    sim.state.quests.push(hall);
    const seen = (): boolean => questOptions(ctx, smith, me).some((o) => o.action === 'quest' && o.arg === String(hall.id));
    const before = seen();
    (me.player.guilds ??= {})['crafters'] = CONTENT.guilds.crafters?.ranks[1]?.at ?? 5;
    check('the smith offers the Hall\'s own work to a journeyman, not to a stranger', !before && seen());
    delete me.player.guilds['crafters'];
  } else check('the smith has work for the Hall', false);
  if (me.player.guilds) me.player.guilds['watch'] = CONTENT.guilds.watch?.ranks[1]?.at ?? 6;
  const owed0 = b()?.wanted?.[name] ?? 0;
  sim.state.queues.places.push({ place: id, what: 'thieved', by: name, fine: 20 });
  run(sim, 2);
  const owed = (b()?.wanted?.[name] ?? 0) - owed0;
  check('caught stealing: the watch forgives part of a member\'s fine', owed > 0 && owed < 20, `${owed}`);
  check('and the deed costs rank', (me.player.guilds?.['watch'] ?? 99) < (CONTENT.guilds.watch?.ranks[1]?.at ?? 6), `${me.player.guilds?.['watch']}`);
  sim.state.queues.places.push({ place: id, what: 'murdered', by: name, fine: 100 });
  run(sim, 2);
  check('a killing gets you thrown out', me.player.guilds?.['watch'] === undefined && sim.state.journal.some((j) => j.text.includes('thrown out of the Watch')));
}
if (failures() > 0) throw new Error(`${failures()} job check(s) failed`);
