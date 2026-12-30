// Quests: what becomes of a job when the one who gave it dies before it is done.
import { check, failures, run, world } from './matterKit';
import { spawner } from './smokeKit';
import type { Quest } from '../src/types';

{
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  const job = (id: number, giver: number, state: Quest['state']): Quest => {
    const q: Quest = { id, title: `Job ${id}`, giver, giverName: 'Ada', kind: 'cull', targetKind: 'wolf', targetLocation: null, needed: 3, progress: 0, state, reward: 20 };
    s.quests.push(q);
    return q;
  };
  const ada = spawn('villager', me.pos.x + 3, me.pos.y, { z: me.z, prevZ: me.z, npc: { name: 'Ada', role: 'farmer', home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: 999, questId: 9100, stock: [] } });
  const taken = job(9100, ada.id, 'active');
  const offered = job(9101, ada.id, 'offered');
  const done = job(9102, ada.id, 'done');
  const other = job(9103, ada.id + 9999, 'active');
  s.queues.effects.push({ target: { kind: 'entity', id: ada.id }, effects: [{ type: 'damage', amount: 9999, kind: 'blunt' }], source: me.id, from: null });
  run(sim, 2);
  check('the quest giver is dead', ada.dead || !s.entities.has(ada.id));
  check('a job taken on for someone who died is lost, so it leaves the journal list', taken.state === 'lost', taken.state);
  check('the journal says why', s.journal.some((j) => j.text.startsWith('Quest lost: Job 9100') && j.text.includes('Ada')));
  check('a job they only offered is gone with them', offered.state === 'lost', offered.state);
  check('a job already done stays done, and others are untouched', done.state === 'done' && other.state === 'active', `${done.state} ${other.state}`);
}

console.log(failures() === 0 ? 'questSmoke: all passed' : `questSmoke: ${failures()} failed`);
if (failures() > 0) (globalThis as unknown as { process: { exit: (n: number) => void } }).process.exit(1);
