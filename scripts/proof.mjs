// Asks of a change what a player would: does each new thing really happen, is it seen, is it heard, and does a check meet it?
/**
 * `npm run proof`: what this branch adds since main. `npm run proof <from> <to>`: between two commits. `bad` among them: only the faults.
 * Follows each new happening (an event), each new row of content and each new fact kept about the world (a field in src/types)
 * to the code that makes it, shows it, sounds it and checks it. Lines marked !! are to be put right, or answered for in the report.
 */
import { existsSync, readFileSync } from 'node:fs';
import { git, partOf, uses } from './codeLines.mjs';

const [from, to] = process.argv.slice(2).filter((a) => a !== 'bad');
const onlyBad = process.argv.includes('bad');
const base = from ?? git('merge-base', 'origin/main', 'HEAD').trim();
const at = (rev, file) => { try { return git('show', `${rev}:${file}`); } catch { return ''; } };
const now = (file) => (to ? at(to, file) : existsSync(file) ? readFileSync(file, 'utf8') : '');
const span = to ? [base, to] : [base];
const changed = [
  ...git('diff', '--name-only', '--diff-filter=AMR', ...span, '--', 'src', 'scripts').split('\n'),
  ...(to ? [] : git('ls-files', '-o', '--exclude-standard', 'src', 'scripts').split('\n')),
].filter((f) => f.endsWith('.ts'));

/** `name: ` keys two spaces in, each with the table it stands in. */
function rows(text) {
  const found = new Map();
  let table = '';
  for (const l of text.split('\n')) {
    const t = /^(?:export )?const (\w+)[^=]*= *(?:\w+\()?[{[]/.exec(l);
    if (t) table = t[1];
    const r = /^ {2}(?:'([\w-]+)'|([a-z]\w*)): *[{[]/.exec(l) ?? /^ {2}\{ *id: '([\w-]+)'/.exec(l);
    if (r) found.set(r[1] ?? r[2], table);
  }
  return found;
}
const EVENT = /\| \{ type: '(\w+)'/g;
const FIELD = /^\s+(?:readonly )?([a-z]\w*)\??: /gm;
const all = (text, re) => new Set([...text.matchAll(re)].map((m) => m[1]));
const fresh = (file, of) => { const old = of(at(base, file)); return [...of(now(file)).keys()].filter((k) => !old.has(k)); };

const events = fresh('src/types/events.ts', (t) => new Map([...all(t, EVENT)].map((e) => [e, 1])));
const typed = changed.filter((f) => f.startsWith('src/types/'));
const oldFields = all(git('grep', '-hE', '^\\s+(readonly )?[a-z][A-Za-z0-9]*\\??: ', base, '--', 'src/types'), FIELD);
const fields = [...new Set(typed.flatMap((f) => [...all(now(f), FIELD)]))].filter((f) => !oldFields.has(f));
const content = changed.filter((f) => f.startsWith('src/content/'));
const oldRows = (file) => rows(at(base, file));

const count = (u, part) => (u[part] ?? []).length;
const where = (u, part) => [...new Set((u[part] ?? []).map((h) => h[0].split('/').pop().replace('.ts', '')))].slice(0, 2).join(', ') || 'no';
let bad = 0;
const say = (faults, line) => {
  if (faults.length) bad++;
  if (faults.length || !onlyBad) console.log(`${faults.length ? '!! ' : 'ok '}${line}${faults.length ? `   <- ${faults.join('; ')}` : ''}`);
};

for (const e of events) {
  const u = uses(e, to);
  const made = (u.done ?? []).filter((h) => h[2].includes(`type: '${e}'`));
  const faults = [];
  if (!made.length) faults.push('never happens');
  if (!count(u, 'seen')) faults.push('nothing shows it');
  if (!count(u, 'heard')) faults.push('nothing sounds it');
  if (!count(u, 'checked')) faults.push('no check meets it');
  say(faults, `happening ${e}: made by ${where({ done: made }, 'done')}, seen in ${where(u, 'seen')}, heard in ${where(u, 'heard')}, checked by ${where(u, 'checked')}`);
}

for (const f of fields) {
  const u = uses(f, to);
  const set = [...(u.done ?? []), ...(u.data ?? []), ...(u.seen ?? []), ...(u.heard ?? [])];
  const reads = set.filter((h) => !new RegExp(`^'?${f}'?: |[{,] *${f}: `).test(h[2]) || h[2].includes(`.${f}`));
  const faults = [];
  if (!set.length && !count(u, 'said')) faults.push('nothing uses it');
  else if (!reads.length && count(u, 'said')) faults.push('only talk or windows use it');
  else if (!reads.length) faults.push('set, but nothing reads it');
  if (faults.length) say(faults, `fact ${f}: ${where(u, 'types')}`);
}

const things = { look: 0, sound: 0, check: 0 };
for (const f of changed) {
  const part = partOf(f);
  if (part === 'seen') things.look++;
  if (part === 'heard') things.sound++;
  if (part === 'checked') things.check++;
}
const newRows = content.filter((f) => partOf(f) === 'data').flatMap((f) => { const old = oldRows(f); return [...rows(now(f))].filter(([k]) => !old.has(k)).map(([k, t]) => [k, t, f]); });
const byTable = new Map();
for (const [k, t] of newRows) byTable.set(t, [...(byTable.get(t) ?? []), k]);
for (const [t, ks] of byTable) {
  const unmet = ks.filter((k) => !count(uses(k, to), 'checked'));
  const faults = [];
  if (!things.look && !things.sound) faults.push('no new look or sound comes with it');
  if (unmet.length === ks.length && !things.check) faults.push('no check meets any of it');
  say(faults, `${ks.length} new in ${t}: ${ks.slice(0, 8).join(', ')}${ks.length > 8 ? ' ...' : ''}`);
}

const nothing = !events.length && !fields.length && !newRows.length;
if (nothing && !onlyBad) console.log('nothing new for a player to meet: no happening, fact or content row');
else if (!nothing) console.log(`new: ${events.length} happenings, ${fields.length} facts, ${newRows.length} content rows; files touched: ${things.look} looks, ${things.sound} sounds, ${things.check} checks. ${bad ? `${bad} to put right or answer for` : 'all of it is made, shown, sounded and checked'}`);
if (onlyBad) process.exit(bad ? 1 : 0);
