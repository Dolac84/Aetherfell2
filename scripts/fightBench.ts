// Bench (not a check): fights between AI sides on open ground — how long, how many swings land, whiffs, stand-offs, who wins
// Run: npx esbuild scripts/fightBench.ts --bundle --platform=node --format=esm --outfile=/tmp/b/fb.mjs && node /tmp/b/fb.mjs [rounds]
import type { Entity, SimEvent } from '../src/types';
import { spawner, world } from './smokeKit';
import { flatten } from './matterKit';
import { tileCode } from '../src/content/tiles';

declare const process: { argv: string[]; env: Record<string, string | undefined> };

const MATCHES: [string, string[], string[]][] = [
  ['guards v raiders', ['guard', 'guard'], ['raider', 'raider']],
  ['villager v wolf', ['villager'], ['wolf']],
  ['guard v wolves', ['guard'], ['wolf', 'wolf', 'wolf']],
  ['wolves v boar', ['wolf', 'wolf', 'wolf'], ['boar']],
  ['guards v hexer', ['guard', 'guard'], ['hexer']],
];
const rounds = Number(process.argv[2] ?? 6);
const { sim, me } = world();
me.hp = me.maxHp = 1e9;
// Hills hide fighters from each other; find a flat meadow so the bench is about fighting.
let ox = me.pos.x;
let oy = me.pos.y;
search: for (let k = 0; k < 400; k++) {
  const cx = Math.floor(me.pos.x + (k % 20) * 60);
  const cy = Math.floor(me.pos.y + Math.floor(k / 20) * 60);
  let lo = Infinity, hi = -Infinity;
  for (let j = -15; j <= 15; j += 3) for (let i = -15; i <= 15; i += 3) { const g = sim.tiles.ground(cx + i, cy + j); lo = Math.min(lo, g); hi = Math.max(hi, g); }
  if (hi - lo < 1 && !sim.tiles.info(cx, cy).liquid) { ox = cx; oy = cy; break search; }
}
flatten(sim, ox, oy, 70, tileCode('grass'));
const { spawn } = spawner(sim);

for (const [name, a, b] of MATCHES) {
  let secs = 0, swings = 0, hits = 0, blocked = 0, friendly = 0, standoff = 0, flips = 0, winsA = 0, winsB = 0, draws = 0, fled = 0;
  const kinds = new Map<string, number>();
  for (let r = 0; r < rounds; r++) {
    for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
    me.pos.x = me.prev.x = ox + 25;
    me.pos.y = me.prev.y = oy + 25;
    me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
    const side = (list: string[], dx: number): Entity[] => list.map((t, i) => {
      const y = oy + (i - list.length / 2) * 1.5;
      const e = spawn(t, ox + dx, y, { z: sim.tiles.ground(ox + dx, y), prevZ: sim.tiles.ground(ox + dx, y) });
      return e;
    });
    const A = side(a, -4);
    const B = side(b, 4);
    // Make the two sides foes whatever their factions think of each other.
    for (const e of A) for (const f of B) { if (e.ai) e.ai.feels = { ...(e.ai.feels ?? {}), [f.id]: -1 }; if (f.ai) f.ai.feels = { ...(f.ai.feels ?? {}), [e.id]: -1 }; }
    const all = [...A, ...B];
    const sideOf = new Map(all.map((e) => [e.id, A.includes(e) ? 'A' : 'B']));
    const last = new Map<number, string>();
    const idleAttack = new Map<number, number>();
    let t = 0;
    for (; t < 20 * 90; t++) {
      const ev = sim.step() as SimEvent[] | undefined;
      for (const x of ev ?? []) {
        if (x.type === 'swing' && sideOf.has(x.entity)) { swings++; idleAttack.set(x.entity, 0); }
        if (x.type === 'hit' && sideOf.has(x.source)) {
          if (sideOf.get(x.source) === sideOf.get(x.target)) friendly++;
          else if (x.blocked || x.parried) blocked++;
          else hits++;
        }
      }
      for (const e of all) {
        if (e.dead || !e.ai) continue;
        const m = e.ai.mode;
        kinds.set(m, (kinds.get(m) ?? 0) + 1);
        if (last.get(e.id) && last.get(e.id) !== m) flips++;
        last.set(e.id, m);
        if (m === 'chase' || m === 'attack' || m === 'spar') {
          const n = (idleAttack.get(e.id) ?? 0) + 1;
          idleAttack.set(e.id, n);
          if (n === 20 * 8) {
            standoff++;
            const f = e.ai.target !== null ? sim.state.entities.get(e.ai.target) : undefined;
            if (process.env['STANDOFF']) console.log(`   standoff ${name}: ${e.def} ${m}/${e.ai.doing} hp${(e.hp / e.maxHp).toFixed(2)} foe ${f ? `${f.def} ${f.ai?.mode}/${f.ai?.doing} ${Math.hypot(f.pos.x - e.pos.x, f.pos.y - e.pos.y).toFixed(1)} m` : '-'}`);
          }
        }
        if (m === 'flee') fled++;
      }
      if (process.env['TRACE'] === name && r === 0 && t % 20 === 0) console.log(`t${t / 20} ` + all.map((e) => `${e.def}#${e.id} ${e.dead ? 'dead' : `${e.ai?.mode}/${e.ai?.doing ?? '-'} hp${(e.hp / e.maxHp).toFixed(2)} @${(e.pos.x - ox).toFixed(1)},${(e.pos.y - oy).toFixed(1)} tgt ${e.ai?.target ?? '-'}`}`).join(' | '));
      const aliveA = A.filter((e) => !e.dead && sim.state.entities.has(e.id)).length;
      const aliveB = B.filter((e) => !e.dead && sim.state.entities.has(e.id)).length;
      if (!aliveA || !aliveB) { if (!aliveB && aliveA) winsA++; else if (!aliveA && aliveB) winsB++; else draws++; break; }
    }
    if (t >= 20 * 90) draws++;
    secs += t / 20;
  }
  const tot = [...kinds.values()].reduce((x, y) => x + y, 0);
  console.log(`== ${name}: ${(secs / rounds).toFixed(1)} s a fight; wins ${winsA}/${winsB}, unsettled ${draws}`);
  console.log(`   swings ${swings} (${(swings / secs * 60).toFixed(0)}/min), landed ${hits} (${(hits / Math.max(1, swings) * 100).toFixed(0)}%), blocked ${blocked}, on own side ${friendly}; 8 s+ without a swing while fighting ${standoff}; mode changes ${(flips / secs).toFixed(1)}/s; fleeing ${(fled / tot * 100).toFixed(0)}%`);
  console.log(`   modes ${[...kinds].sort((x, y) => y[1] - x[1]).slice(0, 7).map(([k, n]) => `${k} ${(n / tot * 100).toFixed(0)}%`).join(', ')}`);
}
