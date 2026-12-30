// BANDS: raider bands and caravans, travelling groups on foot kept as records by the clock; far off they arrive with one roll, near a traveller a raid comes from the band itself.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, ticksPerHour } from '../src/content';
import { placeSystem } from '../src/sim/places';
import { groupAt, keepRoad } from '../src/sim/groupClock';
import { netOf } from '../src/sim/world/wayParts';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import { groupRumour } from '../src/sim/social/groupTalk';
import { isGroups } from '../src/types';
import type { Entity, Ledger, PlaceNote, SimContext } from '../src/types';

const moveBands = (ctx: SimContext): void => lookAtGroups(ctx, GROUP_WAYS);

function town(seed: number) {
  const w = world(seed);
  const ctx = (w.sim as unknown as { ctx: SimContext }).ctx;
  const v = find(w.sim, 'village');
  if (v) visit(w.sim, w.me, v);
  const l = v ? w.sim.state.locations.find((x) => x.name === v.name) : undefined;
  for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(w.sim, 1);
  return { ...w, ctx, v, l, L: (w.sim.state.ledger ??= { books: {} }) as Ledger };
}

/** Days of the clock far from anyone: the traveller stands well off, every look at the bands is made, notes gathered. */
function farDays(t: ReturnType<typeof town>, days: number): PlaceNote[] {
  const { sim, me, ctx } = t;
  me.pos.x += 5000;
  const every = CONTENT.rules.groups.every;
  const looks = Math.round((days * 24 * ticksPerHour(CONTENT)) / every);
  const notes: PlaceNote[] = [];
  // A look at the groups each `every` ticks, and the town records' own system: notes applied (a raided place is on guard), upkeep.
  sim.state.tick = Math.ceil(sim.state.tick / (every * 2)) * every * 2;
  for (let i = 0; i < looks; i++) {
    sim.state.tick += every;
    moveBands(ctx);
    notes.push(...sim.state.queues.places);
    placeSystem(ctx);
  }
  me.pos.x -= 5000;
  return notes;
}

const a = town(4242);
check('a village to camp by', !!a.l?.populated);
moveBands(a.ctx);
const list = () => (a.sim.state.groups?.list ?? []).filter((g) => CONTENT.groups[g.kind]?.way === 'ground');
const kinds = (k: string) => list().filter((b) => b.kind === k && !b.lost);
check('bands muster by known places', kinds('raiders').length === CONTENT.groups['raiders']?.count && kinds('caravan').length === CONTENT.groups['caravan']?.count, list().map((b) => `${b.name} (${b.size})`).join(', '));
check('each band its own name', new Set(list().map((b) => b.name)).size === list().length);
const notes = farDays(a, 6);
// (one may be wiped out and another take its place before the six days are over)
const raiderNames = CONTENT.groups['raiders']?.names ?? [];
const raided = notes.filter((n) => n.what === 'raided');
const traded = notes.filter((n) => n.what === 'caravanTrade');
check('far off, raider bands fall on the village by the clock', raided.length > 0 && raided.every((n) => raiderNames.includes(n.by ?? '') && n.foe === 'raider' && (n.n ?? 0) > 0), `${raided.length} raids`);
check('and caravans come to trade', traded.length > 0, `${traded.length} visits`);
check('needs stay in bounds', list().every((b) => Object.values(b.needs).every((v) => v >= 0 && v <= 1)));
check('bands keep moving between trips', new Set(list().map((b) => b.journey)).size > 1 || list().some((b) => b.stage === 'out'), list().map((b) => `${b.journey}/${b.stage}`).join(' '));
const p = list()[0] ? groupAt(list()[0]!, a.sim.state.tick) : undefined;
check('a band\'s place by the clock is along its leg', !!p && Number.isFinite(p.x) && Number.isFinite(p.y));

// The same seed and clock make the same bands (a host change or a load sees the same).
const b2 = town(4242);
moveBands(b2.ctx);
farDays(b2, 6);
check('the same seed gives the same bands', JSON.stringify(b2.sim.state.groups) === JSON.stringify(a.sim.state.groups));

