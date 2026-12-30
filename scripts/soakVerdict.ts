// Judges a long world run's day-by-day record again (after changing scripts/soakJudge.ts): node scripts/soakRun.mjs soakVerdict <days.jsonl>
import { judge, type DayRow } from './soakJudge';
declare const process: { argv: string[] };
const fsName = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string, e: string): string };
const rows = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l) as DayRow);
console.log(judge(rows, rows.length).filter((l) => !l.startsWith('PASS')).join('\n'));
