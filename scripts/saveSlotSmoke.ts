// Save slots: each slot keeps its world apart, the save it replaces stays as a backup, a damaged save opens the one before it, a big world always fits, and the save made as the tab closes is the newest
import { serialize, storeSave } from '../src/sim/persistence/persistence';
import { Simulation, createState, openSaved, saveKey } from '../src/sim';
import type { LoadResult } from '../src/sim';
import { SaveShelf, type ShelfStore } from '../src/saveShelf';
import { CHUNK_SIZE, packKey } from '../src/types';
import { check, failures } from './matterKit';

const store = new Map<string, string>();
let room = Infinity;
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    let used = v.length;
    for (const [o, w] of store) if (o !== k) used += w.length;
    if (used > room) throw new Error('full');
    store.set(k, v);
  },
  removeItem: (k: string) => void store.delete(k),
};
/** A stand-in for the browser's database with room for `most` bytes. */
const database = (most: number): ShelfStore & { held: Map<string, Uint8Array> } => {
  const held = new Map<string, Uint8Array>();
  return {
    held,
    readAll: () => Promise.resolve(new Map(held)),
    write: (set) => {
      const next = new Map(held);
      for (const [k, v] of set) if (v) next.set(k, v);
      else next.delete(k);
      if ([...next.values()].reduce((n, v) => n + v.length, 0) > most) return Promise.reject(new Error('full'));
      held.clear();
      for (const [k, v] of next) held.set(k, v);
      return Promise.resolve();
    },
  };
};
const open = (shelf: SaveShelf, key: string): LoadResult => openSaved(shelf.saves(key), (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => Simulation.newVolume());
const world = (seed: number): Simulation => {
  const sim = new Simulation(createState(seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  return sim;
};
const [one, two, three] = [saveKey(1), saveKey(2), saveKey(3)];
check('worlds are saved under the game\'s name', one === 'no-grave-but-the-road.save' && two === 'no-grave-but-the-road.save.2');
const a = world(11);
const b = world(22);

async function all(): Promise<void> {
  const db = database(Infinity);
  const shelf = new SaveShelf(db);
  check('two slots keep two worlds', (await shelf.put(one, serialize(a.state))) && (await shelf.put(two, serialize(b.state))) && open(shelf, one).state?.seed === 11 && open(shelf, two).state?.seed === 22);
  a.state.weather.day = 9;
  await shelf.put(one, serialize(a.state));
  check('saving again keeps the save before it as the slot\'s backup', open(shelf, one).state?.weather.day === 9 && shelf.saves(one).length === 2);
  const later = new SaveShelf(db);
  await later.ready;
  check('the next time the game opens, the saves are there', open(later, one).state?.weather.day === 9 && open(later, two).state?.seed === 22);
  db.held.set(one, new Uint8Array([1, 2, 3]));
  const hurt = new SaveShelf(db);
  await hurt.ready;
  const back = open(hurt, one);
  check('a damaged save opens the one before it, and says so', back.state?.seed === 11 && 'note' in back && !!back.note, back.failure ?? '');
  check('an empty slot says there is nothing to continue', open(shelf, three).failure === 'There is no save to continue from.');

  a.state.weather.day = 12;
  shelf.putNow(one, serialize(a.state));
  check('the save made as the tab closes is the newest', open(later, one).state?.weather.day === 12);
  a.state.weather.day = 13;
  await later.put(one, serialize(a.state));
  check('the next save replaces it and keeps it as the backup', open(later, one).state?.weather.day === 13 && store.size === 0 && later.saves(one).length === 2);

  const T = a.tiles;
  T.setWet(3, 3, 90);
  serialize(a.state);
  T.setFuel(3, 3, 41);
  await later.put(one, serialize(a.state));
  const again = open(later, one).state?.chunks.get(packKey(0, 0));
  const i = 3 * CHUNK_SIZE + 3;
  check('fuel burnt since the last save is in the next one, with the wet beside it', again?.fuel[i] === 41 && again?.wet[i] === 90, `fuel ${again?.fuel[i]}, wet ${again?.wet[i]}`);

  // A world that has outgrown everything it lies beside is still saved.
  room = 5000;
  const small = new SaveShelf(database(10_000));
  check('worlds far bigger than localStorage has room for are saved, in every slot', (await small.put(one, new Uint8Array(3000))) && (await small.put(two, new Uint8Array(3000))) && (await small.put(three, new Uint8Array(3000))) && (await small.put(one, new Uint8Array(3900).fill(7))));
  check('at the last the backup gives way, not the save', small.saves(one).length === 1 && small.saves(one)[0]?.length === 3900);

  const none = new SaveShelf({ readAll: () => Promise.reject(new Error('blocked')), write: () => Promise.reject(new Error('blocked')) });
  check('with no database a small save goes in localStorage, then with its backup', (await none.put(one, new Uint8Array(1200))) && (await none.put(one, new Uint8Array(1200))) && none.saves(one).length === 2);
  check('a big one takes the backup\'s room rather than fail', (await none.put(one, new Uint8Array(3000).fill(7))) && none.saves(one).length === 1 && none.saves(one)[0]?.length === 3000);
  check('and one that fits nowhere leaves the last save be', !(await none.put(one, new Uint8Array(6000))) && !storeSave(new Uint8Array(6000), one) && none.saves(one)[0]?.length === 3000);
  // Another tab picks another world while this one is played.
  room = 1e9;
  store.clear();
  (globalThis as unknown as { window: unknown }).window ??= { addEventListener: () => undefined };
  const front = await import('../src/mainSave');
  const mine = new front.Autosave({ str: () => '5' } as unknown as ConstructorParameters<typeof front.Autosave>[0], () => a.state, () => undefined);
  localStorage.setItem('no-grave-but-the-road.slot', '1');
  mine.restart();
  localStorage.setItem('no-grave-but-the-road.slot', '2');
  localStorage.setItem(`${two}.about`, 'Old hero, day 40');
  mine.save(a.state);
  for (let i = 0; i < 50 && !localStorage.getItem(`${one}.about`); i++) await new Promise((r) => setTimeout(r, 40));
  check('a world keeps to its own slot whatever another tab picks', !!localStorage.getItem(`${one}.about`) && localStorage.getItem(`${two}.about`) === 'Old hero, day 40', `${localStorage.getItem(`${one}.about`)} | ${localStorage.getItem(`${two}.about`)}`);
  console.log(failures() === 0 ? 'saveSlotSmoke: all passed' : `saveSlotSmoke: ${failures()} failed`);
}
void all();
