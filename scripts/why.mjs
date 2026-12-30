// Where a pull request stands, in a few lines: merged and playable, clashing with main, or each failed job with only the lines that failed
/**
 * `npm run why <number>`: a pull request, or a run (the number in its address, as the nightly's issue gives it).
 * `npm run why <number> wait`: one call that stays (9 minutes at most) until the change is in the playable build, or fails, or clashes.
 */
import { execFileSync } from 'node:child_process';

const [n, wait] = process.argv.slice(2);
if (!/^\d+$/.test(n ?? '')) {
  console.error('usage: npm run why <pull request or run number> [wait]');
  process.exit(2);
}
const REPO = 'repos/sogmuncher/aetherfell2';
const text = (path) => execFileSync('gh', ['api', `${REPO}/${path}`], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
const json = (path) => JSON.parse(text(path));

/** The jobs of a run still going or failed, the failed ones with the lines that say why. */
function jobs(run) {
  const out = [];
  for (const j of json(`actions/runs/${run.id}/jobs?per_page=50`).jobs) {
    if (['success', 'skipped'].includes(j.conclusion) || j.name === 'check') continue;
    out.push(`${j.name}: ${j.conclusion ?? j.status}`);
    if (j.conclusion !== 'failure') continue;
    const lines = text(`actions/jobs/${j.id}/logs`).split('\n').map((l) => l.replace(/^\S+Z /, ''));
    const bad = lines.filter((l) => /^FAIL|error TS|^\S*Error:|^##\[error\]|not in known|page error/.test(l)).map((l) => l.slice(0, 260));
    out.push(...(bad.length > 1 ? [...new Set(bad)].slice(0, 25) : lines.slice(-25).map((l) => l.slice(0, 200))));
  }
  return out;
}

/** What to say of a pull request now, and whether that is the end of it. */
function look() {
  const pr = json(`pulls/${n}`);
  const say = [];
  if (pr.merged) {
    const built = / from (\w+)/.exec(json('commits?sha=build&per_page=1')[0].commit.message)?.[1] ?? '';
    const playable = ['ahead', 'identical'].includes(json(`compare/${pr.merge_commit_sha}...${built}`).status);
    return { done: playable, say: [`${pr.title}: merged as ${pr.merge_commit_sha.slice(0, 7)}, ${playable ? 'and in the playable build' : 'the playable build is still being made'}`] };
  }
  const clash = pr.mergeable === false;
  const run = json(`actions/runs?head_sha=${pr.head.sha}&per_page=20`).workflow_runs.find((r) => r.name === 'check');
  say.push(`${pr.title}: ${pr.state}${clash ? ', CLASHES WITH MAIN' : ''}${pr.auto_merge ? '' : ', auto-merge off'} (${pr.head.ref})`);
  const left = run ? jobs(run) : ['no checks have run on its last commit'];
  return { done: clash || pr.state === 'closed' || left.some((l) => /: (failure|cancelled|timed_out)$/.test(l)), say: [...say, ...left] };
}

if (n.length > 8) console.log(jobs(json(`actions/runs/${n}`)).join('\n') || 'nothing failed');
else {
  const end = Date.now() + (wait ? 9 * 60e3 : 0);
  let now = look();
  while (!now.done && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 15e3));
    try { now = look(); } catch { /* GitHub hiccups: ask again */ }
  }
  console.log(now.say.join('\n'));
}
