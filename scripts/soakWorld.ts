// Long world run with nobody playing: an unseen, unhurt watcher tours the land for many game days while every
// world system runs; writes a day-by-day record and a story log, then judges the run against scripts/soakJudge.ts.
// Run: node scripts/soakRun.mjs soakWorld <seed> <days> [hop days] [out dir]
import { find, visit, world } from './siteKit';
import { judge, type DayRow } from './soakJudge';
import type { SimEvent } from '../src/types';
import { emptyInput } from '../src/types';
import { CONTENT, ticksPerHour } from '../src/content';
import { rainAt } from '../src/content/skyWeather';
import { foodIn, goodsOf, purseOf, scarcity, storesOf, wantsAt } from '../src/sim/stores';

declare const process: { argv: string[]; memoryUsage(): { heapUsed: number } };
const fsName = 'node:fs';
const { writeFileSync, mkdirSync, appendFileSync } = (await import(/* @vite-ignore */ fsName)) as { writeFileSync(p: string, d: string): void; appendFileSync(p: string, d: string): void; mkdirSync(p: string, o: { recursive: boolean }): void };
const [seed, days, hop] = [Number(process.argv[2] ?? 4242), Number(process.argv[3] ?? 30), Number(process.argv[4] ?? 3)];
const out = process.argv[5] ?? `/tmp/soak/${seed}`;
mkdirSync(out, { recursive: true });
const storyFile = `${out}/story.txt`;
writeFileSync(storyFile, '');
const story = (day: number, s: string): void => appendFileSync(storyFile, `d${day} ${s}\n`);

const { sim, me } = world(seed);
const S = sim.state;
S.weather.nextShift = S.tick + 1;
delete S.weather.hold;
const p = me.player;
if (p) p.cheats = { ...(p.cheats ?? {}), god: true, unseen: true };

// The tour: a mix of kinds of place, nearest of each, in a loop (the wild is 300 m out of a village).
const tour: { kind: string; cx: number; cy: number }[] = [];
for (const k of ['village', 'city', 'farmstead', 'hamlet', 'wild', 'megacity']) {
  const s = find(sim, k === 'wild' ? 'village' : k);
  if (!s) continue;
  // The wild: the first spot 300 m out of the village that is dry land.
  const off = k !== 'wild' ? [0, 0] : [[300, 0], [0, 300], [-300, 0], [0, -300], [212, 212], [-212, -212]].find(([dx, dy]) => sim.terrain.rawGround(s.cx + dx, s.cy + dy, 3) > 4);
  if (off) tour.push({ kind: k, cx: s.cx + off[0], cy: s.cy + off[1] });
}
const perHour = ticksPerHour(CONTENT);
const perDay = perHour * 24;
const events = new Map<string, number>();
const rows: DayRow[] = [];
const seenLog = new Set<string>();
const groupSeen = new Map<number, string>();
let hourRain = 0;
const notes = new Map<string, number>();
const tally = (m: Map<string, number>, k: string): void => void m.set(k, (m.get(k) ?? 0) + 1);
// Every note a place gets, counted by kind; a loss also by the errand it happened on.
const queue = S.queues.places;
const push = queue.push.bind(queue);
queue.push = (...ns) => {
  for (const n of ns) {
    tally(notes, n.what);
    if (n.what === 'lost') {
      const who = (S.asleep.get(-1) ?? []).find((e) => e.npc?.name === n.by) ?? [...S.entities.values()].find((e) => e.npc?.name === n.by);
      tally(notes, `lost on ${who?.errand?.kind ?? '?'}`);
    }
  }
  return push(...ns);
};
let stopAt = 0;

function step(): void {
  sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(S.tick, 0) });
  const ev: SimEvent[] = sim.step();
  for (const e of ev) events.set(e.type, (events.get(e.type) ?? 0) + 1);
}

function census(): DayRow['live'] {
  const c = { folk: 0, beasts: 0, raiders: 0, items: 0, other: 0, total: S.entities.size };
  for (const e of S.entities.values()) {
    if (e.player) continue;
    if (e.npc) c.folk++;
    else if (e.ai?.raid !== undefined || e.ai?.band !== undefined) c.raiders++;
    else if (e.ai) c.beasts++;
    else if (e.item) c.items++;
    else c.other++;
  }
  return c;
}

