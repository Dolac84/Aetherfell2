// Checks the way into a world (src/arrival.ts): it stands still behind the cover until it can be seen, for every way in
import { Arrival, type Journey } from '../src/arrival';
import { exit } from './coopKit';

let bad = 0;
const check = (what: string, ok: boolean, more: unknown = ''): void => {
  if (!ok) bad++;
  console.log(ok ? 'PASS' : 'FAIL', what, ok ? '' : more);
};

/** A pretend game round the cover: shaders done one by one, a world counting its steps. */
function game() {
  const g = { done: 0, total: 3, failed: false, here: false, steps: 0, settled: false, enter: true, refused: false, open: 0, back: 0, begun: 0 };
  const a = new Arrival({
    graphics: () => ({ done: g.done, total: g.total, failed: g.failed }),
    here: () => g.here,
    step: () => void g.steps++,
    settled: () => g.settled,
    mayEnter: () => g.enter,
    refused: () => g.refused,
    open: () => void g.open++,
    back: () => void g.back++,
  });
  let now = 0;
  const run = (n: number): string => {
    let kind = 'none';
    for (let i = 0; i < n; i++) kind = a.frame((now += 16))?.kind ?? 'none';
    return kind;
  };
  const own: Journey = { steps: 5, begin: () => ((g.begun++, (g.here = true)), true) };
  return { g, a, run, own };
}

{
  const { g, a, run, own } = game();
  a.setOut(own);
  run(1);
  check('the cover is on screen before a world is made', a.covered && g.begun === 0);
  check('it says how far the shaders are', run(200) === 'graphics' && g.open === 0);
  check('the world took its first steps and no more', g.begun === 1 && g.steps === 5, g.steps);
  g.done = 3;
  check('shaders ready but the place not drawn: still covered', run(5) === 'world' && g.open === 0);
  g.settled = true;
  run(1);
  check('drawn: the cover lifts, once', g.open === 1 && !a.covered && run(10) === 'none' && g.open === 1);
}
{
  const { g, a, run, own } = game();
  g.enter = false;
  a.setOut(own);
  run(50);
  a.press();
  (g.done = 3), (g.settled = true);
  check('after a long wait it asks for a key', run(5) === 'press' && run(500) === 'press' && g.steps === 5, g.steps);
  a.press();
  run(1);
  check('and a key goes in', g.open === 1);
}
{
  const { g, a, run, own } = game();
  g.done = 3;
  a.setOut(own);
  check('a slow machine is not kept out for ever by land still building', run(100) === 'world' && run(600) === 'none' && g.open === 1);
}
{
  const { g, a, run } = game();
  g.enter = false;
  a.setOut({ friend: true, steps: 0, begin: () => (g.begun++, true) });
  run(100);
  check('a friend is asked only once we could see their world', g.begun === 0);
  g.done = 3;
  check('then the cover waits for them', run(100) === 'asking' && g.begun === 1 && !a.waitedFor);
  g.here = true;
  check('in their world we keep in touch while covered', a.waitedFor);
  g.settled = true;
  run(2);
  check('and go in without a key (our body stands there)', g.open === 1);
}
{
  const { g, a, run } = game();
  g.done = 3;
  a.setOut({ friend: true, steps: 0, begin: () => true });
  run(10);
  g.refused = true;
  check('a wrong code goes back to the title page', run(1) === 'none' && g.back === 1 && g.open === 0 && !a.covered);
  a.setOut({ steps: 3, begin: () => false });
  run(5);
  check('so does a save that cannot be read', g.back === 2 && g.steps === 0 && !a.covered);
}
{
  const { g, a, run, own } = game();
  g.failed = true;
  a.setOut(own);
  check('no graphics: said on the cover, no world made', run(100) === 'failed' && g.begun === 0 && g.steps === 0);
}
exit(bad ? 1 : 0);
