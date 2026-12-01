// City benchmark: stands in the nearest megacity once it is up and reports sim time per tick, by system, with its people.
import { find, run, visit, world } from './siteKit';
import type { SimContext } from '../src/types';

const { sim, me } = world();
const c = find(sim, 'megacity');
if (!c) throw new Error('no megacity');
visit(sim, me, c);
const loc = () => sim.state.locations.find((l) => l.name === c.name);
const t0 = performance.now();
let ticks = 0;
for (let quiet = 0; quiet < 5 && ticks < 20 * 240; ticks++) {
  run(sim, 1);
  quiet = loc()?.populated && loc()?.patch === undefined ? quiet + 1 : 0;
}
console.log(`up in ${ticks} ticks, ${(performance.now() - t0).toFixed(0)} ms, ${sim.state.volume.bricks.size} bricks, ${sim.state.entities.size} things, ${[...sim.state.entities.values()].filter((e) => e.ai).length} with brains`);
type Sys = (ctx: SimContext) => void;
const box = sim as unknown as { systems: Sys[] };
const ms = new Map<string, number>();
box.systems = box.systems.map((s, i) => {
  const name = s.name || `sys${i}`;
  return (ctx: SimContext) => {
    const a = performance.now();
    s(ctx);
    ms.set(name, (ms.get(name) ?? 0) + performance.now() - a);
  };
});
const N = 200;
const t1 = performance.now();
run(sim, N, (i) => ({ forward: i % 40 < 20 ? 1 : -1 }));
console.log(`${((performance.now() - t1) / N).toFixed(2)} ms per tick`);
console.log([...ms].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${(v / N).toFixed(2)}`).join(', '));
