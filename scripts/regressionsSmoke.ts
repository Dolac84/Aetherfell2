// The five bugs this branch fixes, each checked the way it went wrong: a save the game could not
// refuse, a Continue button that said nothing, a radius that read backwards, and a code map that
// measured nothing. Every check here FAILS if its bug comes back, so they are ordinary tests.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import { createState, openSave, Simulation } from '../src/sim';
import { startFromSave } from '../src/menu';
import { deserialize, serialize } from '../src/sim/persistence/persistence';
import { SpatialHash } from '../src/sim/physics/spatialHash';
import type { Entity, RealmId } from '../src/types';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const regen = (seed: number, cx: number, cy: number, realm: RealmId) => Simulation.regenChunk(seed, cx, cy, realm);
const makeVolume = () => Simulation.newVolume();
/** A refused save must never get as far as regenerating ground. */
const noRegen = (): never => {
  throw new Error('a refused save reached the point of regenerating ground');
};

/** A real save, as the game writes it, so each test breaks a genuine one rather than a stub. */
function goodSave(): Uint8Array {
  return serialize(createState(2026));
}

/** The same save with one top-level field taken out, re-zipped exactly as the game stores it. */
function saveWithout(field: string): Uint8Array {
  const raw = JSON.parse(strFromU8(unzlibSync(goodSave()))) as Record<string, unknown>;
  delete raw[field];
  return zlibSync(strToU8(JSON.stringify(raw)), { level: 6 });
}

/** Bytes to the base64 text the browser keeps, without needing Node's Buffer typings. */
function asStoredText(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] as number);
  return btoa(bin);
}

/** Runs a save through the real load path and reports what the game decided to do with it. */
function load(bytes: Uint8Array): { refused: boolean; threw: string; said: string } {
  let refused = false;
  let threw = '';
  try {
    refused = deserialize(bytes, noRegen, makeVolume) === null;
  } catch (e) {
    threw = e instanceof Error ? e.message : String(e);
  }
  const told = openSave(asStoredText(bytes), noRegen, makeVolume);
  return { refused, threw, said: told.failure ?? '' };
}

// 1. A save with no rng: refused, and the player is told why, rather than half a world being built.
{
  const got = load(saveWithout('rng'));
  check('a save with no rng is refused cleanly', got.refused && got.threw === '', got.threw || (got.refused ? 'refused' : 'accepted'));
  check('and the player is told that save cannot be opened', /damaged|older version/i.test(got.said), got.said || 'no message');
}

// 2. Same for factions.
{
  const got = load(saveWithout('factions'));
  check('a save with no factions is refused cleanly', got.refused && got.threw === '', got.threw || (got.refused ? 'refused' : 'accepted'));
  check('and the player is told that save cannot be opened', /damaged|older version/i.test(got.said), got.said || 'no message');
}

// A whole save still loads, so the two refusals above are about the missing field and nothing else.
{
  const ok = openSave(asStoredText(goodSave()), regen, makeVolume);
  check('a whole save still loads', ok.state !== null && ok.failure === null, ok.failure ?? 'loaded');
}

// 3. Continue with nothing saved: no world starts, and the player is told there is nothing to load.
// This drives startFromSave, the very function the Continue button calls in main.ts, so the check
// exercises the menu's real decision rather than a copy of it.
{
  const attempt = (b64: string | null) => {
    let started = false;
    let said = '';
    const began = startFromSave(openSave(b64, noRegen, makeVolume), () => (started = true), (line) => (said = line));
    return { began, started, said };
  };

  const nothing = attempt(null);
  check('Continue with no save starts no world', !nothing.started && !nothing.began);
  check('Continue with no save says there is no save', !nothing.started && /no save/i.test(nothing.said), nothing.started ? 'silently started a world' : nothing.said || 'said nothing');

  // A save that is present but unreadable is told apart from "nothing saved".
  const broken = attempt('not-a-save-at-all');
  check('a present but unreadable save gets its own sentence', !broken.started && /damaged|older version/i.test(broken.said), broken.said || 'said nothing');

  // And a good save does start, so the refusals above are about the save and not about Continue never working.
  const good = attempt(asStoredText(goodSave()));
  check('Continue with a good save does start the world', good.started && good.said === '', good.started ? 'started' : good.said);
}

// 4. A radius is a distance: -r and r must answer the same.
{
  const body = (x: number, y: number): Entity => ({ id: 1, pos: { x, y }, vel: { x: 0, y: 0 }, vz: 0, dead: false }) as unknown as Entity;
  const one = new SpatialHash();
  one.rebuild([body(10, 10)]);
  const plus = one.near(10, 10, 2).length;
  const minus = one.near(10, 10, -2).length;
  check('a negative radius finds what its magnitude finds', plus === 1 && minus === plus, `+2 -> ${plus}, -2 -> ${minus}`);

  const two = new SpatialHash();
  two.rebuild([body(10, 10), body(13, 10)]);
  const near2 = two.near(10, 10, -2).length;
  const near4 = two.near(10, 10, -4).length;
  check('and it is a real reach, not a hit-everything', near2 === 1 && near4 === 2, `-2 -> ${near2}, -4 -> ${near4}`);
}

// 5. The code map covers the tree. It is generated and git-ignored, so a missing map is normal in a
// fresh checkout and "stale" is not a state it can be in: the real thing to measure is whether the
// generator still lists every file. So this runs the generator, then compares its output with an
// independent walk of the same folders. A throw is a failure with its reason, never a pass.
{
  const roots = ['src', 'scripts'];
  const ext = /\.(ts|tsx|mjs|js)$/;
  const walk = (dir: string, out: string[]): string[] => {
    for (const f of readdirSync(dir).sort()) {
      const p = join(dir, f).replace(/\\/g, '/');
      if (statSync(p).isDirectory()) walk(p, out);
      else if (ext.test(f)) out.push(p);
    }
    return out;
  };
  const barrel = (t: string) => t.split('\n').every((l) => !l.trim() || /^export .* from /.test(l.trim()));
  let onDisk: string[] = [];
  let problem = '';
  try {
    onDisk = roots.flatMap((r) => walk(r, [])).filter((p) => !barrel(readFileSync(p, 'utf8')));
  } catch (e) {
    problem = `could not walk the tree: ${e instanceof Error ? e.message : String(e)}`;
  }
  const listed = new Set<string>();
  try {
    execFileSync(process.execPath, ['scripts/codemap.mjs'], { encoding: 'utf8' });
    for (const m of readFileSync('docs/CODE-MAP.md', 'utf8').matchAll(/^- `([^`]+)`/gm)) if (m[1]) listed.add(m[1]);
  } catch (e) {
    problem = `the code-map generator failed: ${e instanceof Error ? e.message : String(e)}`;
  }
  const missing = onDisk.filter((p) => !listed.has(p.slice(p.lastIndexOf('/') + 1)));
  check('the code map lists every source file on disk', problem === '' && onDisk.length > 0 && listed.size > 0 && missing.length === 0, problem || `${missing.length} missing: ${missing.slice(0, 3).join(', ')}`);
}

if (failed) throw new Error(`${failed} regression check(s) failed`);
console.log('all regression checks passed');
