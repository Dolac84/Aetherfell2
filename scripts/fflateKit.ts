// fflate for the checks: squeezing that the game does off its main thread finishes on the checks' clock, not the machine's
// The game squeezes realm copies and saves on a worker (fflate's async calls), so how many ticks one takes depended on how
// busy this machine was. Here it is done between ticks instead, as a timer (on the co-op checks' clock: coopKit), and
// lands on the next tick, as a quick worker would; its time stays out of any tick's ms. check.mjs points `fflate` here.
import { type AsyncZlibOptions, type AsyncUnzlibOptions, type FlateCallback, unzlibSync, zlibSync } from 'fflate/node';
export * from 'fflate/node';

type Job = () => void;
function later(data: Uint8Array, job: (copy: Uint8Array) => Uint8Array<ArrayBuffer>, cb: FlateCallback): Job {
  // A worker gets its own copy of the bytes, so changes made to them after the call do not reach it.
  const copy = data.slice();
  const timer = setTimeout(() => {
    let out: Uint8Array<ArrayBuffer>;
    try {
      out = job(copy);
    } catch (err) {
      cb(err as Parameters<FlateCallback>[0], new Uint8Array());
      return;
    }
    cb(null, out);
  }, 0);
  return () => clearTimeout(timer);
}

export function zlib(data: Uint8Array, opts: AsyncZlibOptions | FlateCallback, cb?: FlateCallback): Job {
  const o = typeof opts === 'function' ? {} : opts;
  const done = typeof opts === 'function' ? opts : cb;
  if (!done) throw new Error('no callback');
  return later(data, (d) => zlibSync(d, o), done);
}

export function unzlib(data: Uint8Array, opts: AsyncUnzlibOptions | FlateCallback, cb?: FlateCallback): Job {
  const o = typeof opts === 'function' ? {} : opts;
  const done = typeof opts === 'function' ? opts : cb;
  if (!done) throw new Error('no callback');
  return later(data, (d) => unzlibSync(d, o), done);
}
