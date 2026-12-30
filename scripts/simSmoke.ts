// Headless smoke test: run the sim for a while, check it stays inside its tick budget and survives a save and reload (also squeezed off the main thread)
import { Simulation, createState, serializeSoon } from '../src/sim';
import { emptyInput } from '../src/types';
import { check, failures } from './smokeKit';

const TICKS = 2400;
// About 4 ms locally; 15 ms leaves room for a slow CI box yet still catches a ~3x slowdown (the tick itself has 50 ms).
const MS_PER_TICK = 15;

const sim = new Simulation(createState(1234));
sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
const counts: Record<string, number> = {};
const t0 = performance.now();
for (let i = 0; i < TICKS; i++) {
  const inp = emptyInput(i, 0.3);
  inp.forward = 1;
  inp.cast = i % 60 === 0;
  inp.attack = i % 30 < 2;
  sim.enqueue({ type: 'input', playerId: 'local', input: inp });
  for (const e of sim.step()) counts[e.type] = (counts[e.type] ?? 0) + 1;
}
const per = (performance.now() - t0) / TICKS;
const pid = sim.state.players['local'];
const p = pid !== undefined ? sim.state.entities.get(pid) : undefined;
console.log('player', p?.pos, 'z', p?.z.toFixed(2), 'hp', p?.hp);
console.log('entities', sim.state.entities.size, 'chunks', sim.state.chunks.size, 'burning', sim.state.burning.size, 'locations', sim.state.locations.map((l) => `${l.kind}:${l.name}`).join(', '));
console.log('events', counts);
check('every tick ran', sim.state.tick === TICKS, `${sim.state.tick} ticks`);
check('a long walk with fighting and casting ticks within budget', per < MS_PER_TICK, `${per.toFixed(2)} ms per tick (limit ${MS_PER_TICK})`);

const bytes = sim.save();
const back = Simulation.fromSave(bytes);
check('the save loads back', !!back, `${bytes.length} bytes`);
if (back) {
  const again = back.save();
  const same = again.length === bytes.length && again.every((b, i) => b === bytes[i]);
  check('saving the loaded world gives the same save', same, `${bytes.length} -> ${again.length} bytes`);
  const bid = back.state.players['local'];
  const bp = bid !== undefined ? back.state.entities.get(bid) : undefined;
  // Not the thing count: a save forgets the dead and folk nobody would remember, on purpose.
  check('the loaded world has the same tick, dice and next id', back.state.tick === sim.state.tick && JSON.stringify(back.state.rng) === JSON.stringify(sim.state.rng) && back.state.nextEntityId === sim.state.nextEntityId, `tick ${back.state.tick}`);
  check('the traveller comes back where they were, as hurt as they were', !!p && !!bp && bp.pos.x === p.pos.x && bp.pos.y === p.pos.y && bp.z === p.z && bp.hp === p.hp);
}
// The autosave squeezes off the main thread; what it squeezes is the same save.
const soon = await new Promise<Uint8Array | null>((done) => serializeSoon(sim.state, done));
check('a save squeezed off the main thread is the same save', !!soon && soon.length === bytes.length && soon.every((b, i) => b === bytes[i]), `${soon?.length} vs ${bytes.length} bytes`);
console.log(failures() === 0 ? 'sim checks passed' : `${failures()} sim checks FAILED`);
