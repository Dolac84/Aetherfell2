// Leaves out of a bundled check the content tables nothing in it can reach, so a change to them alone does not run it again
/**
 * Every bundle holds the whole CONTENT object, so a table only the renderer reads would look like part of a village's
 * check. A row of CONTENT goes when its name is written nowhere else in the bundle, then every module of src/content
 * that holds only declarations, none of them named by what is left. What is run is what was fingerprinted: anything
 * wrongly left out fails loudly by name. The nightly run uses the whole bundles.
 */
import { readFileSync } from 'node:fs';

const HEAD = /^\/\/ (?:\.\.\/)*((?:src|scripts|node_modules)\/\S+)$/;
const DECLARES = /^(?:var|let|const|function\*?|class|async function\*?) ([\w$]+)/;
const seen = new Map();

/** Whether a module gives `name` (which the bundle may have numbered) to others; what it keeps to itself no other can mean. */
const given = new Map();
function gives(path, name) {
  let g = given.get(path);
  if (!g) {
    const src = readFileSync(path, 'utf8');
    const names = new Set([...src.matchAll(/^export (?:const|let|var|function\*?|class|async function\*?) ([\w$]+)/gm)].map((m) => m[1]));
    given.set(path, (g = { all: /^export (?:\{|\*|default)/m.test(src), names }));
  }
  return g.all || g.names.has(name) || g.names.has(name.replace(/\d+$/, ''));
}

/** What a module's text names, declares, and whether it does nothing but declare. */
function study(text) {
  let s = seen.get(text);
  if (!s) {
    const rows = text.split('\n').filter((l) => !l.startsWith('// '));
    const words = new Map(); // `name` as something of its own, `.name` as a field, a key or anything else
    for (const m of rows.join('\n').matchAll(/(case |\.\.\.|\.)?([A-Za-z_$][\w$]*)(:?)/g)) {
      const w = m[1] === '.' || (m[3] && m[1] !== 'case ') ? `.${m[2]}` : m[2];
      words.set(w, (words.get(w) ?? 0) + 1);
    }
    const outer = rows.filter((l) => /^[^\s}\])]/.test(l));
    const names = outer.map((l) => DECLARES.exec(l)?.[1]);
    // `var a, b;` names more than its first
    seen.set(text, (s = { words, names, plain: names.every(Boolean) && !outer.some((l) => /^(var|let|const) [\w$]+,/.test(l)) }));
  }
  return s;
}

export function prune(code) {
  const mods = [{ path: '', lines: [] }];
  for (const l of code.split('\n')) {
    const m = HEAD.exec(l);
    if (m) mods.push({ path: m[1], lines: [] });
    mods.at(-1).lines.push(l);
  }
  const index = mods.find((m) => m.path === 'src/content/index.ts');
  const at = index?.lines.findIndex((l) => /^var CONTENT\d* = \{$/.test(l)) ?? -1;
  if (at < 0) return code;
  const name = /CONTENT\d*/.exec(index.lines[at])[0];
  // Gone through whole, any row could be read under a name made up as it runs.
  if (new RegExp(`\\b(?:${name}|content)\\[|\\b(?:keys|values|entries|assign)\\((?:${name}|content)\\)|\\.\\.\\.(?:${name}|content)\\b(?!\\.)|\\bin (?:${name}|content)\\)`).test(code)) return code;

  const counts = new Map();
  const count = (m, by) => { for (const [w, n] of study(m.lines.join('\n')).words) counts.set(w, (counts.get(w) ?? 0) + by * n); };
  for (const m of mods) count(m, 1);
  count(index, -1);
  const end = index.lines.indexOf('};', at);
  index.lines = index.lines.filter((l, i) => {
    const row = i > at && i < end && /^ {2}([\w$]+)(?:: [\w$]+)?,?$/.exec(l)?.[1];
    if (!row || counts.get(row) || counts.get(`.${row}`)) return true;
    return index.lines.some((x, j) => j !== i && new RegExp(`\\b${row}\\b`).test(x));
  });
  count(index, 1);

  let kept = mods;
  for (let went = true; went;) {
    went = false;
    kept = kept.filter((m) => {
      if (!m.path.startsWith('src/content/') || m === index) return true;
      const { words, names, plain } = study(m.lines.join('\n'));
      if (!plain || names.some((n) => gives(m.path, n) && counts.get(n) !== words.get(n))) return true;
      count(m, -1);
      went = true;
      return false;
    });
  }
  return kept.map((m) => m.lines.join('\n')).join('\n');
}
