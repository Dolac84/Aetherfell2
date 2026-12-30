// The game's save slots as the front end uses them: which one is picked, what each holds, open it, save now and then and on closing the tab
import { Simulation, openSaved, saveKey, serialize, serializeSoon } from './sim';
import { SaveShelf, browserStore } from './saveShelf';
import type { SettingsStore } from './settings';
import type { SimState } from './types';

/** How many worlds can be kept side by side (each with the save before it as a backup). */
export const SAVE_SLOTS = 3;

const shelf = new SaveShelf(browserStore());

/** The slot the title screen picked (it keeps the choice in `no-grave-but-the-road.slot`, beside the name). */
function picked(): number {
  try {
    const n = Number(localStorage.getItem('no-grave-but-the-road.slot'));
    return n >= 1 && n <= SAVE_SLOTS ? Math.floor(n) : 1;
  } catch {
    return 1;
  }
}

/** The slot of the world being played: fixed as it is opened or begun (another tab may pick another meanwhile). */
let playing: number | null = null;
const slot = (): number => playing ?? picked();

/** Each slot's line for the title screen ("Ada, day 12"), or null where it is empty. */
export function saveSlots(): (string | null)[] {
  const out: (string | null)[] = [];
  for (let n = 1; n <= SAVE_SLOTS; n++) {
    try {
      const k = saveKey(n);
      out.push(localStorage.getItem(`${k}.about`) ?? (localStorage.getItem(k) === null && localStorage.getItem(`${k}.backup`) === null ? null : 'a saved world'));
    } catch {
      out.push(null);
    }
  }
  return out;
}

/** Notes beside the slot who travels in it and how far along, for the title screen. */
function about(w: SimState): void {
  try {
    const names = Object.values(w.players).map((id) => w.entities.get(id)?.player?.name).filter((n): n is string => !!n);
    localStorage.setItem(`${saveKey(slot())}.about`, `${names.join(', ') || 'a traveller'}, day ${w.weather.day}`);
  } catch {
    // Only the title line is lost.
  }
}

async function keep(w: SimState, bytes: Uint8Array): Promise<boolean> {
  const ok = await shelf.put(saveKey(slot()), bytes);
  if (ok) about(w);
  return ok;
}

/** Opens the picked slot's save and hands it to `start`; says why through `tell` when it cannot (and starts nothing). */
export function openSave(start: (state: SimState) => void, tell: (line: string) => void): boolean {
  const saves = shelf.saves(saveKey(slot()));
  if (!saves.length && !shelf.isReady) {
    tell('Still looking through your saves. Try again in a moment.');
    return false;
  }
  const loaded = openSaved(saves, (seed, cx, cy, realm) => Simulation.regenChunk(seed, cx, cy, realm), () => Simulation.newVolume());
  if (!loaded.state) {
    tell(loaded.failure);
    return false;
  }
  playing = slot();
  if (loaded.note) tell(loaded.note);
  start(loaded.state);
  return true;
}

/**
 * Saves now and then, as the settings ask, and when the tab is closed or hidden. `world` is the world to save, or
 * null when this game may not save (not playing, or a guest: the world is the host's).
 */
export class Autosave {
  private at = performance.now();
  /** Saves begun; a save squeezed off the main thread is only kept if no later one was begun meanwhile. */
  private begun = 0;
  private squeezing = false;

  constructor(
    private readonly settings: SettingsStore,
    private readonly world: () => SimState | null,
    private readonly tell: (line: string) => void,
  ) {
    window.addEventListener('pagehide', () => {
      const w = this.world();
      if (w && this.minutes() > 0) {
        this.begun++;
        shelf.putNow(saveKey(slot()), serialize(w));
        about(w);
      }
    });
  }

  /** A game was just begun: it keeps to its slot from now on, and the clock starts again. */
  restart(): void {
    playing = slot();
    this.at = performance.now();
  }

  tick(now: number): void {
    const w = this.world();
    const minutes = this.minutes();
    if (!w || minutes <= 0 || now - this.at < minutes * 60_000) return;
    this.at = now;
    this.save(w);
  }

  /** Saves `w` now (F5 or the clock), squeezing it off the main thread so the game does not freeze for it. */
  save(w: SimState): void {
    if (this.squeezing) return;
    const n = ++this.begun;
    this.squeezing = true;
    const said = (ok: boolean): void => this.tell(ok ? 'World saved.' : 'Could not save the world (browser storage may be full).');
    const put = (bytes: Uint8Array): void => {
      void keep(w, bytes).then((ok) => {
        this.squeezing = false;
        said(ok);
      });
    };
    try {
      serializeSoon(w, (bytes) => {
        if (n === this.begun) return put(bytes ?? serialize(w));
        this.squeezing = false;
      });
    } catch {
      // No worker to squeeze in: save the plain way.
      put(serialize(w));
    }
  }

  private minutes(): number {
    return Number(this.settings.str('autosave')) || 0;
  }
}
