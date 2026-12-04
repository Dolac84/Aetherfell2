// The co-op checks' own party: a host and a friend in one world, and how a tick is fed to them.
// The pass/fail counting itself is scripts/smokeKit.ts (shared by every smoke script).
import { Simulation, createState } from '../src/sim';
import { type Entity, type InputSnapshot, emptyInput } from '../src/types';

export { check } from './smokeKit';

export function player(sim: Simulation, id: string): Entity {
  const eid = sim.state.players[id];
  const e = eid !== undefined ? sim.state.entities.get(eid) : undefined;
  if (!e?.player) throw new Error(`no player ${id}`);
  return e;
}

/** A host and a friend in one world, weather held still. */
export function party(seed = 777): Simulation {
  const sim = new Simulation(createState(seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Host' });
  sim.step();
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  sim.step();
  sim.state.weather.nextShift = 1e9;
  return sim;
}

export function count(e: Entity, item: string): number {
  return e.actor?.inventory.find((s) => s.id === item)?.count ?? 0;
}

let hostSeq = 0;

/** One tick: the host's own input is always there, the friend's only when given. */
export function tick(sim: Simulation, friend: Partial<InputSnapshot>[] = []): void {
  sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(++hostSeq) });
  for (const f of friend) sim.enqueue({ type: 'input', playerId: 'friend', input: { ...emptyInput(0), ...f } });
  sim.step();
}
