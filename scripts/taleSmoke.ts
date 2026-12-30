// TALES: a town's losses are real pieces of gear with a name on them, lying where the story says; kin know one on sight, on the ground and on a 3D cell; it can be given back, sold back, laid on a grave, and it gives a killer away
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, feelingOf, isYoung, itemDef, taleNo, withTale } from '../src/content';
import { addItem, bagOf, countItem, emptyInput } from '../src/types';
import type { Entity, SimContext, SimEvent, Tale } from '../src/types';
import { bereftOf, setBond } from '../src/sim/kin';
import { keepsakeChoice, keepsakeOptions } from '../src/sim/social/keepsakes';
import { barter } from '../src/sim/social/trade';
import { bearTales, lostTale } from '../src/sim/tales';
import { siteInRegion } from '../src/sim/world/sites';
import { layGrave } from '../src/sim/graves';
import { CUBE, STONE } from './matterKit';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const s = sim.state;
const T = CONTENT.tales;
if (me.player) me.player.cheats = { ...(me.player.cheats ?? {}), god: true };
const v = find(sim, 'village');
if (!v) throw new Error('no village');
visit(sim, me, v);
const loc = () => s.locations.find((l) => l.name === v.name);
for (let t = 0; t < 1200 && !loc()?.populated; t++) run(sim, 1);
const id = loc()?.id ?? -1;
const tales = (): Tale[] => s.ledger?.tales ?? [];
const folk = (): Entity[] => [...s.entities.values()].filter((e) => e.npc?.locationId === id && !e.dead && e.npc.seat !== undefined && e.site !== undefined);
/** Runs and gathers what was said and shown. */
function watch(ticks: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(i, 0) });
    out.push(...sim.step());
  }
  return out;
}
const said = (evs: SimEvent[], by: Entity): string[] => [...new Set(evs.flatMap((e) => (e.type === 'say' && e.speaker === by.id ? [e.text] : [])))];
/** The traveller and one of the folk face to face, everyone else out of the way of it. */
function meet(o: Entity, dz = 0): void {
  const at = { x: v!.cx + 0.5, y: v!.cy + 6.5 };
  const z = sim.tiles.ground(at.x, at.y) + dz;
  o.pos = { ...at };
  o.z = o.prevZ = z;
  me.pos = { x: at.x + 2, y: at.y };
  me.z = me.prevZ = z;
  me.vel = { x: 0, y: 0 };
  delete o.errand;
  if (o.ai) { delete o.ai.asleep; delete o.ai.tend; o.ai.mode = 'idle'; o.ai.target = null; o.ai.think = 40; }
  s.weather.time = 0.5;
}
const seatOf = (t: Tale): Entity | undefined => folk().find((e) => !isYoung(e) && e.npc?.seat !== undefined && t.kin[e.npc.seat]);

// What towns start with.
let [towns, losses] = [0, 0];
for (let ry = -5; ry <= 5; ry++) for (let rx = -5; rx <= 5; rx++) if (siteInRegion(s.seed, rx, ry, (x, y) => sim.terrain.rawGround(x, y, 3))?.kind === 'village') towns++;
losses = tales().length;
console.log(`first village: ${losses} loss(es); ${towns} villages near; ${JSON.stringify(tales())}`);
check('a loss a town starts with names living kin and a real place or band', tales().every((t) => !!seatOf(t) && (t.held === 'band' ? !!s.groups?.list.some((g) => g.id === t.band) : s.locations[t.site ?? -1]?.name === t.where)));

const make = (over: Partial<Tale>, item = 'gear:sword:iron:fine~7@60'): Tale => {
  const L = (s.ledger ??= { books: {} });
  const n = (L.taleNext = (L.taleNext ?? 0) + 1);
  const kin = folk().filter((e) => !isYoung(e))[n % 5];
  const t: Tale = { id: n, item, how: 'delved', dead: 'Hob Testwell', place: id, town: v!.name, day: 0, kin: { [kin?.npc?.seat ?? 0]: 'parent' }, held: 'out', ...over };
  (L.tales ??= []).push(t);
  return t;
};