// Near a traveller: a band bound for the village does not fall on it far off; the raid comes live and names it.
const c = town(4242);
moveBands(c.ctx);
const band = c.sim.state.groups?.list.find((b) => b.kind === 'raiders');
if (band && c.l) {
  band.journey = 'plunder';
  band.stage = 'there';
  band.target = c.l.id;
  band.from = band.to = { x: c.l.pos.x + c.l.radius, y: c.l.pos.y };
  band.end = c.sim.state.tick + 20 * 600;
  run(c.sim, 41);
  const live = [...c.sim.state.entities.values()].filter((e) => e.ai?.band === band.id && !e.dead);
  check('a band bound for the village the traveller is in raids it live', live.length > 0 && live.every((e) => band.live?.includes(e.id)), `${live.length} raiders of ${band.name}`);
  check('the raid is put on the village\'s record', !!c.sim.state.ledger?.books[c.l.id]?.log.some((e) => e.what === 'raided'));
  check('and the band has struck (it raids once a stay)', !!band.hit);
  const size = band.size;
  const r = live[0] as Entity;
  r.hp = 0;
  r.dead = true;
  c.sim.state.queues.kills.push({ killer: c.me.id, def: r.def, victim: r.id });
  run(c.sim, CONTENT.rules.groups.every + 1);
  check('a raider cut down thins its band', band.size === (size ?? 0) - 1, `${size} -> ${band.size}`);
  const folk = [...c.sim.state.entities.values()].find((e) => e.npc && e.npc.locationId === c.l?.id);
  const said = folk ? [0, 0.2, 0.4, 0.6, 0.8, 0.99].map((r) => groupRumour(c.ctx, folk, r)?.text).find((t) => t && list().some((b) => t.toLowerCase().includes(b.name.toLowerCase()))) ?? null : null;
  check('townsfolk speak of bands about', !!said && (c.sim.state.groups?.list ?? []).some((b) => said.toLowerCase().includes(b.name.toLowerCase())), said ?? '');
}

// No band about: no raid on a place, however likely the dice.
const d = town(4242);
const vr = CONTENT.raids.find((r) => r.name === 'village raid');
if (vr && d.l) {
  moveBands(d.ctx);
  for (const b of d.sim.state.groups?.list ?? []) b.from = b.to = b.home = { x: d.l.pos.x + 9000, y: d.l.pos.y };
  const was = vr.perDay;
  (vr as { perDay: { day: number; night: number } }).perDay = { day: 1e6, night: 1e6 };
  run(d.sim, 41);
  (vr as { perDay: { day: number; night: number } }).perDay = was;
  check('no band about, no raid on the village', ![...d.sim.state.entities.values()].some((e) => e.ai?.raid && !e.dead));
}

// Saved with the records, small, and read back.
const saved = JSON.stringify(a.sim.state.groups);
check('groups save and load as plain data', isGroups(JSON.parse(saved)), `${(saved.length / 1024).toFixed(2)} KB for ${a.sim.state.groups?.list.length} groups`);

// Cost: a look at every band.
const t0 = performance.now();
for (let i = 0; i < 2000; i++) {
  a.sim.state.tick += CONTENT.rules.groups.every;
  moveBands(a.ctx);
  a.sim.state.queues.places.length = 0;
}
// Bands keep to the roads: a leg between two places joined by a known way follows it, near and far.
{
  const r = town(4242);
  moveBands(r.ctx);
  const G = r.sim.state.groups?.list ?? [];
  const band = G.find((g) => CONTENT.groups[g.kind]?.way === 'ground');
  const way = [...netOf(r.sim.state.seed).ways.values()].find((w) => !!w && w.pts.length > 8);
  const a = way?.pts[0];
  const b = way?.pts[way.pts.length - 1];
  if (band && way && a && b) {
    Object.assign(band, { stage: 'out', from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y }, start: r.sim.state.tick, end: r.sim.state.tick + 10000 });
    keepRoad(r.ctx, band, band.from);
    const mid = groupAt(band, r.sim.state.tick + 5000);
    const off = Math.min(...way.pts.map((p) => Math.hypot(p.x - mid.x, p.y - mid.y)));
    // Far off, a caravan's goods go into the store of the place it trades at.
    const cv = G.find((g) => g.kind === 'caravan');
    const at = r.sim.state.locations.find((x) => ['village', 'city'].includes(x.kind));
    if (cv && at) {
      Object.assign(cv, { stage: 'out', journey: 'haul', target: at.id, from: { ...at.pos }, to: { ...at.pos }, start: r.sim.state.tick - 10, end: r.sim.state.tick - 1, cargo: [{ id: 'plank', count: 5 }] });
      delete cv.via;
      r.me.pos.x += 5000;
      r.sim.state.queues.places.length = 0;
      moveBands(r.ctx);
      const n = r.sim.state.queues.places.find((q) => q.band === cv.id);
      check('far off, a caravan trades its real goods into the place\'s store', !!n?.goods?.some((s) => s.id === 'plank' && s.count === 5) && !cv.cargo, n?.what ?? 'no note');
      r.me.pos.x -= 5000;
    }
    check('a band on foot keeps to the road between places: half way along its leg it is on the way, not cutting across', (band.via?.length ?? 0) > 2 && off < 20, `${band.via?.length ?? 0} road points, ${off.toFixed(1)} m off the way`);
  } else check('a band on foot keeps to the road between places', false, `band ${!!band}, way ${!!way}`);
}
console.log(`a look at all groups: ${((performance.now() - t0) / 2000 * 1000).toFixed(1)} µs (every ${CONTENT.rules.groups.every} ticks)`);
if (failures() > 0) throw new Error(`${failures()} band check(s) failed`);
