// What a place costs the world a tick: stands in the nearest of each kind asked for once its folk are up. `npm run try scripts/cityBench.ts village city megacity [before]`
import type { SimContext } from '../src/types';
import { Rig } from './wardKit';
import { run } from './siteKit';

declare const process: { argv: string[] };
type Sys = (ctx: SimContext) => void;
const TICKS = 300;
for (const kind of process.argv.slice(2).length ? process.argv.slice(2) : ['megacity']) {
  const { sim } = new Rig(kind);
  const box = sim as unknown as { systems: Sys[] };
  const ms = new Map<string, number>();
  box.systems = box.systems.map((s, i) => (ctx: SimContext) => {
    const a = performance.now();
    s(ctx);
    ms.set(s.name || `sys${i}`, (ms.get(s.name || `sys${i}`) ?? 0) + performance.now() - a);
  });
  const step = (i: number): number => {
    const t = performance.now();
    run(sim, 1, () => ({ forward: i % 40 < 20 ? 1 : -1 }));
    return performance.now() - t;
  };
  const all = Array.from({ length: TICKS }, (_, i) => step(i)).sort((a, b) => a - b);
  const people = [...sim.state.entities.values()].filter((e) => e.ai).length;
  console.log(`${kind}: ${(all.reduce((n, t) => n + t, 0) / TICKS).toFixed(2)} ms a tick, one in 20 over ${(all[Math.floor(TICKS * 0.95)] ?? 0).toFixed(1)}, ${people} people and beasts`);
  for (const [k, v] of [...ms].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`  ${kind} ${k}: ${(v / TICKS).toFixed(2)} ms`);
}
