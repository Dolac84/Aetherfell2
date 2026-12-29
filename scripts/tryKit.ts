// What a `npm run try` script finds ready to use: a calm world, a walk to any place, a city with its folk, all content, a stopwatch
export { CONTENT } from '../src/content';
export { find, run, visit, world } from './siteKit';
export { Rig } from './wardKit';

/** Times `fn`, called `times` times: the usual and the worst, in ms. */
export function clock(name: string, fn: (i: number) => void, times = 200): void {
  const ms = Array.from({ length: times }, (_, i) => {
    const t = performance.now();
    fn(i);
    return performance.now() - t;
  }).sort((a, b) => a - b);
  console.log(`${name}: ${(ms[times >> 1] ?? 0).toFixed(2)} ms, worst ${(ms.at(-1) ?? 0).toFixed(1)}`);
}
