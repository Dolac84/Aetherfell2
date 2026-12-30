// Which build of the game this is, so a friend on another build is told so at the door instead of drifting out of step
/** Written in by scripts/buildPlay.mjs (a hash of the game's own code, so the same code is the same build); dev and checks keep the stand-in. */
export const BUILD: string = 'no-grave-build-unset';

/** A build id from a real play.html (a dev server's or a check's stand-in matches anything). */
export function knownBuild(b: string | undefined): b is string {
  return typeof b === 'string' && !b.startsWith('no-grave-build-');
}

/** Why two builds cannot play together, in plain words, or null when they can. `theirs` undefined: an older game that does not say. */
export function buildProblem(mine: string, theirs: string | undefined): string | null {
  if (!knownBuild(mine) || theirs === mine || (theirs !== undefined && !knownBuild(theirs))) return null;
  const which = theirs === undefined ? 'an older version' : `another version (theirs ${theirs}, yours ${mine})`;
  return `Your friend's game is ${which}. You both need the same play.html: get the newest one and try again.`;
}
