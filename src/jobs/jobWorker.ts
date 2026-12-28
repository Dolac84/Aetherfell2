// A worker core's side of the job pool: runs each job it is handed to its end and sends the result back, its arrays moved, not copied.
import { QUICK, type JobReply, type JobRequest, startJob, transferables, wholeArgs } from './jobKinds';

const scope = self as unknown as { onmessage: ((e: MessageEvent<JobRequest>) => void) | null; postMessage(m: JobReply, t: Transferable[]): void };

/** How long a long job works before it lets a quick one that has come in be done (ms). */
const BREATH = 5;
const bell = new MessageChannel();
const breath = (): Promise<void> => new Promise((go) => {
  bell.port1.onmessage = () => go();
  bell.port2.postMessage(0);
});

/** Parts many jobs share, sent once (jobKinds.ts HELD). */
const parts = new Map<number, unknown>();

scope.onmessage = async (e) => {
  const { id, kind } = e.data;
  // Before anything can wait: later asks count on what this one brings.
  const args = wholeArgs(e.data, parts);
  try {
    const g = startJob(kind, args);
    let from = performance.now();
    let r = g.next();
    while (!r.done) {
      if (!QUICK.has(kind) && performance.now() - from > BREATH) {
        await breath();
        from = performance.now();
      }
      r = g.next();
    }
    scope.postMessage({ id, result: r.value }, transferables(r.value));
  } catch (err) {
    scope.postMessage({ id, error: String(err) }, []);
  }
};
