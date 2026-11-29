// Writes docs/CODE-MAP.md (git-ignored, never committed): every code file, its line count and purpose,
// the purpose being the file's first comment line. Made at session start and by `npm run check`.
// Run: `npm run codemap` (`--big` also lists files over 300 lines).
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const MAP = 'docs/CODE-MAP.md';
const ROOTS = ['scripts', 'src'];
const EXT = /\.(ts|tsx|mjs|js)$/;
const HEAD = `# Code map (file -> purpose, line count)

Made by \`npm run codemap\` from each file's first comment line; git-ignored, so never edit or commit it.
Grep it (\`grep -i <word> docs/CODE-MAP.md\`), then open only the file you need.
`;

function walk(dir, out) {
  for (const f of readdirSync(dir).sort()) {
    const p = join(dir, f).replace(/\\/g, '/');
    if (statSync(p).isDirectory()) walk(p, out);
    else if (EXT.test(f)) out.push(p);
  }
  return out;
}

function purpose(text) {
  for (const raw of text.split('\n').slice(0, 15)) {
    const t = raw.trim();
    const l = t.replace(/^(\/\/+|\/\*+|\*+)\s?/, '').replace(/\*\/$/, '').trim();
    if (l && (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*'))) return l.slice(0, 110);
  }
  return '(purpose?)';
}

// Pure re-export files are left out of the map (nothing to find there).
const barrel = (t) => t.split('\n').every((l) => !l.trim() || /^export .* from /.test(l.trim()));

const byDir = new Map();
const big = [];
let count = 0;
for (const p of ROOTS.flatMap((r) => walk(r, []))) {
  const t = readFileSync(p, 'utf8');
  if (barrel(t)) continue;
  count++;
  const i = p.lastIndexOf('/');
  const dir = `${p.slice(0, i)}/`;
  const n = t.split('\n').length - (t.endsWith('\n') ? 1 : 0);
  if (n > 300) big.push(`${p} (${n})`);
  if (!byDir.has(dir)) byDir.set(dir, []);
  byDir.get(dir).push(`- \`${p.slice(i + 1)}\` (${n}) ${purpose(t)}`);
}
const out = [HEAD];
for (const d of [...byDir.keys()].sort()) out.push(`## ${d}`, ...byDir.get(d), '');
const next = out.join('\n');
if (!existsSync(MAP) || readFileSync(MAP, 'utf8') !== next) writeFileSync(MAP, next);
console.log(`ok   CODE-MAP (${count} files, ${big.length} over 300 lines)`);
if (process.argv.includes('--big')) console.log(big.join('\n'));
