// A worker core's side of the job pool: runs each job it is handed to its end and sends the result back, its arrays moved, not copied.
import { type JobReply, type JobRequest, startJob, transferables } from './jobKinds';

const scope = self as unknown as { onmessage: ((e: MessageEvent<JobRequest>) => void) | null; postMessage(m: JobReply, t: Transferable[]): void };

scope.onmessage = (e) => {
  const { id, kind, args } = e.data;
  try {
    const g = startJob(kind, args);
    let r = g.next();
    while (!r.done) r = g.next();
    scope.postMessage({ id, result: r.value }, transferables(r.value));
  } catch (err) {
    scope.postMessage({ id, error: String(err) }, []);
  }
};
