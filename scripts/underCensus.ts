// Counts who a lone traveller meets below ground, by the kind of place, over many spots and seeds, and what a tick costs there: node run underCensus [spots] [seeds...]
import { run, world } from './matterKit';
import { biomeOf } from '../src/sim/world/underBiome';
import { PITCH } from '../src/sim/world/underPlan';
import { underAt } from '../src/sim/world/underSpot';

/** The nearest dry open floor to (x, y). */
function floorNear(seed: number, x: number, y: number): { x: number; y: number } {
  for (let r = 0; r < 60; r++) for (let a = 0; a < 6.28; a += 1 / Math.max(1, r)) {
    const [px, py] = [Math.floor(x + Math.cos(a) * r), Math.floor(y + Math.sin(a) * r)];
    if (['corridor', 'hall', 'way', 'cavern'].includes(underAt(seed, px, py).spot)) return { x: px + 0.5, y: py + 0.5 };
  }
  return { x, y };
}

declare const process: { argv: string[] };
const [spots = 25, ...seeds] = process.argv.slice(2).map(Number);
const all: Record<string, number> = {};
const by: Record<string, Record<string, number>> = {};
let ms = 0;
let n = 0;
for (const seed of seeds.length ? seeds : [4242, 7, 99]) {
  const { sim, me } = world(seed);
  const at = sim.state.locations.find((l) => l.kind === 'village')?.pos ?? { x: 400, y: 400 };
  sim.state.queues.travel.push({ to: 'underworld', x: at.x, y: at.y, by: me.id });
  run(sim, 2);
  for (let k = 0; k < spots; k++) {
    const a = k * 2.399963;
    const d = 160 + k * 90;
    const p = floorNear(seed, at.x + Math.cos(a) * d, at.y + Math.sin(a) * d);
    me.hp = me.maxHp = 1e9;
    me.pos.x = me.prev.x = p.x;
    me.pos.y = me.prev.y = p.y;
    run(sim, 3);
    me.z = me.prevZ = sim.tiles.ground(p.x, p.y);
    const t = Date.now();
    run(sim, 900);
    ms += Date.now() - t;
    n += 900;
    const b = biomeOf(seed, Math.floor(p.x / PITCH), Math.floor(p.y / PITCH)).id;
    for (const e of sim.state.entities.values()) {
      if (e.player || !e.ai || e.dead || Math.hypot(e.pos.x - p.x, e.pos.y - p.y) > 60) continue;
      const who = e.npc ? e.npc.role : e.def;
      all[who] = (all[who] ?? 0) + 1;
      const row = (by[b] ??= {});
      row[who] = (row[who] ?? 0) + 1;
    }
  }
}
const show = (r: Record<string, number>): string => Object.entries(r).sort((a, z) => z[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
const sum = Object.values(all).reduce((s, v) => s + v, 0);
console.log(`all ${sum}: ${show(all)}; raiders ${(((all['raider'] ?? 0) / Math.max(1, sum)) * 100).toFixed(0)}%`);
for (const [b, r] of Object.entries(by)) console.log(`${b}: ${show(r)}`);
console.log(`${(ms / n).toFixed(2)} ms a tick`);
