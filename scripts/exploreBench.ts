// Explore bench: walks a player far across the land at a run and reports how many things the world holds and how long steps take, every few hundred metres.
import { run, world } from './siteKit';
import { CONTENT, thingDef } from '../src/content';

declare const process: { env: Record<string, string | undefined> };
const km = Number(process.env['KM'] ?? 6);
const { sim, me } = world();
const speed = 12;
const stepM = speed / 20;
let ms = 0;
let n = 0;
let worst = 0;
const x0 = me.pos.x;
for (let d = 0; d <= km * 1000; d += stepM) {
  me.pos.x = x0 + d;
  me.vel.x = me.vel.y = 0;
  const a = performance.now();
  run(sim, 1);
  const t = performance.now() - a;
  ms += t;
  n++;
  worst = Math.max(worst, t);
  if (Math.round(d / stepM) % Math.round(500 / stepM) === 0) {
    const by = new Map<string, number>();
    for (const e of sim.state.entities.values()) {
      const k = `${e.site !== undefined ? 'site' : 'wild'}:${thingDef(CONTENT, e.def).despawn !== undefined ? 'goes' : 'stays'}:${e.actor ? 'actor' : 'thing'}`;
      by.set(k, (by.get(k) ?? 0) + 1);
    }
    console.log(`${(d / 1000).toFixed(1)} km  things ${sim.state.entities.size}  chunks ${sim.state.chunks.size}  step avg ${(ms / n).toFixed(1)} worst ${worst.toFixed(0)} ms  ${[...by].sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    ms = n = worst = 0;
  }
}
