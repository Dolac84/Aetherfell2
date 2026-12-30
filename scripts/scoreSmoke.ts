// OLD SCORES: a raider who gets away with a limb gone lives on as the same person, asks after the traveller, is spoken of, waits with a real camp, leaves cold ash and a paper, and says true words on meeting; on the ground and on a 3D floor.
import { check, failures, find, run, visit, world } from './siteKit';
import { Simulation } from '../src/sim';
import { CONTENT } from '../src/content';
import { groupAt } from '../src/sim/groupClock';
import { climbOut, getAway } from '../src/sim/rivalKeep';
import { personOf } from '../src/sim/rivals';
import { heatOf, markScore } from '../src/sim/scoreMarks';
import { parleyChoice, parleys, scoreOptions } from '../src/sim/social/parley';
import { storesOf } from '../src/sim/stores';
import { addItem, bagOf } from '../src/types';
import { CUBE, STONE } from './matterKit';
import type { Entity, Group, SimContext, SimEvent } from '../src/types';

const { sim, me } = world(4242);
me.hp = me.maxHp = 1e6;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const R = CONTENT.scores;
const v = find(sim, 'village');
if (v) visit(sim, me, v);
const l = v ? sim.state.locations.find((x) => x.name === v.name) : undefined;
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);

const said: string[] = [];
const step = sim.step.bind(sim);
sim.step = (): SimEvent[] => {
  const evs = step();
  for (const ev of evs) if (ev.type === 'say') said.push(ev.text);
  return evs;
};
const go = (x: number, y: number): void => {
  me.pos = { x, y };
  me.vel = { x: 0, y: 0 };
  me.z = me.prevZ = sim.tiles.ground(x, y);
  run(sim, 3);
};
const look = (): void => run(sim, CONTENT.rules.groups.every + 1);
const loners = (): Group[] => (sim.state.groups?.list ?? []).filter((g) => g.kind === R.group && !g.lost);
const page = (id: number): NonNullable<NonNullable<Entity['player']>['rivals']>[number] | undefined => me.player?.rivals?.[id];

/** A raider cut by the traveller's own blows till an arm is off, still alive. */
function maim(x: number, y: number, z: number): Entity {
  for (;;) {
    const e = ctx.spawn('raider', x, y, { z, prevZ: z });
    for (let i = 0; i < 60 && !e.dead && !e.severed?.arms; i++) {
      e.hp = e.maxHp;
      e.invuln = 0;
      e.limbHarm = { arms: [1e3, 1e3] };
      sim.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount: 4, kind: 'cut' }], source: me.id, from: { x: me.pos.x, y: me.pos.y }, full: 1, swing: 'left' });
      run(sim, 1);
    }
    if (!e.dead && e.severed?.arms && !e.severed.legs) {
      run(sim, 1);
      return e;
    }
    e.dead = true;
  }
}

