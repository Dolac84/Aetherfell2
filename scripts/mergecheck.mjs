// mergecheck — a merge must not silently drop assertions, and a branch's harness must not be measuring a
// version of the code that no longer exists.
//
// This is the old chain's mergecheck rebuilt for THIS tree. It answers two questions about a real merge
// in a scratch worktree:
//
//   1. DID THE MERGE DROP ASSERTIONS? For every harness file, count assertion sites before and after.
//      Fail when a file that still exists has fewer assertion sites after the merge than the larger of
//      the two parents, and when a file that held assertions has disappeared with no deletion in the
//      merge to account for it.
//
//   2. WAS THE HARNESS WRITTEN AGAINST THE CODE IT MEASURES? Every assertion file declares the source
//      files it reads (each `Trial.reads`, collected by checkKit). Hash those source regions and store
//      the hash beside the harness in scripts/chain.lock.json. If a merge changes a source file a
//      harness reads without that harness changing, the assertion was written against a version of the
//      code that is gone — the historical failure where an assertion branch written against a pre-sprite
//      tree measured the wrong pixels once the sprite branch merged first.
//
// Usage:
//   node scripts/mergecheck.mjs --baseline        write scripts/chain.lock.json from the working tree
//   node scripts/mergecheck.mjs --check           fail if a harness reads source whose hash moved
//   node scripts/mergecheck.mjs --merge <ref>     merge <ref> for real in a scratch worktree and judge it
//   node scripts/mergecheck.mjs --self-test       plant a dropped assertion in a scratch worktree and
//                                                 prove the judge fails on it
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync as mkdir } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve('.');
const LOCK = join(ROOT, 'scripts', 'chain.lock.json');

/** The ref a merge is judged against; set by the caller. */
let BASE = 'HEAD';

/** Runs git in `cwd` and returns trimmed stdout. */
function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 << 20 }).trim();
}

/** Runs git in `cwd` with a throwaway identity, so merges never fail on config. */
function gitAs(cwd, ...args) {
  return execFileSync('git', ['-c', 'user.name=mergecheck', '-c', 'user.email=mergecheck@local', ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 << 20,
  }).trim();
}

/** Tracked files under `cwd` at a ref ('' = working tree). */
function tracked(cwd, ref = '') {
  const out = ref ? git(cwd, 'ls-tree', '-r', '--name-only', ref) : git(cwd, 'ls-files');
  return out.split('\n').filter(Boolean);
}

/** A file's text at a ref ('' = working tree), or null when it is not there. */
function readAt(cwd, path, ref = '') {
  try {
    return ref
      ? execFileSync('git', ['show', `${ref}:${path}`], { cwd, encoding: 'utf8', maxBuffer: 64 << 20 })
      : readFileSync(join(cwd, path), 'utf8');
  } catch {
    return null;
  }
}

