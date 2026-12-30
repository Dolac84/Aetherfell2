// Where saves lie: the browser's database (room for big worlds, written off the main thread), and localStorage for the one written as the tab closes
import { localSaves, storeSave } from './sim';

/** A plain store of bytes by name; every write is all or nothing. */
export interface ShelfStore {
  readAll(): Promise<Map<string, Uint8Array>>;
  write(set: ReadonlyMap<string, Uint8Array | null>): Promise<void>;
}

const TABLE = 'saves';

/** The browser's database as a `ShelfStore`. */
export function browserStore(): ShelfStore {
  const db = new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('no-grave-but-the-road', 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('blocked'));
  });
  db.catch(() => undefined);
  const during = async (mode: IDBTransactionMode, work: (s: IDBObjectStore) => void): Promise<void> => {
    const tx = (await db).transaction(TABLE, mode);
    return new Promise((ok, no) => {
      tx.oncomplete = () => ok();
      tx.onabort = tx.onerror = () => no(tx.error);
      work(tx.objectStore(TABLE));
    });
  };
  return {
    async readAll() {
      const out = new Map<string, Uint8Array>();
      await during('readonly', (s) => {
        const r = s.openCursor();
        r.onsuccess = () => {
          const c = r.result;
          if (!c) return;
          if (c.value instanceof Uint8Array) out.set(String(c.key), c.value);
          c.continue();
        };
      });
      return out;
    },
    write: (set) =>
      during('readwrite', (s) => {
        for (const [k, v] of set) if (v) s.put(v, k);
        else s.delete(k);
      }),
  };
}

/**
 * All saves, read once at the start and kept at hand, so opening one never waits. A save found in localStorage was written
 * as a tab closed (a database write may not finish then) or by an older version: it is the newest, until the next save replaces it.
 */
export class SaveShelf {
  private held = new Map<string, Uint8Array>();
  /** Settles when the saves have been read (also when they cannot be). */
  readonly ready: Promise<void>;
  isReady = false;

  constructor(private readonly store: ShelfStore) {
    this.ready = store
      .readAll()
      .then((all) => {
        // A save made while reading is newer.
        for (const [k, v] of all) if (!this.held.has(k)) this.held.set(k, v);
      })
      .catch(() => undefined)
      .then(() => void (this.isReady = true));
  }

  /** The saves under `key`, newest first. */
  saves(key: string): Uint8Array[] {
    const local = localSaves(key);
    return [local.newest, this.held.get(key), this.held.get(`${key}.backup`), local.backup].filter((b): b is Uint8Array => !!b);
  }

  /** Keeps `bytes` as the save under `key` and the one it replaces as its backup; false when there is no room anywhere. */
  async put(key: string, bytes: Uint8Array): Promise<boolean> {
    await this.ready;
    const local = localSaves(key);
    const before = local.newest ?? this.held.get(key) ?? null;
    const bk = `${key}.backup`;
    for (const backup of before ? [before, null] : [null]) {
      try {
        await this.store.write(new Map([[key, bytes], [bk, backup]]));
      } catch {
        // No room for both: the newest world matters more than its backup.
        continue;
      }
      this.held.set(key, bytes);
      if (backup) this.held.set(bk, backup);
      else this.held.delete(bk);
      // Unless the tab was closed (and saved) meanwhile.
      local.forget();
      return true;
    }
    return storeSave(bytes, key);
  }

  /** Keeps a save at once, as the tab closes. */
  putNow(key: string, bytes: Uint8Array): void {
    if (!storeSave(bytes, key)) void this.put(key, bytes);
  }
}
