// Hitch bench: walks a player into a village, a city and a megacity at a run and reports the worst sim steps, by system.
import { find, run, world } from './siteKit';
import type { SimContext } from '../src/types';

declare const process: { env: Record<string, string | undefined> };
const kinds = (process.env['KINDS'] ?? 'village,city,megacity').split(',');
const { sim, me } = world();
type Sys = (ctx: SimContext) => void;
const box = sim as unknown as { systems: Sys[] };
let cur = new Map<string, number>();
box.systems = box.systems.map((s, i) => {
  const name = s.name || `sys${i}`;
  return (ctx: SimContext) => {
    const a = performance.now();
    s(ctx);
    cur.set(name, (cur.get(name) ?? 0) + performance.now() - a);
  };
});
for (const kind of kinds) {
  const s = find(sim, kind);
  if (!s) continue;
  const far = 700;
  const worst: { ms: number; d: number; by: string }[] = [];
  let over = 0;
  let n = 0;
  for (let d = far; d > -60; d -= 0.35) {
    me.pos.x = s.cx + 0.5;
    me.pos.y = s.cy - d;
    me.vel.x = me.vel.y = 0;
    cur = new Map();
    const a = performance.now();
    run(sim, 1);
    const ms = performance.now() - a;
    // The first steps are a jump there (a load), not a walk.
    if (d > far - 5) continue;
    n++;
    if (ms > 16) over++;
    worst.push({ ms, d: Math.round(d), by: [...cur].sort((p, q) => q[1] - p[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ') });
    worst.sort((p, q) => q.ms - p.ms);
    worst.length = Math.min(worst.length, 5);
  }
  console.log(`${kind} ${s.name}: ${n} steps, ${over} over 16 ms`);
  for (const w of worst) console.log(`  ${w.ms.toFixed(1)} ms at ${w.d} m: ${w.by}`);
  // Then stroll round the heart for 30 s: the steady load of a busy place.
  const sum = new Map<string, number>();
  let all = 0;
  let top = 0;
  const steps = 600;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    me.pos.x = s.cx + 0.5 + Math.cos(a) * 40;
    me.pos.y = s.cy + Math.sin(a) * 40;
    me.vel.x = me.vel.y = 0;
    cur = new Map();
    const t = performance.now();
    run(sim, 1);
    const ms = performance.now() - t;
    all += ms;
    top = Math.max(top, ms);
    for (const [k, v] of cur) sum.set(k, (sum.get(k) ?? 0) + v);
  }
  const by = [...sum].sort((p, q) => q[1] - p[1]).slice(0, 6).map(([k, v]) => `${k} ${(v / steps).toFixed(2)}`).join(', ');
  console.log(`  heart: ${(all / steps).toFixed(1)} ms a step, worst ${top.toFixed(1)}; ${sim.state.entities.size} things; ${by}`);
}
