// Shared plumbing for the mechanics checks: a flat world with a traveller in it, stepping helpers, and spawning.
// The pass/fail counting is scripts/smokeKit.ts (shared by every smoke script).
import { Simulation, createState } from '../src/sim';
import { CONTENT, validateContent } from '../src/content';
import { type Entity, type InputSnapshot, Tile, emptyInput } from '../src/types';
import { check } from './smokeKit';

export { check, spawner } from './smokeKit';

const problems = validateContent(CONTENT);
check('content validates', problems.length === 0, problems.join('; '));

export function world(): { sim: Simulation; me: Entity } {
  const sim = new Simulation(createState(4242));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const id = sim.state.players['local'];
  const me = id !== undefined ? sim.state.entities.get(id) : undefined;
  if (!me) throw new Error('no player');
  sim.state.weather.rain = 0;
  sim.state.weather.rainTarget = 0;
  sim.state.weather.nextShift = 1e9;
  return { sim, me };
}

export function run(sim: Simulation, ticks: number, input?: (i: number) => Partial<InputSnapshot>): string[] {
  const seen: string[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(i, 0), ...(input ? input(i) : {}) } });
    for (const e of sim.step()) seen.push(e.type);
  }
  return seen;
}

/** Flat dry floor of flagstones around (x, y), clear of anything else. */
export function arena(sim: Simulation, x: number, y: number, r = 8, kind: number = Tile.Flagstone): void {
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) sim.tiles.setKind(x + i, y + j, kind as 0);
  for (const e of [...sim.state.entities.values()]) if (!e.player && Math.hypot(e.pos.x - x, e.pos.y - y) < 40) sim.state.entities.delete(e.id);
}

export function put(me: Entity, sim: Simulation, x: number, y: number): void {
  me.pos.x = me.prev.x = x;
  me.pos.y = me.prev.y = y;
  me.z = me.prevZ = sim.tiles.ground(x, y);
  me.vel.x = me.vel.y = me.vz = 0;
}
