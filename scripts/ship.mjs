// Ships finished work in one go: commits, takes in main, checks it, pushes, opens (or finds) the pull request, assigns Sock and turns on auto-merge
/**
 * `npm run ship <area> "<title>" <file with the pull request's text> [sure]`. Area as for `npm run check` (`all`, `combat`, one check, `none`).
 * Stops at the first trouble and prints only that: clash marks left in, main clashing, a check, art that fails the judge (when art,
 * effects or events changed), or something new that `npm run proof` finds nobody would see, hear or check (`sure`: looked at, right so).
 * Put it right and give the same line again.
 */
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [area, title, file, sure] = process.argv.slice(2);
if (!title || !file) {
  console.error('usage: npm run ship <area> "<title>" <file with the pull request\'s text: 2-4 plain lines, then attribution lines> [sure]');
  process.exit(2);
}
const body = readFileSync(file, 'utf8');
const sh = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const git = (...a) => sh('git', ...a);
const REPO = 'repos/sogmuncher/aetherfell2';
const api = (...a) => sh('gh', 'api', ...a);
const tried = (f) => { try { return f(); } catch (e) { return void console.log(`not done: ${String(e.stderr || e.message).trim().split('\n').at(-1)}`); } };
const stop = (why) => { console.log(`STOPPED, nothing pushed: ${why}`); process.exit(1); };
const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
if (['main', 'HEAD'].includes(branch)) stop(`on ${branch}: make the work's own branch first`);

const marks = (() => { try { return git('grep', '-lE', '^(<<<<<<<|>>>>>>>) ', '--', 'src', 'scripts', 'docs'); } catch { return ''; } })();
if (marks) stop(`clash marks still in\n${marks}`);
git('add', '-A');
if (git('status', '--porcelain')) git('commit', '-qm', `${title}${process.env.TRAILER ? `\n\n${process.env.TRAILER}` : ''}`);
// A clone cut short cannot tell what main took out since, and would bring it back.
if (git('rev-parse', '--is-shallow-repository') === 'true') git('fetch', '-q', '--unshallow', 'origin');
git('fetch', '-q', 'origin', '+main:refs/remotes/origin/main');
try {
  git('merge', '-q', '--no-edit', 'origin/main');
} catch (e) {
  const files = git('diff', '--name-only', '--diff-filter=U');
  stop(files ? `main clashes in\n${files}\nSettle these, then ship again` : String(e.stderr || e.message).trim().slice(-600));
}

/** Runs a command beside the others; its last lines if it fails. */
const go = (name, cmd, ...args) => new Promise((ok) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (out += d));
  p.on('close', (code) => {
    const lines = out.trim().split('\n').filter((l) => !/^ok /.test(l));
    ok(code ? `${name}:\n${lines.slice(-30).map((l) => l.slice(0, 260)).join('\n')}` : '');
  });
});
const touched = git('diff', '--name-only', 'origin/main...HEAD').split('\n');
const art = touched.some((f) => /^src\/(render|audio|content)\/|^src\/types\/(events|art)|^scripts\/sense\//.test(f));
const troubles = await Promise.all([
  area === 'none' ? '' : go('checks', 'npm', 'run', '--silent', 'check', area),
  art ? go('the judge (npm run judge <name>)', 'npm', 'run', '--silent', 'judge') : '',
  sure ? '' : go('npm run proof (`sure` at the end of the line if it is right as it is)', 'node', 'scripts/proof.mjs', 'bad'),
]);
if (troubles.some(Boolean)) stop(troubles.filter(Boolean).join('\n'));

git('-c', 'push.negotiate=true', 'push', '-q', '-u', 'origin', branch);
const open = JSON.parse(api(`${REPO}/pulls?state=open&head=SogMuncher:${branch}`))[0];
const pr = open ?? JSON.parse(api(`${REPO}/pulls`, '-f', `title=${title}`, '-f', `head=${branch}`, '-f', 'base=main', '-f', `body=${body}`));
if (open) tried(() => api('-X', 'PATCH', `${REPO}/pulls/${pr.number}`, '-f', `title=${title}`, '-f', `body=${body}`));
tried(() => api(`${REPO}/issues/${pr.number}/assignees`, '-f', 'assignees[]=SogMuncher'));
const merging = tried(() => api('-X', 'PUT', `${REPO}/pulls/${pr.number}/ccr/auto_merge`, '-f', 'merge_method=squash')) !== undefined;
console.log(`${open ? 'updated' : 'opened'} ${pr.html_url} (${git('diff', '--shortstat', 'origin/main', 'HEAD').trim()})${merging ? ', merges itself when green: npm run why ' + pr.number + ' wait' : ', auto-merge NOT on'}`);
