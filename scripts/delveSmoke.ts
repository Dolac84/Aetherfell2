// ADVENTURERS: a company that delves a ruin empties it (chests open, urns gone, before you or in front of you), sells what it found where it lands, and when it goes badly its dead and their packs lie there
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, thingDef } from '../src/content';
import { arrive, newGroup } from '../src/sim/groupClock';
import { clearSpot } from '../src/sim/craft/skyLive';
import { fallThere, pickedOver, worthSelling } from '../src/sim/delving';
import { makeRng } from '../src/sim/rng';
import { bagOf, ungraded, type CraftDef, type Entity, type Group, type Location, type SimContext } from '../src/types';

const SHARE = CONTENT.journeys.delve?.finds ?? 0;
const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const s = sim.state;
if (me.player) me.player.cheats = { ...(me.player.cheats ?? {}), god: true };
/** Finds still to be had at a place: shut chests, urns, loose things. */
const finds = (id: number): Entity[] => [...s.entities.values(), ...[...s.asleep.values()].flat()].filter((e) => e.site === id && !e.dead && (e.item ? e.heldBy === null : e.container ? !e.container.opened : !e.ai && !!thingDef(CONTENT, e.def).onDestroy?.loot && !thingDef(CONTENT, e.def).onDestroy?.effects?.length));
const locOf = (name: string): Location | undefined => s.locations.find((l) => l.name === name);
const fill = (name: string): void => {
  for (let t = 0; t < 20 * 60 && !locOf(name)?.populated; t++) run(sim, 1);
};
const quiet = (): void => {
  s.groups = { list: [], next: 5000 };
};
const company = (over: Partial<Group>): Group => ({ ...newGroup(ctx, 900, 'adventurers', { x: me.pos.x + 9000, y: me.pos.y }), ...over });

// A ruin already seen, and nobody near it now: they go through it by the dice.
const a = find(sim, 'ruin');
const b = find(sim, 'ruin', a ? Math.hypot(a.cx, a.cy) + 1 : 0);
const town = find(sim, 'village');
if (a && b && town) {
  quiet();
  visit(sim, me, a);
  fill(a.name);
  const la = locOf(a.name);
  const full = finds(la?.id ?? -1).length;
  visit(sim, me, town);
  fill(town.name);
  run(sim, 60);
  quiet();
  const lt = locOf(town.name);
  let g = company({});
  for (let k = 0; k < 60 && !g.haul?.length; k++) {
    g = company({ id: 900 + k, journey: 'delve', target: la?.id ?? -1, to: { ...(la?.pos ?? { x: 0, y: 0 }) }, end: s.tick + k });
    arrive(ctx, g, true);
  }
  run(sim, 2);
  const left = finds(la?.id ?? -1).length;
  check('a ruin they went through has fewer finds in it than before', full > 2 && left < full && !!s.ledger?.books[la?.id ?? -1]?.log.some((e) => e.what === 'delved'), `${full} -> ${left}`);
  check('and what is gone from it is in their hold', !!g.haul?.length && !!g.cargo?.some((c) => g.haul?.includes(ungraded(c.id))), JSON.stringify(g.cargo));
  const goods = (g.cargo ?? []).filter((c) => g.haul?.includes(ungraded(c.id))).map((c) => c.id);
  const racks = (): Entity[] => [...s.entities.values()].filter((e) => e.npc?.locationId === lt?.id);
  const onRacks = (): number => racks().reduce((n, e) => n + (e.npc?.stock ?? []).filter((c) => goods.includes(c.id)).reduce((k, c) => k + c.count, 0), 0);
  const had = onRacks();
  for (let k = 0; k < 20 && g.haul?.length; k++) {
    Object.assign(g, { journey: 'trade', stage: 'out', target: lt?.id, to: { ...(lt?.pos ?? { x: 0, y: 0 }) }, end: s.tick + k, lost: false });
    arrive(ctx, g, true);
  }
  check('where they land to trade, it is for sale on the racks', !g.haul && onRacks() > had, `${had} -> ${onRacks()} of ${goods.join()}`);

  // A ruin nobody has seen: raised already gone through, chest standing open.
  const lb = locOf(b.name) ?? s.locations.find((l) => l.kind === 'ruin' && !l.populated);
  const pops = CONTENT.sites.ruin?.population ?? [];
  let opened = 0;
  let kept = 0;
  for (let id = 0; id < 60; id++) {
    const had = pops.flatMap((p, row) => Array.from({ length: p.count }, (_, n) => ({ p, gone: pickedOver(ctx, { id } as Location, SHARE, p.thing, row, n) }))).filter((o) => ['ruinChest', 'keyUrn'].includes(o.p.thing));
    if (had.every((o) => o.gone)) opened++;
    else if (had.every((o) => !o.gone)) kept++;
  }
  check('a locked chest and its key go together, so one is never left without the other', opened + kept === 60 && opened > 15 && kept > 10, `${opened} emptied, ${kept} left`);
  if (lb) {
    // Gone badly: they lie there with what they had.
    const d = company({ id: 77, journey: 'delve', target: lb.id, home: { ...(lt?.pos ?? { x: 0, y: 0 }) } });
    s.ledger = s.ledger ?? { books: {} };
    fallThere(ctx, d, lb, SHARE, makeRng({ rng: 9 }));
    run(sim, 1);
    const book = s.ledger.books[lb.id];
    const who = book?.fallen?.[0]?.who ?? [];
    const pack = (book?.fallen?.[0]?.goods ?? []).map((c) => c.id);
    check('lost crews are missed at home, by name and where', who.length > 0 && !!s.ledger.books[lt?.id ?? -1]?.log.some((e) => e.what === 'delverLost' && e.by === who[0] && !!e.at), who.join());
    const seen: string[] = [];
    me.pos.x = lb.pos.x + 30;
    me.pos.y = lb.pos.y + 30;
    me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y) + 3;
    let dead = 0;
    for (let t = 0; t < 20 * 60 && dead < who.length; t++) {
      run(sim, 1);
      for (const e of s.entities.values()) if (e.def === 'adventurer' && e.label && who.includes(e.label) && !seen.includes(e.label)) seen.push(e.label);
      if (!book?.fallen && lb.populated) dead = who.length;
    }
    run(sim, 40);
    const loose = [...s.entities.values()].filter((e) => e.item && Math.hypot(e.pos.x - lb.pos.x, e.pos.y - lb.pos.y) < 12).map((e) => e.item?.id);
    check('come there, you find them where they fell with their packs spilled about them', seen.length === who.length && loose.length > who.length && pack.every((id) => loose.includes(id)), `${seen.join()}: ${loose.join()} (packs ${pack.join()})`);
  }
} else check('two ruins and a village', false);

