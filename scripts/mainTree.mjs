// The game as it was before this branch, kept beside the working copy, so before and after can be run by one command
import { existsSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { git } from './codeLines.mjs';

const TREE = 'node_modules/.cache/before';

/** Folder holding the code this branch set out from (`rev`: any other commit). */
export function before(rev = git('merge-base', 'origin/main', 'HEAD').trim()) {
  if (existsSync(`${TREE}/package.json`)) git('-C', TREE, 'checkout', '-q', '--detach', '--force', rev);
  else {
    git('worktree', 'prune');
    git('worktree', 'add', '-q', '--force', '--detach', TREE, rev);
    symlinkSync(resolve('node_modules'), `${TREE}/node_modules`);
  }
  return resolve(TREE);
}

/** For esbuild: code of this folder's src and scripts is taken from `tree` instead, wherever it has the file. */
export const takeFrom = (tree) => ({
  name: 'take-from',
  setup(b) {
    const here = resolve('.');
    if (tree === here) return;
    b.onResolve({ filter: /^\.{1,2}\// }, (a) => {
      const want = resolve(a.resolveDir, a.path);
      if (!want.startsWith(`${here}/src/`) && !want.startsWith(`${here}/scripts/`)) return undefined;
      const there = tree + want.slice(here.length);
      const path = [there, `${there}.ts`, `${there}/index.ts`].find((p) => /\.\w+$/.test(p) && existsSync(p));
      return path ? { path } : undefined;
    });
  },
});
