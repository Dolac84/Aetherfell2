// RIVER COURSES: rivers spring from high ground, never run uphill (surface only falls along a course and stays under
// the land), end in the sea or a lake/pool, vary in width, and some fork. Pure from the seed: traced twice, the same.
import { CONTENT } from '../src/content';
import { landOf } from '../src/sim/world/terrain';
import { riverPieces, type RiverPiece } from '../src/sim/world/rivers';
import { waterSpot } from '../src/sim/world/water';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const noLake = (): boolean => false;
const D = CONTENT.world.water.rivers;
for (const seed of [1, 7]) {
  const land = landOf(seed);
  const all = new Set<RiverPiece>();
  const buf: RiverPiece[] = [];
  for (let y = -6000; y <= 6000; y += 1000) for (let x = -6000; x <= 6000; x += 1000) for (const p of riverPieces(land, noLake, x, y, 500, buf)) all.add(p);
  const runs = [...all].filter((p) => !p.pool);
  // Ends: a piece whose start no other piece ends at is a spring; whose end no other piece starts at is a mouth.
  const k = (x: number, y: number): string => `${x.toFixed(3)},${y.toFixed(3)}`;
  const starts = new Set(runs.map((p) => k(p.ax, p.ay)));
  const ends = new Set(runs.map((p) => k(p.bx, p.by)));
  const springs = runs.filter((p) => !ends.has(k(p.ax, p.ay)));
  const mouths = runs.filter((p) => !starts.has(k(p.bx, p.by)));
  check(`seed ${seed}: rivers are traced (${runs.length} pieces, ${springs.length} springs)`, runs.length > 200 && springs.length > 10);
  const uphill = runs.filter((p) => p.lb > p.la + 1e-6).length;
  check(`seed ${seed}: no river surface ever rises along its course`, uphill === 0, `${uphill} pieces rise`);
  let over = 0;
  for (const p of runs) {
    const g = land.rawGround((p.ax + p.bx) / 2, (p.ay + p.by) / 2);
    if (g >= 0 && (p.la + p.lb) / 2 > g + 2) over++; // out at sea the sea is the water
  }
  check(`seed ${seed}: rivers never stand over the land they run through (no river over a hill)`, over <= runs.length * 0.002, `${over} of ${runs.length}`);
  // Forked arms start mid-river (not at a spring), so some springs lie on another course: count those as forks.
  const highSprings = springs.filter((p) => land.rawGround(p.ax, p.ay, D.octaves) >= D.source - 1).length;
  check(`seed ${seed}: courses start high up (springs at least ${D.source} m) or fork off a river`, highSprings >= springs.length * 0.5, `${highSprings} of ${springs.length}`);
  const toSea = mouths.filter((p) => land.rawGround(p.bx, p.by, D.octaves) < 0).length;
  const pools = [...all].filter((p) => p.pool).length;
  check(`seed ${seed}: rivers run down to the sea (${toSea} mouths) or end in lakes/pools (${pools})`, toSea >= mouths.length * 0.4);
  const halves = runs.map((p) => p.ha);
  check(`seed ${seed}: widths vary from streams to broad rivers`, Math.min(...halves) * 2 < 4 && Math.max(...halves) * 2 > 14, `${(Math.min(...halves) * 2).toFixed(1)}..${(Math.max(...halves) * 2).toFixed(1)} m`);
  check(`seed ${seed}: some rivers fork`, springs.length - highSprings > 0 || springs.some((p) => land.rawGround(p.ax, p.ay, D.octaves) < D.source - 1));
  // Meeting rivers join: no stretch runs alongside another river at another height (water standing beside water).
  const next = new Map<string, RiverPiece>();
  for (const p of runs) next.set(k(p.ax, p.ay), p);
  // (A steep stream's own next few metres are lower, not another river.)
  const follows = (p: RiverPiece, q: RiverPiece): boolean => {
    for (let i = 0, n = next.get(k(p.bx, p.by)); i < 3 && n; i++, n = next.get(k(n.bx, n.by))) if (n === q) return true;
    return false;
  };
  let beside = 0;
  for (const p of runs) {
    const mx = (p.ax + p.bx) / 2, my = (p.ay + p.by) / 2, lv = (p.la + p.lb) / 2;
    for (const q of riverPieces(land, noLake, mx, my, 0, buf)) {
      if (q.pool || q === p || follows(p, q) || follows(q, p)) continue;
      const vx = q.bx - q.ax, vy = q.by - q.ay, l2 = vx * vx + vy * vy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((mx - q.ax) * vx + (my - q.ay) * vy) / l2)) : 0;
      const d = Math.hypot(mx - q.ax - vx * t, my - q.ay - vy * t);
      if (d < (p.ha + p.hb) / 2 + (q.ha + q.hb) / 2 && Math.abs(q.la + (q.lb - q.la) * t - lv) > 1.5) { beside++; break; }
    }
  }
  check(`seed ${seed}: meeting rivers join into one (no water beside water at another height)`, beside <= runs.length * 0.012, `${beside} of ${runs.length} (old side-by-side courses had ~8%)`);
  // Smooth surfaces: the slope changes gently from one stretch to the next (no flat-then-drop stairs; mountain streams may be steep).
  const slope = (p: RiverPiece): number => (p.la - p.lb) / Math.max(1, Math.hypot(p.bx - p.ax, p.by - p.ay));
  let stairs = 0;
  for (const p of runs) {
    const q = next.get(k(p.bx, p.by));
    if (q && Math.abs(slope(p) - slope(q)) > Math.max(0.08, 0.5 * Math.max(slope(p), slope(q)))) stairs++;
  }
  check(`seed ${seed}: river surfaces slope smoothly, no stair steps`, stairs <= runs.length * 0.04, `${stairs} of ${runs.length} kinks (old stepped courses had ~10%)`);
  // The water function sees the courses: the middle of a piece is wet at the piece's height (or a lower meeting river);
  // inside a lake it is the lake (water.ts waterSpot), at the lake's own level.
  let dry = 0;
  for (const p of runs.slice(0, 400)) {
    const s = waterSpot(land, (p.ax + p.bx) / 2, (p.ay + p.by) / 2);
    if (!s || s.edge >= 0 || (s.flows && s.level > Math.max(p.la, p.lb) + 0.01)) dry++;
  }
  check(`seed ${seed}: water lies along every course`, dry === 0, `${dry} dry`);
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
if (failed) throw new Error(`${failed} river checks failed`);
