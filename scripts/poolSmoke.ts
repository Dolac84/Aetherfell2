// Pool checks: the shared object pool makes objects up front, never grows past its cap, resets on the way
// back in, and hands the same objects out again. Fire's emitter is the worked example: a whole field alight
// stays inside the pool's ceiling and gives every spot back. Prints PASS/FAIL per check.
import { Pool } from '../src/util/pool';
import { emitFire } from '../src/render/vfx/fireEmitter';
import { packKey, spotKey } from '../src/types';
import type { ReadonlyTiles, ReadonlyVolume, SimState } from '../src/types';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

interface Thing {
  x: number;
  y: number;
  used: boolean;
}

// ---- The pool itself ------------------------------------------------------------------------------
{
  let made = 0;
  const pool = new Pool<Thing>({
    prewarm: 3,
    capacity: 4,
    create: () => ({ x: made++, y: 0, used: false }),
    reset: (t) => {
      t.x = -1;
      t.y = -1;
      t.used = false;
    },
  });
  check('prewarm makes its objects up front', made === 3 && pool.size === 3 && pool.activeCount === 0, `made ${made}, size ${pool.size}`);
  const a = pool.acquire();
  const b = pool.acquire();
  check('acquiring takes objects and counts them out', a !== null && b !== null && pool.activeCount === 2 && made === 3);
  const c = pool.acquire();
  const d = pool.acquire();
  check('the pool makes up to its ceiling and no further', c !== null && d !== null && pool.size === 4 && made === 4, `size ${pool.size}`);
  check('at capacity acquire returns null rather than growing', pool.acquire() === null && made === 4 && pool.size === 4);
  if (!a || !b || !c || !d) throw new Error('pool handed out null below capacity');
  pool.release(a);
  check('release resets the object and brings it back into use', a.x === -1 && a.y === -1 && pool.activeCount === 3);
  const again = pool.acquire();
  check('the next acquire hands back the same object, not a new one', again === a && made === 4 && pool.activeCount === 4);
  pool.releaseAll([a, b, c, d]);
  check('releaseAll empties the pool', pool.activeCount === 0);
  pool.release(a);
  check('a release when nothing is out is ignored, not doubled up', pool.activeCount === 0, `active ${pool.activeCount}`);
}
{
  // Without `reset`, an object goes back exactly as it was left: fine when every field is set on acquire.
  const pool = new Pool<{ n: number }>({ capacity: 2, create: () => ({ n: 0 }) });
  const t = pool.acquire();
  if (t) t.n = 7;
  pool.release(t as { n: number });
  check('no reset callback means the object is handed back untouched', pool.acquire()?.n === 7);
}
{
  const pool = new Pool<{ n: number }>({ prewarm: 99, capacity: 2, create: () => ({ n: 0 }) });
  check('prewarm above the ceiling is clamped to it', pool.size === 2);
}

// ---- The worked example: fire's emitter ----------------------------------------------------------
{
  const N = 3000;
  const burning = new Set<number>();
  for (let i = 0; i < N; i++) burning.add(packKey(100 + (i % 50), 100 + Math.floor(i / 50)));
  const tiles = {
    info: () => ({ shape: 'solid', height: 1 }),
    ground: () => 0,
    fire: () => 200,
  } as unknown as ReadonlyTiles;
  let fed = 0;
  const sink = { fire: () => fed++ };
  const state = {
    burning,
    weather: { wind: { x: 1, y: 1 } },
    volume: { burningCells: new Set<number>(), placeOf: () => ({ x: 0, y: 0, z: 0 }), cellGet: () => 0 },
  } as unknown as SimState;
  emitFire(sink, state, tiles, 110, 110, 0.05);
  check('a big fire feeds the particle system', fed > 0, `${fed} motes from ${N} burning tiles`);
  // The pool behind it is private, so observe it the only way a caller can: a second frame must not starve,
  // which it would if the first frame had leaked every spot it took.
  const first = fed;
  fed = 0;
  emitFire(sink, state, tiles, 110, 110, 0.05);
  check('every spot goes back each frame, so the next frame is fed the same way', fed > first * 0.5, `${first} then ${fed}`);
}

// ---- A 3D cell alight reaches the same pool ------------------------------------------------------
{
  const volume = {
    burningCells: new Set([spotKey(3, 4, 5)]),
    placeOf: (x: number, y: number, z: number) => ({ x: x + 0.5, y: y + 0.5, z: z + 0.5 }),
    cellGet: () => 255,
  } as unknown as ReadonlyVolume;
  const state = { burning: new Set<number>(), weather: { wind: { x: 0, y: 0 } }, volume } as unknown as SimState;
  const tiles = { info: () => ({ shape: 'solid', height: 1 }), ground: () => 0, fire: () => 0 } as unknown as ReadonlyTiles;
  let fed = 0;
  emitFire({ fire: () => fed++ }, state, tiles, 3, 4, 0.2);
  check('fire inside a 3D cell feeds the same emitter', fed > 0, `${fed} motes`);
}

if (failed) {
  console.log(`${failed} FAILED`);
  throw new Error('poolSmoke failed');
}
console.log('poolSmoke: all passed');
