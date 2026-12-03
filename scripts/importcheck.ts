// importcheck — module hygiene: no relative import points at a file that is not there, the entry point the
// page names exists, the module graph from it reaches only real files, and no specifier resolves outside
// the repository. A drifted import is the defect tsc cannot always see: a re-export of a moved file, or a
// path that resolves on Windows and not on a case-sensitive CI runner.
//
// HOW A GUARD IS PROVED. Each guard runs over a FILE SET. The injection adds one synthetic file to that set
// — one whose import is dead, or climbs out of the tree — and the assertion must then report it. A guard
// that cannot find a planted defect inside its own input is not reading its input.
//
// Reads: src/**, scripts/**, index.html
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { finish, runKnown, runTrials, type KnownDefect, type Trial } from './checkKit';

/** Every source file under `dir`, skipping heavy trees and this suite. */
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'dist') continue;
    const p = join(dir, name).replace(/\\/g, '/');
    if (statSync(p).isDirectory()) walk(p, out);
    // A `.d.ts` is a type declaration for something else (a bundler query module, a worker import); nothing
    // imports it, so it is not part of the module graph to be reached.
    else if (/\.(ts|tsx|mjs|js)$/.test(name) && !name.endsWith('.d.ts') && p !== 'scripts/importcheck.ts') out.push(p);
  }
  return out;
}

const FILES = [...walk('src'), ...walk('scripts')];

/** A file set: real paths mapped to their text, plus any synthetic ones a trial injects. */
type Tree = Map<string, string>;

/** The real tree, read once. */
const REAL: Tree = new Map(FILES.map((f) => [f, readFileSync(f, 'utf8')]));

/** Every relative import specifier in a file's text. */
function importsOf(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
    const spec = m[1];
    if (spec?.startsWith('.')) out.push(spec);
  }
  return out;
}

/** Resolves a relative specifier against a file set, or null when nothing matches. */
function resolve(from: string, spec: string, tree: Tree): string | null {
  // A bundler query (`?worker&inline`, `?raw`, `?url`) is not part of the path: Vite reads the file and wraps it.
  const bare = spec.split('?')[0] ?? spec;
  const base = normalize(join(dirname(from), bare)).replace(/\\/g, '/');
  for (const t of [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, `${base}.js`, `${base}/index.ts`, `${base}/index.mjs`]) {
    if (tree.has(t)) return t;
  }
  return null;
}

/** Relative imports in `tree` that resolve to nothing. */
function deadImports(tree: Tree): string[] {
  const out: string[] = [];
  for (const [f, text] of tree) for (const spec of importsOf(text)) if (resolve(f, spec, tree) === null) out.push(`${f} → ${spec}`);
  return out;
}

/** Specifiers in `tree` that resolve outside the repository root. */
function escapingImports(tree: Tree): string[] {
  const root = normalize(process.cwd()).replace(/\\/g, '/');
  const out: string[] = [];
  for (const [f, text] of tree) {
    for (const spec of importsOf(text)) {
      const base = normalize(join(dirname(f), spec)).replace(/\\/g, '/');
      if (!base.startsWith(root) && base.includes('..')) out.push(`${f} → ${spec}`);
    }
  }
  return out;
}

/** Every module reachable from an entry point, following relative imports through `tree`. */
function reachable(entry: string, tree: Tree): Set<string> {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length > 0) {
    const f = stack.pop() as string;
    if (seen.has(f) || !tree.has(f)) continue;
    seen.add(f);
    for (const spec of importsOf(tree.get(f) ?? '')) {
      const to = resolve(f, spec, tree);
      if (to) stack.push(to);
    }
  }
  return seen;
}

/** The real tree plus one synthetic file. */
function withExtra(path: string, text: string): Tree {
  const t: Tree = new Map(REAL);
  t.set(path, text);
  return t;
}

