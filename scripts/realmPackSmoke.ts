// One realm packed for the machine that runs it next comes back exactly as it was and runs on; the save host's running
// copy of a realm run elsewhere matches the realm itself at every copy, costs the runner little and the line little.
import { Simulation } from '../src/sim';
import { RealmCopy, RealmCopyWriter, packCopyNews, readCopyNews } from '../src/sim/persistence/realmMirror';
import { type RealmPack, packRealm, readRealmPack, realmPackOf, stateFromPack } from '../src/sim/persistence/realmPack';
import type { Entity, SimEvent } from '../src/types';
import { emptyInput } from '../src/types';
import { DEBUG, check, failures, find, visit, world } from './siteKit';
import { inTime, msBudget, slowness } from './machineKit';

/** Budgets the checks hold (a slow machine; the step is 50 ms). */
/*
 * Taking a copy: the usual one is a small share of a 50 ms tick; the worst (the whole copy after a lost one) a long tick,
 * not a stall. A middle and a worst, so one pause of the machine (its memory sweep) does not decide the check.
 */
const BUDGET = { takeMs: msBudget(8), worstTakeMs: msBudget(30), deltaKB: 24, packMs: msBudget(120) };

const { sim, me } = world();
let seq = 1000;
let listen: ((s: Simulation, events: SimEvent[]) => void) | null = null;
const walk = (s: Simulation, n: number, turn = 0): void => {
  for (let i = 0; i < n; i++) {
    seq++;
    s.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(seq, turn), forward: 1, sprint: true } });
    const events = s.step();
    listen?.(s, events);
  }
};
const same = (a: RealmPack, b: RealmPack): boolean => canon(a) === canon(b);
/** Plain data compared field by field; things and sleepers in id order (their order only says who moves first). */
function canon(p: RealmPack): string {
  const byId = (l: readonly Entity[]): Entity[] => [...l].sort((x, y) => x.id - y.id);
  const sorted = { ...p, entities: byId(p.entities), asleep: [...p.asleep].sort((x, y) => x[0] - y[0]).map(([k, l]) => [k, byId(l)]) };
  return JSON.stringify(sorted, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : x));
}
const regen = (seed: number, cx: number, cy: number, realm: string): ReturnType<typeof Simulation.regenChunk> => Simulation.regenChunk(seed, cx, cy, realm);

// A lived-in realm: a village seen and left asleep behind, a door worn, ground burnt, a wall put up where we stand now.
const village = find(sim, 'village');
if (!village) throw new Error('no village');
visit(sim, me, village);
walk(sim, 60);
me.pos.x += 420;
me.pos.y += 420;
me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y) + 2;
walk(sim, 80);
const gx = Math.floor(me.pos.x) + 3;
const gy = Math.floor(me.pos.y);
sim.tiles.setCell(gx, gy, { ...sim.tiles.cell(gx, gy), soot: 200 });
const gz = Math.floor(sim.tiles.ground(gx, gy));
for (let z = 0; z < 3; z++) sim.state.volume.set(gx, gy + 2, gz + z, 1, 1);
walk(sim, 5);
const sleeping = [...sim.state.asleep.values()].reduce((n, l) => n + l.length, 0);
const changedGround = [...sim.state.chunks.values()].filter((c) => c.dirty).length;
check('the realm to pack is lived in: sleepers, changed ground, bricks', sleeping > 0 && changedGround > 0 && sim.state.volume.allBricks().length > 0, `${sleeping} asleep, ${changedGround} changed ground, ${sim.state.entities.size} things awake`);

// --- Packed and unpacked: exactly as it was, and it runs on.
let t = performance.now();
const bytes = packRealm(sim.state);
const packMs = performance.now() - t;
t = performance.now();
const read = readRealmPack(bytes);
const copy = read ? new Simulation(stateFromPack(read, regen, () => Simulation.newVolume())) : null;
const unpackMs = performance.now() - t;
check('a packed realm reads back', !!copy, `${(bytes.length / 1024).toFixed(0)} KB, packed in ${packMs.toFixed(0)} ms, unpacked in ${unpackMs.toFixed(0)} ms`);
if (!copy) throw new Error('no copy');
check('the unpacked realm is exactly the packed one (things, sleepers, ground, bricks, dice, clock)', same(realmPackOf(sim.state), realmPackOf(copy.state)));
check(`packing takes under ${BUDGET.packMs.toFixed(0)} ms (once, at a handover, while the realm is still)`, inTime(packMs, BUDGET.packMs), `${packMs.toFixed(0)} ms`);
check('a garbled package is refused, not half loaded', readRealmPack(bytes.slice(0, bytes.length >> 1)) === null && readRealmPack(new Uint8Array([1, 2, 3])) === null);
const ids0 = new Set(sim.state.entities.keys());
walk(sim, 120, 0.4);
walk(copy, 120, 0.4);
const pa = sim.state.entities.get(sim.state.players['local'] ?? -1);
const pb = copy.state.entities.get(copy.state.players['local'] ?? -1);
const gap = pa && pb ? Math.hypot(pa.pos.x - pb.pos.x, pa.pos.y - pb.pos.y) : Infinity;
check('the traveller walks on in the unpacked realm as in the original', gap < 0.01, `${gap.toFixed(4)} m apart after 6 s`);
const kept = [...ids0].filter((id) => sim.state.entities.has(id));
const keptToo = kept.filter((id) => copy.state.entities.has(id) || [...copy.state.asleep.values()].some((l) => l.some((e) => e.id === id)));
check('nothing the original still has is lost in the unpacked realm', keptToo.length === kept.length, `${keptToo.length}/${kept.length}`);
check('the unpacked realm keeps its sleepers asleep and its ground', [...copy.state.asleep.values()].reduce((n, l) => n + l.length, 0) > 0 && [...copy.state.chunks.values()].filter((c) => c.dirty).length >= changedGround);

