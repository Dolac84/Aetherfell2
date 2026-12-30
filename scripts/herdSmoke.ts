// Checks: wild beasts come out of a real count kept for each stretch of land; killing them thins it till none come, wanderers go back into it, and it grows back over days
import { Simulation, createState } from '../src/sim';
import { CONTENT } from '../src/content';
import { herdLeft, herdTake } from '../src/sim/herds';
import type { Entity, SimContext } from '../src/types';
import { TICK_RATE, Tile } from '../src/types';
import { calmSkies } from './smokeKit';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const sim = new Simulation(createState(777));
sim.enqueue({ type: 'join', playerId: 'local', name: 'Hunter' });
sim.step();
calmSkies(sim);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const me = sim.state.entities.get(sim.state.players['local'] ?? -1);
if (!me) throw new Error('no player');
const X = 21000;
const Y = 21000;
const go = (): void => {
  me.pos.x = me.prev.x = X;
  me.pos.y = me.prev.y = Y;
  me.z = me.prevZ = sim.tiles.ground(X, Y);
};
go();
for (let i = 0; i < 40; i++) sim.step();
// Wild country all round: grass as far as beasts turn up, and no towns.
for (let j = -100; j <= 100; j++) for (let i = -100; i <= 100; i++) sim.tiles.setKind(X + i, Y + j, Tile.Grass as 0);
sim.state.locations.length = 0;
sim.state.weather.time = 0.5;
const deer = CONTENT.habitats.find((h) => h.thing === 'deer');
if (!deer) throw new Error('no deer habitat');
const wild = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.def === 'deer' && !e.dead);
const hunt = (rounds: number): number[] => {
  const seen: number[] = [];
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < 40; i++) {
      go();
      sim.step();
    }
    const out = wild();
    seen.push(out.length);
    for (const e of out) {
      e.hp = 0;
      e.dead = true;
      sim.state.queues.kills.push({ killer: me.id, def: e.def, victim: e.id });
    }
  }
  return seen;
};
const first = hunt(4);
check('deer turn up round a traveller in the wild', first.some((n) => n > 0), first.join(' '));
const rest = hunt(150);
const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
const early = sum([...first, ...rest].slice(0, 15));
const late = sum(rest.slice(-15));
check('kill every one that comes and the land thins out: only the odd one grown back still turns up', late * 3 <= early, `first ${early}, last ${late} in 15 rounds`);
check('the stretch where you stand holds none now', herdLeft(ctx, 'deer', X, Y) < 1, herdLeft(ctx, 'deer', X, Y).toFixed(2));
// Days go by: the herds grow back.
sim.state.tick += CONTENT.rules.herds.regrow * CONTENT.rules.day.minutes * 60 * TICK_RATE;
check('days later the stretch is full again', herdLeft(ctx, 'deer', X, Y) >= deer.day * CONTENT.rules.herds.per - 0.01);
const back = hunt(6);
check('and deer turn up there again', back.some((n) => n > 0), back.join(' '));
// One that wanders off out of everyone's way goes back into its stretch, not out of the world.
for (let i = 0; i < 40 * 30 && !wild().length; i++) {
  go();
  sim.step();
}
const roamer = wild()[0];
if (roamer) {
  const at = { x: X + 300, y: Y + 300 };
  roamer.pos.x = roamer.prev.x = at.x;
  roamer.pos.y = roamer.prev.y = at.y;
  herdTake(ctx, 'deer', at.x, at.y, 5);
  const before = herdLeft(ctx, 'deer', at.x, at.y);
  for (let i = 0; i < 41; i++) {
    go();
    sim.step();
  }
  check('a deer that wandered off goes back into the count where it was', !sim.state.entities.has(roamer.id) && herdLeft(ctx, 'deer', at.x, at.y) >= before + 0.99, `${before.toFixed(2)} -> ${herdLeft(ctx, 'deer', at.x, at.y).toFixed(2)}`);
} else check('a deer turned up to wander off', false);

console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
if (failed > 0) throw new Error('herdSmoke failed');