function dayRow(day: number, ms: number): DayRow {
  const books = S.ledger?.books ?? {};
  const folkOf = new Map<number, number>();
  const count = (e: { npc?: { locationId: number }; dead: boolean }): void => void (e.npc && !e.dead && folkOf.set(e.npc.locationId, (folkOf.get(e.npc.locationId) ?? 0) + 1));
  for (const e of S.entities.values()) count(e);
  for (const l of S.asleep.values()) for (const e of l) count(e);
  const places: DayRow['places'] = [];
  for (const [id, b] of Object.entries(books)) {
    const loc = S.locations[Number(id)];
    const w = wantsAt(S, CONTENT, Number(id));
    const goods = goodsOf(S, CONTENT, Number(id), true);
    const food = storesOf(S, CONTENT, Number(id)).some((e) => e.fed !== undefined) ? foodIn(CONTENT, goods) : -1;
    places.push({ id: Number(id), kind: loc?.kind ?? '?', folk: folkOf.get(Number(id)) ?? 0, coin: purseOf(S, CONTENT, Number(id)), safety: +b.safety.toFixed(2), standing: +Math.min(0, ...Object.values(b.standing)).toFixed(2), empty: b.empty.length, food, dear: +scarcity(CONTENT, goods, w, CONTENT.rules.places.goods.food).toFixed(2), quest: b.quests?.[b.quests.length - 1]?.id ?? -1, dead: b.dead?.length ?? 0, burnt: (b.burnt?.length ?? 0) / 5 });
    for (const e of b.log) {
      const key = `${id}:${e.what}:${e.day}:${e.by ?? ''}:${e.foe ?? ''}`;
      if (seenLog.has(key)) continue;
      seenLog.add(key);
      story(day, `${loc?.name ?? id} (${loc?.kind}): ${e.what}${e.by ? ` by ${e.by}` : ''}${e.foe ? ` (${e.n} ${e.foe})` : ''}${e.asked ? ' -> quest' : ''}`);
    }
  }
  const groups: DayRow['groups'] = [];
  for (const g of S.groups?.list ?? []) {
    groups.push({ id: g.id, kind: g.kind, journey: g.journey, stage: g.stage, size: g.size ?? -1, lost: !!g.lost, came: g.came ?? 0, live: !!g.live?.length, need: Math.max(0, ...Object.values(g.needs)) });
    const sig = `${g.journey}:${g.stage}:${g.lost ? 'lost' : ''}:${g.size ?? ''}`;
    if (groupSeen.get(g.id) !== sig) {
      if (groupSeen.has(g.id) || g.came) story(day, `group ${g.name} (${g.kind}) ${g.lost ? 'is lost' : `${g.stage === 'out' ? 'sets out' : 'arrives'}: ${g.journey}`}${g.size !== undefined ? `, ${g.size} strong` : ''}`);
      groupSeen.set(g.id, sig);
    }
  }
  const sizes = { chunks: S.chunks.size, burning: S.burning.size, damp: S.damp.size, temp: S.temp.size, later: S.later.size, wear: S.tileWear.size, asleep: [...S.asleep.values()].reduce((a, l) => a + l.length, 0), journal: S.journal.length, quests: S.quests.length, locations: S.locations.length, heapMb: Math.round(process.memoryUsage().heapUsed / 1e6) };
  const ev = Object.fromEntries(events);
  events.clear();
  const nt = Object.fromEntries(notes);
  notes.clear();
  return { day, ms: +ms.toFixed(3), at: tour.length ? tour[Math.floor(day / hop) % tour.length].kind : '?', rainHours: hourRain, live: census(), places, groups, sizes, events: ev, notes: nt };
}

const t0 = performance.now();
for (let day = 0; day < days; day++) {
  if (tour.length && day % hop === 0) {
    const t = tour[Math.floor(day / hop) % tour.length];
    const site = { cx: t.cx, cy: t.cy } as Parameters<typeof visit>[2];
    visit(sim, me, site);
    story(day, `-- watcher goes to the ${t.kind} at ${Math.round(t.cx)},${Math.round(t.cy)}`);
  }
  hourRain = 0;
  const d0 = performance.now();
  try {
    for (let h = 0; h < 24; h++) {
      for (let i = 0; i < perHour; i++) step();
      if (rainAt(CONTENT.sky, S.weather, me.pos.x, me.pos.y) > 0.05) hourRain++;
      if (me.hp <= 0 || me.dead) me.hp = me.maxHp;
    }
  } catch (err) {
    story(day, `CRASH ${(err as Error).stack ?? err}`);
    console.log(`FAIL crash on day ${day}: ${(err as Error).message}`);
    stopAt = day;
    break;
  }
  const row = dayRow(day, (performance.now() - d0) / perDay);
  rows.push(row);
  appendFileSync(`${out}/days.jsonl`, `${JSON.stringify(row)}\n`);
  stopAt = day + 1;
}
console.log(`seed ${seed}: ${stopAt} days in ${((performance.now() - t0) / 60000).toFixed(1)} min`);
const verdict = judge(rows, days);
writeFileSync(`${out}/verdict.txt`, verdict.join('\n'));
console.log(verdict.join('\n'));
