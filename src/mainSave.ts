// The browser save slot: is there a save, saving the world now and then, and saving when the tab hides.
import { saveToBrowser } from './sim';
import type { SimState } from './types';

/** True when a save is in this browser's storage. */
export function hasSave(): boolean {
  try {
    return localStorage.getItem('aetherfell2.save') !== null;
  } catch {
    return false;
  }
}

/** When the world was last saved by itself (ms). */
export let autosavedAt = performance.now();

/** A world is starting (or loading), so the first autosave comes a full interval later. */
export function resetAutosave(): void {
  autosavedAt = performance.now();
}

/**
 * Solo or host: save now and then, as the settings ask (never as a guest: the world is the host's).
 * `role` is the co-op role, `minutes` the settings' autosave interval, `line` the log.
 */
export function autosave(now: number, state: SimState, running: boolean, role: string, minutes: number, line: (text: string) => void): void {
  if (!running || role === 'guest') return;
  if (minutes <= 0 || now - autosavedAt < minutes * 60_000) return;
  autosavedAt = now;
  if (saveToBrowser(state)) line('World saved.');
  else line('Could not save the world (browser storage may be full).');
}

/** Closing or hiding the game saves too, so a closed tab never loses the session. */
export function saveOnHide(state: SimState, running: boolean, role: string, minutes: number): void {
  if (running && role !== 'guest' && minutes > 0) saveToBrowser(state);
}
