// PAINT ELSEWHERE: pictures of bodies and things painted on another core are the same picture, come a frame or so later with a stand-in meanwhile, never wait behind a long job, and are painted here if they do not come
import { CONTENT } from '../src/content';
import { FORMS } from '../src/content/forms';
import { JobPool } from '../src/jobs/jobPool';
import { type JobReply, type JobRequest, startJob, wholeArgs } from '../src/jobs/jobKinds';
import { ArtBank, NOT_YET, artPaintBudget, artPaintOn, assemble } from '../src/render/entities/assembler';
import { itemCard } from '../src/render/entities/itemCard';
import type { Sprite } from '../src/render/entities/sprites';
import { check, failures } from './matterKit';

/** A stand-in worker: takes copies as a real one does, and works only when told to. */
class Bench {
  onmessage: ((e: { data: JobReply }) => void) | null = null;
  inbox: JobRequest[] = [];
  parts = new Map<number, unknown>();
  /** Bodies sent over whole so far. */
  sent = 0;
  postMessage(m: JobRequest): void {
    this.sent += m.held?.filter((h) => h.length > 2 && h[0] === 'asm').length ?? 0;
    this.inbox.push(structuredClone(m));
  }
  terminate(): void {}
  work(kind: string): void {
    for (const m of this.inbox.filter((q) => q.kind === kind)) {
      this.inbox.splice(this.inbox.indexOf(m), 1);
      const g = startJob(m.kind, wholeArgs(m, this.parts));
      let r = g.next();
      while (!r.done) r = g.next();
      this.onmessage?.({ data: structuredClone({ id: m.id, result: r.value }) });
    }
  }
}
const bench = new Bench();
const pool = new JobPool(() => bench as unknown as Worker, 1);
artPaintBudget(1e9);

const same = (a: Sprite, b: Sprite): boolean => {
  const { px, shape, code, wear, ...rest } = a;
  const { px: px2, shape: shape2, code: code2, wear: wear2, ...rest2 } = b;
  return JSON.stringify(rest) === JSON.stringify(rest2) && ([[px, px2], [shape, shape2], [code, code2], [wear, wear2]] as const).every(([p, q]) => (p?.join() ?? '') === (q?.join() ?? ''));
};
const bankOf = (id: string, later: boolean): ArtBank => {
  const def = CONTENT.art[id] ?? FORMS[id];
  if (!def) throw new Error(id);
  return new ArtBank(assemble(id, def, 1), 1, itemCard, !def.gait, true, later);
};
const kinds = [...Object.keys(CONTENT.art).filter((id) => CONTENT.art[id]?.gait).slice(0, 6), ...Object.keys(FORMS).slice(0, 4)];
let differ = '';
let early = 0;
for (const id of kinds) {
  artPaintOn(null);
  const here = bankOf(id, true).sprite('idle', 0, 1);
  artPaintOn(pool);
  const far = bankOf(id, true);
  if (far.sprite('idle', 0, 1) !== NOT_YET || !far.stoodIn) early++;
  bench.work('paint');
  pool.pump(0);
  const there = far.sprite('idle', 0, 1);
  if (far.stoodIn || !same(here, there)) differ += `${id} `;
}
check('a picture painted on another core is the very same picture', differ === '', differ);
check('a thing never drawn before is not drawn until its picture has come', early === 0, `${early}`);

const deer = bankOf(kinds[0] ?? '', true);
deer.sprite('idle', 0, 1);
bench.work('paint');
pool.pump(0);
const side1 = deer.sprite('idle', 0, 1);
check('turned to a new side, it keeps its nearest picture until the new one comes', deer.sprite('idle', 0, 2) === side1 && deer.stoodIn);
bench.work('paint');
pool.pump(0);
const side2 = deer.sprite('idle', 0, 2);
check('and then shows the new side', side2 !== side1 && !deer.stoodIn);

const sent = bench.sent;
for (const f of [1, 2, 3]) deer.sprite('walk', f, 1);
bench.work('paint');
pool.pump(0);
bench.work('paint');
pool.pump(0);
check('a core that holds a body is not sent it again for its next pictures', bench.sent === sent && !!deer.sprite('walk', 1, 1) && !deer.stoodIn, `${bench.sent - sent} more sent`);

pool.ask('airCells', 'long', { seed: 5, kind: 'moist', cells: new Int32Array(64) }, 0, 0, () => undefined);
pool.pump(0);
deer.sprite('idle', 0, 4);
pool.pump(0);
check('a core busy with a long job is handed the picture at once', bench.inbox.some((m) => m.kind === 'airCells') && bench.inbox.some((m) => m.kind === 'paint'), bench.inbox.map((m) => m.kind).join());
const until = performance.now() + 300;
while (performance.now() < until);
artPaintBudget(1e9);
const painted = deer.sprite('idle', 0, 4);
check('a picture that does not come is painted here', !deer.stoodIn && painted !== NOT_YET && painted !== side1 && painted !== side2);
bench.work('paint');
pool.pump(0);
check('and one that comes late changes nothing', deer.sprite('idle', 0, 4) === painted);

console.log(failures() === 0 ? 'paint pool checks passed' : `${failures()} paint pool checks FAILED`);
if (failures() > 0) throw new Error('paint pool checks failed');