{
  // On the ground, in hand: known at once.
  const t = make({});
  const kin = seatOf(t)!;
  const item = withTale(t.item, t.id);
  meet(kin);
  check('its kin can be asked who they wait for', keepsakeOptions(ctx, kin, me).some((o) => o.arg === `who:${t.id}`));
  t.where = 'Old Keep';
  check('and say what became of them', keepsakeChoice(ctx, kin, me, `who:${t.id}`).includes('Hob Testwell') && t.told === true);
  me.actor!.weapon = item;
  meet(kin);
  let startled = false;
  const evs: SimEvent[] = [];
  for (let i = 0; i < 40; i++) { evs.push(...watch(1)); startled ||= kin.actor?.act?.stance === 'startle'; }
  check('kin know it on your hip: they start and say whose it was', startled && said(evs, kin).some((x) => x.includes('Hob Testwell')), said(evs, kin).join(' / '));
  check('but only once that day', said(watch(60), kin).every((x) => !x.includes('Hob Testwell')));
  const f0 = feelingOf(s.factions, kin, me);
  s.weather.day++;
  meet(kin);
  watch(40);
  check('worn past them again another day, they think less of you', feelingOf(s.factions, kin, me) < f0 - 0.05, `${f0} -> ${feelingOf(s.factions, kin, me)}`);
  meet(kin);
  const f1 = feelingOf(s.factions, kin, me);
  const words = keepsakeChoice(ctx, kin, me, `give:${t.id}`);
  const on = kin.actor?.sheathed === item || bagOf(kin).some((x) => x.id === item);
  check('given back it is on them, out of your hand, and they hold it close', on && me.actor!.weapon === null && t.held === 'home' && ['cherish', 'embrace'].includes(kin.actor?.act?.stance ?? ''), `${words} ${kin.actor?.act?.stance}`);
  watch(2);
  check('and they and their town remember it', feelingOf(s.factions, kin, me) > f1 + 0.3 && !!s.ledger?.books[id]?.log.some((e) => e.what === 'gaveBack' && e.got?.includes('Hob Testwell')));
}
{
  // On a 3D cell, sold back; then through the trade box.
  const t = make({ dead: 'Ann Testwell' });
  const kin = seatOf(t)!;
  meet(kin);
  const floor = Math.floor(sim.tiles.ground(kin.pos.x, kin.pos.y)) + 3;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 5; dx++) s.volume.set(Math.floor(kin.pos.x) + dx, Math.floor(kin.pos.y) + dy, floor, CUBE, STONE);
  me.actor!.weapon = withTale(t.item, t.id);
  for (const e of [kin, me]) e.z = e.prevZ = floor + 1;
  const evs = watch(40);
  check('known on a floor up in the air too', kin.z > floor && said(evs, kin).some((x) => x.includes('Ann Testwell')), said(evs, kin).join(' / '));
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 5; dx++) s.volume.set(Math.floor(kin.pos.x) + dx, Math.floor(kin.pos.y) + dy, floor, 0, 0);
  const coin = CONTENT.rules.currency;
  addItem(bagOf(kin), coin, 500);
  const c0 = countItem(bagOf(me), coin);
  keepsakeChoice(ctx, kin, me, `sell:${t.id}`);
  check('sold back, their silver is yours', countItem(bagOf(me), coin) > c0 && t.held === 'home', `${countItem(bagOf(me), coin) - c0} silver`);
  const u = make({ dead: 'Tam Testwell' });
  const k2 = seatOf(u)!;
  meet(k2);
  const it = withTale(u.item, u.id);
  bagOf(me).push({ id: it, count: 1 });
  barter(ctx, k2, me, [{ id: it, count: 1 }], []);
  check('put in the trade box it is kept, not racked', u.held === 'home' && !k2.npc?.stock.some((x) => x.id === it));
}
{
  // Laid by the town's graves.
  const t = make({ dead: 'Wil Testwell' });
  const [gx, gy] = [Math.floor(v.cx) + 9, Math.floor(v.cy) + 9];
  layGrave(ctx, gx, gy);
  me.pos = { x: gx + 2.5, y: gy + 0.5 };
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  const z = sim.tiles.ground(gx + 0.5, gy + 1.5);
  const o = ctx.spawn('looseItem', gx + 0.5, gy + 1.5, { z, prevZ: z, item: { id: withTale(t.item, t.id), count: 1 } });
  watch(30);
  check('laid by the graves it is home, folk come to stand by it, and it stays there', !!t.laid && folk().some((e) => e.ai?.tend?.job === 'mourn') && !!s.ledger?.books[id]?.log.some((e) => e.what === 'laidBack') && s.entities.has(o.id));
}
{
  // On a seller's rack: the family buys it.
  const t = make({ dead: 'Joan Testwell' });
  const kin = seatOf(t)!;
  const seller = folk().find((e) => e !== kin && e.npc?.stock.length && !isYoung(e));
  if (seller?.npc) {
    meet(kin);
    me.actor!.weapon = null;
    const it = withTale(t.item, t.id);
    seller.npc.stock.push({ id: it, count: 1 });
    seller.pos = { x: kin.pos.x + 1.5, y: kin.pos.y };
    seller.z = seller.prevZ = kin.z;
    addItem(bagOf(kin), CONTENT.rules.currency, 500);
    const evs = watch(30);
    check('sold to a shop, the family sees it there and buys it back', t.held === 'home' && !seller.npc.stock.some((x) => x.id === it), `${said(evs, kin).join(' / ')} ${JSON.stringify(t.knew)} ${kin.ai?.mode} ${Math.hypot(kin.pos.x - seller.pos.x, kin.pos.y - seller.pos.y).toFixed(1)} ${ctx.query.lively().includes(seller)}`);
  } else check('a seller', false);
}
{
  // In a chest of the ruin, and in the hand of a raider.
  const ruin = s.locations.find((l) => T.found.sites.includes(l.kind));
  if (ruin) {
    const t = make({ dead: 'Ned Testwell', held: 'site', site: ruin.id, where: ruin.name, at: { ...ruin.pos }, realm: s.realm });
    me.pos = { x: ruin.pos.x, y: ruin.pos.y };
    for (let i = 0; i < 1200 && t.held === 'site'; i++) run(sim, 1);
    const it = withTale(t.item, t.id);
    const chest = [...s.entities.values()].find((e) => e.stored?.some((x) => x.id === it));
    const loose = [...s.entities.values()].find((e) => e.item?.id === it);
    check('gone into with its owner, it is really in that ruin', !!chest || !!loose, `${chest?.def ?? loose?.def} at ${ruin.name}`);
    if (chest?.container) {
      s.queues.effects.push({ target: { kind: 'entity', id: chest.id }, effects: [{ type: 'damage', amount: 1e6, kind: 'blunt' }], source: me.id, from: null });
      run(sim, 2);
      check('and falls out when the chest is broken open', [...s.entities.values()].some((e) => e.item?.id === it));
    }
  } else check('a ruin near', false);
  const g = s.groups?.list.find((b) => b.kind === 'raiders');
  if (g) {
    const t = make({ dead: 'Sal Testwell', how: 'taken', held: 'band', band: g.id, where: g.name });
    const r = ctx.spawn('raider', me.pos.x + 30, me.pos.y, { z: me.z, prevZ: me.z });
    r.ai!.band = g.id;
    bearTales(ctx, g, [r]);
    check('what a band took is in a raider\'s hand', taleNo(r.actor?.weapon) === t.id);
    s.queues.effects.push({ target: { kind: 'entity', id: r.id }, effects: [{ type: 'damage', amount: 1e5, kind: 'cut' }], source: me.id, from: null });
    run(sim, 3);
    check('and always falls with them', t.held === 'out' && [...s.entities.values()].some((e) => taleNo(e.item?.id) === t.id));
  } else check('a raider band', false);
}
{
  // Someone out on an errand who never comes home, and a killing nobody saw.
  visit(sim, me, v);
  run(sim, 60);
  const [a, b, c] = folk().filter((e) => !isYoung(e) && !tales().some((t) => e.npc?.seat !== undefined && t.kin[e.npc.seat]));
  const book = s.ledger!.books[id]!;
  if (a?.npc && b?.npc && c?.npc) {
    setBond(book, a.npc.seat!, b.npc.seat!, 1, true);
    a.actor!.weapon = 'gear:spear:iron:common~3';
    const n = tales().length;
    lostTale(ctx, a, { x: v.cx + 4000, y: v.cy }, s.realm);
    const t = tales().at(-1);
    check('one who never came home leaves their own spear where it happened', tales().length === n + 1 && t?.dead === a.npc.name && !!t.kin[b.npc.seat!] && t.item === 'gear:spear:iron:common~3', JSON.stringify(t));
    a.worn = { torso: 'gear:tunic:wool:common~5' };
    CONTENT.gear.rules.dropChance = 1;
    const far = { x: v.cx + 0.5, y: v.cy + v.radius + 60 };
    a.pos = { ...far };
    a.z = a.prevZ = sim.tiles.ground(far.x, far.y);
    me.pos = { x: far.x + 2, y: far.y };
    me.z = me.prevZ = a.z;
    check('they are wed', bereftOf(book, a.npc.seat)?.[b.npc.seat!] === 'wed');
    s.queues.effects.push({ target: { kind: 'entity', id: a.id }, effects: [{ type: 'damage', amount: 1e5, kind: 'cut' }], source: me.id, from: null });
    run(sim, 3);
    const k = tales().at(-1)!;
    const name = me.player!.name;
    check('killed with it on them, it carries their name, and nobody knows who did it', k.how === 'killed' && k.by === name && k.hid === true && !book.wanted?.[name], JSON.stringify(k));
    meet(b);
    me.actor!.weapon = withTale(k.item, k.id);
    const evs = watch(40);
    check('until the one they were wed to sees it on the killer', T.killer.length > 0 && !k.hid && (book.wanted?.[name] ?? 0) > 0 && feelingOf(s.factions, b, me) < -0.5, `${said(evs, b).join(' / ')} owes ${book.wanted?.[name]}`);
  } else check('three grown folk', false);
}
{
  const t = make({ dead: 'Moll Testwell' });
  const seat = Number(Object.keys(t.kin)[0]);
  s.queues.places.push({ place: id, what: 'died', seat });
  run(sim, 2);
  check('kin who die leave nobody who knows it, not a newcomer in their seat', !t.kin[seat]);
}
const plain = itemDef(CONTENT, 'gear:sword:iron:fine~7@60');
const named = itemDef(CONTENT, 'gear:sword:iron:fine~7#3@60');
check('the ribbon shows on it and nothing else about it changes', named?.look?.ribbon !== undefined && plain?.look?.ribbon === undefined && named.value === plain?.value && named.wear === plain.wear);
if (failures()) throw new Error(`${failures()} tale check(s) failed`);