// In front of you: they climb down and go from find to find, and it is all on the company's record when they leave.
{
  const w = world(977);
  const s2 = w.sim.state;
  const c2 = (w.sim as unknown as { ctx: SimContext }).ctx;
  if (w.me.player) w.me.player.cheats = { ...(w.me.player.cheats ?? {}), god: true };
  const r = find(w.sim, 'ruin');
  if (r) {
    s2.groups = { list: [], next: 5000 };
    visit(w.sim, w.me, r);
    const loc = (): Location | undefined => s2.locations.find((l) => l.name === r.name);
    for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(w.sim, 1);
    const l = loc();
    for (const e of [...s2.entities.values()]) if (e.ai && !e.npc) s2.entities.delete(e.id);
    const left = (): Entity[] => [...s2.entities.values()].filter((e) => e.site === l?.id && !e.dead && (e.container ? !e.container.opened : thingDef(CONTENT, e.def).onDestroy?.loot === 'urn'));
    const before = left().length;
    const cd = thingDef(CONTENT, CONTENT.groups.adventurers?.ship?.thing ?? '').craft as CraftDef;
    const off = (l?.radius ?? 20) * 1.3;
    const at = clearSpot(c2, cd, { x: r.cx + off, y: r.cy }, 0);
    const g: Group = { ...newGroup(c2, 901, 'adventurers', { x: at.x, y: at.y }), journey: 'delve', stage: 'there', target: l?.id ?? -1, from: { ...at }, to: { ...at }, start: s2.tick, end: s2.tick + 99999 };
    s2.groups.list.push(g);
    w.me.pos.x = r.cx + off / 2;
    w.me.pos.y = r.cy + 12;
    w.me.z = w.me.prevZ = w.sim.tiles.ground(w.me.pos.x, w.me.pos.y) + 2;
    let ashore = 0;
    // (Some urns hold nothing but coin and keys, which nobody ships home to sell.)
    const wares = (): boolean => [...s2.entities.values()].some((e) => e.crew && e.ai?.finds?.some((id) => worthSelling(CONTENT, id)));
    let t = 0;
    for (; t < 20 * 200 && (left().length > before - 2 || !wares()); t++) {
      run(w.sim, 1);
      if (t % 20 === 0) ashore = Math.max(ashore, [...s2.entities.values()].filter((e) => e.crew && e.ai?.seek && e.aboard === undefined).length);
    }
    const bags = [...s2.entities.values()].filter((e) => e.crew && e.ai?.finds?.length).map((e) => bagOf(e).length);
    check('up close they climb down and break urns and open chests with their own hands', ashore > 0 && left().length < before, `${ashore} ashore, ${before} -> ${left().length} in ${t / 20} s`);
    check('and pocket what was in them', bags.length > 0, bags.join());
    run(w.sim, 200);
    g.end = s2.tick;
    for (let k = 0; k < 20 * 200 && g.stage !== 'out'; k++) run(w.sim, 1);
    check('off again, what they found is the company\'s to sell', g.stage === 'out' && !!g.haul?.length, `${g.stage} ${g.haul?.join()}`);
  } else check('a ruin', false);
}
if (failures()) throw new Error(`${failures()} delving check(s) failed`);