// --- The running copy: the runner sends changes now and then; the save host's copy matches the realm every time.
const writer = new RealmCopyWriter(sim.state.realm);
const mirror = new RealmCopy(sim.state.realm);
listen = (s, events) => {
  if (s === sim) writer.heard(s.state, events);
};
const shared = (): Pick<RealmPack, 'factions' | 'journal' | 'quests' | 'nextQuestId' | 'homes'> => {
  const p = realmPackOf(sim.state);
  return { factions: p.factions, journal: p.journal, quests: p.quests, nextQuestId: p.nextQuestId, homes: p.homes };
};
let matched = 0;
let rounds = 0;
let worstTake = 0;
const takes: number[] = [];
let firstKB = 0;
let worstDeltaKB = 0;
let deltaKB = 0;
let lost = false;
let outOfStep = false;
for (let round = 0; round < 8; round++) {
  walk(sim, 50, round * 0.7);
  // The world changes under the copy: ground burnt, a wall goes up, one comes down.
  const x = Math.floor((pa?.pos.x ?? 0) + 2);
  const y = Math.floor(pa?.pos.y ?? 0);
  sim.tiles.setCell(x, y, { ...sim.tiles.cell(x, y), soot: 90 + round });
  sim.state.volume.set(x, y + 1, Math.floor(sim.tiles.ground(x, y)) + 1, round % 2 ? 0 : 1, 1);
  t = performance.now();
  const take = writer.take(sim.state);
  const took = performance.now() - t;
  const wire = packCopyNews(take);
  const kb = wire.length / 1024;
  if (round === 0) firstKB = kb;
  else {
    worstTake = Math.max(worstTake, took);
    takes.push(took);
    worstDeltaKB = Math.max(worstDeltaKB, kb);
    deltaKB += kb;
  }
  // The fourth copy is lost on the way (a link that dropped and came back): the next is out of step and a whole one follows.
  if (round === 3) {
    lost = true;
    continue;
  }
  const heard = readCopyNews(wire);
  const answer = heard ? mirror.hear(heard) : 'old';
  if (answer === 'out of step') {
    outOfStep = true;
    writer.restart();
    const again = readCopyNews(packCopyNews(writer.take(sim.state)));
    if (again) mirror.hear(again);
  }
  rounds++;
  const got = mirror.pack(shared());
  if (got && same(got, realmPackOf(sim.state))) matched++;
  else if (got && DEBUG) {
    const want = realmPackOf(sim.state);
    const keys = Object.keys(want) as (keyof RealmPack)[];
    for (const k of keys) {
      if (k === 'entities' || k === 'asleep') continue;
      const x = JSON.stringify(want[k]);
      const y = JSON.stringify(got[k]);
      if (x !== y) console.log('round', round, 'differs in', k, x.slice(0, 300), '|', y.slice(0, 300));
    }
    const live = new Map(got.entities.map((e) => [e.id, JSON.stringify(e)]));
    for (const e of want.entities) if (live.get(e.id) !== JSON.stringify(e)) console.log('round', round, 'thing', e.id, e.def, live.has(e.id) ? 'differs' : 'missing');
    if (got.entities.length !== want.entities.length) console.log('round', round, 'things', want.entities.length, got.entities.length);
    console.log('round', round, 'asleep', JSON.stringify(want.asleep.map(([k, l]) => [k, l.map((e) => e.id)])).slice(0, 300), '|', JSON.stringify(got.asleep.map(([k, l]) => [k, l.map((e) => e.id)])).slice(0, 300));
  }
}
check('the save host\'s copy matches the realm at every copy', matched === rounds && rounds > 0, `${matched}/${rounds}`);
check('a lost copy is noticed and mended by a whole one', lost && outOfStep);
check('the same copy heard twice changes nothing', (() => {
  const news = readCopyNews(packCopyNews(writer.take(sim.state)));
  if (!news) return false;
  mirror.hear(news);
  const before = canon(mirror.pack(shared()) as RealmPack);
  return mirror.hear(news) === 'old' && canon(mirror.pack(shared()) as RealmPack) === before;
})());
const midTake = [...takes].sort((a, b) => a - b)[Math.floor(takes.length / 2)] ?? 0;
check(`taking a copy costs the runner under ${BUDGET.takeMs.toFixed(0)} ms, never over ${BUDGET.worstTakeMs.toFixed(0)}`, inTime(midTake, BUDGET.takeMs) && inTime(worstTake, BUDGET.worstTakeMs), `usually ${midTake.toFixed(1)} ms, worst ${worstTake.toFixed(1)} ms (this machine ${slowness().toFixed(2)}x the budgets' one)`);
check(`a copy after the first is under ${BUDGET.deltaKB} KB`, worstDeltaKB < BUDGET.deltaKB, `first ${firstKB.toFixed(1)} KB, then ${(deltaKB / 6).toFixed(1)} KB on average, worst ${worstDeltaKB.toFixed(1)} KB`);
const fromCopy = mirror.pack(shared());
const restarted = fromCopy ? new Simulation(stateFromPack(fromCopy, regen, () => Simulation.newVolume())) : null;
if (restarted) walk(restarted, 20);
check('a realm restarted from the save host\'s copy runs (its runner was lost)', !!restarted && restarted.state.entities.has(restarted.state.players['local'] ?? -1));

console.log(failures() ? `${failures()} FAILED` : 'all passed');
if (failures()) throw new Error('realmPackSmoke failed');
