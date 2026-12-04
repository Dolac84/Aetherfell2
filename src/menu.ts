// What the Continue button does: hand the saved world to the game, or stay on the menu and say
// why it cannot. Lives here rather than inline so a check can drive the same decision the menu uses.
import type { SimState } from './types';
import type { LoadResult, Resume } from './sim';
import { resumeFrom } from './sim';

/**
 * Opens the save behind `load` and either starts it or reports the reason it cannot.
 * Returns true when a world was started. `start` is never called when the load failed, so a missing
 * or damaged save can never quietly drop the player into a fresh world they did not ask for.
 */
export function startFromSave(load: LoadResult, start: (state: SimState) => void, tell: (line: string) => void): boolean {
  const resume: Resume = resumeFrom(load);
  if (!resume.state) {
    tell(resume.message);
    return false;
  }
  start(resume.state);
  return true;
}