/** Strips comments and string literals, so a `check(` inside prose or a string is never counted. */
function codeOnly(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/') {
      const nl = text.indexOf('\n', i);
      i = nl < 0 ? text.length : nl;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      out += ' ';
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch;
      i++;
      while (i < text.length && text[i] !== q) {
        if (text[i] === '\\') i++;
        i++;
      }
      i++;
      out += '""';
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/** Strips comments but KEEPS string literals, so keys written as `name: '...'` stay countable. */
function noComments(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i);
      i = nl < 0 ? text.length : nl;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      out += ' ';
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch;
      const start = i;
      i++;
      while (i < text.length && text[i] !== q) {
        if (text[i] === '\\') i++;
        i++;
      }
      i++;
      out += text.slice(start, i);
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/** How many assertion sites a file holds. Two forms count: a bare `check(...)`/`assert(...)` call, and a
 *  `Trial` or `KnownDefect` object, which this chain writes as `{ name: '...', good, broken, test }` or
 *  `{ name: '...', where: '...', probe }`. A suite that uses trials would otherwise read as zero
 *  assertions, which is exactly the silent undercount this tool exists to catch. */
export function assertionsIn(text) {
  const code = codeOnly(text);
  let n = 0;
  for (const name of ['check', 'assert', 'expect', 'it', 'trial']) n += (code.match(new RegExp(`\\b${name}\\s*\\(`, 'g')) ?? []).length;
  // Trial and defect literals keep their string values, so they are counted on comment-free text.
  const bare = noComments(text);
  n += (bare.match(/^\s{2,8}name:\s*'/gm) ?? []).length;
  return n;
}

/** The files whose assertions a merge must not thin out. */
function isHarness(path) {
  return /^scripts\/(?:checkKit|shaderScan)\.ts$/.test(path) || /^scripts\/[A-Za-z0-9]*(?:check|test|integration)\.(?:ts|mjs)$/i.test(path);
}

/** FNV-1a, so a source region has a stable short fingerprint. Line endings are normalised first, because a
 *  Windows checkout holds CRLF while the git object holds LF, and comparing the two directly would report
 *  every file in the tree as changed. */
function hashText(s) {
  const norm = s.replace(/\r\n/g, '\n');
  let h = 0x811c9dc5;
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Every `reads: ['…']` a suite declares, sorted. */
export function readsDeclared(text) {
  const out = new Set();
  for (const m of text.matchAll(/reads:\s*\[([^\]]*)\]/g)) {
    for (const q of (m[1] ?? '').matchAll(/'([^']+)'/g)) if (q[1]) out.add(q[1]);
  }
  return [...out].sort();
}

/** The files a declared path covers: an exact file, or every tracked file under a folder prefix. Generated
 *  artifacts (the lock this tool writes) are excluded, or the lock would make itself stale on every run. */
function expand(declared, files) {
  const clean = declared.replace(/\/+$/, '');
  const ok = (f) => f !== 'scripts/chain.lock.json';
  if (files.includes(clean)) return ok(clean) ? [clean] : [];
  return files.filter((f) => f.startsWith(`${clean}/`) && ok(f));
}

/** The lock: for each harness, the sources it reads and a hash of each one. */
function buildLock(cwd) {
  const files = tracked(cwd);
  const harnesses = new Set(files.filter(isHarness));
  const out = {};
  for (const f of files.filter(isHarness)) {
    const text = readAt(cwd, f);
    if (text === null) continue;
    // Other harness files are excluded from a directory-wide `reads`, so editing one suite never makes
    // every suite stale. A suite's own text is tracked separately through `own`.
    const reads = [...new Set(readsDeclared(text).flatMap((d) => expand(d, files)))].filter((r) => !harnesses.has(r)).sort();
    const hashes = {};
    for (const r of reads) hashes[r] = hashText(readAt(cwd, r) ?? '');
    out[f] = { reads, hashes, own: hashText(text) };
  }
  return out;
}

/** A harness that reads source which moved since the lock was cut. */
function freshness(cwd, lock) {
  const now = buildLock(cwd);
  const stale = [];
  for (const [file, was] of Object.entries(lock)) {
    const is = now[file];
    if (!is) {
      stale.push(`${file}: the harness vanished`);
      continue;
    }
    if (is.own !== was.own) continue; // the harness itself changed: it was re-run against the new source
    const moved = (was.reads ?? []).filter((r) => (was.hashes?.[r] ?? '') !== (is.hashes[r] ?? ''));
    if (moved.length === 0) continue;
    stale.push(`${file}: reads ${moved.length} source file(s) that changed since the lock was cut (${moved.slice(0, 3).join(', ')})`);
  }
  return stale;
}

/** Assertion counts per harness file at a ref. */
function countsAt(cwd, ref) {
  const out = new Map();
  for (const f of tracked(cwd, ref).filter(isHarness)) {
    const text = readAt(cwd, f, ref);
    if (text !== null) out.set(f, assertionsIn(text));
  }
  return out;
}

/** Judges a merge: no harness lost assertions, and none vanished unaccounted for. */
function judgeMerge(cwd, ours, theirs, merged) {
  const problems = [];
  const a = countsAt(cwd, ours);
  const b = countsAt(cwd, theirs);
  const m = countsAt(cwd, merged);
  const deleted = new Set(
    git(cwd, 'diff', '--name-status', `${merged}^1`, merged)
      .split('\n')
      .filter((l) => l.startsWith('D\t'))
      .map((l) => l.slice(2).trim()),
  );
  for (const file of new Set([...a.keys(), ...b.keys()])) {
    const want = Math.max(a.get(file) ?? 0, b.get(file) ?? 0);
    const got = m.get(file);
    if (got === undefined) {
      if (!deleted.has(file)) problems.push(`${file}: held ${want} assertion(s) and vanished from the merge with no deletion for it`);
      continue;
    }
    if (got < want) problems.push(`${file}: dropped from ${want} to ${got} assertion(s) (ours ${a.get(file) ?? 0}, theirs ${b.get(file) ?? 0})`);
  }
  return [...new Set(problems)];
}

/** A throwaway worktree beside the repo, in the OS temp dir, cleaned up by the returned function. */
function scratch(cwd, name) {
  const parent = join(tmpdir(), 'af2-mergecheck');
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(join(parent, `${name}-`));
  rmSync(dir, { recursive: true, force: true });
  git(cwd, 'worktree', 'add', '--detach', dir, 'HEAD');
  const cleanup = () => {
    try {
      git(cwd, 'worktree', 'remove', '--force', dir);
    } catch {
      rmSync(dir, { recursive: true, force: true });
    }
    try {
      git(cwd, 'worktree', 'prune');
    } catch {
      /* nothing to prune */
    }
  };
  return { dir, cleanup };
}

/** Commits everything in `dir` and returns the new sha. */
function commit(dir, message) {
  git(dir, 'add', '-A');
  gitAs(dir, 'commit', '-q', '-m', message);
  return git(dir, 'rev-parse', 'HEAD');
}

/** --baseline: cut the lock from the working tree. */
function doBaseline() {
  const lock = buildLock(ROOT);
  writeFileSync(LOCK, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
  const reads = new Set(Object.values(lock).flatMap((v) => v.reads));
  console.log(`ok   chain.lock.json written — ${Object.keys(lock).length} harness file(s) reading ${reads.size} source file(s)`);
}

/** --check: every harness still reads the source its lock was cut from. */
function doCheck() {
  if (!existsSync(LOCK)) {
    console.log('FAIL no scripts/chain.lock.json — run `node scripts/mergecheck.mjs --baseline` first');
    process.exit(1);
  }
  BASE = 'HEAD';
  const lock = JSON.parse(readFileSync(LOCK, 'utf8'));
  const stale = freshness(ROOT, lock);
  for (const s of stale) console.log(`FAIL ${s}`);
  if (stale.length > 0) {
    console.log(`${stale.length} harness file(s) read source that moved without them — re-run those suites and refresh the lock`);
    process.exit(1);
  }
  console.log(`ok   every harness reads the source its lock was cut from (${Object.keys(lock).length} file(s))`);
}

/** --merge <ref>: a real three-way merge in a scratch worktree, then judge it. */
function doMerge(other) {
  const ours = git(ROOT, 'rev-parse', 'HEAD');
  const theirs = git(ROOT, 'rev-parse', other);
  const { dir, cleanup } = scratch(ROOT, 'merge');
  try {
    git(dir, 'checkout', '-q', '-B', 'ours', ours);
    git(dir, 'checkout', '-q', '-B', 'theirs', theirs);
    git(dir, 'checkout', '-q', 'ours');
    try {
      gitAs(dir, 'merge', '--no-ff', '-q', 'theirs', '-m', `mergecheck: merge ${other}`);
    } catch {
      console.log(`FAIL the merge of ${other} conflicted; mergecheck judges clean merges only`);
      process.exit(1);
    }
    const merged = git(dir, 'rev-parse', 'HEAD');
    const problems = judgeMerge(dir, 'ours', 'theirs', merged);
    for (const p of problems) console.log(`FAIL ${p}`);
    if (problems.length > 0) {
      console.log(`${problems.length} problem(s) in the merge of ${other}`);
      process.exit(1);
    }
    const files = [...countsAt(dir, merged).entries()];
    const total = files.reduce((n, [, c]) => n + c, 0);
    console.log(`ok   merge of ${other} kept every assertion (${files.length} harness file(s), ${total} assertion site(s))`);
  } finally {
    cleanup();
  }
}

/** --self-test: prove the judge fails on a dropped assertion and passes an honest merge. */
function doSelfTest() {
  const problems = [];
  const expect = (what, ok, detail) => {
    if (ok) console.log(`PASS ${what} — ${detail}`);
    else {
      problems.push(what);
      console.log(`FAIL ${what} — ${detail}`);
    }
  };

  expect('the assertion counter is not blind', assertionsIn('check("a", 1 === 1);\n  check("b", true);') === 2, 'counted 2 of 2');
  expect('the counter ignores prose', assertionsIn('// check( this is a comment\nconst x = 1;') === 0, 'counted 0 in a comment');

  const declared = readsDeclared("reads: ['src/sim/simLoop.ts', 'src/render/gpu/']");
  expect('reads: declarations are parsed', declared.length === 2, `read ${declared.join(', ')}`);

  const base = git(ROOT, 'rev-parse', 'HEAD');
  const suite = 'scripts/probecheck.ts';
  const { dir, cleanup } = scratch(ROOT, 'selftest');
  try {
    // A common base that already holds the suite: three assertions. Both sides then branch from it, so
    // the merge is a genuine three-way merge of an existing file rather than an add/add conflict.
    git(dir, 'checkout', '-q', '-B', 'base', base);
    writeFileSync(join(dir, suite), 'check("a", true);\ncheck("b", true);\ncheck("c", true);\n', 'utf8');
    const common = commit(dir, 'base: three assertions');

    // Ours: unchanged (so the merge takes theirs' addition, or discards it when ours wins outright).
    git(dir, 'checkout', '-q', '-B', 'ours', common);
    // Theirs: a fourth assertion added on top of the common base.
    git(dir, 'checkout', '-q', '-B', 'theirs', common);
    writeFileSync(join(dir, suite), 'check("a", true);\ncheck("b", true);\ncheck("c", true);\ncheck("d", true);\n', 'utf8');
    commit(dir, 'theirs: four assertions');

    // A merge that lets OUR side win the file outright, silently discarding `d`.
    git(dir, 'checkout', '-q', '-B', 'dropped', common);
    gitAs(dir, 'merge', '-q', '--no-ff', '-s', 'ours', 'theirs', '-m', 'mergecheck: a merge that drops theirs');
    const dropped = git(dir, 'rev-parse', 'HEAD');
    const droppedProblems = judgeMerge(dir, `${dropped}^1`, 'theirs', dropped);
    expect('the judge fails a merge that drops an assertion', droppedProblems.length > 0, droppedProblems[0] ?? 'no problem reported');

    // The honest merge: git's three-way merge keeps all four.
    git(dir, 'checkout', '-q', '-B', 'honest', common);
    gitAs(dir, 'merge', '-q', '--no-ff', 'theirs', '-m', 'mergecheck: an honest merge');
    const honest = git(dir, 'rev-parse', 'HEAD');
    const honestProblems = judgeMerge(dir, `${honest}^1`, 'theirs', honest);
    expect('the judge passes an honest merge', honestProblems.length === 0, honestProblems[0] ?? 'kept every assertion');

    // An assertion sheet that vanished in a merge with no deletion recorded for it: our side deleted it,
    // their side still had it, and the merge takes ours whole — so the tree loses four assertions while
    // the merge commit's own diff shows nothing.
    git(dir, 'checkout', '-q', '-B', 'gone', common);
    git(dir, 'rm', '-q', suite);
    const goneSide = commit(dir, 'ours: remove the suite outright');
    gitAs(dir, 'merge', '-q', '--no-ff', '-s', 'ours', 'theirs', '-m', 'mergecheck: a merge that loses a sheet');
    const vanished = git(dir, 'rev-parse', 'HEAD');
    const vanishedProblems = judgeMerge(dir, `${vanished}^1`, 'theirs', vanished);
    expect('the judge notices an assertion sheet that vanished', vanishedProblems.length > 0, vanishedProblems[0] ?? 'no problem reported');
    void goneSide;
  } finally {
    cleanup();
  }

  if (problems.length > 0) {
    console.log(`${problems.length} self-test(s) failed`);
    process.exit(1);
  }
  console.log('ok   mergecheck proved itself: it fails on a dropped assertion and passes an honest merge');
}

/** --stale-test: prove the freshness half — a source change under an unrefreshed harness is caught. */
function doStaleTest() {
  const problems = [];
  const expect = (what, ok, detail) => {
    if (ok) console.log(`PASS ${what} — ${detail}`);
    else {
      problems.push(what);
      console.log(`FAIL ${what} — ${detail}`);
    }
  };

  const { dir, cleanup } = scratch(ROOT, 'staletest');
  try {
    // A harness that reads one source file, and a lock cut from it. Both are committed, because the lock
    // is built from TRACKED files (a working-tree draft is not what a merge judge should read).
    const harness = 'scripts/stalecheck.ts';
    const target = 'src/staleProbe.ts';
    writeFileSync(join(dir, target), 'export const value = 1;\n', 'utf8');
    writeFileSync(join(dir, harness), "reads: ['src/staleProbe.ts']\ncheck('a', true);\n", 'utf8');
    commit(dir, 'staletest: a harness and its source');
    const before = buildLock(dir);
    expect('the lock records the harness and what it reads', !!before[harness] && before[harness].reads.includes(target), `lock has ${Object.keys(before).length} entry(ies)`);

    // The source moves; the harness does not. That is exactly the historical failure.
    writeFileSync(join(dir, target), 'export const value = 2;\n', 'utf8');
    commit(dir, 'staletest: move the source, leave the harness');
    BASE = 'HEAD';
    const staleAfter = freshness(dir, before);
    expect(
      'a source change under an unrefreshed harness is caught',
      staleAfter.some((s) => s.includes(harness)),
      staleAfter[0] ?? 'no staleness reported',
    );

    // Refreshing the lock is what clears it, which is the documented remedy.
    const refreshed = buildLock(dir);
    const staleAfterRefresh = freshness(dir, refreshed);
    expect('refreshing the lock clears the finding', staleAfterRefresh.length === 0, staleAfterRefresh[0] ?? 'clean');

    // A harness that itself changed is treated as re-run, so a legitimate paired edit does not block a merge.
    writeFileSync(join(dir, harness), "// reads: ['src/staleProbe.ts']\nreads: ['src/staleProbe.ts']\ncheck('a', true);\ncheck('b', true);\n", 'utf8');
    const staleAfterHarnessEdit = freshness(dir, refreshed);
    expect('a harness that changed with its source is not stale', staleAfterHarnessEdit.length === 0, staleAfterHarnessEdit[0] ?? 'clean');
  } finally {
    cleanup();
  }

  if (problems.length > 0) {
    console.log(`${problems.length} stale-test(s) failed`);
    process.exit(1);
  }
  console.log('ok   mergecheck freshness proved: it catches source that moved under a harness, and clears on refresh');
}

const args = process.argv.slice(2);
if (args.includes('--baseline')) doBaseline();
else if (args.includes('--check')) doCheck();
else if (args.includes('--self-test')) doSelfTest();
else if (args.includes('--stale-test')) doStaleTest();
else if (args.includes('--merge')) {
  const other = args[args.indexOf('--merge') + 1];
  if (!other) {
    console.log('FAIL --merge needs the branch or ref to merge');
    process.exit(2);
  }
  doMerge(other);
} else {
  console.log('usage: node scripts/mergecheck.mjs --baseline | --check | --merge <ref> | --self-test');
  process.exit(2);
}
