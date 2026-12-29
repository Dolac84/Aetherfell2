// Why a pull request has not merged, in a few lines: clashes with main, each unfinished or failed job, and only the lines that failed
/** `npm run why <number>`: a pull request, or a run (the number in its address, as the nightly's issue gives it). */
import { execFileSync } from 'node:child_process';

const n = process.argv[2];
if (!/^\d+$/.test(n ?? '')) {
  console.error('usage: npm run why <pull request or run number>');
  process.exit(2);
}
const REPO = 'repos/sogmuncher/aetherfell2';
const text = (path) => execFileSync('gh', ['api', `${REPO}/${path}`], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
let run;
if (n.length > 8) run = JSON.parse(text(`actions/runs/${n}`));
else {
  const pr = JSON.parse(text(`pulls/${n}`));
  console.log(`${pr.title}: ${pr.merged ? 'merged' : pr.state}${pr.merged || pr.mergeable !== false ? '' : ', CLASHES WITH MAIN'}${pr.merged || pr.auto_merge ? '' : ', auto-merge off'} (${pr.head.ref})`);
  run = JSON.parse(text(`actions/runs?head_sha=${pr.head.sha}&per_page=20`)).workflow_runs.find((r) => r.name === 'check');
}
if (!run) console.log('no checks have run on its last commit');
else {
  for (const j of JSON.parse(text(`actions/runs/${run.id}/jobs?per_page=50`)).jobs) {
    if (['success', 'skipped'].includes(j.conclusion) || j.name === 'check') continue;
    console.log(`${j.name}: ${j.conclusion ?? j.status}`);
    if (j.conclusion !== 'failure') continue;
    const lines = text(`actions/jobs/${j.id}/logs`).split('\n').map((l) => l.replace(/^\S+Z /, ''));
    const bad = lines.filter((l) => /^FAIL|error TS|^\S*Error:|^##\[error\]|not in known|page error/.test(l)).map((l) => l.slice(0, 260));
    console.log((bad.length > 1 ? [...new Set(bad)].slice(0, 25) : lines.slice(-25).map((l) => l.slice(0, 200))).join('\n'));
  }
}