if (l && v) {
  // The fight, out past the village.
  const field = { x: v.cx + 0.5, y: v.cy + v.radius + 90 };
  go(field.x, field.y);
  const other = ctx.spawn('raider', me.pos.x + 9, me.pos.y + 2);
  const cut = maim(me.pos.x + 6, me.pos.y, me.z);
  const s = cut.scores?.[0];
  check('the one maimed holds it against the traveller', s?.with === 'Tester' && s.marks[0]?.what === R.maimed && s.marks[0].part === 'arms');
  check('they shout their name as it happens', !!cut.called && said.some((t) => t.includes(cut.called ?? '-') && t.includes('Tester')), said.at(-1));
  check('one who only looked on holds nothing', !other.scores && (other.ai?.feels?.[me.id] ?? -1) >= -1 && !other.ai?.news?.length);
  const weapon = cut.actor?.weapon;
  if (s) s.way = 'face'; // the other ways: comingSmoke

  // Away: only the one with a score lives on, whole, on a record.
  go(v.cx, v.cy);
  cut.pos = { x: field.x, y: field.y + 160 };
  other.pos = { x: field.x + 5, y: field.y + 160 };
  run(sim, 45);
  const g = loners()[0];
  check('got away: a travelling group of one, the same person', !!g && (g.person ?? sim.state.entities.get(cut.id)) === cut && !sim.state.entities.has(other.id));
  check('the journal has them: who, what passed', page(cut.id)?.marks[0]?.includes('arm') === true && page(cut.id)?.name === cut.called, JSON.stringify(page(cut.id)));
  if (g) {
    // Rested, they go asking; its folk saw the traveller standing in their square.
    run(sim, R.look + 1);
    check('the village knows it saw the traveller', sim.state.ledger?.books[l.id]?.seen?.Tester !== undefined);
    go(v.cx, v.cy - 900);
    look();
    const end = (): void => {
      g.end = sim.state.tick;
      look();
    };
    if (g.stage === 'out') end();
    g.journey = 'lieLow';
    g.stage = 'there';
    g.to = { ...g.home };
    end();
    check('wounds close, the arm stays gone', cut.hp === cut.maxHp && cut.severed?.arms?.length === 1 && !cut.limbHarm);
    check('first to a smith, to get ready', g.journey === 'arm', g.journey);
    end();
    end();
    check('then they go asking after the traveller', g.journey === 'askAfter', g.journey);
    Object.assign(g, { stage: 'out' });
    Object.assign(g, { target: l.id, to: { x: v.cx, y: v.cy - v.radius * 0.3 } });
    end();
    const row = sim.state.ledger?.books[l.id]?.log.find((e) => e.what === 'askedAfter');
    check('the village remembers who asked, how they looked, and after whom', row?.who === cut.id && row.whom === 'Tester' && !!row.look?.includes('one-armed'), row?.look);
    check('and told them the traveller was there', cut.scores?.[0]?.heard?.place === l.id);
    end();
    check('so they go to wait there', g.journey === 'settle' && g.target === l.id, g.journey);
    end();
    const camp = { ...g.home };
    check('camped by the road out of it', g.stage === 'there' && Math.hypot(camp.x - v.cx, camp.y - v.cy) < v.radius * 2);

    // The traveller comes into the village: folk speak up unasked.
    go(v.cx, v.cy);
    said.length = 0;
    for (let i = 0; i < 40 && !said.some((t) => t.startsWith('Tester!')); i++) {
      const folk = [...sim.state.entities.values()].find((e) => e.npc?.locationId === l.id && !e.dead && !e.ai?.chat && (sim.state.tick - (e.ai?.bark?.greet ?? -1e9)) > 1200);
      if (folk) go(folk.pos.x + 1.2, folk.pos.y);
      run(sim, 25);
    }
    check('townsfolk warn them unasked', said.some((t) => t.startsWith('Tester!') && t.includes(cut.called ?? '-')), said.find((t) => t.startsWith('Tester!')));
    check('it goes on that one\'s page, and the camp on the map', (page(cut.id)?.word.length ?? 0) > 0 && !!l.heard?.some((h) => h.name.includes(cut.called ?? '-')), JSON.stringify(page(cut.id)?.word));

    // To the camp: a real fire, the very same person, words that are true.
    said.length = 0;
    if (g.live) for (const id of g.live) if (id !== cut.id) sim.state.entities.delete(id);
    go(v.cx, v.cy - 900);
    look();
    Object.assign(g, { stage: 'there', journey: 'settle', home: camp, to: { ...camp }, end: sim.state.tick + 1e6 });
    go(camp.x + 60, camp.y);
    look(); // the ground there may still be coming in
    look();
    const about = sim.state.entities.get(cut.id);
    check('at the camp stands the same person, an arm short, by a lit fire', about === cut && cut.severed?.arms?.length === 1 && !g.person && (g.live ?? []).some((id) => sim.state.entities.get(id)?.def === 'campfire'), `${cut.actor?.weapon} ${weapon}`);
    check('a paper in their bag', bagOf(cut).some((x) => x.id === `${R.paper}#${g.id}`));
    if (cut.scores?.[0]) cut.scores[0].met = -1e6;
    go(cut.pos.x + 12, cut.pos.y);
    const true1 = (t: string): boolean => t.includes('Tester') && t.includes(cut.scores?.[0]?.marks[0]?.place ?? '-');
    // Just the two of them: whoever else is about (a ship's crew ashore, the watch) would pick the fight for them.
    const alone = (): void => {
      for (const e of [...sim.state.entities.values()]) {
        if (!e.actor || e === me || e === cut || Math.hypot(e.pos.x - cut.pos.x, e.pos.y - cut.pos.y) > 45) continue;
        if (e.npc?.locationId === l.id) e.pos = { ...e.npc.home };
        else sim.state.entities.delete(e.id);
      }
    };
    for (let i = 0; i < 100 && !said.some(true1); i++) {
      alone();
      run(sim, 2);
    }
    check('they say what was done to them, and where', said.some(true1), said.join(' / ').slice(0, 200));

    // They move on: cold ash and a paper where they slept, that says where they went.
    go(v.cx, v.cy - 900);
    look();
    Object.assign(g, { stage: 'there', journey: 'settle', home: { ...camp }, to: { ...camp }, end: sim.state.tick });
    look();
    check('a camp left is remembered', !!g.camps?.length && !g.live);
    Object.assign(g, { from: { x: camp.x, y: camp.y + 3000 }, to: { x: camp.x, y: camp.y + 3000 }, end: sim.state.tick + 1e6, stage: 'there' });
    go(camp.x + 20, camp.y);
    look();
    const near = [...sim.state.entities.values()].filter((e) => Math.hypot(e.pos.x - camp.x, e.pos.y - camp.y) < 5);
    const paper = near.find((e) => e.item?.id === `${R.paper}#${g.id}`);
    check('its ash lies there cold, with a paper by it', near.some((e) => e.def === R.ash && !!e.label) && !!paper);
    if (paper?.item) bagOf(me).push({ ...paper.item });
    const lines = sim.state.journal.length;
    run(sim, 1, () => ({ useItem: `${R.paper}#${g.id}` }));
    const read = sim.state.journal.slice(lines).map((j) => j.text).join(' ');
    check('read, it is in their words', read.includes('Tester took my arm') && read.includes(cut.called ?? '-'), read);

    // Dead is dead.
    g.end = sim.state.tick + 1e6;
    Object.assign(g, { to: { x: me.pos.x + 20, y: me.pos.y }, from: { x: me.pos.x + 20, y: me.pos.y } });
    look();
    check('met again wherever they have got to', sim.state.entities.get(cut.id) === cut, JSON.stringify(groupAt(g, sim.state.tick)));
    sim.state.queues.effects.push({ target: { kind: 'entity', id: cut.id }, effects: [{ type: 'damage', amount: 1e5, kind: 'cut' }], source: me.id, from: { x: me.pos.x, y: me.pos.y } });
    cut.invuln = 0;
    run(sim, 2);
    look();
    look();
    check('killed, their page is closed and nobody takes their place', !!page(cut.id)?.over && !loners().length, page(cut.id)?.over);
  }

  // On a 3D floor: the same marks and the same words, and one spared comes to owe instead.
  go(field.x, field.y);
  const floorZ = Math.floor(me.z) + 3;
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 12; dx++) sim.state.volume.set(Math.floor(me.pos.x) + dx, Math.floor(me.pos.y) + dy, floorZ, CUBE, STONE);
  me.z = me.prevZ = floorZ + 1;
  run(sim, 2);
  said.length = 0;
  const up = maim(me.pos.x + 4, me.pos.y, floorZ + 1);
  check('on a 3D floor: held and shouted all the same', up.scores?.[0]?.marks[0]?.part === 'arms' && said.some((t) => t.includes(up.called ?? '-')));
  const kneeling = ctx.spawn('raider', me.pos.x + 3, me.pos.y + 2, { z: floorZ + 1, prevZ: floorZ + 1 });
  markScore(ctx, kneeling, me, R.spared);
  up.dead = true;
  go(v.cx, v.cy);
  kneeling.pos = { x: field.x, y: field.y + 160 };
  run(sim, 45);
  const kind = loners().find((x) => personOf(sim.state, x) === kneeling);
  check('one let live lives on too, with nothing to settle', !!kind && kind.needs.grudge === 0);

  // Saved and loaded, they are still out there, and the page about them too.
  const back = Simulation.fromSave(sim.save());
  const kept = back?.state.groups?.list.find((x) => x.kind === R.group)?.person;
  const mate = Object.values(back?.state.absent ?? {}).concat([...(back?.state.entities.values() ?? [])]).find((e) => e.player?.name === 'Tester');
  check('a save keeps them whole, and the page about them', kept?.called === kneeling.called && !!kept?.scores?.length && Object.keys(mate?.player?.rivals ?? {}).length > 0);

  // Face to face: they hold off and hear it. Paid, they are at peace; a duel ends it at half blood; the lost weapon can be handed back.
  const stranger = (mark: string): Entity => {
    const e = ctx.spawn('raider', me.pos.x + 2, me.pos.y);
    markScore(ctx, e, me, mark);
    if (e.scores?.[0]) e.scores[0].stand = sim.state.tick + 200;
    return e;
  };
  me.hp = me.maxHp = 1e6;
  const payee = stranger(R.maimed);
  run(sim, 30);
  check('they stand off and hear the traveller out', payee.ai?.mode === 'idle' && Math.hypot(payee.pos.x - me.pos.x, payee.pos.y - me.pos.y) < 5);
  check('and can be talked to', parleys(ctx, payee, me) && scoreOptions(ctx, payee, me).some((o) => o.arg === 'duel'));
  addItem(bagOf(me), CONTENT.rules.currency, 5000);
  parleyChoice(ctx, payee, me, 'pay');
  check('paid what it is worth to them: settled, the silver in their bag', payee.scores?.[0]?.settled === true && (payee.ai?.feels?.[me.id] ?? -1) > 0 && bagOf(payee).some((x) => x.id === CONTENT.rules.currency));
  payee.dead = true;
  const armed = stranger(R.maimed);
  armed.ai!.lost = 'gear:sword:iron:common';
  armed.actor!.weapon = null;
  bagOf(me).push({ id: 'gear:sword:iron:common', count: 1 });
  parleyChoice(ctx, armed, me, 'give');
  const inHand: string | null | undefined = armed.actor?.weapon as string | null | undefined;
  check('a weapon handed back is in their hand again', inHand === 'gear:sword:iron:common');
  delete armed.scores?.[0]?.settled;
  if (armed.scores?.[0]) armed.scores[0].stand = sim.state.tick + 200;
  parleyChoice(ctx, armed, me, 'duel');
  armed.maxHp = armed.hp = 100;
  if (armed.scores?.[0]?.duel) armed.scores[0].duel.mine = 100;
  for (let i = 0; i < 40 && !armed.scores?.[0]?.settled && !armed.dead; i++) {
    armed.invuln = 0;
    // Harm spread over the body: three blows to the head in a row would take it off.
    delete armed.limbHarm;
    sim.state.queues.effects.push({ target: { kind: 'entity', id: armed.id }, effects: [{ type: 'damage', amount: 12, kind: 'blunt' }], source: me.id, from: { x: me.pos.x, y: me.pos.y } });
    run(sim, 1);
  }
  check('an agreed fight ends at half blood, and ends it', armed.scores?.[0]?.settled === true && !armed.dead, `${armed.hp}`);
  const calm = heatOf(ctx, armed, armed.scores![0]!);
  armed.invuln = 0;
  markScore(ctx, armed, me, R.maimed, { part: 'legs' });
  const fresh = stranger(R.maimed);
  check('a duel settles what was, and a new wrong counts in full', calm === 0 && heatOf(ctx, armed, armed.scores![0]!) > 0 && !armed.scores![0]!.settled && Math.abs(heatOf(ctx, armed, armed.scores![0]!) - heatOf(ctx, fresh, fresh.scores![0]!) / 1) < 0.7, `${calm} -> ${heatOf(ctx, armed, armed.scores![0]!)} (never fought: ${heatOf(ctx, fresh, fresh.scores![0]!)})`);
  fresh.dead = true;
  armed.dead = true;
  const owing = stranger(R.spared);
  parleyChoice(ctx, owing, me, 'join');
  check('one who owes the traveller comes along if asked', owing.faction === me.faction);
  owing.dead = true;

  // In a town they work and have arms made against what they were hurt with, out of its real stores.
  const smithed = ctx.spawn('raider', me.pos.x + 2, me.pos.y);
  markScore(ctx, smithed, me, R.fled);
  smithed.ai!.saw = { Tester: { cut: 30 } };
  smithed.worn = {};
  const store = storesOf(sim.state, CONTENT, l.id)[0];
  if (store?.stored) store.stored.push({ id: 'ironBar', count: 6 }, { id: 'leather', count: 6 });
  const stuff = (): number => store?.stored?.filter((x) => x.id === 'ironBar' || x.id === 'leather').reduce((n, x) => n + x.count, 0) ?? 0;
  const had = stuff();
  smithed.pos = { x: field.x, y: field.y + 200 };
  go(v.cx, v.cy);
  run(sim, 45);
  const sg = loners().find((x) => personOf(sim.state, x) === smithed);
  if (sg) {
    addItem(bagOf(smithed), CONTENT.rules.currency, 900);
    go(v.cx, v.cy - 900);
    look();
    Object.assign(sg, { journey: 'arm', stage: 'there', target: l.id, to: { x: v.cx, y: v.cy }, from: { x: v.cx, y: v.cy }, end: sim.state.tick });
    look();
    const row = sim.state.ledger?.books[l.id]?.log.find((e) => e.what === R.armedNote);
    check('a smith makes them arms against how the traveller fights, from the stores', Object.keys(smithed.worn).length > 0 && stuff() < had && row?.fear === R.ways.cut, `${Object.values(smithed.worn).join(' ')} | ${row?.got}`);

    // Folk who like the traveller send them the wrong way.
    const book = sim.state.ledger?.books[l.id];
    const other = sim.state.locations.find((x) => x !== l && CONTENT.sites[x.kind]?.villagers?.length);
    if (book && other) {
      book.cover = { Tester: { until: sim.state.tick + 1e5, place: other.id } };
      Object.assign(sg, { journey: 'askAfter', stage: 'out', target: l.id, end: sim.state.tick });
      look();
      check('covered for, they are sent the wrong way', smithed.scores?.[0]?.heard?.place === other.id && smithed.scores[0].misled === l.id);
    }
    sg.lost = true;
  }

  // A townsperson wronged: asleep and brooding, they leave home over it, and come back once they let it go.
  const wronged = [...sim.state.asleep.values()].flat().find((e) => e.npc?.locationId === l.id && e.npc.seat !== undefined && !e.errand && !e.npc.hired && e.npc.questId === null);
  if (wronged) {
    wronged.scores = [{ with: 'Tester', marks: [{ what: R.maimed, tick: -1e7, day: 0, place: l.name, part: 'arms' }] }];
    wronged.called = wronged.npc!.name;
    for (let i = 0; i < 70 && !loners().some((x) => x.person === wronged); i++) look();
    const wg = loners().find((x) => x.person === wronged);
    check('a townsperson with a score sets out from home over it', !!wg && !!sim.state.ledger?.books[l.id]?.log.some((e) => e.what === R.leftNote && e.who === wronged.id));
    if (me.player) (me.player.rivals ??= {})[wronged.id] ??= { name: wronged.called ?? '', look: '', marks: [], word: [] };
    if (wg) wg.needs.grudge = 0;
    look();
    look();
    check('and is home again once they let it go', !loners().some((x) => x.person === wronged) && [...sim.state.asleep.values()].some((a) => a.includes(wronged)) && wronged.site === l.id);
    check('and the traveller\'s page on them is closed', !!page(wronged.id)?.over, page(wronged.id)?.over);
    const far = ctx.spawn('raider', me.pos.x + 3, me.pos.y);
    markScore(ctx, far, me, R.fled);
    getAway(ctx, far);
    const fg = loners().find((x) => x.person === far);
    if (fg) fg.lost = true;
    look();
    check('one who dies far off is closed too', !!fg && page(far.id)?.over === R.quiet, page(far.id)?.over);
  } else check('a sleeping townsperson', false);

  // One who got away below the land climbs out over the spot once the party has left there.
  const deep = ctx.spawn('raider', me.pos.x + 3, me.pos.y);
  markScore(ctx, deep, me, R.fled);
  sim.state.entities.delete(deep.id);
  deep.pos = { x: v.cx, y: v.cy + 2000 };
  sim.state.stash.probe = { entities: [deep] } as unknown as (typeof sim.state.stash)[string];
  climbOut(ctx);
  check('one who got away below comes up into the land', loners().some((x) => x.person === deep) && !sim.state.stash.probe?.entities.length);
  delete sim.state.stash.probe;

  // One of a band who has a score leaves it when the band goes out of sight; the band goes on without them.
  const band = sim.state.groups?.list.find((x) => x.kind === 'raiders' && !x.lost);
  if (band) {
    if (band.live) for (const id of band.live) sim.state.entities.delete(id);
    const at = { x: field.x, y: field.y + 40 };
    Object.assign(band, { live: undefined, size: 3, home: at, from: at, to: at, stage: 'there', journey: 'lurk', start: sim.state.tick, end: sim.state.tick + 1e6 });
    go(at.x + 60, at.y);
    run(sim, 60);
    look();
    const one = (band.live ?? []).map((id) => sim.state.entities.get(id)).find((e) => e?.ai?.band === band.id);
    if (one) markScore(ctx, one, me, R.fled);
    go(v.cx, v.cy - 900);
    look();
    check('one of a band goes their own way, the band goes on the fewer', !!one && loners().some((x) => x.person === one) && band.size === 2, `${band.size}`);
  }
} else check('a village', false);

if (failures() > 0) throw new Error(`${failures()} score check(s) failed`);
