// The save slot in the browser: writing the world there, opening it again, and saying plainly why
// a load cannot happen. The bytes themselves are the wire format's job (persistence.ts).
import type { SimState } from '../../types';
import type { Chunk, Volume } from '../../types';
import type { RealmId } from '../../types';
import { deserialize } from './persistence';
import { serialize } from './persistence';

type Regen = (seed: number, cx: number, cy: number, realm: RealmId) => Chunk;

const SLOT = 'aetherfell2.save';

export function saveToBrowser(state: SimState): boolean {
  try {
    const bytes = serialize(state);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    localStorage.setItem(SLOT, btoa(bin));
    return true;
  } catch {
    return false;
  }
}

/**
 * What a load attempt gives back: the world, or the sentence the menu shows instead of starting
 * one. "No save" and "a save that will not load" are different answers to the player, so they are
 * different values here rather than a bare null that reads as "nothing there".
 */
export interface LoadResult {
  /** The world, when it loaded. */
  state: SimState | null;
  /** What to tell the player when it did not; null when it loaded. */
  failure: string | null;
}

const NO_SAVE = 'There is no save to continue from.';
const BAD_SAVE = 'That save is damaged or from an older version, so it cannot be opened.';

/** Opens a save held as base64 text (what the browser stores). Split out so a check can drive it. */
export function openSave(b64: string | null, regen: Regen, makeVolume: () => Volume): LoadResult {
  if (!b64) return { state: null, failure: NO_SAVE };
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const state = deserialize(bytes, regen, makeVolume);
    return state ? { state, failure: null } : { state: null, failure: BAD_SAVE };
  } catch {
    return { state: null, failure: BAD_SAVE };
  }
}

/**
 * What the Continue button does, as a value rather than a branch buried in the menu wiring:
 * start the saved world, or stay on the menu and say why. Split out so a check can drive it.
 */
export type Resume = { state: SimState; message: null } | { state: null; message: string };

export function resumeFrom(result: LoadResult): Resume {
  return result.state ? { state: result.state, message: null } : { state: null, message: result.failure ?? BAD_SAVE };
}

export function loadFromBrowser(regen: Regen, makeVolume: () => Volume): LoadResult {
  let b64: string | null = null;
  try {
    b64 = localStorage.getItem(SLOT);
  } catch {
    return { state: null, failure: 'This browser is not letting the game reach its saves.' };
  }
  return openSave(b64, regen, makeVolume);
}
