// Finds definitions, users and doc parts by name, for read.mjs and proof.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

export const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const cache = new Map();
export function linesOf(file) {
  if (!cache.has(file)) cache.set(file, readFileSync(file, 'utf8').split('\n'));
  return cache.get(file);
}
export const files = () => git('ls-files', '-co', '--exclude-standard', 'src', 'scripts').split('\n').filter((f) => /\.(ts|mjs)$/.test(f) && existsSync(f));

const DECL = /^(\s*)(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|const|let|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/;
const MEMBER = /^(\s+)(?:(?:private|public|protected|static|readonly|override|async|get|set)\s+)*\*?([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\(.*[{,(]\s*$/;
const WORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'super']);
const indent = (s) => s.length - s.trimStart().length;
export const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The last line of the definition starting at line `i`. */
export function endOf(L, i) {
  const n = indent(L[i]);
  const bare = L[i].replace(/\/\/.*$|'[^']*'|"[^"]*"|`[^`]*`/g, '');
  const open = (bare.match(/[([{]/g)?.length ?? 0) - (bare.match(/[)\]}]/g)?.length ?? 0);
  if (open <= 0 && /[;,}]\s*$/.test(bare)) return i;
  for (let j = i + 1; j < Math.min(L.length, i + 1500); j++) {
    if (!L[j].trim()) continue;
    if (indent(L[j]) <= n && /^\s*[)\]}`]/.test(L[j]) && !/[{(\[]\s*$/.test(L[j])) return j;
    if (open <= 0 && indent(L[j]) <= n) return j - 1;
    if (open <= 0 && L[j].trimEnd().endsWith(';')) return j;
  }
  return i;
}

/** Where `name` is defined: whole declarations first, then methods, then rows of content tables. */
export function define(name) {
  const [top, member, row] = [[], [], []];
  const q = escape(name);
  const isRow = new RegExp(`^\\s+(?:'${q}'|${q}): *[{(\\[]|^\\s*\\{? *id: '${q}'`);
  for (const file of files()) {
    if (!readFileSync(file, 'utf8').includes(name)) continue;
    linesOf(file).forEach((s, i) => {
      if (!s.includes(name)) return;
      const d = DECL.exec(s);
      const m = MEMBER.exec(s);
      if (d?.[2] === name && !d[1]) top.push([file, i]);
      else if (m?.[2] === name && !WORDS.has(name) && m[1].length <= 4) member.push([file, i]);
      else if (file.startsWith('src/content') && isRow.test(s) && indent(s) <= 6) row.push([file, i]);
    });
  }
  const best = top.length ? top : member.length ? member : row;
  best.sort((a, b) => Number(a[0].startsWith('scripts')) - Number(b[0].startsWith('scripts')));
  return { best, others: [...top, ...member, ...row].filter((h) => !best.includes(h)) };
}

/** What a file holds: each definition's line. */
export function outline(file) {
  return linesOf(file).flatMap((s, i) => {
    const d = DECL.exec(s);
    const m = MEMBER.exec(s);
    const row = file.startsWith('src/content') && /^ {2}'?[\w$-]+'?: [{(\[\w]/.test(s);
    return (d && !d[1]) || (m && m[1].length === 2 && !WORDS.has(m[2])) || row ? [`${i + 1}: ${s.trim().slice(0, 110)}`] : [];
  });
}

/** What part of the game a file is, as a player would put it: what the world does, shows, sounds like, says. */
export function partOf(file) {
  if (/^scripts\/\w*Smoke\.ts$/.test(file)) return 'checked';
  if (file.startsWith('scripts/')) return 'tools';
  if (file.startsWith('src/audio/')) return 'heard';
  if (/^src\/render\/ui\/|^src\/sim\/(social|rpg)\/\w*([tT]alk|[bB]ark|[sS]aid|[sS]peech)|^src\/content\/(barks|tales|topics|talk)/.test(file)) return 'said';
  if (/^src\/render\/|^src\/content\/(effects|looks|spriteLooks|particles|shapes|props|bodyPlans|figure|hairStyles|postures|motion|palettes|\w*Art)/.test(file)) return 'seen';
  if (file.startsWith('src/content/')) return 'data';
  if (file.startsWith('src/types/')) return 'types';
  return 'done';
}

/** Lines that name `word`, by part of the game: { done: [[file, line, text]..], .. } */
export function uses(word, base) {
  let out = '';
  try { out = git('grep', '-n', '-w', '-F', ...(base ? [] : ['--untracked']), word, ...(base ? [base] : []), '--', 'src', 'scripts'); } catch { /* nowhere */ }
  const parts = {};
  for (const l of out.split('\n')) {
    const m = /^([^:]+):(\d+):(.*)$/.exec(base ? l.slice(base.length + 1) : l);
    if (m) (parts[partOf(m[1])] ??= []).push([m[1], Number(m[2]), m[3].trim()]);
  }
  return parts;
}
