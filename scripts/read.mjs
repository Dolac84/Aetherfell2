// Prints just the code or the part of a guide you ask for by name, so nobody guesses line ranges or reads whole files
/**
 * `npm run read <what> ...`, any mix, asked for in one go:
 *   Name                 the whole definition of a function, type, const, method or content row
 *   src/a/file.ts        its purpose and what it defines, with lines
 *   src/a/file.ts:40-90  those lines
 *   WORLD                a guide (docs/WORLD.md): its headings
 *   WORLD:river,ford     only the paragraphs of it that mention river or ford
 *   uses:Name            who uses it, by part of the game (done, seen, heard, said, checked)
 *   most:200             most lines for each (90)
 */
import { existsSync } from 'node:fs';
import { define, endOf, escape, linesOf, outline, uses } from './codeLines.mjs';

const args = process.argv.slice(2);
const most = Number(args.find((a) => /^most:\d+$/.test(a))?.slice(5) ?? 90);
const asked = args.filter((a) => !/^most:\d+$/.test(a));
const WIDE = 210;
const cut = (s, w = WIDE) => (s.length > w ? `${s.slice(0, w)}…` : s);
if (!asked.length) {
  console.error('usage: npm run read <Name | file | file:from-to | GUIDE | GUIDE:word,word> ... uses:Name most:lines');
  process.exit(2);
}

function show(file, from, to) {
  const L = linesOf(file);
  console.log(`== ${file}:${from + 1}-${to + 1}`);
  console.log(L.slice(from, Math.min(to + 1, from + most)).map((s) => cut(s)).join('\n'));
  if (to + 1 > from + most) console.log(`... ${to + 1 - from - most} more lines (most:${to + 1 - from})`);
}

function definition(name) {
  const { best, others } = define(name);
  if (!best.length) return void console.log(`== ${name}: not defined anywhere`);
  for (const [file, i] of best.slice(0, 4)) {
    const L = linesOf(file);
    let s = i;
    while (s && /^\s*(\*|\/\*\*|\/\/)/.test(L[s - 1])) s--;
    show(file, s, endOf(L, i));
  }
  for (const [file, i] of [...best.slice(4), ...others].slice(0, 8)) console.log(`also ${file}:${i + 1}: ${linesOf(file)[i].trim().slice(0, 100)}`);
}

function whoUses(name) {
  const parts = uses(name);
  console.log(`== ${name}`);
  for (const [part, hits] of Object.entries(parts)) {
    const by = new Map();
    for (const h of hits) by.set(h[0], [...(by.get(h[0]) ?? []), h]);
    console.log(`${part} (${hits.length}):`);
    for (const [f, v] of [...by].slice(0, 12)) console.log(`  ${f}:${v.slice(0, 5).map((h) => h[1]).join(',')}  ${v.at(-1)[2].slice(0, 100)}`);
    if (by.size > 12) console.log(`  and ${by.size - 12} more files`);
  }
}

/** Paragraphs and list items of a guide that hold any of the words, each under its heading. */
function guide(file, words) {
  const L = linesOf(file);
  if (!words) return void console.log([`== ${file} (${Math.round(L.join('\n').length / 1000)}k characters; ask for ${file.slice(5, -3)}:word)`, ...L.flatMap((s, i) => (/^#/.test(s) ? [`${i + 1}: ${s}`] : []))].join('\n'));
  const hit = new RegExp(words.split(',').map((w) => escape(w.trim())).join('|'), 'i');
  const blocks = [];
  let head = '';
  for (const s of L) {
    if (/^#/.test(s)) { head = s; blocks.push({ head, text: '' }); continue; }
    if (!s.trim() || /^\s*([-*|]|\d+\.) /.test(s) || !blocks.length) blocks.push({ head, text: s });
    else blocks.at(-1).text += `\n${s}`;
  }
  const found = blocks.filter((b) => hit.test(b.text));
  console.log(`== ${file}: ${found.length} parts mention ${words}`);
  let last = null;
  let left = most * 100;
  for (const b of found) {
    if (left <= 0) { console.log('... more: narrow the words, or most:200'); break; }
    if (b.head !== last) console.log(b.head);
    last = b.head;
    // A very long part: only its sentences around the word.
    const text = b.text.length < 1200 ? b.text : `${b.text.slice(0, 90)}… ${b.text.slice(90).split(/(?<=[.;:]) /).filter((t, i, all) => hit.test(t) || hit.test(all[i - 1] ?? '')).join(' ')}`;
    console.log(cut(text, 2400));
    left -= text.length;
  }
}

for (const a of asked) {
  const [, file, from, to] = /^(.+?):(\d+)-(\d+)$/.exec(a) ?? [];
  const [name, words] = a.split(/:(.*)/s);
  const doc = `docs/${name.replace(/^docs\/|\.md$/g, '')}.md`;
  if (a.startsWith('uses:')) whoUses(a.slice(5));
  else if (file && existsSync(file)) show(file, Number(from) - 1, Math.min(linesOf(file).length, Number(to)) - 1);
  else if (existsSync(doc)) guide(doc, words);
  else if (a.includes('/') && existsSync(a)) console.log([`== ${a} (${linesOf(a).length} lines) ${cut(linesOf(a)[0])}`, ...outline(a)].join('\n'));
  else definition(a);
}
