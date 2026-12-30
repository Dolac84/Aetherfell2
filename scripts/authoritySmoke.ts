// Realms run on different machines: the shared record (journal, quests, feelings, homes) joins up exactly at the save
// host whatever the line loses or repeats, and ids from each runner's grant never collide.
import { Simulation, createState } from '../src/sim';
import { SharedDesk, SharedOutbox, type SharedNews, grantIds, grantLeft, recordOf, useGrant } from '../src/sim/shared';
import type { Quest } from '../src/types';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : x));

// The save host and a friend running the surface (from the host's own save, as a handover gives it).
const host = new Simulation(createState(4321));
host.enqueue({ type: 'join', playerId: 'local', name: 'Host' });
host.step();
const cull: Quest = { id: host.state.nextQuestId++, title: 'Wolves', giver: 0, giverName: 'Ada', kind: 'cull', targetKind: 'wolf', targetLocation: null, needed: 20, progress: 0, state: 'active', reward: 5 };
const find: Quest = { ...cull, id: host.state.nextQuestId++, title: 'Find a ruin', kind: 'find', targetKind: 'ruin', needed: 1 };
host.state.quests.push(cull, find);
const runner = Simulation.fromSave(host.save());
if (!runner) throw new Error('no runner');
const grant = grantIds(host.state);
useGrant(runner.state, grant);
const out = new SharedOutbox(runner.state);
const desk = new SharedDesk();
const [fa, fb] = Object.keys(host.state.factions);
if (!fa || !fb) throw new Error('no factions');
const feel0 = host.state.factions[fa]?.[fb] ?? 0;

// A line that loses every third message and sends the rest once or twice, out of order.
let sent = 0;
const line: SharedNews[][] = [];
const send = (news: readonly SharedNews[]): void => {
  sent++;
  if (sent % 3 === 0) return;
  line.push([...news].reverse());
  if (sent % 4 === 0) line.push([...news]);
};
const deliver = (): void => {
  for (const batch of line.splice(0)) desk.hear(host.state, 'runner', batch);
};

const both = (q: Quest, s: Simulation): Quest | undefined => s.state.quests.find((x) => x.id === q.id);
for (let round = 0; round < 30; round++) {
  // Both realms move the record at once: lines, feelings, kills, a find, a quest offered on the surface.
  host.state.journal.push({ tick: round, day: 0, text: `below ${round}` });
  runner.state.journal.push({ tick: round, day: 0, text: `above ${round}` });
  const hf = host.state.factions[fa];
  const rf = runner.state.factions[fa];
  if (hf) hf[fb] = Math.max(-1, (hf[fb] ?? 0) - 0.01);
  if (rf) rf[fb] = Math.max(-1, (rf[fb] ?? 0) - 0.02);
  const hq = both(cull, host);
  const rq = both(cull, runner);
  if (round % 5 === 0 && hq && hq.progress < hq.needed) hq.progress++;
  if (round % 4 === 0 && rq && rq.progress < rq.needed) rq.progress++;
  if (round === 7) {
    const fq = both(find, runner);
    if (fq) fq.progress = 1;
  }
  if (round === 9) runner.state.quests.push({ ...cull, id: runner.state.nextQuestId++, title: 'Bears', targetKind: 'bear', progress: 0 });
  if (round === 11) (runner.state.homes ??= []).push({ realm: 'overworld', x: 5, y: 6, z: 0, radius: 8, owners: ['friend'], guarded: false });
  // The runner sends its news (with all still unanswered, as after a lost link); every few rounds the host answers.
  out.take(runner.state);
  send(out.pending());
  deliver();
  if (round % 3 === 2) {
    const fresh = out.rebase(runner.state, recordOf(host.state), desk.seen('runner'));
    void fresh;
  }
}
// The line settles: everything still unanswered arrives once, then the host's record goes back.
out.take(runner.state);
desk.hear(host.state, 'runner', out.pending());
out.rebase(runner.state, recordOf(host.state), desk.seen('runner'));

const hr = recordOf(host.state);
const rr = recordOf(runner.state);
check('the save host and the realm runner end with the same shared record', canon(hr) === canon(rr), `journal ${hr.journal.length}/${rr.journal.length}, quests ${hr.quests.length}/${rr.quests.length}`);
const lines = hr.journal.filter((j) => /^(above|below) /.test(j.text));
check('every journal line from both realms is kept once', lines.length === 60 && new Set(lines.map((j) => j.text)).size === 60, `${lines.length} lines`);
const feel = hr.factions[fa]?.[fb] ?? 0;
check('feelings soured in both realms add up', Math.abs(feel - Math.max(-1, feel0 - 30 * 0.03)) < 1e-9, `${feel0.toFixed(2)} -> ${feel.toFixed(2)}`);
const hcull = hr.quests.find((q) => q.id === cull.id);
check('kills for one quest in both realms add up', hcull?.progress === 6 + 8, `progress ${hcull?.progress}`);
check('a place found in one realm counts once', hr.quests.find((q) => q.id === find.id)?.progress === 1);
// A job let go or taken on where a runner is stays so on the save host.
{
  const h = structuredClone({ journal: [], quests: [{ ...find, id: 71, progress: 0, state: 'offered' as const }, { ...find, id: 72, state: 'offered' as const }], factions: {}, homes: [] });
  const far = structuredClone(h);
  const box = new SharedOutbox(far as unknown as typeof runner.state);
  const desk2 = new SharedDesk();
  far.quests.splice(1, 1);
  Object.assign(far.quests[0]!, { state: 'active', since: 500, where: 'east' });
  const n = box.take(far as unknown as typeof runner.state);
  desk2.hear(h as unknown as typeof host.state, 'r', n ? [n] : []);
  box.rebase(far as unknown as typeof runner.state, structuredClone(h) as unknown as ReturnType<typeof recordOf>, 1);
  const q = far.quests[0] as Quest | undefined;
  check('a job let go stays gone, and one taken on keeps when', h.quests.length === 1 && far.quests.length === 1 && q?.since === 500 && q.where === 'east', JSON.stringify(far.quests.map((x) => x.id)));
}
const bears = hr.quests.find((q) => q.title === 'Bears');
check('a quest offered on the surface reaches the save host with an id from the runner\'s grant', !!bears && bears.id >= grant.quests[0] && bears.id < grant.quests[1]);
check('a home claimed on the surface reaches the save host', hr.homes.some((h) => h.x === 5 && h.y === 6));
check('nothing is waiting once the line settles', out.unanswered === 0, `${out.unanswered} unanswered`);

// Ids: things made in both realms at once never share an id, and the host's own counter stays past every grant.
const ids = new Set<number>();
let clash = 0;
for (let i = 0; i < 200; i++) {
  for (const s of [host, runner]) {
    const id = s.state.nextEntityId++;
    if (ids.has(id)) clash++;
    ids.add(id);
  }
}
check('things made in two realms at once never share an id', clash === 0 && grantLeft(runner.state, grant) > 0.99, `${clash} clashes`);
const second = grantIds(host.state);
check('a second grant starts past the first and past the host\'s own things', second.things[0] >= grant.things[1] && second.things[0] >= host.state.nextEntityId - (1 << 20));

if (failed) throw new Error(`${failed} authority check(s) failed`);
console.log('all authority checks passed');
