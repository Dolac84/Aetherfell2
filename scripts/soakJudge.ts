// The healthy-world list for a long world run (scripts/soakWorld.ts): each line a sign that a system is alive, reacts
// and feeds the others. PASS / WARN (flat or one-note: worth a look) / FAIL (broken, runaway or frozen).
import { CONTENT } from '../src/content';

export interface DayRow {
  day: number;
  ms: number;
  at: string;
  rainHours: number;
  live: { folk: number; beasts: number; raiders: number; items: number; other: number; total: number };
  places: { id: number; kind: string; folk: number; coin: number; safety: number; standing: number; empty: number; food: number; dear: number; quest: number; dead: number; burnt: number }[];
  groups: { id: number; kind: string; journey: string; stage: string; size: number; lost: boolean; came: number; live: boolean; need: number }[];
  sizes: Record<string, number>;
  events: Record<string, number>;
  notes: Record<string, number>;
}

const mean = (a: number[]): number => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const pct = (v: number): string => `${Math.round(v * 100)}%`;

export function judge(rows: DayRow[], days: number): string[] {
  const out: string[] = [];
  const say = (level: 'PASS' | 'WARN' | 'FAIL', name: string, detail: string): void => void out.push(`${level} ${name}: ${detail}`);
  const ok = (cond: boolean, name: string, detail: string, soft = false): void => say(cond ? 'PASS' : soft ? 'WARN' : 'FAIL', name, detail);
  const n = rows.length;
  ok(n === days, 'runs the whole time', `${n} of ${days} days`);
  if (n < 6) return out;
  const third = Math.max(1, Math.floor(n / 3));
  // Compared: the middle third (every kind of place met once by then) with the last.
  const early = rows.slice(third, 2 * third);
  const late = rows.slice(-third);

  // Cost: the same kinds of place cost about the same late as early (nothing piles up).
  const byAt = (rs: DayRow[], k: string): number => mean(rs.filter((r) => r.at === k).map((r) => r.ms));
  for (const k of new Set(rows.map((r) => r.at))) {
    const [a, b] = [byAt(early, k), byAt(late, k)];
    if (a && b) ok(b < a * 1.35 + 0.15, `cost steady at the ${k}`, `${a.toFixed(2)} -> ${b.toFixed(2)} ms a step`);
  }
  for (const key of Object.keys(rows[0].sizes)) {
    if (key === 'locations' || key === 'chunks') continue;
    const [a, b] = [Math.round(mean(early.map((r) => r.sizes[key]))), Math.round(mean(late.map((r) => r.sizes[key])))];
    ok(b <= a * 1.6 + 40, `no pile-up: ${key}`, `${a} -> ${b}`);
  }
  const [ea, la] = [Math.max(...early.map((r) => r.live.total)), Math.max(...late.map((r) => r.live.total))];
  ok(la <= ea * 1.6 + 60, 'no pile-up: things in the live world', `${ea} -> ${la}`);

  // Towns: records keep moving; harm is felt and healed; the dead are replaced; stores and prices move.
  const placeIds = [...new Set(rows.flatMap((r) => r.places.map((p) => p.id)))];
  ok(placeIds.length >= 4, 'many towns keep records', `${placeIds.length} places`, true);
  const series = (id: number) => rows.map((r) => r.places.find((p) => p.id === id)).filter((p) => !!p);
  let dipped = 0, stuckLow = 0, flatFood = 0, starving = 0, broke = 0, rich = 0, dearMoves = 0, quests = new Set<number>(), emptyGrow = 0, withFood = 0;
  for (const id of placeIds) {
    const s = series(id);
    if (s.length < 5) continue;
    if (s.some((p) => p.safety < 0.6)) dipped++;
    if (s.slice(-Math.min(10, s.length)).every((p) => p.safety < 0.4)) stuckLow++;
    const food = s.map((p) => p.food).filter((f) => f >= 0);
    if (food.length >= 5) {
      withFood++;
      const changes = food.slice(1).filter((f, i) => f !== food[i]).length;
      if (changes < food.length * 0.15) flatFood++;
      if (food.filter((f) => f === 0).length > food.length * 0.4) starving++;
    }
    if (s[0].coin >= 50 && s.filter((p) => p.coin <= 0).length > 10) broke++;
    if (s[s.length - 1].coin > s[0].coin * 30 + 500) rich++;
    const dear = s.map((p) => p.dear);
    if (Math.max(...dear) - Math.min(...dear) > 0.05) dearMoves++;
    for (const p of s) if (p.quest >= 0) quests.add(p.quest * 1000 + id);
    const half = s.slice(Math.floor(s.length / 2));
    const end = half[half.length - 1];
    if (half.length > 6 && end.empty > half[0].empty + 2 && end.empty > end.folk * 0.25) emptyGrow++;
  }
  let shrink = 0;
  const shrunk: string[] = [];
  for (const id of placeIds) {
    const s = series(id).filter((p) => p.folk > 0);
    if (s.length < 6 || s[0].folk < 8) continue;
    const [a, b] = [mean(s.slice(0, 3).map((p) => p.folk)), mean(s.slice(-3).map((p) => p.folk))];
    if (b < a * 0.8) {
      shrink++;
      shrunk.push(`${s[0].kind} ${Math.round(a)}->${Math.round(b)}`);
    }
  }
  ok(shrink === 0, 'towns keep their people', shrink ? shrunk.join(', ') : 'all steady');
  ok(dipped > 0, 'towns feel harm (safety dips)', `${dipped} of ${placeIds.length}`, true);
  ok(stuckLow === 0, 'towns recover from harm', `${stuckLow} stuck afraid`);
  ok(emptyGrow === 0, 'the dead are replaced', `${emptyGrow} towns emptying`);
  ok(withFood > 0 && flatFood <= withFood / 2, 'town stores move', `${flatFood} of ${withFood} flat`, true);
  ok(starving === 0, 'towns are not left starving', `${starving} with an empty larder most days`);
  ok(broke === 0, 'town purses do not run dry', `${broke} broke`);
  ok(rich === 0, 'town purses do not pile up', `${rich} growing without end`, true);
  ok(dearMoves > 0, 'prices react to shortage', `${dearMoves} towns where food got dearer or cheaper`, true);
  ok(quests.size >= 2, 'towns put new quests', `${quests.size} quests seen`, true);

  // Travelling groups: every kind keeps travelling, picks more than one journey, gets there, sometimes comes to grief, renews.
  for (const kind of Object.keys(CONTENT.groups)) {
    const gs = rows.flatMap((r) => r.groups.filter((g) => g.kind === kind));
    if (!gs.length) {
      say('WARN', `group ${kind}`, 'never seen');
      continue;
    }
    const journeys = new Set(gs.map((g) => g.journey));
    const want = CONTENT.groups[kind].journeys.length;
    const came = Math.max(...gs.map((g) => g.came)) > 0;
    const lostDays = rows.filter((r) => r.groups.some((g) => g.kind === kind) && r.groups.filter((g) => g.kind === kind).every((g) => g.lost)).length;
    const ids = new Set(gs.map((g) => g.id)).size;
    ok(came, `group ${kind} arrives`, `${ids} groups over the run`);
    ok(journeys.size >= Math.min(2, want), `group ${kind} varies its journeys`, `${[...journeys].join(', ')} (of ${want})`, true);
    ok(lostDays < n * 0.2, `group ${kind} renews`, `${lostDays} days with all lost`);
  }

  // Weather and wildlife.
  const rain = rows.map((r) => r.rainHours / 24);
  ok(mean(rain) > 0.03 && mean(rain) < 0.6, 'it rains sometimes', `${pct(mean(rain))} of hours, ${rain.filter((r) => r > 0).length} wet days`, true);
  const wild = rows.filter((r) => r.at === 'wild');
  if (wild.length) ok(wild.every((r) => r.live.beasts > 0), 'wildlife in the wild', `${Math.min(...wild.map((r) => r.live.beasts))}..${Math.max(...wild.map((r) => r.live.beasts))} beasts`);
  const beastsE = mean(early.map((r) => r.live.beasts));
  const beastsL = mean(late.map((r) => r.live.beasts));
  ok(beastsL > beastsE * 0.4 && beastsL < beastsE * 2.5 + 10, 'wildlife steady', `${beastsE.toFixed(0)} -> ${beastsL.toFixed(0)} near the watcher`, true);
  const tot: Record<string, number> = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.notes ?? {})) tot[k] = (tot[k] ?? 0) + v;
  out.push(`INFO notes: ${Object.entries(tot).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  return out;
}
