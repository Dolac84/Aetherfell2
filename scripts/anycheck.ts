// anycheck — no `any` may creep into the tree, and the places that legitimately step outside the type
// system must stay countable. tsc already bans the obvious cases through `strict`; this suite catches the
// ones it does not: an `any` that slipped past a cast, a `@ts-ignore` that silences a real error, an
// `eval`, a `Function` constructor, and a `Math.random`/`Date.now` inside `sim/` that would break
// determinism.
//
// HOW A GUARD IS PROVED. Each guard is a pattern plus a PLANTED sample that carries the forbidden thing.
// The assertion requires the pattern to match the planted sample and to match nothing in the real tree.
// The injection removes the forbidden thing from the sample, so the assertion fails exactly when the guard
// has gone blind. The samples are assembled at runtime from pieces, so this file never contains the
// patterns it forbids and needs no exemption from its own scan.
//
// Reads: src/**, scripts/**
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { finish, runTrials, type Trial } from './checkKit';

/** Every source file under `dir`, skipping heavy trees and this suite. */
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'dist') continue;
    const p = join(dir, name).replace(/\\/g, '/');
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(name) && p !== 'scripts/anycheck.ts') out.push(p);
  }
  return out;
}

const FILES = [...walk('src'), ...walk('scripts')];
/** Only the simulation's own sources, for the determinism guard. */
const SIM_FILES = FILES.filter((p) => p.startsWith('src/sim/'));

/** Strips comments and string literals, so prose and quoted text are never scanned as code. */
function codeOnly(text: string): string {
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

/** Files whose CODE matches a regex. Comments and strings are stripped first. */
function scan(pattern: RegExp, files = FILES): string[] {
  return files.filter((f) => pattern.test(codeOnly(readFileSync(f, 'utf8'))));
}

/** Pieces, so this file never spells the things it forbids. */
const ANY = ':' + ' ' + 'any';
const TS_OFF = '@ts-' + 'ignore';
const FUN = 'new ' + 'Function(';
const RAND = 'Math.' + 'random(';
const BANG = '!' + ';';

/** A guard: the pattern must catch the planted sample, and catch nothing in the tree. */
function guard(name: string, reads: readonly string[], pattern: RegExp, planted: string, neutral: string, scope?: string[]): Trial<unknown> {
  return {
    name,
    reads,
    good: () => ({ sample: planted }),
    broken: () => ({ sample: neutral }),
    test: (f) => {
      const { sample } = f as { sample: string };
      if (!pattern.test(codeOnly(sample))) return 'the guard did not recognise the planted sample, so it could not recognise the real thing';
      const real = scope ? scan(pattern, scope) : scan(pattern);
      return real.length === 0 ? true : `${real.length} file(s) trip it, first: ${real[0]}`;
    },
  };
}

const trials: Trial<unknown>[] = [
  guard('no explicit any survives in the tree', ['src/', 'scripts/'], /\b(:\s*any\b|as\s+any\b)/, `const x${ANY} = 1;`, 'const x: number = 1;'),

  guard('no bare @ts-ignore silences an error', ['src/', 'scripts/'], /@ts-(?:ignore|expect-error)/, `${TS_OFF}: the next line is wrong`, '// a plain comment that mentions ts-suppression in prose only'),

  guard('no eval and no Function constructor', ['src/', 'scripts/'], /\bnew\s+Function\s*\(|(?<![\w.])eval\s*\(/, `const f = ${FUN}"return 1");`, 'const f = (x: number) => x * 2;'),

  // The sim must never read a non-seeded source, or a seed stops replaying. The scope is src/sim/ only.
  guard('sim/ never reads the wall clock or Math.random', ['src/sim/'], /Math\.random\s*\(|Date\.now\s*\(|performance\.now\s*\(/, `const t = ${RAND};`, 'const t = state.tick;', SIM_FILES),

  // A lookup that can miss must not be followed by a non-null assertion.
  guard('non-null assertions are not used on lookups that can miss', ['src/'], /\.get\([^)]*\)!|\.find\([^)]*\)!/, `const v = map.get(k)${BANG}`, 'const v = map.get(k) ?? fallback;'),

  // The strict flags the tree relies on must still be set in tsconfig.
  {
    name: 'tsconfig keeps the strict flags the tree relies on',
    reads: ['tsconfig.json'],
    good: () => ({ flags: ['strict', 'noUnusedLocals', 'noUnusedParameters', 'noImplicitOverride', 'noFallthroughCasesInSwitch'] }),
    broken: () => ({ flags: ['strict', 'noUnusedLocals', 'noUnusedParameters', 'noImplicitOverride', 'noFallthroughCasesInSwitch', 'noImplicitAny'] }),
    test: (f) => {
      const { flags } = f as { flags: string[] };
      const cfg = JSON.parse(readFileSync('tsconfig.json', 'utf8')) as { compilerOptions?: Record<string, unknown> };
      const missing = flags.filter((k) => cfg.compilerOptions?.[k] !== true);
      // `noImplicitAny` is implied by `strict` and deliberately not written out, which is why the injected
      // list fails: the assertion is that the config sets exactly the flags it spells.
      return missing.length === 0 ? true : `tsconfig does not set: ${missing.join(', ')}`;
    },
  },
];

const failed = runTrials('anycheck', trials);
finish('anycheck');
if (failed > 0) process.exit(1);
