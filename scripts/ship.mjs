// Ships a thread's work in one go: takes in main, commits, pushes, opens (or finds) the pull request, assigns Sock and turns on auto-merge
/** `npm run ship "<title>" <file with the pull request's text>`. Run the area's check first. Stops at a merge clash, naming the files. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [title, file] = process.argv.slice(2);
if (!title || !file) {
  console.error('usage: npm run ship "<title>" <file with the pull request\'s text: attribution lines, then 2-4 plain lines>');
  process.exit(2);
}
const body = readFileSync(file, 'utf8');
const sh = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const git = (...a) => sh('git', ...a);
const REPO = 'repos/sogmuncher/aetherfell2';
const api = (...a) => sh('gh', 'api', ...a);
const tried = (f) => { try { return f(); } catch (e) { return void console.log(`not done: ${String(e.stderr || e.message).trim().split('\n').at(-1)}`); } };
const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
if (['main', 'HEAD'].includes(branch)) throw new Error(`on ${branch}: make the thread's own branch first`);

git('add', '-A');
if (git('status', '--porcelain')) git('commit', '-qm', `${title}${process.env.TRAILER ? `\n\n${process.env.TRAILER}` : ''}`);
git('fetch', '-q', 'origin', 'main');
try {
  git('merge', '-q', '--no-edit', 'FETCH_HEAD');
} catch {
  console.log(`main clashes in:\n${git('diff', '--name-only', '--diff-filter=U')}\nSettle these, check them, commit, then ship again.`);
  process.exit(1);
}
git('push', '-q', '-u', 'origin', branch);
const open = JSON.parse(api(`${REPO}/pulls?state=open&head=SogMuncher:${branch}`))[0];
const pr = open ?? JSON.parse(api(`${REPO}/pulls`, '-f', `title=${title}`, '-f', `head=${branch}`, '-f', 'base=main', '-f', `body=${body}`));
if (open) tried(() => api('-X', 'PATCH', `${REPO}/pulls/${pr.number}`, '-f', `title=${title}`, '-f', `body=${body}`));
tried(() => api(`${REPO}/issues/${pr.number}/assignees`, '-f', 'assignees[]=SogMuncher'));
const merging = tried(() => api('-X', 'PUT', `${REPO}/pulls/${pr.number}/ccr/auto_merge`, '-f', 'merge_method=squash')) !== undefined;
console.log(`${open ? 'updated' : 'opened'} ${pr.html_url}${merging ? ', merges itself when green' : ', auto-merge NOT on'}`);