const trials: Trial<unknown>[] = [
  // 1. Every relative import resolves. The injection adds a file whose import points nowhere.
  {
    name: 'every relative import resolves to a real file',
    reads: ['src/', 'scripts/'],
    good: () => ({ plant: false }),
    broken: () => ({ plant: true }),
    test: (f) => {
      const { plant } = f as { plant: boolean };
      const tree = plant ? withExtra('src/_planted.ts', "import { x } from './noSuchModuleAtAll';") : REAL;
      const dead = deadImports(tree);
      return dead.length === 0 ? true : `${dead.length} import(s) point at nothing, first: ${dead[0]}`;
    },
  },

  // 2. The entry point the page names exists.
  {
    name: 'the entry point index.html names exists',
    reads: ['index.html'],
    good: () => ({ expect: 'src/main.ts' }),
    broken: () => ({ expect: 'src/noSuchMain.ts' }),
    test: (f) => {
      const { expect } = f as { expect: string };
      const m = readFileSync('index.html', 'utf8').match(/<script[^>]*src=["']([^"']+)["']/);
      if (!m) return 'index.html names no module script at all';
      const named = (m[1] ?? '').replace(/^\//, '');
      if (!existsSync(named)) return `index.html names ${named}, which does not exist`;
      return named === expect ? true : `index.html names ${named}, not ${expect}`;
    },
  },

  // 3. The graph from the entry point reaches only real files. The injection adds a file the walk will
  //    follow into a missing module, so the dead edge must show up in the walked set.
  {
    name: 'the module graph from the entry point reaches only real files',
    reads: ['src/main.ts', 'src/'],
    good: () => ({ plant: false }),
    broken: () => ({ plant: true }),
    test: (f) => {
      const { plant } = f as { plant: boolean };
      // The planted module is imported BY main.ts, so the walk reaches it and its dead import is in scope.
      const tree = plant
        ? withExtra('src/_planted.ts', "import { y } from './missingAlso';")
        : REAL;
      if (plant) tree.set('src/main.ts', `import './_planted';\n${tree.get('src/main.ts') ?? ''}`);
      if (!tree.has('src/main.ts')) return 'the walk has no entry point to start from';
      const seen = reachable('src/main.ts', tree);
      if (seen.size < 50) return `the walk reached only ${seen.size} module(s), so the graph was not followed`;
      const dead = [...seen].filter((p) => importsOf(tree.get(p) ?? '').some((s) => resolve(p, s, tree) === null));
      return dead.length === 0 ? true : `${dead.length} reached module(s) import something missing, first: ${dead[0]}`;
    },
  },

  // 4. Every src module is reachable from the entry point. The injection plants an unreachable module and
  //    a main.ts that does not import it, so the orphan must be reported.
  {
    name: 'every src module is reachable from the entry point',
    reads: ['src/main.ts', 'src/'],
    good: () => ({ plant: false }),
    broken: () => ({ plant: true }),
    test: (f) => {
      const { plant } = f as { plant: boolean };
      const tree = plant ? withExtra('src/_orphan.ts', 'export const orphan = 1;') : REAL;
      const seen = reachable('src/main.ts', tree);
      const srcFiles = [...tree.keys()].filter((p) => p.startsWith('src/'));
      const orphans = srcFiles.filter((p) => !seen.has(p));
      return orphans.length === 0 ? true : `${orphans.length} src module(s) are unreachable from main.ts, first: ${orphans[0]}`;
    },
  },

  // 5. No import resolves outside the repository. The injection plants a file that climbs out of the tree.
  {
    name: 'no import resolves outside the repository',
    reads: ['src/', 'scripts/'],
    good: () => ({ plant: false }),
    broken: () => ({ plant: true }),
    test: (f) => {
      const { plant } = f as { plant: boolean };
      const tree = plant ? withExtra('src/_escape.ts', "import { z } from '../../../../../../etc/passwd';") : REAL;
      const bad = escapingImports(tree);
      return bad.length === 0 ? true : `${bad.length} file(s) import from outside the tree, first: ${bad[0]}`;
    },
  },
];

const failed = runTrials('importcheck', trials);
const known: KnownDefect[] = [
  // Audit finding #1: docs/CODE-MAP.md is truncated (it ends mid-`src/`, with no `scripts/` section), so
  // `node scripts/codemap.mjs --check` exits 1 — and .github/workflows/check.yml runs exactly that, so CI
  // on main is red for this reason and no other. Not fixed here: the harness reports it, the product fix is
  // `npm run codemap`, and that is the owner's call.
  {
    name: 'docs/CODE-MAP.md is stale against the tree',
    where: 'docs/CODE-MAP.md — `node scripts/codemap.mjs --check` exits 1: the map is missing 421 lines of entries it should carry',
    reads: ['docs/CODE-MAP.md', 'scripts/codemap.mjs'],
    probe: () => {
      // The map's own rule is that every non-barrel source file has a line. Judge it by that rule: a file
      // the tree has but the map does not list is missing from the map. This is the cause, not a line count.
      const map = readFileSync('docs/CODE-MAP.md', 'utf8');
      const listed = new Set<string>();
      for (const m of map.matchAll(/^- `([^`]+)`/gm)) listed.add(m[1] ?? '');
      const section = new Map<string, string>();
      let dir = '';
      for (const line of map.split('\n')) {
        const h = line.match(/^## (.+\/)\s*$/);
        if (h) dir = h[1] ?? '';
        const e = line.match(/^- `([^`]+)`/);
        if (e && dir) section.set(`${dir}${e[1]}`, dir);
      }
      const missing = FILES.filter((p) => p.startsWith('src/') && !section.has(p));
      if (missing.length === 0) return true;
      return `${missing.length} source file(s) the tree has are not listed in the map, first: ${missing[0]}`;
    },
  },
];
const stale = runKnown('importcheck', known);
finish('importcheck');
if (failed + stale > 0) process.exit(1);
